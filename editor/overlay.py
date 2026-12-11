"""Pembuatan Hook text (gaya ketik), CTA ikon modern minimalis, waktu outro, dan filter video."""

import json
import math
import os
import re
import urllib.error
import urllib.request
from typing import Any

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from .konfigurasi import Konfigurasi

_KATA_TUGAS_HOOK = {
    "YANG", "BUAT", "UNTUK", "DARI", "DAN", "TAPI", "KALAU", "KALO", "ATAU",
    "DI", "KE", "INI", "ITU", "YANG", "NGGAK", "NGGA", "GA", "GAK", "TIDAK",
    "SIH", "YA", "DONG", "DEH", "NIH", "TUH", "BIAR", "AGAR", "SAAT", "PAS",
    "LAGI", "MAU", "BISA", "SUDAH", "UDAH", "MASIH", "KARENA", "SOALNYA",
}

_KATA_PRIORITAS_PENEKANAN = {
    "SESAK", "SEMPIT", "ROBIK", "ROBEK", "JUMBO", "KUSUT", "PANAS", "LECEK",
    "MAHAL", "GAGAL", "SALAH", "AWET", "KUAT", "NYAMAN", "SOLUSI", "HEMAT",
    "DISKON", "PROMO", "MURAH", "WAJIB", "JANGAN", "ANTI", "SUPER", "TERBAIK",
    "MELAR", "TEBAL", "ADEM", "RAPUH", "LONGGAR", "MEWAH", "ORIGINAL",
}


def cari_font_tebal(font_kustom: str = "") -> str | None:
    """Cari berkas font sans-serif ExtraBold/Black yang tersedia di sistem."""
    kandidat = []
    if font_kustom:
        kandidat.append(os.path.expanduser(font_kustom))
    kandidat.extend([
        "/System/Library/Fonts/Supplemental/Arial Black.ttf",
        "/Library/Fonts/Swis721 Blk BT Black.ttf",
        "/System/Library/Fonts/Supplemental/Impact.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/usr/share/fonts/truetype/montserrat/Montserrat-ExtraBold.ttf",
        "/usr/share/fonts/truetype/anton/Anton-Regular.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ])
    for k in kandidat:
        if k and os.path.exists(k):
            return k
    return None


def _rapikan_kalimat_maks_kata(teks: str, maks_kata: int) -> str:
    kata = [k for k in re.split(r"\s+", teks.strip()) if k]
    if not kata:
        return ""
    if len(kata) > maks_kata:
        kata = kata[:maks_kata]
    hasil = " ".join(kata).strip(" ,;:-")
    return hasil.upper()


def _pilih_kata_penekanan(teks_kapital: str, info_proyek: Any = None) -> list[str]:
    """Pilih 1-2 kata penting (uppercase tanpa tanda baca) untuk diberi warna penekanan."""
    kata_produk = set()
    nama_produk = getattr(info_proyek, "nama_produk", None) or ""
    for kp in re.findall(r"[A-Z0-9]+", str(nama_produk).upper()):
        if len(kp) >= 3 and kp not in _KATA_TUGAS_HOOK:
            kata_produk.add(kp)

    kandidat: list[tuple[int, int, str]] = []
    tokens = [t for t in teks_kapital.split() if t]
    for idx, tok in enumerate(tokens):
        bersih = re.sub(r"^[^A-Z0-9]+|[^A-Z0-9]+$", "", tok.upper())
        if not bersih or bersih in _KATA_TUGAS_HOOK:
            continue
        skor = 0
        if bersih in _KATA_PRIORITAS_PENEKANAN:
            skor += 10
        if bersih in kata_produk:
            skor += 8
        if tok.endswith(("?", "!")):
            skor += 5
        if idx >= len(tokens) - 2:
            skor += 2
        if len(bersih) >= 5:
            skor += 2
        kandidat.append((skor, len(bersih), bersih))

    if not kandidat:
        return []
    kandidat.sort(key=lambda x: (-x[0], -x[1]))
    hasil: list[str] = []
    for _, _, kata in kandidat:
        if kata not in hasil:
            hasil.append(kata)
        if len(hasil) >= 2:
            break
    return hasil


def _buat_hook_text_llm(
    slots: list[dict[str, Any]], info_proyek: Any, cfg: Konfigurasi
) -> str | None:
    api_key = os.environ.get(cfg.llm_api_key_env, "").strip()
    if not (cfg.gunakan_llm and api_key):
        return None
    ringkas_narasi = " ".join((s.get("teks_asli") or "") for s in slots[:4]).strip()
    produk = getattr(info_proyek, "nama_produk", None) or "produk ini"
    prompt = (
        f"Buat 1 hook text singkat (maksimal {cfg.hook_text_kata_maks} kata) dalam bahasa Indonesia "
        f"yang menggugah masalah pembeli untuk '{produk}' berdasarkan pembuka narasi: \"{ringkas_narasi}\". "
        "Balas hanya teks hook tanpa tanda kutip."
    )
    payload = json.dumps({
        "model": cfg.llm_model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.4,
    }).encode("utf-8")
    req = urllib.request.Request(
        "https://api.openai.com/v1/chat/completions",
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        teks = body["choices"][0]["message"]["content"].strip().strip("\"'")
        if teks:
            return _rapikan_kalimat_maks_kata(teks, cfg.hook_text_kata_maks)
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError, OSError):
        return None
    return None


def buat_hook_text(
    info_proyek: Any, slots: list[dict[str, Any]], cfg: Konfigurasi
) -> tuple[str, str]:
    """
    Hasilkan (hook_text_kapital, sumber) berurutan:
    1. Manual di proyek.json
    2. LLM opsional (hanya jika API key dikonfigurasi)
    3. Otomatis dari narasi bagian Masalah (atau Hook)
    """
    manual = getattr(info_proyek, "hook_text", None)
    if isinstance(manual, str) and manual.strip():
        return _rapikan_kalimat_maks_kata(manual, cfg.hook_text_kata_maks), "manual"

    if cfg.gunakan_llm:
        dari_llm = _buat_hook_text_llm(slots, info_proyek, cfg)
        if dari_llm:
            return dari_llm, "llm"

    masalah_teks = [
        (s.get("teks_asli") or "").strip()
        for s in slots
        if s.get("peran_alur") == "Masalah" and (s.get("teks_asli") or "").strip()
    ]
    if masalah_teks:
        gabung = " ".join(masalah_teks)
        gabung = re.sub(r"^(cari|masih|sering|tapi|kalau)\s+", "", gabung, flags=re.I)
        teks_auto = _rapikan_kalimat_maks_kata(gabung, cfg.hook_text_kata_maks)
        if teks_auto:
            if not teks_auto.endswith(("?", "!")):
                teks_auto += "?"
            return teks_auto, "otomatis_masalah"

    if slots:
        awal = (slots[0].get("teks_asli") or "").strip()
        if awal:
            return _rapikan_kalimat_maks_kata(awal, cfg.hook_text_kata_maks), "otomatis_hook"

    return "WAJIB CEK PRODUK INI!", "default"


def buat_cta_text(
    info_proyek: Any, slots: list[dict[str, Any]], cfg: Konfigurasi
) -> tuple[str, str]:
    """Hasilkan (cta_text, sumber) dari proyek.json atau slot CTA narasi untuk menentukan jenis ikon CTA."""
    manual = getattr(info_proyek, "cta_text", None)
    if isinstance(manual, str) and manual.strip():
        return " ".join(manual.strip().split()[:8]), "manual"

    cta_teks = [
        (s.get("teks_asli") or "").strip()
        for s in slots
        if s.get("peran_alur") == "CTA" and (s.get("teks_asli") or "").strip()
    ]
    if cta_teks:
        gabung = " ".join(cta_teks)
        teks_rendah = gabung.lower()
        if re.search(r"\b(follow|ikuti|ikutan|subscribe|subrek)\b", teks_rendah):
            return gabung, "otomatis_follow"
        if "keranjang" in teks_rendah or "kranjang" in teks_rendah:
            return gabung, "otomatis_cta"
        return gabung, "otomatis_cta"

    return cfg.cta_text_default, "default"


def deteksi_jenis_cta(
    info_proyek: Any, slots: list[dict[str, Any]], cta_text: str = ""
) -> tuple[str, bool]:
    """
    Tentukan jenis ikon CTA dari isi voice over CTA:
    - 'follow' bila mengandung ajakan follow/ikuti/subscribe
    - 'keranjang' bila ajakan keranjang/checkout/beli (default affiliate)
    Kembalikan (jenis_ikon, posisi_kiri).
    """
    teks_cta_vo = " ".join(
        (s.get("teks_asli") or "")
        for s in slots
        if s.get("peran_alur") == "CTA"
    )
    gabung = " ".join([
        str(getattr(info_proyek, "cta_text", "") or ""),
        cta_text or "",
        teks_cta_vo,
    ]).lower()

    if re.search(r"\b(follow|ikuti|ikutan|subscribe|subrek|akun|profil)\b", gabung):
        return "follow", False

    posisi_kiri = "kiri" in gabung
    return "keranjang", posisi_kiri


def _timings_sfx_ketik(
    kar_timings: list[float], min_interval: float
) -> list[float]:
    """Saring timestamp ketikan per huruf agar suara ketik rapi dan tidak tumpang tindih berlebihan."""
    hasil: list[float] = []
    terakhir = -999.0
    for t in kar_timings:
        if t - terakhir >= min_interval:
            hasil.append(round(t, 4))
            terakhir = t
    return hasil


def hitung_rencana_overlay(
    info_proyek: Any,
    slots: list[dict[str, Any]],
    dur_audio: float,
    cfg: Konfigurasi,
) -> dict[str, Any]:
    """Hitung hook text (kapital + kata penekanan + timing ketik), CTA ikon, dan kebutuhan outro."""
    hook_text, hook_sumber = buat_hook_text(info_proyek, slots, cfg)
    hook_text = hook_text.upper()
    kata_penekanan = _pilih_kata_penekanan(hook_text, info_proyek)
    cta_text, cta_sumber = buat_cta_text(info_proyek, slots, cfg)
    cta_jenis, cta_posisi_kiri = deteksi_jenis_cta(info_proyek, slots, cta_text)

    cta_slots = [s for s in slots if s.get("peran_alur") == "CTA"]
    if cta_slots:
        cta_mulai = float(cta_slots[0]["mulai"])
    elif slots:
        cta_mulai = float(slots[-1]["mulai"])
    else:
        cta_mulai = max(0.0, dur_audio - cfg.cta_durasi_min)

    hook_mulai = 0.0
    solusi_slots = [s for s in slots if s.get("peran_alur") == "Solusi"]
    masalah_slots = [s for s in slots if s.get("peran_alur") == "Masalah"]
    if solusi_slots:
        batas_solusi = float(solusi_slots[0]["mulai"])
    elif masalah_slots:
        batas_solusi = float(masalah_slots[-1]["akhir"])
    else:
        batas_solusi = min(cfg.hook_text_durasi_maks, dur_audio)

    lantai_hook = min(cfg.hook_text_durasi_maks, dur_audio)
    hook_akhir_val = max(batas_solusi, lantai_hook)
    if cta_mulai > 1.0:
        hook_akhir_val = min(hook_akhir_val, cta_mulai)
    hook_akhir = round(min(hook_akhir_val, dur_audio), 6)

    # Estimasi timing ketik per huruf non-spasi (akan disesuaikan ulang persis saat rendering PNG)
    kar_non_spasi = [c for c in hook_text if not c.isspace()]
    dur_ketik_efektif = min(cfg.hook_ketik_durasi, max(0.35, (hook_akhir - hook_mulai) * 0.52))
    kar_timings: list[float] = []
    if kar_non_spasi:
        step = dur_ketik_efektif / len(kar_non_spasi)
        for idx in range(len(kar_non_spasi)):
            kar_timings.append(hook_mulai + idx * step)
    ketik_timings = _timings_sfx_ketik(kar_timings, cfg.hook_ketik_interval_sfx)

    dur_sisa = dur_audio - cta_mulai
    outro_detik = 0.0
    if cfg.cta_aktif and dur_sisa < cfg.cta_durasi_min:
        outro_detik = cfg.snap(cfg.cta_durasi_min - dur_sisa)
        if outro_detik < 0:
            outro_detik = 0.0

    dur_total_video = cfg.snap(dur_audio + outro_detik)
    cta_akhir = dur_total_video

    return {
        "hook_aktif": bool(cfg.hook_text_aktif),
        "hook_text": hook_text,
        "hook_sumber": hook_sumber,
        "hook_kata_penekanan": kata_penekanan,
        "hook_warna_tekanan": cfg.hook_warna_tekanan,
        "hook_mulai": hook_mulai,
        "hook_akhir": hook_akhir,
        "hook_ketik_timings": ketik_timings,
        "cta_aktif": bool(cfg.cta_aktif),
        "cta_text": cta_text,
        "cta_sumber": cta_sumber,
        "cta_jenis": cta_jenis,
        "cta_posisi_kiri": cta_posisi_kiri,
        "cta_mulai": round(cta_mulai, 6),
        "cta_akhir": round(cta_akhir, 6),
        "outro_detik": round(outro_detik, 6),
        "durasi_video_total": round(dur_total_video, 6),
        "subtitle_aktif": bool(cfg.subtitle_aktif),
    }


def _muat_font_pil(font_path: str | None, ukuran: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if font_path and os.path.exists(font_path):
        try:
            return ImageFont.truetype(font_path, ukuran)
        except OSError:
            pass
    return ImageFont.load_default()


def _bungkus_dua_baris_seimbang(
    teks: str,
    font_path: str | None,
    maks_lebar_px: int,
    skala_res: float = 1.0,
) -> tuple[list[str], ImageFont.FreeTypeFont | ImageFont.ImageFont, int]:
    """
    Susun teks KAPITAL menjadi maksimal 2 baris rata tengah yang seimbang,
    lalu pilih ukuran font terbesar agar muat dalam maks_lebar_px.
    """
    tokens = [t for t in teks.upper().split() if t]
    if not tokens:
        uk = max(14, round(68 * skala_res))
        f = _muat_font_pil(font_path, uk)
        return [""], f, uk

    dummy = ImageDraw.Draw(Image.new("RGBA", (10, 10), (0, 0, 0, 0)))

    def _lebar(kal: str, fnt: Any) -> float:
        return float(dummy.textlength(kal, font=fnt))

    for dasar in (74, 70, 66, 62, 58, 54, 50, 46, 42):
        ukuran = max(14, round(dasar * skala_res))
        fnt = _muat_font_pil(font_path, ukuran)
        satu = " ".join(tokens)
        if len(tokens) <= 3 and _lebar(satu, fnt) <= maks_lebar_px * 0.85:
            return [satu], fnt, ukuran

        if len(tokens) == 1:
            if _lebar(satu, fnt) <= maks_lebar_px:
                return [satu], fnt, ukuran
            continue

        terbaik: tuple[float, list[str]] | None = None
        for potong in range(1, len(tokens)):
            b1 = " ".join(tokens[:potong])
            b2 = " ".join(tokens[potong:])
            w1 = _lebar(b1, fnt)
            w2 = _lebar(b2, fnt)
            if w1 <= maks_lebar_px and w2 <= maks_lebar_px:
                selisih = abs(w1 - w2)
                if terbaik is None or selisih < terbaik[0]:
                    terbaik = (selisih, [b1, b2])
        if terbaik is not None:
            return terbaik[1], fnt, ukuran

    uk_min = max(14, round(42 * skala_res))
    fnt = _muat_font_pil(font_path, uk_min)
    tengah = max(1, len(tokens) // 2)
    return [" ".join(tokens[:tengah]), " ".join(tokens[tengah:])], fnt, uk_min


def _warna_penekanan_rgba(nama: str) -> tuple[int, int, int, int]:
    if str(nama).lower() == "merah":
        return (255, 50, 50, 255)
    return (255, 230, 0, 255)  # kuning terang


def buat_aset_hook_ketik(
    overlay_info: dict[str, Any],
    folder_temp: str,
    cfg: Konfigurasi,
) -> tuple[str | None, list[float], int]:
    """
    Buat rangkaian frame PNG transparan untuk Hook Teks bergaya mengetik satu per satu:
    - Font Bold / ExtraBold sans-serif, HURUF KAPITAL, maksimal 2 baris rata tengah
    - Putih utama + kuning terang/merah untuk kata penekanan + outline & shadow hitam
    Mengembalikan (path_hook_concat_txt, ketik_timings, y_posisi_overlay).
    """
    skala_res = float(cfg.lebar) / 1080.0
    hook_y = max(36, round(215 * (float(cfg.tinggi) / 1920.0)))
    if not overlay_info.get("hook_aktif") or not overlay_info.get("hook_text"):
        return None, [], hook_y

    teks = str(overlay_info["hook_text"]).strip().upper()
    if not teks:
        return None, [], hook_y

    font_path = cari_font_tebal(cfg.font_overlay)
    maks_lebar = max(160, round(cfg.lebar * 0.88))
    baris_list, font, ukuran_font = _bungkus_dua_baris_seimbang(
        teks, font_path, maks_lebar, skala_res=skala_res
    )
    baris_list = baris_list[:2]

    penekanan_set = {
        k.upper() for k in (overlay_info.get("hook_kata_penekanan") or []) if str(k).strip()
    }
    if not penekanan_set:
        penekanan_set = set(_pilih_kata_penekanan(teks))

    warna_utama = (255, 255, 255, 255)
    warna_tekan = _warna_penekanan_rgba(
        overlay_info.get("hook_warna_tekanan") or cfg.hook_warna_tekanan
    )
    stroke_w = max(2, round(ukuran_font * 0.11))
    line_gap = max(5, round(ukuran_font * 0.24))

    dummy = ImageDraw.Draw(Image.new("RGBA", (10, 10), (0, 0, 0, 0)))
    ascent, descent = font.getmetrics() if hasattr(font, "getmetrics") else (ukuran_font, 12)
    tinggi_baris = ascent + descent
    pad_y = stroke_w + max(6, round(14 * skala_res))
    total_h = pad_y * 2 + len(baris_list) * tinggi_baris + max(0, len(baris_list) - 1) * line_gap + 10
    kanvas_w = cfg.lebar

    # Precompute posisi tepat tiap karakter pada layout 2-baris rata tengah
    kar_items: list[dict[str, Any]] = []
    for b_idx, baris in enumerate(baris_list):
        y_b = pad_y + b_idx * (tinggi_baris + line_gap)
        lebar_b = float(dummy.textlength(baris, font=font))
        x_start = (kanvas_w - lebar_b) / 2.0

        # Tandai indeks karakter yang termasuk kata penekanan
        warna_per_idx: list[tuple[int, int, int, int]] = [warna_utama] * len(baris)
        for m in re.finditer(r"\S+", baris):
            kata_bersih = re.sub(r"^[^A-Z0-9]+|[^A-Z0-9]+$", "", m.group(0).upper())
            if kata_bersih in penekanan_set:
                for pos in range(m.start(), m.end()):
                    warna_per_idx[pos] = warna_tekan

        for ci, ch in enumerate(baris):
            if ch.isspace():
                continue
            x_c = x_start + float(dummy.textlength(baris[:ci], font=font))
            kar_items.append({
                "ch": ch,
                "x": x_c,
                "y": y_b,
                "color": warna_per_idx[ci],
            })

    if not kar_items:
        return None, [], 220

    h_mulai = float(overlay_info.get("hook_mulai", 0.0))
    h_akhir = float(overlay_info.get("hook_akhir", cfg.hook_text_durasi_maks))
    dur_total = max(0.3, h_akhir - h_mulai)
    dur_ketik = min(cfg.hook_ketik_durasi, dur_total * 0.55)
    step_dur = dur_ketik / len(kar_items)

    folder_hook = os.path.join(folder_temp, "hook_frames")
    os.makedirs(folder_hook, exist_ok=True)

    # Render PNG per langkah ketik (3-pass: shadow -> black stroke -> colored fill)
    frame_files: list[tuple[str, float]] = []
    kar_timings_sfx: list[float] = []
    for n in range(1, len(kar_items) + 1):
        sub = kar_items[:n]
        img = Image.new("RGBA", (kanvas_w, total_h), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)

        # Pass 1: Bayangan hitam tipis untuk kedalaman
        for it in sub:
            draw.text(
                (it["x"] + 4, it["y"] + 6),
                it["ch"],
                font=font,
                fill=(0, 0, 0, 175),
                stroke_width=stroke_w,
                stroke_fill=(0, 0, 0, 175),
            )
        # Pass 2: Outline stroke hitam tegas (seragam, tidak menimpa isi huruf sebelumnya)
        for it in sub:
            draw.text(
                (it["x"], it["y"]),
                it["ch"],
                font=font,
                fill=(0, 0, 0, 255),
                stroke_width=stroke_w,
                stroke_fill=(0, 0, 0, 255),
            )
        # Pass 3: Isi huruf putih utama / penekanan kuning atau merah
        for it in sub:
            draw.text(
                (it["x"], it["y"]),
                it["ch"],
                font=font,
                fill=it["color"],
                stroke_width=0,
            )

        # Kursor ketik tipis hanya selama proses mengetik (hilang di karakter terakhir)
        if n < len(kar_items):
            last = sub[-1]
            cur_x = last["x"] + float(dummy.textlength(last["ch"], font=font)) + 4
            cur_y0 = last["y"] + 4
            cur_y1 = last["y"] + tinggi_baris - 6
            draw.rectangle([cur_x - 2, cur_y0, cur_x + 5, cur_y1], fill=(255, 230, 0, 230))

        nama_png = f"hook_{n:03d}.png"
        img.save(os.path.join(folder_hook, nama_png), "PNG")

        if n < len(kar_items):
            dur_frame = step_dur
        else:
            dur_frame = max(0.2, dur_total - (len(kar_items) - 1) * step_dur)
        frame_files.append((nama_png, dur_frame))
        kar_timings_sfx.append(h_mulai + (n - 1) * step_dur)

    concat_path = os.path.join(folder_hook, "hook_concat.txt")
    with open(concat_path, "w", encoding="utf-8") as f:
        for nama_png, dur_f in frame_files:
            f.write(f"file '{nama_png}'\n")
            f.write(f"duration {dur_f:.6f}\n")
        # Baris ulang terakhir dibutuhkan oleh concat demuxer ffmpeg
        f.write(f"file '{frame_files[-1][0]}'\n")

    ketik_sfx = _timings_sfx_ketik(kar_timings_sfx, cfg.hook_ketik_interval_sfx)
    return concat_path, ketik_sfx, hook_y


def _gambar_master_cta_ikon(jenis: str) -> Image.Image:
    """Gambar master ikon CTA resolusi tinggi (392x440 RGBA): keranjang/follow + panah ke bawah."""
    w2, h2 = 392, 440
    bayangan = Image.new("RGBA", (w2, h2), (0, 0, 0, 0))
    ikon = Image.new("RGBA", (w2, h2), (0, 0, 0, 0))

    putih = (255, 255, 255, 255)
    kuning = (255, 230, 0, 255)
    merah = (255, 58, 58, 255)
    hitam = (0, 0, 0, 255)
    abu_gelap = (28, 28, 32, 255)

    def _gambar_bentuk(canvas: Image.Image, mode_bayangan: bool) -> None:
        d = ImageDraw.Draw(canvas)
        c_fill = (0, 0, 0, 175) if mode_bayangan else putih
        c_accent = (0, 0, 0, 175) if mode_bayangan else (merah if jenis == "follow" else kuning)
        c_line = (0, 0, 0, 175) if mode_bayangan else hitam
        c_core = (0, 0, 0, 175) if mode_bayangan else abu_gelap
        oy = 12 if mode_bayangan else 0
        ox = 4 if mode_bayangan else 0

        if jenis == "follow":
            d.ellipse([142 + ox, 34 + oy, 234 + ox, 126 + oy], fill=c_fill, outline=c_line, width=10)
            d.chord([84 + ox, 134 + oy, 292 + ox, 286 + oy], start=180, end=360, fill=c_fill, outline=c_line, width=10)
            d.line([(89 + ox, 210 + oy), (287 + ox, 210 + oy)], fill=c_line, width=10)
            bx0, by0, bx1, by1 = 238 + ox, 128 + oy, 324 + ox, 214 + oy
            d.ellipse([bx0, by0, bx1, by1], fill=c_accent, outline=c_line, width=9)
            cx, cy = (bx0 + bx1) // 2, (by0 + by1) // 2
            d.line([(cx - 20, cy), (cx + 20, cy)], fill=putih if not mode_bayangan else c_line, width=11)
            d.line([(cx, cy - 20), (cx, cy + 20)], fill=putih if not mode_bayangan else c_line, width=11)
        else:
            d.line(
                [(52 + ox, 54 + oy), (104 + ox, 54 + oy), (138 + ox, 198 + oy)],
                fill=c_line, width=22, joint="curve",
            )
            d.line(
                [(52 + ox, 54 + oy), (104 + ox, 54 + oy), (138 + ox, 198 + oy)],
                fill=c_fill, width=11, joint="curve",
            )
            keranjang_poly = [
                (112 + ox, 86 + oy),
                (334 + ox, 86 + oy),
                (302 + ox, 200 + oy),
                (136 + ox, 200 + oy),
            ]
            d.polygon(keranjang_poly, fill=c_fill)
            d.line(keranjang_poly + [keranjang_poly[0]], fill=c_line, width=12, joint="curve")
            d.line([(166 + ox, 118 + oy), (176 + ox, 170 + oy)], fill=c_core, width=9)
            d.line([(222 + ox, 118 + oy), (222 + ox, 170 + oy)], fill=c_core, width=9)
            d.line([(278 + ox, 118 + oy), (268 + ox, 170 + oy)], fill=c_core, width=9)
            for wx in (158, 282):
                d.ellipse([wx - 22 + ox, 212 + oy, wx + 22 + ox, 256 + oy], fill=c_accent, outline=c_line, width=10)

        cx_p = w2 // 2 + ox
        y_top = 290 + oy
        y_mid = 342 + oy
        y_tip = 398 + oy
        panah_pts = [
            (cx_p - 16, y_top),
            (cx_p + 16, y_top),
            (cx_p + 16, y_mid),
            (cx_p + 48, y_mid),
            (cx_p, y_tip),
            (cx_p - 48, y_mid),
            (cx_p - 16, y_mid),
        ]
        d.polygon(panah_pts, fill=c_accent)
        d.line(panah_pts + [panah_pts[0]], fill=c_line, width=10, joint="curve")

    _gambar_bentuk(bayangan, mode_bayangan=True)
    bayangan = bayangan.filter(ImageFilter.GaussianBlur(radius=9))
    _gambar_bentuk(ikon, mode_bayangan=False)
    return Image.alpha_composite(bayangan, ikon)


def buat_aset_cta_ikon(
    overlay_info: dict[str, Any],
    folder_temp: str,
    cfg: Konfigurasi | None = None,
) -> tuple[str | None, str, bool]:
    """
    Buat rangkaian animasi RGBA PNG (cta_concat.txt) untuk ikon CTA:
    1. Muncul besar di tengah layar agar langsung terlihat audiens (tidak tertutup teks platform)
    2. Bertahap mengecil dan mengarah ke posisi target:
       - keranjang kiri bawah -> (kiri-bawah posisi keranjang)
       - follow -> (kanan posisi ikon akun)
    3. Memantul ringan (bounce) di posisi akhir sampai video selesai.
    Mengembalikan (path_cta_concat_txt, jenis_cta, posisi_kiri).
    """
    if not overlay_info.get("cta_aktif"):
        return None, "keranjang", True

    if cfg is None:
        cfg = Konfigurasi()

    jenis = str(overlay_info.get("cta_jenis") or "keranjang").lower()
    posisi_kiri = bool(overlay_info.get("cta_posisi_kiri", True))

    master = _gambar_master_cta_ikon(jenis)
    mw, mh = master.size
    kanvas_w, kanvas_h = int(cfg.lebar), int(cfg.tinggi)

    c_mulai = max(0.0, float(overlay_info.get("cta_mulai", 0.0)))
    c_akhir = max(c_mulai + 0.5, float(overlay_info.get("cta_akhir", c_mulai + 2.5)))
    dur_cta = c_akhir - c_mulai

    start_cx, start_cy = kanvas_w * 0.50, kanvas_h * 0.46
    if jenis == "follow":
        target_cx, target_cy = kanvas_w * 0.875, kanvas_h * 0.515
    elif posisi_kiri:
        target_cx, target_cy = kanvas_w * 0.165, kanvas_h * 0.83
    else:
        target_cx, target_cy = kanvas_w * 0.50, kanvas_h * 0.82

    folder_cta = os.path.join(folder_temp, "cta_frames")
    os.makedirs(folder_cta, exist_ok=True)

    def _simpan_frame_kanvas(nama_file: str, cx: float, cy: float, skala: float) -> str:
        canvas = Image.new("RGBA", (kanvas_w, kanvas_h), (0, 0, 0, 0))
        nw = max(16, int(round(mw * skala)))
        nh = max(16, int(round(mh * skala)))
        ikon_s = master.resize((nw, nh), Image.Resampling.LANCZOS)
        x0 = max(0, min(kanvas_w - nw, int(round(cx - nw / 2.0))))
        y0 = max(0, min(kanvas_h - nh, int(round(cy - nh / 2.0))))
        canvas.paste(ikon_s, (x0, y0))
        canvas.save(os.path.join(folder_cta, nama_file), "PNG", compress_level=1)
        return nama_file

    entri: list[tuple[str, float]] = []
    if c_mulai > 0.001:
        empty_img = Image.new("RGBA", (kanvas_w, kanvas_h), (0, 0, 0, 0))
        empty_img.save(os.path.join(folder_cta, "cta_empty.png"), "PNG", compress_level=1)
        entri.append(("cta_empty.png", c_mulai))

    skala_res = float(kanvas_w) / 1080.0
    skala_besar = 0.96 * skala_res
    skala_kecil = 0.45 * skala_res

    # Skala proporsional fase jika dur_cta lebih pendek
    dur_pop = min(0.18, dur_cta * 0.10)
    dur_hold = min(0.47, dur_cta * 0.22)
    dur_glide = min(0.80, max(0.30, dur_cta * 0.35))

    # Fase 1a: Pop-in cepat di tengah layar
    skala_pop = [s * skala_res for s in (0.58, 0.78, 1.04, 0.99)] + [skala_besar]
    dt_pop = dur_pop / len(skala_pop)
    for idx, sk in enumerate(skala_pop):
        fn = _simpan_frame_kanvas(f"cta_pop_{idx:02d}.png", start_cx, start_cy, sk)
        entri.append((fn, dt_pop if idx < len(skala_pop) - 1 else (dt_pop + dur_hold)))

    # Fase 2: Mengecil bertahap & bergerak menuju target (kiri-bawah keranjang / ikon akun)
    langkah_glide = 20
    dt_glide = dur_glide / langkah_glide
    for step in range(1, langkah_glide + 1):
        u = step / langkah_glide
        ease = u * u * (3.0 - 2.0 * u)
        sk = skala_besar + (skala_kecil - skala_besar) * ease
        cx = start_cx + (target_cx - start_cx) * ease
        cy = start_cy + (target_cy - start_cy) * ease
        fn = _simpan_frame_kanvas(f"cta_glide_{step:02d}.png", cx, cy, sk)
        entri.append((fn, dt_glide))

    # Fase 3: Siklus bounce ringan di posisi target hingga cta_akhir
    sisa = max(0.0, dur_cta - (dur_pop + dur_hold + dur_glide))
    if sisa > 0.02:
        siklus_frames: list[str] = []
        n_siklus = 10
        dt_bounce = 0.04
        for k in range(n_siklus):
            dy = -18.0 * skala_res * abs(math.sin(math.pi * k / n_siklus))
            fn = _simpan_frame_kanvas(f"cta_bounce_{k:02d}.png", target_cx, target_cy + dy, skala_kecil)
            siklus_frames.append(fn)
        t_akum = 0.0
        idx_b = 0
        while t_akum < sisa - 0.005:
            dt_now = min(dt_bounce, sisa - t_akum)
            entri.append((siklus_frames[idx_b % n_siklus], dt_now))
            t_akum += dt_now
            idx_b += 1

    concat_path = os.path.join(folder_cta, "cta_concat.txt")
    with open(concat_path, "w", encoding="utf-8") as f:
        for fn, dur_f in entri:
            f.write(f"file '{fn}'\n")
            f.write(f"duration {dur_f:.6f}\n")
        f.write(f"file '{entri[-1][0]}'\n")

    return concat_path, jenis, posisi_kiri


def _format_waktu_ass(detik: float) -> str:
    d = max(0.0, float(detik))
    cs = int(round(d * 100))
    jam = cs // 360000
    cs %= 360000
    menit = cs // 6000
    cs %= 6000
    dtk = cs // 100
    cs %= 100
    return f"{jam}:{menit:02d}:{dtk:02d}.{cs:02d}"


def _escape_ass_text(teks: str) -> str:
    return teks.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")


def _kumpulkan_kata_terurut(slots: list[dict[str, Any]]) -> list[dict[str, Any]]:
    kata_all: list[dict[str, Any]] = []
    for s in slots:
        kata_slot = s.get("kata") or []
        if kata_slot:
            for w in kata_slot:
                t = str(w.get("kata", "")).strip()
                if not t:
                    continue
                kata_all.append({
                    "kata": t,
                    "mulai": float(w["mulai"]),
                    "akhir": max(float(w["akhir"]), float(w["mulai"]) + 0.05),
                })
        else:
            teks = (s.get("teks_asli") or s.get("teks_terjemahan") or "").strip()
            tokens = teks.split()
            if not tokens:
                continue
            a = float(s["mulai"])
            b = float(s["akhir"])
            lebar = max(b - a, 0.1) / len(tokens)
            for idx, tok in enumerate(tokens):
                kata_all.append({
                    "kata": tok,
                    "mulai": a + idx * lebar,
                    "akhir": a + (idx + 1) * lebar,
                })
    return kata_all


def bangun_file_ass(
    slots: list[dict[str, Any]],
    cfg: Konfigurasi,
    out_ass_path: str,
) -> str | None:
    """
    Buat file subtitle ASS kata-per-kata opsional dari teks Indonesia asli
    (nonaktif secara default sesuai preferensi subtitle platform).
    """
    kata_all = _kumpulkan_kata_terurut(slots)
    if not kata_all:
        return None

    font_path = cari_font_tebal(cfg.font_overlay)
    font_name = "Arial"
    if font_path and "Helvetica" in font_path:
        font_name = "Helvetica"

    header = (
        "[Script Info]\n"
        "ScriptType: v4.00+\n"
        f"PlayResX: {cfg.lebar}\n"
        f"PlayResY: {cfg.tinggi}\n"
        "WrapStyle: 2\n"
        "ScaledBorderAndShadow: yes\n\n"
        "[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, "
        "OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, "
        "Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, "
        "MarginV, Encoding\n"
        f"Style: Sub,{font_name},{cfg.subtitle_ukuran_font},&H00FFFFFF,&H0000D7FF,"
        "&H00000000,&H96000000,-1,0,0,0,100,100,0,0,1,5,2,2,100,140,"
        f"{cfg.subtitle_margin_bawah},1\n\n"
        "[Events]\n"
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )

    baris_grup: list[list[dict[str, Any]]] = []
    buf: list[dict[str, Any]] = []
    maks_kata = max(2, int(cfg.subtitle_maks_kata_baris))
    for i, w in enumerate(kata_all):
        buf.append(w)
        akhir_kal = w["kata"].endswith((".", "?", "!"))
        jeda_besar = (i + 1 < len(kata_all)) and (kata_all[i + 1]["mulai"] - w["akhir"] >= 0.45)
        if len(buf) >= maks_kata or akhir_kal or jeda_besar or i == len(kata_all) - 1:
            baris_grup.append(buf)
            buf = []

    events: list[str] = []
    for g_idx, grup in enumerate(baris_grup):
        next_grup_start = baris_grup[g_idx + 1][0]["mulai"] if g_idx + 1 < len(baris_grup) else None
        for k, w in enumerate(grup):
            t_start = w["mulai"]
            if k + 1 < len(grup):
                t_end = max(w["akhir"], grup[k + 1]["mulai"])
            elif next_grup_start is not None and next_grup_start - w["akhir"] < 0.25:
                t_end = max(w["akhir"], next_grup_start)
            else:
                t_end = w["akhir"] + 0.08
            if t_end <= t_start:
                t_end = t_start + 0.05

            potongan = []
            for j, item in enumerate(grup):
                t_esc = _escape_ass_text(item["kata"])
                if j == k:
                    potongan.append(r"{\c&H0000D7FF&\fscx108\fscy108}" + t_esc + r"{\c&H00FFFFFF&\fscx100\fscy100}")
                else:
                    potongan.append(t_esc)
            teks_baris = " ".join(potongan)
            events.append(
                f"Dialogue: 0,{_format_waktu_ass(t_start)},{_format_waktu_ass(t_end)},Sub,,0,0,0,,{teks_baris}"
            )

    with open(out_ass_path, "w", encoding="utf-8") as f:
        f.write(header + "\n".join(events) + "\n")
    return out_ass_path


def bangun_filter_overlay_video(
    overlay_info: dict[str, Any],
    ass_filename: str | None,
    cfg: Konfigurasi,
    hook_inp_idx: int | None = None,
    hook_y: int = 215,
    cta_inp_idx: int | None = None,
) -> tuple[str, str]:
    """
    Bangun rantai filter video ffmpeg untuk:
    1. Subtitle ASS opsional (hanya jika subtitle_aktif=True)
    2. Overlay Hook text mengetik (stream RGBA concat PNG)
    3. Overlay CTA ikon minimalis + panah ke bawah dengan animasi bounce di bagian akhir video
    Mengembalikan (rantai_filter_video, label_output_akhir).
    """
    bagian: list[str] = []
    cur = "[0:v]"

    if ass_filename and overlay_info.get("subtitle_aktif"):
        aman_ass = ass_filename.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
        nxt = "[v_sub]"
        bagian.append(f"{cur}ass='{aman_ass}'{nxt}")
        cur = nxt

    if hook_inp_idx is not None and overlay_info.get("hook_aktif"):
        h_mulai = float(overlay_info.get("hook_mulai", 0.0))
        h_akhir = float(overlay_info.get("hook_akhir", cfg.hook_text_durasi_maks))
        nxt = "[v_hook]"
        bagian.append(
            f"{cur}[{hook_inp_idx}:v]overlay=x=0:y={hook_y}:eof_action=pass:"
            f"enable='between(t,{h_mulai:.3f},{h_akhir:.3f})'{nxt}"
        )
        cur = nxt

    if cta_inp_idx is not None and overlay_info.get("cta_aktif"):
        c_mulai = float(overlay_info.get("cta_mulai", 0.0))
        c_akhir = float(overlay_info.get("cta_akhir", 0.0))
        nxt = "[v_cta]"
        bagian.append(
            f"{cur}[{cta_inp_idx}:v]overlay=x=0:y=0:eof_action=pass:"
            f"enable='between(t,{c_mulai:.3f},{c_akhir:.3f})'{nxt}"
        )
        cur = nxt

    if not bagian:
        return "", ""

    return ";".join(bagian), cur


def template_overlay_kosong() -> dict[str, Any]:
    """Struktur cadangan overlay pada setiap slot rencana.json."""
    return {
        "hook_text": None,
        "cta_text": None,
        "subtitle": None,
    }
