"""Utilitas kualitas video Tahap 6: deteksi & tone-mapping HDR->SDR, dimensi bingkai, dan fokus produk."""

from dataclasses import dataclass
import json
import os
import re
from typing import Any

import cv2
import numpy as np

from .konfigurasi import FOLDER_UTAMA
from .proyek import jalankan_perintah

_M_709_TO_2020 = np.array([
    [0.6274040, 0.3292820, 0.0433136],
    [0.0690970, 0.9195400, 0.0113612],
    [0.0163916, 0.0880132, 0.8955950],
], dtype=np.float64)
_M_2020_TO_709 = np.linalg.inv(_M_709_TO_2020)


@dataclass(frozen=True)
class InfoVideo:
    """Metadata teknis aliran video hasil pemeriksaan ffprobe."""

    lebar: int
    tinggi: int
    color_transfer: str = ""
    color_primaries: str = ""
    color_space: str = ""
    color_range: str = ""
    pix_fmt: str = "yuv420p"
    bit_depth: int = 8
    is_hdr: bool = False


def _ekstrak_bit_depth(stream: dict[str, Any]) -> int:
    raw = stream.get("bits_per_raw_sample")
    if raw is not None:
        try:
            val = int(raw)
            if val > 0:
                return val
        except (TypeError, ValueError):
            pass
    pix = str(stream.get("pix_fmt") or "").lower()
    if any(k in pix for k in ("12le", "12be", "p012", "p12")):
        return 12
    if any(k in pix for k in ("10le", "10be", "p010", "p10")):
        return 10
    return 8


def deteksi_info_video(video_path: str) -> InfoVideo:
    """Deteksi dimensi tampilan, bit depth, ruang warna, dan status HDR lewat ffprobe."""
    hasil = jalankan_perintah([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries",
        "stream=width,height,color_transfer,color_primaries,color_space,color_range,pix_fmt,bits_per_raw_sample"
        ":stream_side_data=side_data_type,rotation",
        "-of", "json",
        video_path,
    ])
    try:
        data = json.loads(hasil.stdout.decode(errors="ignore") or "{}")
    except ValueError:
        data = {}

    streams = data.get("streams") or []
    st = streams[0] if streams else {}

    w = int(st.get("width") or 1080)
    h = int(st.get("height") or 1920)
    side_list = st.get("side_data_list") or []
    side_types = [str(sd.get("side_data_type") or "").lower() for sd in side_list]
    for sd in side_list:
        rot = sd.get("rotation")
        if rot is not None:
            try:
                if abs(int(rot)) % 180 == 90:
                    w, h = h, w
            except (TypeError, ValueError):
                pass

    trc = str(st.get("color_transfer") or "").strip().lower()
    prim = str(st.get("color_primaries") or "").strip().lower()
    space = str(st.get("color_space") or "").strip().lower()
    crange = str(st.get("color_range") or "").strip().lower()
    pix_fmt = str(st.get("pix_fmt") or "yuv420p").strip().lower()
    bit_depth = _ekstrak_bit_depth(st)

    is_hdr = (
        trc in ("arib-std-b67", "smpte2084", "smpte428")
        or ((prim == "bt2020" or "2020" in space) and bit_depth >= 10)
        or any(("dolby vision" in s or "mastering display" in s) for s in side_types)
    )
    return InfoVideo(
        lebar=w,
        tinggi=h,
        color_transfer=trc,
        color_primaries=prim,
        color_space=space,
        color_range=crange,
        pix_fmt=pix_fmt,
        bit_depth=bit_depth,
        is_hdr=is_hdr,
    )


def _linear_ke_bt709(lin: np.ndarray) -> np.ndarray:
    c = np.clip(lin, 0.0, 1.0)
    return np.where(c < 0.018, 4.5 * c, 1.099 * np.power(c, 0.45) - 0.099)


def _hlg_eotf_scene(e: np.ndarray) -> np.ndarray:
    a = 0.17883277
    b = 1.0 - 4.0 * a
    c = 0.5 - a * np.log(4.0 * a)
    return np.where(
        e <= 0.5,
        (e * e) / 3.0,
        (np.exp((e - c) / a) + b) / 12.0,
    )


def _pq_eotf_nits(n: np.ndarray) -> np.ndarray:
    m1 = 2610.0 / 16384.0
    m2 = 2523.0 / 4096.0 * 128.0
    c1 = 3424.0 / 4096.0
    c2 = 2413.0 / 4096.0 * 32.0
    c3 = 2392.0 / 4096.0 * 32.0
    npow = np.power(np.clip(n, 0.0, 1.0), 1.0 / m2)
    num = np.maximum(npow - c1, 0.0)
    den = np.maximum(c2 - c3 * npow, 1e-6)
    return 10000.0 * np.power(num / den, 1.0 / m1)


def _transform_hlg_ke_bt709(rgb_2020: np.ndarray) -> np.ndarray:
    lin2020 = _hlg_eotf_scene(rgb_2020) / 0.264
    lin709 = np.maximum(lin2020 @ _M_2020_TO_709.T, 0.0)
    peak = 3.8
    mapped = lin709 * (1.0 + lin709 / (peak * peak)) / (1.0 + 0.18 * lin709)
    return _linear_ke_bt709(mapped)


def _transform_pq_ke_bt709(rgb_2020: np.ndarray) -> np.ndarray:
    # Referensi putih SDR ~ 203 nits, sorotan hingga ~1000 nits dimampatkan halus
    lin2020 = _pq_eotf_nits(rgb_2020) / 203.0
    lin709 = np.maximum(lin2020 @ _M_2020_TO_709.T, 0.0)
    peak = 5.0
    mapped = lin709 * (1.0 + lin709 / (peak * peak)) / (1.0 + 0.22 * lin709)
    return _linear_ke_bt709(mapped)


def siapkan_lut_hdr_ke_sdr(
    transfer: str,
    folder_lut: str | None = None,
    ukuran_grid: int = 25,
) -> str:
    """Buat dan cache berkas LUT 3D (.cube) untuk konversi HLG/PQ BT.2020 -> BT.709 SDR."""
    base_dir = folder_lut or os.path.join(FOLDER_UTAMA, "_cache_lut")
    os.makedirs(base_dir, exist_ok=True)
    is_pq = "smpte2084" in str(transfer).lower()
    nama = f"hdr_pq_to_bt709_{ukuran_grid}.cube" if is_pq else f"hdr_hlg_to_bt709_{ukuran_grid}.cube"
    path_lut = os.path.join(base_dir, nama)
    if os.path.exists(path_lut) and os.path.getsize(path_lut) > 1000:
        return path_lut

    g = np.linspace(0.0, 1.0, ukuran_grid, dtype=np.float64)
    # Urutan standar .cube: R tercepat, G tengah, B terlambat
    b_grid, g_grid, r_grid = np.meshgrid(g, g, g, indexing="ij")
    pts = np.stack([r_grid, g_grid, b_grid], axis=-1).reshape(-1, 3)
    fn = _transform_pq_ke_bt709 if is_pq else _transform_hlg_ke_bt709
    out = np.clip(fn(pts), 0.0, 1.0)

    baris = [f"LUT_3D_SIZE {ukuran_grid}"]
    baris.extend(f"{r:.6f} {gr:.6f} {bl:.6f}" for r, gr, bl in out)
    with open(path_lut, "w", encoding="utf-8") as f:
        f.write("\n".join(baris) + "\n")
    return path_lut


def _escape_filter_path(path: str) -> str:
    return path.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")


def bangun_prefix_hdr_ke_sdr(info: InfoVideo, folder_lut: str | None = None) -> str:
    """Bangun prefix filter ffmpeg HDR->SDR aman lintas platform (tanpa zscale)."""
    if not info.is_hdr:
        return ""
    cube_path = siapkan_lut_hdr_ke_sdr(info.color_transfer, folder_lut=folder_lut)
    in_range = "pc" if info.color_range in ("pc", "jpeg") else "tv"
    in_mat = "bt2020" if ("2020" in info.color_space or info.color_primaries == "bt2020") else "bt709"
    aman_cube = _escape_filter_path(os.path.abspath(cube_path))
    return (
        f"scale=in_color_matrix={in_mat}:in_range={in_range}:out_range=pc,"
        "format=rgb48le,"
        f"lut3d='{aman_cube}':interp=tetrahedral,"
        "scale=out_color_matrix=bt709:out_range=tv,"
        "format=yuv420p,"
        "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"
    )


def hitung_dimensi_foreground(
    src_w: int, src_h: int, dst_w: int, dst_h: int
) -> tuple[int, int]:
    """Hitung dimensi genap maksimum untuk menampilkan video utuh tanpa terpotong dalam bingkai target."""
    if src_w <= 0 or src_h <= 0:
        return dst_w, dst_h
    skala = min(dst_w / float(src_w), dst_h / float(src_h))
    fg_w = max(2, int(round(src_w * skala / 2.0)) * 2)
    fg_h = max(2, int(round(src_h * skala / 2.0)) * 2)
    fg_w = min(dst_w, fg_w)
    fg_h = min(dst_h, fg_h)
    return fg_w, fg_h


def hitung_fokus_produk_x(video_path: str, mulai: float, durasi: float) -> float:
    """
    Estimasi titik fokus horizontal (0.0..1.0) produk menggunakan energi tepi Sobel
    pada beberapa frame contoh untuk mode bingkai 'crop_produk'.
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return 0.5
    try:
        pusat_list: list[float] = []
        titik = [mulai + durasi * frac for frac in (0.2, 0.5, 0.8)]
        for t in titik:
            cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, t) * 1000.0)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            # Perkecil untuk kecepatan analisis
            kecil = cv2.resize(gray, (160, 90), interpolation=cv2.INTER_AREA)
            gx = cv2.Sobel(kecil, cv2.CV_32F, 1, 0, ksize=3)
            gy = cv2.Sobel(kecil, cv2.CV_32F, 0, 1, ksize=3)
            energi = np.sqrt(gx * gx + gy * gy)
            # Fokus pada 70% area tengah vertikal (abaikan tepi langit-langit/lantai)
            energi = energi[12:78, :]
            profil_x = energi.mean(axis=0)
            total = float(profil_x.sum())
            if total > 1e-3:
                indeks = np.arange(profil_x.shape[0], dtype=np.float32) + 0.5
                cx = float((indeks * profil_x).sum() / (total * profil_x.shape[0]))
                pusat_list.append(cx)
        if not pusat_list:
            return 0.5
        rata = float(np.mean(pusat_list))
        # Campur sedikit dengan tengah agar tidak ekstrem ke pinggir
        halus = 0.75 * rata + 0.25 * 0.5
        return float(max(0.15, min(0.85, halus)))
    finally:
        cap.release()
