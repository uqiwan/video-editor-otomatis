"""Operasi penyuntingan EDL (rencana.json), aturan sinkron narasi, penelusuran kandidat, preview cepat & ekspor."""

import copy
import glob
import hashlib
import json
import os
import re
import time
from typing import Any

from .audio import ukur_loudness_ebur128
from .exceptions import RencanaError
from .konfigurasi import FOLDER_UTAMA, Konfigurasi
from .overlay import hitung_rencana_overlay
from .proyek import InfoProyek, jalankan_perintah, simpan_rencana
from .render import rakit_dari_rencana

_URUTAN_PERAN_BAKU = {
    "Hook": 0,
    "Masalah": 1,
    "Solusi": 2,
    "Bukti": 3,
    "Keinginan": 4,
    "CTA": 5,
}


def _rehitung_timeline_slot(rencana: dict[str, Any], cfg: Konfigurasi) -> None:
    """Pastikan indeks, mulai, akhir, dan total durasi slot persis sinkron dengan durasi_audio."""
    slots = rencana["slot"]
    if not slots:
        raise RencanaError("rencana.json harus memiliki minimal 1 slot.")

    dur_audio = float(rencana["durasi_audio"])
    t = 0.0
    for i, s in enumerate(slots):
        s["indeks"] = i
        if i == len(slots) - 1:
            dur = max(0.25, dur_audio - t)
            mulai_baru = round(t, 6)
            akhir_baru = round(dur_audio, 6)
        else:
            dur = max(0.25, float(s["durasi"]))
            mulai_baru = round(t, 6)
            akhir_baru = round(t + dur, 6)

        mulai_lama = float(s.get("mulai", mulai_baru))
        geser = mulai_baru - mulai_lama
        if abs(geser) > 1e-4 and isinstance(s.get("kata"), list):
            for kw in s["kata"]:
                if isinstance(kw, dict) and "mulai" in kw and "akhir" in kw:
                    kw["mulai"] = round(max(0.0, float(kw["mulai"]) + geser), 4)
                    kw["akhir"] = round(max(float(kw["mulai"]) + 0.04, float(kw["akhir"]) + geser), 4)

        s["mulai"] = mulai_baru
        s["akhir"] = akhir_baru
        s["durasi"] = round(akhir_baru - mulai_baru, 6)

        src_dur = max(0.1, float(s.get("sumber_durasi") or s["durasi"]))
        s["faktor_slowmo"] = round(
            min(cfg.slowmo_maks, max(1.0, s["durasi"] / src_dur)),
            6,
        )
        t = akhir_baru

    ring = rencana.setdefault("ringkasan", {})
    ring["jumlah_slot"] = len(slots)
    ring["durasi_total"] = round(sum(float(x["durasi"]) for x in slots), 6)

    # Sinkronkan overlay (hook_akhir sampai Solusi, cta_mulai, outro_detik, durasi_video_total)
    info = _info_proyek_dari_rencana(rencana)
    ov_lama = dict(rencana.get("overlay") or {})
    cfg_lokal = copy.deepcopy(cfg)
    if "hook_aktif" in ov_lama:
        cfg_lokal.hook_text_aktif = bool(ov_lama["hook_aktif"])
    if "cta_aktif" in ov_lama:
        cfg_lokal.cta_aktif = bool(ov_lama["cta_aktif"])
    if "subtitle_aktif" in ov_lama:
        cfg_lokal.subtitle_aktif = bool(ov_lama["subtitle_aktif"])
    if ov_lama.get("hook_warna_tekanan"):
        cfg_lokal.hook_warna_tekanan = str(ov_lama["hook_warna_tekanan"])

    ov_baru = hitung_rencana_overlay(info, slots, dur_audio, cfg_lokal)
    if ov_lama.get("bgm_file"):
        ov_baru["bgm_file"] = ov_lama["bgm_file"]
    if ov_lama.get("cta_jenis") in ("keranjang", "follow") and ov_lama.get("cta_sumber") == "manual":
        ov_baru["cta_jenis"] = ov_lama["cta_jenis"]
        if ov_baru["cta_jenis"] == "follow":
            ov_baru["cta_posisi_kiri"] = False
    rencana["overlay"] = ov_baru

    for i, s in enumerate(slots):
        ov_slot = s.setdefault("overlay", {"hook_text": None, "cta_text": None, "subtitle": None})
        ov_slot["hook_text"] = (
            ov_baru["hook_text"]
            if (ov_baru.get("hook_aktif") and float(s["mulai"]) < float(ov_baru.get("hook_akhir", 0.0)))
            else None
        )
        ov_slot["cta_text"] = (
            ov_baru["cta_text"]
            if (ov_baru.get("cta_aktif") and (i == len(slots) - 1 or s.get("peran_alur") == "CTA"))
            else None
        )
        ov_slot["subtitle"] = s.get("teks_asli") if ov_baru.get("subtitle_aktif") else None


def _info_proyek_dari_rencana(rencana: dict[str, Any]) -> InfoProyek:
    prod = rencana.get("produk") or {}
    return InfoProyek(
        folder=os.path.dirname(os.path.abspath(rencana.get("audio") or ".")),
        nama=str(rencana.get("proyek") or "proyek"),
        nama_produk=prod.get("nama_produk"),
        kategori_produk=prod.get("kategori_produk"),
        daftar_bukti=list(prod.get("daftar_bukti") or []),
        hook_text=prod.get("hook_text"),
        cta_text=prod.get("cta_text"),
        pengaturan=dict(rencana.get("pengaturan") or {}),
    )


def _cfg_dari_rencana(rencana: dict[str, Any], override: Konfigurasi | None = None) -> Konfigurasi:
    if override is not None:
        return copy.deepcopy(override)
    cfg = Konfigurasi()
    if isinstance(rencana.get("pengaturan"), dict):
        cfg.terapkan_override(rencana["pengaturan"])
    return cfg


def validasi_sinkron_dan_alur(rencana: dict[str, Any]) -> dict[str, Any]:
    """Periksa sinkronisasi audio-video serta kesesuaian urutan peran alur."""
    slots = rencana.get("slot") or []
    dur_audio = float(rencana.get("durasi_audio") or 0.0)
    total_slot = sum(float(s.get("durasi") or 0.0) for s in slots)
    selisih = abs(total_slot - dur_audio)

    kontinu = True
    t_eks = 0.0
    for s in slots:
        if abs(float(s.get("mulai", 0.0)) - t_eks) > 0.02:
            kontinu = False
            break
        t_eks = float(s.get("akhir", 0.0))

    ov = rencana.get("overlay") or {}
    outro = float(ov.get("outro_detik") or 0.0)
    dur_total_ov = float(ov.get("durasi_video_total") or (dur_audio + outro))
    sinkron_outro = abs(dur_total_ov - (dur_audio + outro)) <= 0.03
    sinkron = bool(slots) and selisih <= 0.03 and kontinu and sinkron_outro

    peringatan: list[str] = []
    if not sinkron:
        peringatan.append(
            f"Durasi slot ({total_slot:.2f}s) belum sinkron dengan audio ({dur_audio:.2f}s)."
        )

    if slots:
        if slots[0].get("peran_alur") not in (None, "Hook"):
            peringatan.append(
                f"Urutan alur: slot pertama sebaiknya 'Hook', saat ini '{slots[0].get('peran_alur')}'."
            )
        if len(slots) > 1 and slots[-1].get("peran_alur") not in (None, "CTA", "Keinginan"):
            peringatan.append(
                f"Urutan alur: slot terakhir sebaiknya 'CTA', saat ini '{slots[-1].get('peran_alur')}'."
            )

        urutan_maks = -1
        for i, s in enumerate(slots):
            peran = str(s.get("peran_alur") or "")
            rank = _URUTAN_PERAN_BAKU.get(peran)
            if rank is None:
                continue
            if rank < urutan_maks:
                peringatan.append(
                    f"Urutan alur kurang tepat di slot {i + 1} ('{peran}' muncul setelah bagian berikutnya)."
                )
            urutan_maks = max(urutan_maks, rank)

    return {
        "sinkron": sinkron,
        "selisih_detik": round(selisih, 4),
        "durasi_slot_total": round(total_slot, 4),
        "durasi_audio": round(dur_audio, 4),
        "outro_detik": round(outro, 4),
        "durasi_video_total": round(dur_total_ov, 4),
        "peringatan_alur": peringatan,
    }


def ganti_klip_slot(
    rencana: dict[str, Any],
    slot_idx: int,
    video_id: int,
    sumber_mulai: float,
    sumber_durasi: float | None = None,
    arah_zoom: str | None = None,
    kekuatan_zoom: float | None = None,
    alasan: str | None = None,
    cfg: Konfigurasi | None = None,
) -> dict[str, Any]:
    """Ganti sumber visual slot tertentu dengan klip kandidat tanpa mengganggu sinkronisasi narasi."""
    slots = rencana["slot"]
    if not (0 <= slot_idx < len(slots)):
        raise RencanaError(f"Indeks slot tidak valid: {slot_idx}")

    cfg_aktif = _cfg_dari_rencana(rencana, cfg)
    sumber_list = rencana.get("video_sumber") or []
    sumber = next((v for v in sumber_list if int(v["id"]) == int(video_id)), None)
    if sumber is None:
        raise RencanaError(f"video_id tidak ditemukan di rencana.json: {video_id}")

    s = slots[slot_idx]
    dur_slot = float(s["durasi"])
    dur_vid = float(sumber.get("durasi") or dur_slot)
    mulai_bersih = max(0.0, min(float(sumber_mulai), max(0.0, dur_vid - 0.3)))
    if sumber_durasi is None:
        sumber_dur = min(dur_slot, max(0.3, dur_vid - mulai_bersih))
    else:
        sumber_dur = max(0.3, min(float(sumber_durasi), max(0.3, dur_vid - mulai_bersih)))

    s["video_id"] = int(sumber["id"])
    s["video_file"] = sumber["file"]
    s["video_path"] = sumber["path"]
    s["sumber_mulai"] = round(mulai_bersih, 6)
    s["sumber_durasi"] = round(sumber_dur, 6)
    s["faktor_slowmo"] = round(
        min(cfg_aktif.slowmo_maks, max(1.0, dur_slot / max(0.1, sumber_dur))),
        6,
    )
    if arah_zoom in ("in", "out"):
        s["arah_zoom"] = arah_zoom
    if kekuatan_zoom is not None:
        s["kekuatan_zoom"] = round(max(0.0, min(0.40, float(kekuatan_zoom))), 4)
    s["frame_tengah"] = int(round((mulai_bersih + sumber_dur * 0.5) / max(0.1, cfg_aktif.step_sampel)))
    s["alasan"] = alasan or f"Dipilih manual ({s['video_file']} [{mulai_bersih:.1f}s])"

    _rehitung_timeline_slot(rencana, cfg_aktif)
    return rencana


def ubah_mulai_dan_durasi_slot(
    rencana: dict[str, Any],
    slot_idx: int,
    sumber_mulai: float | None = None,
    durasi_slot: float | None = None,
    arah_zoom: str | None = None,
    cfg: Konfigurasi | None = None,
) -> dict[str, Any]:
    """Atur titik mulai sumber dan/atau durasi slot (perubahan durasi diserap slot tetangga)."""
    slots = rencana["slot"]
    if not (0 <= slot_idx < len(slots)):
        raise RencanaError(f"Indeks slot tidak valid: {slot_idx}")

    cfg_aktif = _cfg_dari_rencana(rencana, cfg)
    s = slots[slot_idx]
    sumber_list = rencana.get("video_sumber") or []
    sumber = next((v for v in sumber_list if int(v["id"]) == int(s["video_id"])), None)
    dur_vid = float(sumber["durasi"]) if sumber else 999.0

    if sumber_mulai is not None:
        m = max(0.0, min(float(sumber_mulai), max(0.0, dur_vid - 0.3)))
        s["sumber_mulai"] = round(m, 6)
        s["frame_tengah"] = int(round((m + float(s["durasi"]) * 0.5) / max(0.1, cfg_aktif.step_sampel)))

    if arah_zoom in ("in", "out"):
        s["arah_zoom"] = arah_zoom

    if durasi_slot is not None and len(slots) > 1:
        tetangga_idx = slot_idx + 1 if slot_idx + 1 < len(slots) else slot_idx - 1
        tetangga = slots[tetangga_idx]
        gabung = float(s["durasi"]) + float(tetangga["durasi"])
        dur_min = 0.6
        dur_baru = max(dur_min, min(float(durasi_slot), gabung - dur_min))
        s["durasi"] = round(dur_baru, 6)
        tetangga["durasi"] = round(gabung - dur_baru, 6)
        s["sumber_durasi"] = round(min(dur_baru, max(0.3, dur_vid - float(s["sumber_mulai"]))), 6)

    _rehitung_timeline_slot(rencana, cfg_aktif)
    return rencana


def hapus_slot(
    rencana: dict[str, Any],
    slot_idx: int,
    cfg: Konfigurasi | None = None,
) -> dict[str, Any]:
    """Hapus slot dengan menyerap durasi dan narasinya ke slot tetangga agar audio-video tetap sinkron."""
    slots = rencana["slot"]
    if len(slots) <= 1:
        raise RencanaError("Tidak dapat menghapus slot terakhir.")
    if not (0 <= slot_idx < len(slots)):
        raise RencanaError(f"Indeks slot tidak valid: {slot_idx}")

    cfg_aktif = _cfg_dari_rencana(rencana, cfg)
    dibuang = slots.pop(slot_idx)
    target_idx = slot_idx - 1 if slot_idx > 0 else 0
    tujuan = slots[target_idx]

    tujuan["durasi"] = round(float(tujuan["durasi"]) + float(dibuang["durasi"]), 6)
    teks_a = (tujuan.get("teks_asli") or "").strip()
    teks_b = (dibuang.get("teks_asli") or "").strip()
    if slot_idx > 0:
        tujuan["teks_asli"] = f"{teks_a} {teks_b}".strip()
        tujuan["kata"] = list(tujuan.get("kata") or []) + list(dibuang.get("kata") or [])
    else:
        tujuan["teks_asli"] = f"{teks_b} {teks_a}".strip()
        tujuan["kata"] = list(dibuang.get("kata") or []) + list(tujuan.get("kata") or [])

    bukti_gabung = list(tujuan.get("label_bukti") or [])
    for b in dibuang.get("label_bukti") or []:
        if b not in bukti_gabung:
            bukti_gabung.append(b)
    tujuan["label_bukti"] = bukti_gabung

    _rehitung_timeline_slot(rencana, cfg_aktif)
    return rencana


def pindah_slot(
    rencana: dict[str, Any],
    dari_idx: int,
    ke_idx: int,
    cfg: Konfigurasi | None = None,
) -> dict[str, Any]:
    """Geser posisi slot ke indeks baru sambil menjaga sinkronisasi total durasi dan arah zoom."""
    slots = rencana["slot"]
    n = len(slots)
    if not (0 <= dari_idx < n and 0 <= ke_idx < n):
        raise RencanaError(f"Indeks pindah tidak valid: {dari_idx} -> {ke_idx}")
    if dari_idx == ke_idx:
        return rencana

    cfg_aktif = _cfg_dari_rencana(rencana, cfg)
    item = slots.pop(dari_idx)
    slots.insert(ke_idx, item)
    _rehitung_timeline_slot(rencana, cfg_aktif)
    return rencana


def kunci_slot(
    rencana: dict[str, Any],
    slot_idx: int,
    terkunci: bool,
) -> dict[str, Any]:
    """Kunci atau buka kunci slot agar pilihan visualnya tidak berubah saat analisis dijalankan ulang."""
    slots = rencana["slot"]
    if not (0 <= slot_idx < len(slots)):
        raise RencanaError(f"Indeks slot tidak valid: {slot_idx}")
    slots[slot_idx]["terkunci"] = bool(terkunci)
    return rencana


def perbarui_overlay_rencana(
    rencana: dict[str, Any],
    hook_text: str | None = None,
    cta_text: str | None = None,
    cta_jenis: str | None = None,
    hook_aktif: bool | None = None,
    cta_aktif: bool | None = None,
    subtitle_aktif: bool | None = None,
    hook_warna_tekanan: str | None = None,
    mode_bingkai: str | None = None,
    cfg: Konfigurasi | None = None,
) -> dict[str, Any]:
    """Perbarui teks hook, CTA, status subtitle, atau mode bingkai langsung di rencana.json."""
    cfg_aktif = _cfg_dari_rencana(rencana, cfg)
    prod = rencana.setdefault("produk", {})
    ov = rencana.setdefault("overlay", {})
    peng = rencana.setdefault("pengaturan", {})

    if hook_text is not None:
        bersih_h = hook_text.strip()
        prod["hook_text"] = bersih_h if bersih_h else None
    if cta_text is not None:
        bersih_c = cta_text.strip()
        prod["cta_text"] = bersih_c if bersih_c else None
    if hook_aktif is not None:
        ov["hook_aktif"] = bool(hook_aktif)
        peng["hook_text_aktif"] = bool(hook_aktif)
    if cta_aktif is not None:
        ov["cta_aktif"] = bool(cta_aktif)
        peng["cta_aktif"] = bool(cta_aktif)
    if subtitle_aktif is not None:
        ov["subtitle_aktif"] = bool(subtitle_aktif)
        peng["subtitle_aktif"] = bool(subtitle_aktif)
    if hook_warna_tekanan in ("kuning", "merah"):
        ov["hook_warna_tekanan"] = hook_warna_tekanan
        peng["hook_warna_tekanan"] = hook_warna_tekanan
    if cta_jenis in ("keranjang", "follow"):
        ov["cta_jenis"] = cta_jenis
        ov["cta_sumber"] = "manual"
        ov["cta_posisi_kiri"] = (cta_jenis == "keranjang")
    if mode_bingkai in ("crop", "blur", "crop_produk"):
        peng["mode_bingkai"] = mode_bingkai
        cfg_aktif.mode_bingkai = mode_bingkai

    _rehitung_timeline_slot(rencana, cfg_aktif)
    return rencana


def ambil_thumbnail_slot(
    video_path: str,
    waktu_detik: float,
    folder_proyek: str,
) -> str:
    """Ambil atau ekstrak frame thumbnail JPEG untuk video di titik waktu tertentu."""
    abs_v = os.path.abspath(video_path)
    if not os.path.exists(abs_v):
        raise RencanaError(f"Video tidak ditemukan untuk thumbnail: {abs_v}")

    kunci = hashlib.sha256(f"{abs_v}:{waktu_detik:.2f}".encode("utf-8")).hexdigest()[:20]
    folder_thumb = os.path.join(folder_proyek, "_cache", "web_thumbs")
    os.makedirs(folder_thumb, exist_ok=True)
    out_jpg = os.path.join(folder_thumb, f"{kunci}.jpg")
    if os.path.exists(out_jpg) and os.path.getsize(out_jpg) > 500:
        return out_jpg

    jalankan_perintah([
        "ffmpeg", "-y", "-ss", f"{max(0.0, float(waktu_detik)):.3f}", "-i", abs_v,
        "-frames:v", "1", "-vf", "scale=270:-2", "-q:v", "4", out_jpg,
    ])
    return out_jpg


def daftar_kandidat_slot(
    rencana: dict[str, Any],
    folder_proyek: str,
    slot_idx: int,
) -> dict[str, Any]:
    """Kembalikan 3 alternatif terbaik slot plus daftar seluruh kandidat yang dapat ditelusuri."""
    slots = rencana["slot"]
    if not (0 <= slot_idx < len(slots)):
        raise RencanaError(f"Indeks slot tidak valid: {slot_idx}")

    s = slots[slot_idx]
    dur_slot = float(s["durasi"])
    alternatif = list(s.get("kandidat_alternatif") or [])

    semua: list[dict[str, Any]] = []
    terlihat: set[tuple[int, int]] = set()

    def _tambah_kandidat(item: dict[str, Any], label_asal: str) -> None:
        vid = int(item["video_id"])
        mulai = float(item["sumber_mulai"])
        bucket = (vid, int(round(mulai / 0.75)))
        if bucket in terlihat:
            return
        terlihat.add(bucket)
        entri = dict(item)
        entri["asal"] = label_asal
        semua.append(entri)

    # 1. Alternatif bawaan slot ini dan slot lain (yang paling informatif)
    for alt in alternatif:
        _tambah_kandidat(alt, "alternatif_slot")

    # 2. Coba baca unit pemahaman footage dari _cache/pemahaman bila ada
    sumber_list = rencana.get("video_sumber") or []
    peta_vid_path = {os.path.basename(v["path"]): v for v in sumber_list}
    for pem_file in sorted(glob.glob(os.path.join(glob.escape(folder_proyek), "_cache", "pemahaman", "*.json"))):
        try:
            with open(pem_file, encoding="utf-8") as f:
                data_pem = json.load(f)
            unit_list = (data_pem.get("pemahaman") or {}).get("unit") or []
            for u in unit_list:
                vi = int(u.get("video", 0))
                if not (0 <= vi < len(sumber_list)):
                    continue
                v_info = sumber_list[vi]
                a = float(u.get("a", 0.0))
                b = float(u.get("b", a + 2.0))
                _tambah_kandidat({
                    "video_id": int(v_info["id"]),
                    "video_file": v_info["file"],
                    "video_path": v_info["path"],
                    "sumber_mulai": round(a, 4),
                    "sumber_durasi": round(min(dur_slot, max(0.5, b - a)), 4),
                    "jenis_bidikan": u.get("jenis_bidikan", "-"),
                    "isi_utama": u.get("isi_utama", "-"),
                    "kategori_bukti": list(u.get("kategori_bukti") or []),
                    "alasan": f"Unit {u.get('unit_id', '?')} ({u.get('isi_utama', '-')}, layak={u.get('layak', True)})",
                }, "pemahaman_unit")
        except (OSError, ValueError, TypeError):
            continue

    # 3. Pastikan seluruh garis waktu tiap video sumber dapat ditelusuri tiap ~2.5 detik
    for v_info in sumber_list:
        dur_v = float(v_info.get("durasi") or 0.0)
        langkah = max(1.5, min(3.0, dur_slot))
        t_cur = 0.0
        while t_cur < max(0.5, dur_v - 0.5):
            _tambah_kandidat({
                "video_id": int(v_info["id"]),
                "video_file": v_info["file"],
                "video_path": v_info["path"],
                "sumber_mulai": round(t_cur, 4),
                "sumber_durasi": round(min(dur_slot, max(0.5, dur_v - t_cur)), 4),
                "jenis_bidikan": "-",
                "isi_utama": "segmen_video",
                "kategori_bukti": [],
                "alasan": f"{v_info['file']} @ {t_cur:.1f}s",
            }, "garis_waktu")
            t_cur += langkah

    return {
        "slot_indeks": slot_idx,
        "alternatif": alternatif,
        "semua_kandidat": semua,
        "peta_video": list(peta_vid_path.values()),
    }


def _ekstrak_info_cache_log(log_baris: list[str]) -> str:
    for p in reversed(log_baris):
        if "cache_potongan=" in p:
            return p.strip()
    return ""


def ekspor_preview_cepat(
    rencana: dict[str, Any],
    folder_proyek: str,
    cfg: Konfigurasi | None = None,
) -> dict[str, Any]:
    """
    Render preview cepat beresolusi rendah (360x640, cache potongan aktif agar hanya slot berubah
    yang dirender ulang) dan kembalikan path hasil serta statistik render.
    """
    t0 = time.time()
    cfg_prev = _cfg_dari_rencana(rencana, cfg)
    cfg_prev.lebar = 360
    cfg_prev.tinggi = 640
    cfg_prev.fps = 24
    cfg_prev.zoom_halus = False
    cfg_prev.cache_potongan = True
    cfg_prev.gunakan_cache = True

    folder_lap = os.path.join(folder_proyek, "_laporan")
    os.makedirs(folder_lap, exist_ok=True)
    out_prev = os.path.join(folder_lap, "preview_cepat.mp4")

    log_baris: list[str] = []
    # Pastikan overlay hook/cta skalanya menyesuaikan 360x640 saat preview
    rencana_prev = copy.deepcopy(rencana)
    _rehitung_timeline_slot(rencana_prev, cfg_prev)
    if rencana_prev.get("overlay"):
        # Sesuaikan CTA posisi Y untuk kanvas 640px
        cfg_prev.cta_ikon_y_bawah = int(round(640 * 0.77))

    hasil = rakit_dari_rencana(
        rencana_prev,
        folder_proyek,
        cfg_prev,
        output=out_prev,
        folder_utama=FOLDER_UTAMA,
        progress=log_baris.append,
    )
    info_cache = _ekstrak_info_cache_log(log_baris)
    m_hit = re.search(r"cache_potongan=(\d+)/(\d+)", info_cache)
    return {
        "output_path": hasil,
        "waktu_detik": round(time.time() - t0, 2),
        "cache_hit": int(m_hit.group(1)) if m_hit else 0,
        "total_potongan": int(m_hit.group(2)) if m_hit else len(rencana["slot"]),
        "resolusi": "360x640",
        "log_kualitas": info_cache,
    }


def ekspor_final(
    rencana: dict[str, Any],
    folder_proyek: str,
    rencana_path: str | None = None,
    cfg: Konfigurasi | None = None,
    output: str | None = None,
) -> dict[str, Any]:
    """Simpan rencana.json terbaru lalu render hasil akhir 1080x1920 penuh dengan cache potongan."""
    t0 = time.time()
    cfg_final = _cfg_dari_rencana(rencana, cfg)
    _rehitung_timeline_slot(rencana, cfg_final)
    if rencana_path:
        simpan_rencana(rencana, rencana_path)

    log_baris: list[str] = []
    hasil = rakit_dari_rencana(
        rencana,
        folder_proyek,
        cfg_final,
        output=output,
        folder_utama=FOLDER_UTAMA,
        progress=log_baris.append,
    )
    loud = ukur_loudness_ebur128(hasil) if rencana.get("algoritma") != "lama" else None
    info_cache = _ekstrak_info_cache_log(log_baris)
    m_hit = re.search(r"cache_potongan=(\d+)/(\d+)", info_cache)
    return {
        "output_path": hasil,
        "waktu_detik": round(time.time() - t0, 2),
        "cache_hit": int(m_hit.group(1)) if m_hit else 0,
        "total_potongan": int(m_hit.group(2)) if m_hit else len(rencana["slot"]),
        "loudness": loud,
        "resolusi": f"{cfg_final.lebar}x{cfg_final.tinggi}",
        "log_kualitas": info_cache,
    }
