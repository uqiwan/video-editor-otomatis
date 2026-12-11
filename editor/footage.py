"""Deteksi adegan, pembuatan unit aman, dan ekstraksi frame contoh video."""

import base64
import glob
import html
import math
import os
import re
from typing import Any

from .cache import ManajerCache
from .exceptions import MediaError
from .konfigurasi import Konfigurasi
from .log import ProgressCallback
from .proyek import jalankan_perintah


def deteksi_semua_adegan(
    daftar_video: list[str],
    durasi_video: list[float],
    cfg: Konfigurasi,
    cache: ManajerCache | None = None,
    progress: ProgressCallback | None = None,
) -> tuple[list[list[tuple[float, float]]], int]:
    """
    Deteksi batas adegan tiap video (dengan cache jika aktif).
    Mengembalikan (adegan_video, jumlah_cache_hit).
    """
    from scenedetect import ContentDetector, detect

    adegan_video: list[list[tuple[float, float]]] = []
    cache_hit = 0

    for vi, v in enumerate(daftar_video):
        nama = os.path.basename(v)
        potong = cache.muat_adegan(v, cfg) if cache is not None else None
        if potong is not None:
            cache_hit += 1
            if progress:
                progress(f"   {nama}: {len(potong)} adegan (cache)")
            adegan_video.append(potong)
            continue

        try:
            adegan = detect(v, ContentDetector(threshold=cfg.ambang_adegan))
            potong = [
                (
                    a.seconds if hasattr(a, "seconds") else a.get_seconds(),
                    b.seconds if hasattr(b, "seconds") else b.get_seconds(),
                )
                for a, b in adegan
            ]
        except Exception as exc:
            if progress:
                progress(f"   peringatan: gagal mendeteksi adegan di {nama} ({exc})")
            potong = []
        if not potong:
            potong = [(0.0, durasi_video[vi])]
        if cache is not None:
            cache.simpan_adegan(v, cfg, potong)
        if progress:
            progress(f"   {nama}: {len(potong)} adegan")
        adegan_video.append(potong)

    return adegan_video, cache_hit


def buat_unit(
    adegan_video: list[list[tuple[float, float]]],
    durasi_video: list[float],
    cfg: Konfigurasi,
) -> tuple[list[dict[str, float | int]], list[list[int]]]:
    """
    Mengubah daftar adegan menjadi unit yang aman dipakai:
    - bagian transisi (awal dan akhir adegan) dibuang,
    - adegan yang terlalu panjang dibagi beberapa unit,
    - adegan yang terlalu pendek diabaikan.
    Juga mengembalikan posisi pergantian adegan (cut) tiap video.
    """
    unit = []
    cuts = []
    for vi, daftar in enumerate(adegan_video):
        dur = durasi_video[vi]
        cuts_v = []
        for a, b in daftar:
            if a > 0.05:
                cuts_v.append(int(round(a / cfg.step_sampel)))
            a_aman = a + (cfg.margin_transisi if a > 0.05 else 0.0)
            b_aman = b - (cfg.margin_transisi if b < dur - 0.05 else 0.0)
            panjang = b_aman - a_aman
            if panjang < 1.0:
                continue
            n = max(1, math.ceil(panjang / cfg.batas_adegan_panjang))
            lebar = panjang / n
            for k in range(n):
                unit.append({
                    "video": vi,
                    "a": a_aman + k * lebar,
                    "b": a_aman + (k + 1) * lebar,
                })
        cuts.append(cuts_v)
    if not unit:
        raise MediaError("Tidak ada adegan yang cukup panjang di video sumber.")
    return unit, cuts


def ekstrak_frame_video(
    video: str,
    nomor: int,
    cfg: Konfigurasi,
    cache: ManajerCache | None = None,
    folder_cadangan: str | None = None,
) -> tuple[list[str], bool]:
    """Ekstrak frame tiap step_sampel detik (menggunakan cache bila tersedia)."""
    if cache is not None and cache.aktif:
        cached = cache.muat_frame(video, cfg)
        if cached is not None:
            return cached, True
        folder_tujuan = cache.folder_frame_video(video, cfg)
        prefix = "f"
    else:
        if not folder_cadangan:
            raise MediaError("Folder sementara frame tidak tersedia.")
        os.makedirs(folder_cadangan, exist_ok=True)
        folder_tujuan = folder_cadangan
        prefix = f"v{nomor}"

    pola = os.path.join(folder_tujuan, f"{prefix}_%05d.jpg")
    jalankan_perintah([
        "ffmpeg", "-y", "-i", video,
        "-vf", f"fps={1 / cfg.step_sampel:g},scale=-2:{cfg.tinggi_frame_sampel}",
        "-q:v", str(cfg.kualitas_frame_sampel), "-start_number", "0", pola,
    ])
    paths = sorted(glob.glob(os.path.join(glob.escape(folder_tujuan), f"{prefix}_*.jpg")))
    if cache is not None and cache.aktif:
        cache.simpan_frame(video, cfg, paths)
    return paths, False


def _src_gambar_html(path: str, folder_laporan: str, pakai_relpath: bool) -> str:
    if pakai_relpath and os.path.exists(path):
        return html.escape(os.path.relpath(path, folder_laporan))
    if os.path.exists(path):
        with open(path, "rb") as f:
            b64 = base64.b64encode(f.read()).decode("ascii")
        return f"data:image/jpeg;base64,{b64}"
    return ""


def _bar_skor_html(skor_komponen: dict[str, float]) -> str:
    label_peta = [
        ("daya_tarik_visual", "Daya Tarik"),
        ("kejelasan_objek", "Kejelasan"),
        ("gerakan_aktivitas", "Gerakan"),
        ("nilai_informasi", "Info"),
        ("kecocokan_produk", "Produk"),
    ]
    baris = []
    for k, lbl in label_peta:
        val = float(skor_komponen.get(k, 0.0) or 0.0)
        if not math.isfinite(val):
            val = 0.0
        pct = max(0, min(100, int(round(val * 100))))
        baris.append(
            f"<div class='bar-row'><span>{lbl}</span>"
            f"<div class='bar-bg'><div class='bar-fill' style='width:{pct}%'></div></div>"
            f"<span class='val'>{val:.2f}</span></div>"
        )
    return "".join(baris)


def buat_contact_sheet_semua_video(
    folder_proyek: str,
    video_sah: list[str],
    paths_per_video: list[list[str]],
    pemahaman: dict[str, Any],
    pakai_relpath: bool = True,
) -> list[str]:
    """Hasilkan contact sheet HTML per video di _laporan/ untuk inspeksi visual Tahap 3."""
    folder_laporan = os.path.join(os.path.abspath(folder_proyek), "_laporan")
    os.makedirs(folder_laporan, exist_ok=True)
    hasil_paths: list[str] = []

    semua_unit = pemahaman.get("unit", [])
    semua_frame = pemahaman.get("frame_per_video", [])

    for vi, (v_path, paths) in enumerate(zip(video_sah, paths_per_video)):
        nama_v = os.path.basename(v_path)
        nama_aman = re.sub(r"[^\w\-.]+", "_", os.path.splitext(nama_v)[0])
        out_html = os.path.join(folder_laporan, f"contact_sheet_{nama_aman}.html")

        unit_v = [u for u in semua_unit if u["video"] == vi]
        frame_v = semua_frame[vi] if vi < len(semua_frame) else []

        dist_bid: dict[str, int] = {}
        for f_info in frame_v:
            jb = f_info["jenis_bidikan"]
            dist_bid[jb] = dist_bid.get(jb, 0) + 1
        dist_teks = ", ".join(f"{k}: {v}" for k, v in sorted(dist_bid.items())) or "-"
        layak_f = sum(1 for f_info in frame_v if f_info["layak"])

        kartu_unit = []
        for u in unit_v:
            ft = min(max(int(u["frame_tengah"]), 0), max(0, len(paths) - 1))
            src = _src_gambar_html(paths[ft], folder_laporan, pakai_relpath) if paths else ""
            if u["layak"]:
                status_cls = "ok"
                status_txt = "LAYAK"
            else:
                alasan = ", ".join(u["alasan_saring"])
                if u["duplikat"]:
                    status_cls = "dup"
                    status_txt = f"DUPLIKAT Unit #{u['mirip_dengan']} (cos={u['kemiripan_maks']:.2f})"
                else:
                    status_cls = "bad"
                    status_txt = f"TERSARING ({alasan})"
            bukti_txt = ", ".join(u["kategori_bukti"]) or "-"
            kartu_unit.append(
                f"<div class='card {status_cls}'>"
                f"<img src='{src}' loading='lazy' alt='unit {u['unit']}'>"
                f"<div class='meta'>"
                f"<div class='title'>Unit #{u['unit']} · {u['a']:.1f}–{u['b']:.1f} dtk ({u['durasi']:.1f}s)</div>"
                f"<div class='badges'><span class='badge bid'>{html.escape(u['jenis_bidikan'])}</span>"
                f"<span class='badge isi'>{html.escape(u['isi_utama'])}</span>"
                f"<span class='badge st-{status_cls}'>{html.escape(status_txt)}</span></div>"
                f"<div class='proof'>Bukti: {html.escape(bukti_txt)}</div>"
                f"{_bar_skor_html(u['skor_komponen'])}"
                f"</div></div>"
            )

        kartu_frame = []
        for k, f_info in enumerate(frame_v):
            src = _src_gambar_html(paths[k], folder_laporan, pakai_relpath) if k < len(paths) else ""
            status_cls = "ok" if f_info["layak"] else "bad"
            status_txt = "LAYAK" if f_info["layak"] else ", ".join(f_info["alasan_saring"])
            bukti_txt = ", ".join(f_info["kategori_bukti"][:3]) or "-"
            kartu_frame.append(
                f"<div class='fcard {status_cls}'>"
                f"<img src='{src}' loading='lazy' alt='frame {k}'>"
                f"<div class='fmeta'>"
                f"<div><b>#{k}</b> · {f_info['waktu']:.1f}s · <span class='badge bid'>{html.escape(f_info['jenis_bidikan'])}</span></div>"
                f"<div class='small'>{html.escape(f_info['isi_utama'])}</div>"
                f"<div class='small'>Bukti: {html.escape(bukti_txt)}</div>"
                f"<div class='small st-{status_cls}'>Status: {html.escape(status_txt)}</div>"
                f"{_bar_skor_html(f_info['skor_komponen'])}"
                f"</div></div>"
            )

        ref_txt = (
            f"Ya ({html.escape(str(pemahaman.get('foto_referensi')))})"
            if pemahaman.get("memakai_foto_referensi")
            else "Tidak ada produk.jpg"
        )
        doc = f"""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Contact Sheet - {html.escape(nama_v)}</title>
<style>
  body {{ font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 20px; background: #111418; color: #eaeef2; }}
  h1, h2 {{ margin-bottom: 8px; }}
  .summary {{ background: #1b2028; padding: 14px 18px; border-radius: 10px; margin-bottom: 20px; line-height: 1.6; }}
  .grid-unit {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; margin-bottom: 28px; }}
  .grid-frame {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }}
  .card, .fcard {{ background: #1b2028; border: 1px solid #2b323d; border-radius: 10px; overflow: hidden; }}
  .card.bad, .fcard.bad {{ border-color: #c94a4a; opacity: 0.78; }}
  .card.dup {{ border-color: #d99b26; opacity: 0.85; }}
  img {{ width: 100%; height: 220px; object-fit: cover; background: #000; display: block; }}
  .fcard img {{ height: 170px; }}
  .meta, .fmeta {{ padding: 10px 12px; font-size: 12.5px; }}
  .title {{ font-weight: 700; margin-bottom: 6px; font-size: 13.5px; }}
  .badges {{ display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 6px; }}
  .badge {{ padding: 2px 6px; border-radius: 4px; font-size: 11px; font-weight: 600; background: #2c3542; }}
  .badge.bid {{ background: #1f538d; }}
  .badge.isi {{ background: #3b4a5e; }}
  .st-ok {{ color: #6ee7b7; }}
  .st-bad {{ color: #fca5a5; }}
  .st-dup {{ color: #fcd34d; }}
  .proof, .small {{ color: #aeb7c2; font-size: 11.5px; margin-bottom: 4px; }}
  .bar-row {{ display: grid; grid-template-columns: 62px 1fr 34px; align-items: center; gap: 6px; font-size: 11px; margin-top: 3px; }}
  .bar-bg {{ height: 6px; background: #2c3542; border-radius: 4px; overflow: hidden; }}
  .bar-fill {{ height: 100%; background: #3b82f6; }}
  .val {{ text-align: right; font-variant-numeric: tabular-nums; }}
</style>
</head>
<body>
  <h1>Contact Sheet: {html.escape(nama_v)}</h1>
  <div class="summary">
    <div><b>Total unit adegan:</b> {len(unit_v)} | <b>Total frame sampel:</b> {len(frame_v)} (Layak: {layak_f}, Tersaring: {len(frame_v) - layak_f})</div>
    <div><b>Distribusi bidikan (frame):</b> {html.escape(dist_teks)}</div>
    <div><b>Foto produk referensi:</b> {ref_txt}</div>
  </div>
  <h2>Unit Adegan ({len(unit_v)})</h2>
  <div class="grid-unit">{''.join(kartu_unit)}</div>
  <h2>Semua Sampel Frame Tiap 0,5 Detik ({len(frame_v)})</h2>
  <div class="grid-frame">{''.join(kartu_frame)}</div>
</body>
</html>
"""
        with open(out_html, "w", encoding="utf-8") as f:
            f.write(doc)
        hasil_paths.append(out_html)
    return hasil_paths


def buat_storyboard_html(
    folder_proyek: str,
    rencana: dict[str, Any],
    paths_per_video: list[list[str]],
    pakai_relpath: bool = True,
) -> str:
    """Hasilkan storyboard HTML statis di _laporan/ untuk menilai pilihan adegan Tahap 4."""
    folder_laporan = os.path.join(os.path.abspath(folder_proyek), "_laporan")
    os.makedirs(folder_laporan, exist_ok=True)
    nama_proyek = rencana.get("proyek") or os.path.basename(os.path.abspath(folder_proyek))
    nama_aman = re.sub(r"[^\w\-.]+", "_", nama_proyek)
    out_html = os.path.join(folder_laporan, f"storyboard_{nama_aman}.html")

    slots = rencana.get("slot", [])
    ring = rencana.get("ringkasan", {})
    peringatan = ring.get("peringatan_pemilihan") or []

    kartu_slot = []
    for s in slots:
        vi = int(s["video_id"])
        paths = paths_per_video[vi] if vi < len(paths_per_video) else []
        ft = s.get("frame_tengah")
        if ft is None:
            ft = int(round((float(s["sumber_mulai"]) + float(s["sumber_durasi"]) / 2.0) / 0.5))
        ft = min(max(int(ft), 0), max(0, len(paths) - 1))
        src = _src_gambar_html(paths[ft], folder_laporan, pakai_relpath) if paths else ""

        peran = s.get("peran_alur") or "-"
        bid = s.get("jenis_bidikan") or "-"
        isi = s.get("isi_utama") or "-"
        teks_asli = s.get("teks_asli") or s.get("teks_terjemahan") or ""
        teks_en = s.get("teks_terjemahan") or ""
        lb_diminta = ", ".join(s.get("label_bukti") or []) or "-"
        lb_klip = ", ".join(s.get("kategori_bukti_klip") or []) or "-"
        skor = s.get("skor") or {}

        kriteria = [
            ("daya_tarik", "Daya Tarik"),
            ("narasi", "Narasi"),
            ("kejelasan", "Kejelasan"),
            ("gerakan", "Gerakan"),
            ("informasi", "Informasi"),
            ("bukti", "Bukti"),
        ]
        bar_html = "".join(
            f"<div class='bar-row'><span>{lbl}</span>"
            f"<div class='bar-bg'><div class='bar-fill' style='width:{max(0, min(100, int(round(float(skor.get(k, 0.0))*100))))}%'></div></div>"
            f"<span class='val'>{float(skor.get(k, 0.0)):.2f}</span></div>"
            for k, lbl in kriteria
        )
        pen_ulang = float(skor.get("penalti_pengulangan", 0.0))
        pen_bid = float(skor.get("penalti_bidikan", 0.0))
        sim_maks = float(skor.get("kemiripan_maks", 0.0))
        tot_skor = float(skor.get("total", 0.0))

        alts_html = []
        for alt in s.get("kandidat_alternatif") or []:
            avi = int(alt["video_id"])
            apaths = paths_per_video[avi] if avi < len(paths_per_video) else []
            aft = min(max(int(alt.get("frame_tengah", 0)), 0), max(0, len(apaths) - 1))
            asrc = _src_gambar_html(apaths[aft], folder_laporan, pakai_relpath) if apaths else ""
            askor = float((alt.get("skor") or {}).get("total", 0.0))
            alts_html.append(
                f"<div class='alt'>"
                f"<img src='{asrc}' loading='lazy' alt='alt'>"
                f"<div class='alt-meta'>"
                f"<div><b>{html.escape(alt['video_file'])}</b> [{alt['sumber_mulai']:.1f}–{alt['sumber_mulai']+alt['sumber_durasi']:.1f}s]</div>"
                f"<div>{html.escape(str(alt.get('jenis_bidikan', '-')))} · skor={askor:.3f}</div>"
                f"</div></div>"
            )
        alt_blok = "".join(alts_html) or "<div class='small'>Tidak ada kandidat alternatif.</div>"

        kartu_slot.append(
            f"<div class='slot-card'>"
            f"<div class='slot-left'>"
            f"<img class='thumb' src='{src}' loading='lazy' alt='slot {s['indeks']+1}'>"
            f"<div class='src-info'>{html.escape(s['video_file'])}<br>[{s['sumber_mulai']:.1f}–{s['sumber_mulai']+s['sumber_durasi']:.1f}s] · slowmo {s['faktor_slowmo']:.2f}x · zoom {s['arah_zoom']}</div>"
            f"</div>"
            f"<div class='slot-mid'>"
            f"<div class='slot-head'>"
            f"<span class='num'>Slot #{s['indeks']+1}</span>"
            f"<span class='time'>{s['mulai']:.2f}–{s['akhir']:.2f}s ({s['durasi']:.2f}s)</span>"
            f"<span class='badge peran'>{html.escape(peran)}</span>"
            f"<span class='badge bid'>{html.escape(bid)}</span>"
            f"<span class='badge isi'>{html.escape(isi)}</span>"
            f"<span class='badge tot'>Skor {tot_skor:.3f}</span>"
            f"</div>"
            f"<div class='narasi'>\"{html.escape(teks_asli)}\"</div>"
            f"<div class='small'>CLIP EN: {html.escape(teks_en)}</div>"
            f"<div class='small'><b>Bukti diminta narasi:</b> {html.escape(lb_diminta)} | <b>Bukti terdeteksi klip:</b> {html.escape(lb_klip)}</div>"
            f"<div class='alasan'><b>Alasan:</b> {html.escape(str(s.get('alasan', '')))}</div>"
            f"<div class='scores-grid'>{bar_html}</div>"
            f"<div class='small'>Penalti ulang: {pen_ulang:.3f} | Penalti bidikan: {pen_bid:.3f} | Kemiripan maks: {sim_maks:.2f} | Level: {s['level']}</div>"
            f"</div>"
            f"<div class='slot-right'><div class='alt-title'>3 Alternatif</div>{alt_blok}</div>"
            f"</div>"
        )

    peringatan_html = (
        "<div class='warn'><b>Peringatan:</b><ul>"
        + "".join(f"<li>{html.escape(p)}</li>" for p in peringatan)
        + "</ul></div>"
        if peringatan
        else ""
    )

    dist_bid_pilih: dict[str, int] = {}
    for s in slots:
        jb = s.get("jenis_bidikan") or "-"
        dist_bid_pilih[jb] = dist_bid_pilih.get(jb, 0) + 1

    doc = f"""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Storyboard Uji - {html.escape(nama_proyek)}</title>
<style>
  body {{ font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 20px; background: #101318; color: #e8edf2; }}
  h1 {{ margin-bottom: 8px; }}
  .summary {{ background: #1b2028; padding: 14px 18px; border-radius: 10px; margin-bottom: 16px; line-height: 1.6; }}
  .warn {{ background: #3b2614; border: 1px solid #d97706; padding: 12px 16px; border-radius: 10px; margin-bottom: 16px; color: #fde68a; }}
  .slot-card {{ display: grid; grid-template-columns: 180px 1fr 270px; gap: 16px; background: #1b2028; border: 1px solid #2b323d; border-radius: 12px; padding: 14px; margin-bottom: 14px; }}
  .thumb {{ width: 180px; height: 260px; object-fit: cover; border-radius: 8px; background: #000; display: block; }}
  .src-info {{ margin-top: 6px; font-size: 11.5px; color: #aeb7c2; line-height: 1.4; }}
  .slot-head {{ display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 8px; }}
  .num {{ font-weight: 800; font-size: 15px; }}
  .time {{ color: #93c5fd; font-size: 13px; }}
  .badge {{ padding: 2px 8px; border-radius: 5px; font-size: 11.5px; font-weight: 700; background: #2c3542; }}
  .badge.peran {{ background: #6d28d9; }}
  .badge.bid {{ background: #1d4ed8; }}
  .badge.isi {{ background: #374151; }}
  .badge.tot {{ background: #047857; }}
  .narasi {{ font-size: 15px; font-weight: 600; margin-bottom: 6px; color: #ffffff; }}
  .alasan {{ background: #13171d; padding: 8px 10px; border-radius: 6px; font-size: 12.5px; margin: 8px 0; color: #cbd5e1; }}
  .small {{ color: #9ca3af; font-size: 12px; margin-bottom: 4px; }}
  .scores-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; margin: 8px 0; }}
  .bar-row {{ display: grid; grid-template-columns: 68px 1fr 34px; align-items: center; gap: 6px; font-size: 11.5px; }}
  .bar-bg {{ height: 6px; background: #2c3542; border-radius: 4px; overflow: hidden; }}
  .bar-fill {{ height: 100%; background: #3b82f6; }}
  .val {{ text-align: right; font-variant-numeric: tabular-nums; }}
  .alt-title {{ font-weight: 700; font-size: 12.5px; margin-bottom: 8px; color: #cbd5e1; }}
  .alt {{ display: flex; gap: 8px; background: #13171d; border-radius: 8px; padding: 6px; margin-bottom: 8px; align-items: center; }}
  .alt img {{ width: 46px; height: 66px; object-fit: cover; border-radius: 4px; background: #000; }}
  .alt-meta {{ font-size: 11px; color: #cbd5e1; line-height: 1.4; }}
  @media (max-width: 960px) {{ .slot-card {{ grid-template-columns: 1fr; }} .thumb {{ width: 100%; height: 240px; }} }}
</style>
</head>
<body>
  <h1>Storyboard Uji: {html.escape(nama_proyek)}</h1>
  <div class="summary">
    <div><b>Algoritma:</b> {html.escape(str(rencana.get('algoritma', '-')))} | <b>Total slot:</b> {len(slots)} | <b>Durasi:</b> {rencana.get('durasi_audio', 0):.2f} dtk | <b>Adegan dipakai ulang:</b> {ring.get('potongan_adegan_dipakai_ulang', 0)}</div>
    <div><b>Distribusi bidikan terpilih:</b> {html.escape(str(dist_bid_pilih))}</div>
  </div>
  {peringatan_html}
  {''.join(kartu_slot)}
</body>
</html>
"""
    with open(out_html, "w", encoding="utf-8") as f:
        f.write(doc)
    return out_html


