"""Produksi skala penuh Tahap 8: Varian A/B, antrean batch multi-proyek, dan laporan proyek."""

import copy
from datetime import datetime
from html import escape
import json
import os
import time
from typing import Any

from .audio import cari_bgm, ukur_loudness_ebur128
from .edl import _rehitung_timeline_slot, validasi_sinkron_dan_alur
from .exceptions import EditorError
from .konfigurasi import (
    EKSTENSI_AUDIO,
    FOLDER_UTAMA,
    Konfigurasi,
    resolusi_laporan_batch_default,
    resolusi_output_default,
    resolusi_workspace_default,
)
from .log import ProgressCallback
from .pipeline import jalankan_pipeline
from .proyek import (
    cari_file_media,
    daftar_folder_proyek,
    muat_info_proyek,
    muat_rencana,
    path_output_proyek,
    selesaikan_folder_proyek,
    simpan_rencana,
    terapkan_preset_proyek,
)
from .render import rakit_dari_rencana


def daftar_semua_bgm(folder_proyek: str, cfg: Konfigurasi) -> list[str]:
    """Kumpulkan semua file BGM unik dari folder proyek/bgm dan folder bgm utama."""
    if not cfg.bgm_aktif:
        return []
    hasil: list[str] = []
    dilihat: set[str] = set()
    for lokasi in (os.path.join(folder_proyek, "bgm"), cfg.bgm_folder):
        if not os.path.isdir(lokasi):
            continue
        for nama in sorted(os.listdir(lokasi), key=str.lower):
            if nama.startswith("."):
                continue
            ext = os.path.splitext(nama)[1].lower()
            p = os.path.join(lokasi, nama)
            if os.path.isfile(p) and ext in EKSTENSI_AUDIO and nama.lower() not in dilihat:
                hasil.append(os.path.abspath(p))
                dilihat.add(nama.lower())
    return hasil


def _salin_info_klip(s_tujuan: dict[str, Any], sumber: dict[str, Any], dur_slot: float, cfg: Konfigurasi) -> None:
    """Salin metadata klip visual dari kandidat atau slot lain ke slot tujuan."""
    for kunci in ("video_id", "video_file", "video_path", "frame_tengah", "jenis_bidikan", "isi_utama"):
        if kunci in sumber and sumber[kunci] is not None:
            s_tujuan[kunci] = sumber[kunci]
    mulai = float(sumber.get("sumber_mulai") or 0.0)
    src_dur = max(0.1, float(sumber.get("sumber_durasi") or dur_slot))
    s_tujuan["sumber_mulai"] = round(mulai, 6)
    s_tujuan["sumber_durasi"] = round(src_dur, 6)
    s_tujuan["faktor_slowmo"] = round(
        min(cfg.slowmo_maks, max(1.0, dur_slot / src_dur)),
        6,
    )
    if sumber.get("alasan"):
        s_tujuan["alasan"] = str(sumber["alasan"])


def _ringkas_distribusi_slot(slots: list[dict[str, Any]]) -> tuple[dict[str, int], dict[str, int], dict[str, float]]:
    peran_cnt: dict[str, int] = {}
    bidikan_cnt: dict[str, int] = {}
    akumulasi_skor: dict[str, list[float]] = {}

    for s in slots:
        p = str(s.get("peran_alur") or "Lainnya")
        peran_cnt[p] = peran_cnt.get(p, 0) + 1
        b = str(s.get("jenis_bidikan") or "tidak_diketahui")
        bidikan_cnt[b] = bidikan_cnt.get(b, 0) + 1

        sk = s.get("skor") or {}
        if isinstance(sk, dict):
            for k, v in sk.items():
                if isinstance(v, (int, float)):
                    akumulasi_skor.setdefault(k, []).append(float(v))

    rata_skor = {
        k: round(sum(vals) / len(vals), 4)
        for k, vals in sorted(akumulasi_skor.items())
        if vals
    }
    return peran_cnt, bidikan_cnt, rata_skor


def buat_laporan_proyek(
    rencana: dict[str, Any],
    folder_proyek: str,
    loudness: dict[str, Any] | None = None,
    varian_hasil: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Buat laporan ringkasan pemilihan, distribusi bidikan, dan peringatan proyek (.json & .html)."""
    folder_abs = os.path.abspath(folder_proyek)
    nama_proyek = str(rencana.get("proyek") or os.path.basename(folder_abs))
    slots = rencana.get("slot") or []
    ring = rencana.get("ringkasan") or {}
    ov = rencana.get("overlay") or {}
    prod = rencana.get("produk") or {}
    val = validasi_sinkron_dan_alur(rencana)

    peran_cnt, bidikan_cnt, rata_skor = _ringkas_distribusi_slot(slots)
    pakai_ulang_cnt = sum(
        1 for s in slots if s.get("pakai_ulang_slot") or int(s.get("level") or 1) != 1
    )
    jumlah_video = len(rencana.get("video_sumber") or [])

    peringatan: list[str] = []
    for p in val.get("peringatan_alur") or []:
        if p not in peringatan:
            peringatan.append(p)
    for p in ring.get("peringatan_pemilihan") or []:
        if p not in peringatan:
            peringatan.append(str(p))
    if jumlah_video < 2:
        peringatan.append(
            f"Footage terbatas ({jumlah_video} video sumber); disarankan minimal 2-3 klip berbeda."
        )
    if pakai_ulang_cnt > 0:
        peringatan.append(
            f"{pakai_ulang_cnt} slot memakai ulang potongan adegan karena kandidat unik terbatas."
        )

    def _ambil_skor_total(sk_obj: Any) -> float | None:
        if not isinstance(sk_obj, dict):
            return None
        for k in ("total", "skor_akhir", "skor_final"):
            v = sk_obj.get(k)
            if isinstance(v, (int, float)):
                return float(v)
        return None

    slot_terlemah = None
    skor_terendah = 999.0
    for s in slots:
        nilai = _ambil_skor_total(s.get("skor"))
        if nilai is not None and nilai < skor_terendah:
            skor_terendah = nilai
            slot_terlemah = {
                "indeks": s.get("indeks"),
                "peran": s.get("peran_alur"),
                "video_file": s.get("video_file"),
                "skor_akhir": round(nilai, 4),
            }

    detail_slot = []
    for idx, s in enumerate(slots):
        skor_v = _ambil_skor_total(s.get("skor"))
        detail_slot.append({
            "indeks": int(s.get("indeks", idx)) + 1,
            "mulai": round(float(s.get("mulai", 0.0)), 2),
            "akhir": round(float(s.get("akhir", 0.0)), 2),
            "peran": s.get("peran_alur") or "-",
            "bidikan": s.get("jenis_bidikan") or "-",
            "video": s.get("video_file") or "-",
            "skor_akhir": round(skor_v, 3) if skor_v is not None else None,
            "bukti": s.get("label_bukti") or [],
            "alasan": s.get("alasan") or "",
        })

    laporan: dict[str, Any] = {
        "proyek": nama_proyek,
        "dibuat_pada": datetime.now().isoformat(timespec="seconds"),
        "produk": {
            "nama_produk": prod.get("nama_produk"),
            "kategori_produk": prod.get("kategori_produk"),
            "preset": prod.get("preset"),
            "daftar_bukti": prod.get("daftar_bukti") or [],
        },
        "ringkasan": {
            "algoritma": rencana.get("algoritma"),
            "jumlah_video_sumber": jumlah_video,
            "jumlah_slot": len(slots),
            "durasi_audio": round(float(rencana.get("durasi_audio") or 0.0), 2),
            "outro_detik": round(float(ov.get("outro_detik") or 0.0), 2),
            "durasi_video_total": round(float(ov.get("durasi_video_total") or rencana.get("durasi_audio") or 0.0), 2),
            "sinkron": bool(val.get("sinkron")),
            "slot_dipakai_ulang": pakai_ulang_cnt,
        },
        "distribusi_peran": peran_cnt,
        "distribusi_bidikan": bidikan_cnt,
        "rata_rata_skor": rata_skor,
        "slot_terlemah": slot_terlemah,
        "overlay": {
            "hook_text": ov.get("hook_text"),
            "cta_jenis": ov.get("cta_jenis"),
            "subtitle_aktif": bool(ov.get("subtitle_aktif")),
            "bgm_file": os.path.basename(ov["bgm_file"]) if ov.get("bgm_file") else None,
        },
        "loudness": loudness,
        "peringatan": peringatan,
        "varian": varian_hasil or [],
        "detail_slot": detail_slot,
    }

    dir_lap = os.path.join(folder_abs, "_laporan")
    os.makedirs(dir_lap, exist_ok=True)
    json_path = os.path.join(dir_lap, f"laporan_{nama_proyek}.json")
    html_path = os.path.join(dir_lap, f"laporan_{nama_proyek}.html")

    with open(json_path, "w", encoding="utf-8") as fj:
        json.dump(laporan, fj, ensure_ascii=False, indent=2)

    html_isi = _render_html_laporan_proyek(laporan)
    with open(html_path, "w", encoding="utf-8") as fh:
        fh.write(html_isi)

    laporan["json_path"] = json_path
    laporan["html_path"] = html_path
    return laporan


def _render_html_laporan_proyek(lap: dict[str, Any]) -> str:
    ring = lap["ringkasan"]
    prod = lap["produk"]
    ov = lap["overlay"]
    loud = lap.get("loudness") or {}
    warn_html = (
        "".join(f"<li>{escape(str(w))}</li>" for w in lap["peringatan"])
        if lap["peringatan"]
        else "<li>Tidak ada peringatan. Semua alur dan bukti terpenuhi dengan baik.</li>"
    )
    rows_html = "".join(
        "<tr>"
        f"<td>#{s['indeks']}</td>"
        f"<td>{s['mulai']:.2f}-{s['akhir']:.2f}s</td>"
        f"<td>{escape(str(s['peran']))}</td>"
        f"<td>{escape(str(s['bidikan']))}</td>"
        f"<td>{escape(str(s['video']))}</td>"
        f"<td>{s['skor_akhir'] if s['skor_akhir'] is not None else '-'}</td>"
        f"<td>{escape(', '.join(s['bukti']) or '-')}</td>"
        f"<td>{escape(str(s['alasan']))}</td>"
        "</tr>"
        for s in lap["detail_slot"]
    )
    var_html = ""
    if lap.get("varian"):
        var_rows = "".join(
            "<tr>"
            f"<td>{escape(str(v.get('versi')))}</td>"
            f"<td>{escape(os.path.basename(str(v.get('output_path', ''))))}</td>"
            f"<td>{escape(str(v.get('hook_text', '')))}</td>"
            f"<td>{escape(str(v.get('hook_klip', '')))}</td>"
            f"<td>{escape(str(v.get('bgm_file') or '-'))}</td>"
            f"<td>{escape(str(v.get('ringkasan_perubahan', '')))}</td>"
            "</tr>"
            for v in lap["varian"]
        )
        var_html = (
            "<h2>Varian A/B</h2><table><thead><tr>"
            "<th>Varian</th><th>File Output</th><th>Hook Teks</th><th>Klip Hook</th><th>BGM</th><th>Catatan Perubahan</th>"
            f"</tr></thead><tbody>{var_rows}</tbody></table>"
        )
    loud_txt = (
        f"{loud['integrated_lufs']:.1f} LUFS (LRA {loud.get('lra_lu', 0.0):.1f} LU)"
        if isinstance(loud, dict) and loud.get("integrated_lufs") is not None
        else "Belum diukur"
    )
    return f"""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Laporan Proyek - {escape(lap['proyek'])}</title>
<style>
  body {{ font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 24px; background: #0f172a; color: #e2e8f0; }}
  h1, h2 {{ margin: 0 0 10px 0; }}
  .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin: 14px 0; }}
  .card {{ background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 12px; }}
  .muted {{ color: #94a3b8; font-size: 13px; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 10px; background: #1e293b; border-radius: 8px; overflow: hidden; }}
  th, td {{ border-bottom: 1px solid #334155; padding: 8px 10px; text-align: left; font-size: 13px; }}
  th {{ background: #0b1220; color: #93c5fd; }}
  ul {{ margin: 6px 0 0 18px; }}
</style>
</head>
<body>
  <h1>Laporan Proyek: {escape(lap['proyek'])}</h1>
  <div class="muted">Dibuat: {escape(lap['dibuat_pada'])} | Produk: {escape(str(prod.get('nama_produk') or '-'))} | Kategori: {escape(str(prod.get('kategori_produk') or '-'))}</div>
  <div class="grid">
    <div class="card"><strong>Durasi &amp; Sinkron</strong><div class="muted">Audio {ring['durasi_audio']}s + Outro {ring['outro_detik']}s = {ring['durasi_video_total']}s<br>Sinkron: {'Ya' if ring['sinkron'] else 'Tidak'} | Slot: {ring['jumlah_slot']}</div></div>
    <div class="card"><strong>Distribusi Bidikan</strong><div class="muted">{escape(json.dumps(lap['distribusi_bidikan'], ensure_ascii=False))}</div></div>
    <div class="card"><strong>Distribusi Peran</strong><div class="muted">{escape(json.dumps(lap['distribusi_peran'], ensure_ascii=False))}</div></div>
    <div class="card"><strong>Overlay &amp; Audio</strong><div class="muted">Hook: {escape(str(ov.get('hook_text') or '-'))}<br>CTA: {escape(str(ov.get('cta_jenis') or '-'))} | BGM: {escape(str(ov.get('bgm_file') or '-'))}<br>Loudness: {escape(loud_txt)}</div></div>
  </div>
  <div class="card">
    <strong>Peringatan &amp; Catatan Kualitas</strong>
    <ul>{warn_html}</ul>
  </div>
  {var_html}
  <h2 style="margin-top:18px;">Detail Pemilihan Adegan</h2>
  <table>
    <thead><tr><th>Slot</th><th>Waktu</th><th>Peran</th><th>Bidikan</th><th>Video</th><th>Skor</th><th>Bukti</th><th>Alasan</th></tr></thead>
    <tbody>{rows_html}</tbody>
  </table>
</body>
</html>
"""


def buat_rencana_varian(
    rencana_dasar: dict[str, Any],
    indeks_varian: int,
    folder_proyek: str,
    cfg: Konfigurasi,
    daftar_bgm: list[str] | None = None,
) -> tuple[dict[str, Any], str | None, dict[str, Any]]:
    """
    Susun salinan rencana.json untuk varian ke-`indeks_varian` (1=utama, 2+=variasi hook, bukti, BGM).
    Mengembalikan (rencana_varian, path_bgm_varian, metadata_ringkas).
    """
    if indeks_varian < 1:
        raise EditorError("Indeks varian minimal 1.")

    rv = copy.deepcopy(rencana_dasar)
    slots = rv.get("slot") or []
    if not slots:
        raise EditorError("rencana.json tidak memiliki slot.")

    info_proyek = muat_info_proyek(folder_proyek)
    bgm_list = daftar_bgm if daftar_bgm is not None else daftar_semua_bgm(folder_proyek, cfg)
    bgm_dipilih = bgm_list[(indeks_varian - 1) % len(bgm_list)] if bgm_list else cari_bgm(folder_proyek, cfg)

    perubahan: list[str] = []
    ov = rv.setdefault("overlay", {})
    prod = rv.setdefault("produk", {})

    if indeks_varian == 1:
        perubahan.append("Susunan utama (baseline v1)")
    else:
        # 1. Variasi klip Hook (slot 0) dari kandidat_alternatif bila tidak dikunci
        s0 = slots[0]
        alts_hook = [
            k for k in (s0.get("kandidat_alternatif") or [])
            if isinstance(k, dict) and k.get("video_path") and os.path.exists(str(k.get("video_path")))
        ]
        if not s0.get("terkunci") and alts_hook:
            idx_alt = (indeks_varian - 2) % len(alts_hook)
            k_hook = alts_hook[idx_alt]
            if (
                int(k_hook.get("video_id", -1)) != int(s0.get("video_id", -2))
                or abs(float(k_hook.get("sumber_mulai", 0.0)) - float(s0.get("sumber_mulai", 0.0))) > 0.2
            ):
                _salin_info_klip(s0, k_hook, float(s0["durasi"]), cfg)
                perubahan.append(
                    f"Hook klip -> {os.path.basename(str(s0['video_file']))} @ {s0['sumber_mulai']:.1f}s"
                )

        # 2. Variasi Hook text (dari proyek.json hook_varian atau penekanan warna)
        hook_varian = list(prod.get("hook_varian") or info_proyek.hook_varian or [])
        if hook_varian:
            teks_v = hook_varian[(indeks_varian - 1) % len(hook_varian)]
            prod["hook_text"] = teks_v
            ov["hook_text"] = teks_v
            perubahan.append(f"Hook teks -> '{teks_v}'")
        warna_awal = str(ov.get("hook_warna_tekanan") or cfg.hook_warna_tekanan or "kuning")
        if indeks_varian % 2 == 0:
            ov["hook_warna_tekanan"] = "merah" if warna_awal == "kuning" else "kuning"
            perubahan.append(f"Warna penekanan -> {ov['hook_warna_tekanan']}")

        # 3. Variasi urutan/pilihan visual pada slot Bukti (tanpa merusak sinkron narasi)
        bukti_idx = [
            i for i, s in enumerate(slots)
            if s.get("peran_alur") == "Bukti" and not s.get("terkunci")
        ]
        if len(bukti_idx) >= 2 and (indeks_varian % 2 == 0):
            i_a, i_b = bukti_idx[0], bukti_idx[1]
            sa, sb = slots[i_a], slots[i_b]
            klip_a = {
                k: sa.get(k) for k in ("video_id", "video_file", "video_path", "sumber_mulai", "sumber_durasi", "frame_tengah", "jenis_bidikan", "isi_utama", "alasan")
            }
            klip_b = {
                k: sb.get(k) for k in ("video_id", "video_file", "video_path", "sumber_mulai", "sumber_durasi", "frame_tengah", "jenis_bidikan", "isi_utama", "alasan")
            }
            _salin_info_klip(sa, klip_b, float(sa["durasi"]), cfg)
            _salin_info_klip(sb, klip_a, float(sb["durasi"]), cfg)
            perubahan.append(f"Tukar visual bukti slot #{i_a + 1} <-> #{i_b + 1}")
        elif bukti_idx:
            diubah_bukti = False
            for bi in bukti_idx:
                sb = slots[bi]
                alts_b = [
                    k for k in (sb.get("kandidat_alternatif") or [])
                    if isinstance(k, dict) and k.get("video_path") and os.path.exists(str(k.get("video_path")))
                ]
                if alts_b:
                    kb = alts_b[(indeks_varian - 2) % len(alts_b)]
                    _salin_info_klip(sb, kb, float(sb["durasi"]), cfg)
                    perubahan.append(f"Ganti visual bukti slot #{bi + 1} -> {kb.get('video_file')}")
                    diubah_bukti = True
                    break
            if not diubah_bukti and len(slots) > 2:
                # Cari alternatif slot tengah non-Hook non-CTA jika slot Bukti tidak ada kandidat lain
                for mi in range(1, len(slots) - 1):
                    sm = slots[mi]
                    if sm.get("terkunci"):
                        continue
                    alts_m = [
                        k for k in (sm.get("kandidat_alternatif") or [])
                        if isinstance(k, dict) and k.get("video_path") and os.path.exists(str(k.get("video_path")))
                    ]
                    if alts_m:
                        km = alts_m[(indeks_varian - 2) % len(alts_m)]
                        _salin_info_klip(sm, km, float(sm["durasi"]), cfg)
                        perubahan.append(f"Ganti visual slot #{mi + 1} -> {km.get('video_file')}")
                        break

        # 4. Variasi arah zoom selang-seling
        for idx_s, s in enumerate(slots):
            s["arah_zoom"] = "out" if (idx_s + indeks_varian) % 2 == 0 else "in"

    if bgm_dipilih:
        ov["bgm_file"] = bgm_dipilih
        if len(bgm_list) >= 2:
            perubahan.append(f"BGM -> {os.path.basename(bgm_dipilih)}")
        else:
            perubahan.append(f"BGM -> {os.path.basename(bgm_dipilih)} (hanya 1 track di bgm/)")
    else:
        ov["bgm_file"] = None

    _rehitung_timeline_slot(rv, cfg)

    meta = {
        "versi": f"v{indeks_varian}",
        "indeks": indeks_varian,
        "hook_text": (rv.get("overlay") or {}).get("hook_text"),
        "hook_klip": f"{slots[0].get('video_file')} @ {float(slots[0].get('sumber_mulai', 0.0)):.1f}s",
        "bgm_file": os.path.basename(bgm_dipilih) if bgm_dipilih else None,
        "ringkasan_perubahan": "; ".join(perubahan) if perubahan else "Variasi parameter render",
    }
    rv["varian"] = meta
    return rv, bgm_dipilih, meta


def ekspor_varian_ab(
    folder_proyek: str,
    jumlah_varian: int = 2,
    cfg: Konfigurasi | None = None,
    bgm: str | None = None,
    cli_overrides: dict[str, Any] | None = None,
    progress: ProgressCallback | None = None,
) -> dict[str, Any]:
    """Hasilkan beberapa varian A/B (`hasil_<proyek>_v1.mp4`, `_v2.mp4`, ...) tanpa saling menimpa."""
    mulai = time.time()
    folder_abs = os.path.abspath(folder_proyek)
    rencana_path = os.path.join(folder_abs, "rencana.json")
    rencana_dasar = muat_rencana(rencana_path)
    nama_proyek = str(rencana_dasar.get("proyek") or os.path.basename(folder_abs))

    cfg = copy.deepcopy(cfg) if cfg is not None else Konfigurasi()
    if isinstance(rencana_dasar.get("pengaturan"), dict):
        cfg.terapkan_override(rencana_dasar["pengaturan"])
    if cli_overrides:
        cfg.terapkan_override(cli_overrides)

    jumlah = max(1, min(6, int(jumlah_varian)))
    daftar_bgm = [cari_bgm(folder_abs, cfg, bgm_pilihan=bgm)] if bgm else daftar_semua_bgm(folder_abs, cfg)
    daftar_bgm = [p for p in daftar_bgm if p]

    dir_lap = os.path.join(folder_abs, "_laporan")
    os.makedirs(dir_lap, exist_ok=True)
    output_dir_v = cfg.folder_output if cfg.folder_output is not None else resolusi_output_default()
    if output_dir_v:
        os.makedirs(output_dir_v, exist_ok=True)
    hasil_varian: list[dict[str, Any]] = []

    for k in range(1, jumlah + 1):
        if progress:
            progress(f"Varian v{k}/{jumlah}: menyusun dan merender untuk '{nama_proyek}'...")
        rv, bgm_v, meta = buat_rencana_varian(rencana_dasar, k, folder_abs, cfg, daftar_bgm=daftar_bgm)
        rencana_v_path = os.path.join(dir_lap, f"rencana_{nama_proyek}_v{k}.json")
        output_v_path = (
            os.path.join(output_dir_v, f"hasil_{nama_proyek}_v{k}.mp4")
            if output_dir_v
            else os.path.join(folder_abs, f"hasil_{nama_proyek}_v{k}.mp4")
        )
        simpan_rencana(rv, rencana_v_path)

        out_actual = rakit_dari_rencana(
            rv,
            folder_abs,
            cfg,
            output=output_v_path,
            folder_utama=FOLDER_UTAMA,
            bgm_override=bgm_v,
            progress=progress,
        )
        loud = ukur_loudness_ebur128(out_actual)
        meta_lengkap = {
            **meta,
            "rencana_path": rencana_v_path,
            "output_path": out_actual,
            "file": os.path.basename(out_actual),
            "loudness": loud,
        }
        hasil_varian.append(meta_lengkap)

    ringkasan_varian_path = os.path.join(dir_lap, f"varian_{nama_proyek}.json")
    with open(ringkasan_varian_path, "w", encoding="utf-8") as f:
        json.dump({"proyek": nama_proyek, "varian": hasil_varian}, f, ensure_ascii=False, indent=2)

    laporan = buat_laporan_proyek(
        rencana_dasar,
        folder_abs,
        loudness=hasil_varian[0].get("loudness") if hasil_varian else None,
        varian_hasil=hasil_varian,
    )
    return {
        "proyek": nama_proyek,
        "jumlah_varian": jumlah,
        "varian": hasil_varian,
        "ringkasan_varian_path": ringkasan_varian_path,
        "laporan": laporan,
        "waktu_detik": round(time.time() - mulai, 2),
    }


def _temukan_proyek_siap_batch(folder_utama: str) -> list[str]:
    siap: list[str] = []
    for nama in daftar_folder_proyek(folder_utama):
        p = os.path.join(folder_utama, nama)
        audio_list, video_list = cari_file_media(p)
        if audio_list and video_list:
            siap.append(nama)
    return siap


def jalankan_batch(
    daftar_proyek: list[str] | None = None,
    folder_utama: str | None = None,
    jumlah_varian: int = 1,
    cli_overrides: dict[str, Any] | None = None,
    hanya_rencana: bool = False,
    bgm: str | None = None,
    preset: str | None = None,
    progress: ProgressCallback | None = None,
) -> dict[str, Any]:
    """Jalankan pemrosesan batch berurutan; setiap proyek otomatis menghasilkan video output."""
    mulai_batch = time.time()
    akar_ws = os.path.abspath(folder_utama or resolusi_workspace_default())
    target_list = list(daftar_proyek) if daftar_proyek else _temukan_proyek_siap_batch(akar_ws)
    if not target_list:
        raise EditorError("Tidak ada proyek siap batch (folder harus berisi minimal 1 audio dan 1 video).")

    hasil_proyek: list[dict[str, Any]] = []
    sukses_cnt = 0
    gagal_cnt = 0

    for idx, target in enumerate(target_list, 1):
        mulai_item = time.time()
        if progress:
            progress(f"[Batch {idx}/{len(target_list)}] Memproses '{target}'...")
        try:
            folder_p = selesaikan_folder_proyek(target, akar_ws)
            nama_p = os.path.basename(folder_p)
            audio_list, _ = cari_file_media(folder_p)
            audio_dipilih = audio_list[0] if len(audio_list) == 1 else None

            overrides_lokal = dict(cli_overrides or {})
            res_pipe = jalankan_pipeline(
                folder_proyek=folder_p,
                audio=audio_dipilih,
                cfg=Konfigurasi(),
                cli_overrides=overrides_lokal,
                hanya_rencana=hanya_rencana or (jumlah_varian >= 2),
                bgm=bgm,
                preset=preset,
                progress=progress,
            )

            varian_data = None
            if not hanya_rencana and jumlah_varian >= 2:
                varian_data = ekspor_varian_ab(
                    folder_proyek=folder_p,
                    jumlah_varian=jumlah_varian,
                    cfg=Konfigurasi(),
                    bgm=bgm,
                    cli_overrides=overrides_lokal,
                    progress=progress,
                )
                laporan = varian_data["laporan"]
            else:
                laporan = buat_laporan_proyek(
                    res_pipe["rencana"],
                    folder_p,
                    loudness=res_pipe.get("loudness"),
                )

            sukses_cnt += 1
            hasil_proyek.append({
                "proyek": nama_p,
                "folder": folder_p,
                "status": "sukses",
                "output_path": res_pipe.get("output_path"),
                "varian": varian_data["varian"] if varian_data else [],
                "laporan_json": laporan["json_path"],
                "laporan_html": laporan["html_path"],
                "peringatan": laporan["peringatan"],
                "waktu_detik": round(time.time() - mulai_item, 2),
            })
        except Exception as exc:
            gagal_cnt += 1
            hasil_proyek.append({
                "proyek": str(target),
                "status": "gagal",
                "error": str(exc),
                "waktu_detik": round(time.time() - mulai_item, 2),
            })

    dir_batch = resolusi_laporan_batch_default(akar_ws)
    os.makedirs(dir_batch, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    batch_json = os.path.join(dir_batch, f"batch_{ts}.json")
    batch_html = os.path.join(dir_batch, f"batch_{ts}.html")

    ringkasan = {
        "dibuat_pada": datetime.now().isoformat(timespec="seconds"),
        "total": len(target_list),
        "sukses": sukses_cnt,
        "gagal": gagal_cnt,
        "jumlah_varian": jumlah_varian,
        "waktu_detik": round(time.time() - mulai_batch, 2),
        "proyek": hasil_proyek,
        "json_path": batch_json,
        "html_path": batch_html,
    }
    with open(batch_json, "w", encoding="utf-8") as fj:
        json.dump(ringkasan, fj, ensure_ascii=False, indent=2)
    with open(batch_html, "w", encoding="utf-8") as fh:
        fh.write(_render_html_batch(ringkasan))
    return ringkasan


def _render_html_batch(ring: dict[str, Any]) -> str:
    rows = "".join(
        "<tr>"
        f"<td>{escape(str(item['proyek']))}</td>"
        f"<td>{escape(str(item['status']).upper())}</td>"
        f"<td>{escape(os.path.basename(str(item.get('output_path') or '-')) if not item.get('varian') else ', '.join(v['file'] for v in item['varian']))}</td>"
        f"<td>{item.get('waktu_detik', 0)}s</td>"
        f"<td>{escape(item.get('error') or '; '.join(item.get('peringatan') or []) or 'OK')}</td>"
        "</tr>"
        for item in ring["proyek"]
    )
    return f"""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Laporan Batch Produksi</title>
<style>
  body {{ font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 24px; background: #0f172a; color: #e2e8f0; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 12px; background: #1e293b; }}
  th, td {{ border-bottom: 1px solid #334155; padding: 8px 10px; text-align: left; font-size: 13px; }}
  th {{ background: #0b1220; color: #93c5fd; }}
</style>
</head>
<body>
  <h1>Ringkasan Antrean Batch</h1>
  <p>Dibuat: {escape(ring['dibuat_pada'])} | Total: {ring['total']} | Sukses: {ring['sukses']} | Gagal: {ring['gagal']} | Waktu: {ring['waktu_detik']}s</p>
  <table>
    <thead><tr><th>Proyek</th><th>Status</th><th>Output</th><th>Waktu</th><th>Catatan / Peringatan</th></tr></thead>
    <tbody>{rows}</tbody>
  </table>
</body>
</html>
"""
