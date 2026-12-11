"""Pengujian Tahap 6: mode bingkai (crop, blur, crop_produk), HDR->SDR, zoom halus, slow-mo, cache potongan & render paralel."""

import json
import os
import subprocess
import sys
import tempfile
import time
import unittest

import numpy as np
from PIL import Image

AKAR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if AKAR not in sys.path:
    sys.path.insert(0, AKAR)

from editor.cache import ManajerCache  # noqa: E402
from editor.konfigurasi import Konfigurasi  # noqa: E402
from editor.kualitas import (  # noqa: E402
    bangun_prefix_hdr_ke_sdr,
    deteksi_info_video,
    hitung_dimensi_foreground,
    hitung_fokus_produk_x,
)
from editor.overlay import hitung_rencana_overlay  # noqa: E402
from editor.proyek import InfoProyek  # noqa: E402
from editor.render import rakit_dari_rencana, render_potongan  # noqa: E402


def _ekstrak_std_frame(video_path: str, detik: float = 0.2) -> tuple[float, float]:
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        png = tf.name
    try:
        subprocess.run(
            ["ffmpeg", "-y", "-ss", f"{detik:.2f}", "-i", video_path, "-frames:v", "1", png],
            check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        )
        arr = np.asarray(Image.open(png).convert("RGB"), dtype=np.float32)
        return float(arr.mean()), float(arr.std())
    finally:
        if os.path.exists(png):
            os.remove(png)


class TestTahap6(unittest.TestCase):
    def setUp(self):
        self.cfg = Konfigurasi()

    def test_batas_slowmo_maks_diturunkan(self):
        self.assertLessEqual(self.cfg.slowmo_maks, 1.35)
        self.assertIn(self.cfg.mode_slowmo, ("duplikat", "interpolasi", "hold"))
        self.assertGreaterEqual(self.cfg.jumlah_worker_render, 2)

    def test_deteksi_dan_konversi_hdr_ke_sdr_tidak_pucat(self):
        with tempfile.TemporaryDirectory() as tmp:
            # Buat klip referensi SDR
            ref_png = os.path.join(tmp, "ref.png")
            subprocess.run(
                ["ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:d=0.2", "-frames:v", "1", ref_png],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )
            ref_arr = np.asarray(Image.open(ref_png).convert("RGB"), dtype=np.float32)

            # Konversi ke HLG 10-bit BT.2020 seperti video iPhone HDR
            lin709 = np.where(ref_arr / 255.0 < 0.081, (ref_arr / 255.0) / 4.5, ((ref_arr / 255.0 + 0.099) / 1.099) ** (1.0 / 0.45))
            m_709_to_2020 = np.array([
                [0.6274040, 0.3292820, 0.0433136],
                [0.0690970, 0.9195400, 0.0113612],
                [0.0163916, 0.0880132, 0.8955950],
            ])
            lin2020 = np.clip(lin709 @ m_709_to_2020.T, 0.0, 1.0) * 0.264
            a, b, c = 0.17883277, 1.0 - 4.0 * 0.17883277, 0.5 - 0.17883277 * np.log(4.0 * 0.17883277)
            hlg = np.where(lin2020 <= 1.0 / 12.0, np.sqrt(3.0 * lin2020), a * np.log(np.maximum(12.0 * lin2020 - b, 1e-8)) + c)
            hlg_png = os.path.join(tmp, "hlg.png")
            Image.fromarray(np.clip(hlg * 255.0, 0, 255).astype(np.uint8)).save(hlg_png)

            hdr_mp4 = os.path.join(tmp, "hdr_iphone.mp4")
            subprocess.run(
                [
                    "ffmpeg", "-y", "-loop", "1", "-i", hlg_png, "-t", "0.6",
                    "-vf", "scale=in_color_matrix=bt2020:in_range=pc:out_color_matrix=bt2020:out_range=tv,"
                           "format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc",
                    "-r", "30", "-c:v", "libx264", hdr_mp4,
                ],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )

            info = deteksi_info_video(hdr_mp4)
            self.assertTrue(info.is_hdr)
            self.assertEqual(info.bit_depth, 10)
            self.assertEqual(info.color_transfer, "arib-std-b67")
            self.assertIn("lut3d=", bangun_prefix_hdr_ke_sdr(info, folder_lut=tmp))

            # Render dengan hdr_ke_sdr=True vs hdr_ke_sdr=False (naif)
            out_sdr = os.path.join(tmp, "out_sdr.mp4")
            out_naif = os.path.join(tmp, "out_naif.mp4")

            cfg_fix = Konfigurasi(hdr_ke_sdr=True, zoom_halus=False)
            render_potongan(hdr_mp4, 0.0, 0.4, 1.0, "in", 0.0, out_sdr, cfg_fix, folder_lut=tmp)

            cfg_naif = Konfigurasi(hdr_ke_sdr=False, zoom_halus=False)
            render_potongan(hdr_mp4, 0.0, 0.4, 1.0, "in", 0.0, out_naif, cfg_naif, folder_lut=tmp)

            _, std_fix = _ekstrak_std_frame(out_sdr)
            _, std_naif = _ekstrak_std_frame(out_naif)
            # Kontras/saturasi hasil HDR->SDR harus jauh lebih tegas dibanding decode naif yang pucat
            self.assertGreater(std_fix, std_naif * 1.35)

            info_out = deteksi_info_video(out_sdr)
            self.assertFalse(info_out.is_hdr)
            self.assertEqual(info_out.color_space, "bt709")

    def test_footage_landscape_mode_crop_blur_dan_crop_produk(self):
        fg_w, fg_h = hitung_dimensi_foreground(1920, 1080, 1080, 1920)
        self.assertEqual((fg_w, fg_h), (1080, 608))

        with tempfile.TemporaryDirectory() as tmp:
            # Buat klip landscape 1280x720 dengan blok warna merah terang di sisi kanan sebagai objek
            land = os.path.join(tmp, "landscape.mp4")
            subprocess.run(
                [
                    "ffmpeg", "-y", "-f", "lavfi",
                    "-i", "color=c=0x1E3A5F:s=1280x720:r=30:d=0.8",
                    "-vf", "drawbox=x=920:y=200:w=220:h=320:color=0xFFCC00:t=fill",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", land,
                ],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )

            fx = hitung_fokus_produk_x(land, 0.0, 0.8)
            self.assertGreater(fx, 0.55)

            for mode in ("crop", "blur", "crop_produk"):
                out = os.path.join(tmp, f"out_{mode}.mp4")
                cfg = Konfigurasi(mode_bingkai=mode)
                render_potongan(land, 0.0, 0.5, 1.0, "in", 0.10, out, cfg)
                self.assertTrue(os.path.exists(out))
                info_o = deteksi_info_video(out)
                self.assertEqual((info_o.lebar, info_o.tinggi), (1080, 1920))

    def test_zoom_halus_lebih_stabil_dari_trunc_lama(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, "pola.mp4")
            subprocess.run(
                [
                    "ffmpeg", "-y", "-f", "lavfi",
                    "-i", "testsrc2=s=1080x1920:r=30:d=1.0",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", src,
                ],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )

            def _ukur_jitter(zoom_halus: bool) -> float:
                out = os.path.join(tmp, f"z_{zoom_halus}.mp4")
                cfg = Konfigurasi(zoom_halus=zoom_halus, skala_supersample_zoom=1.5)
                render_potongan(src, 0.0, 0.6, 1.0, "in", 0.15, out, cfg)
                diffs = []
                prev = None
                for k in range(2, 12):
                    fp = os.path.join(tmp, f"f_{zoom_halus}_{k}.png")
                    subprocess.run(
                        ["ffmpeg", "-y", "-i", out, "-vf", f"select=eq(n\\,{k})", "-vframes", "1", fp],
                        check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                    )
                    arr = np.asarray(Image.open(fp).convert("L"), dtype=np.float32)
                    if prev is not None:
                        diffs.append(float(np.abs(arr - prev).mean()))
                    prev = arr
                return float(np.std(diffs))

            jitter_halus = _ukur_jitter(True)
            jitter_lama = _ukur_jitter(False)
            self.assertLess(jitter_halus, jitter_lama)

    def test_slowmo_hold_dan_interpolasi_serta_cache_potongan_paralel(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder_proyek = os.path.join(tmp, "projek_t6")
            folder_utama = os.path.join(tmp, "utama")
            os.makedirs(folder_proyek, exist_ok=True)
            os.makedirs(folder_utama, exist_ok=True)

            klip = os.path.join(folder_proyek, "klip.mp4")
            narasi = os.path.join(folder_proyek, "narasi.wav")
            subprocess.run(
                [
                    "ffmpeg", "-y", "-f", "lavfi",
                    "-i", "testsrc2=s=1080x1920:r=30:d=3.0",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", klip,
                ],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )
            subprocess.run(
                [
                    "ffmpeg", "-y", "-f", "lavfi",
                    "-i", "sine=frequency=220:duration=2.0",
                    "-af", "volume=-10dB,aformat=sample_rates=44100:channel_layouts=stereo",
                    narasi,
                ],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )

            # Uji mode slow-mo hold dan interpolasi pada render_potongan
            for m_slow in ("hold", "interpolasi"):
                out_s = os.path.join(tmp, f"slow_{m_slow}.mp4")
                render_potongan(klip, 0.0, 0.5, 1.25, "in", 0.08, out_s, Konfigurasi(mode_slowmo=m_slow))
                self.assertTrue(os.path.exists(out_s))

            # Uji cache potongan + render paralel pada rakit_dari_rencana
            slots = [
                {
                    "id": 0, "mulai": 0.0, "akhir": 1.0, "durasi": 1.0,
                    "peran_alur": "Hook", "teks_asli": "Celana nyaman", "padat": False,
                    "video": "klip.mp4", "video_path": klip, "sumber_mulai": 0.0,
                    "faktor_slowmo": 1.0, "arah_zoom": "in", "kekuatan_zoom": 0.10,
                },
                {
                    "id": 1, "mulai": 1.0, "akhir": 2.0, "durasi": 1.0,
                    "peran_alur": "CTA", "teks_asli": "Cek keranjang", "padat": False,
                    "video": "klip.mp4", "video_path": klip, "sumber_mulai": 1.0,
                    "faktor_slowmo": 1.0, "arah_zoom": "out", "kekuatan_zoom": 0.10,
                },
            ]
            cfg = Konfigurasi(jumlah_worker_render=2, cache_potongan=True)
            info = InfoProyek(folder=folder_proyek, nama="uji_t6")
            ov = hitung_rencana_overlay(info, slots, dur_audio=2.0, cfg=cfg)
            rencana = {
                "proyek": "uji_t6",
                "algoritma": "baru",
                "audio": narasi,
                "durasi_audio": 2.0,
                "slot": slots,
                "overlay": ov,
            }

            pesan1: list[str] = []
            rakit_dari_rencana(rencana, folder_proyek, cfg, folder_utama=folder_utama, progress=pesan1.append)
            self.assertTrue(any("cache_potongan=0/2" in p for p in pesan1))

            pesan2: list[str] = []
            out2 = rakit_dari_rencana(rencana, folder_proyek, cfg, folder_utama=folder_utama, progress=pesan2.append)
            self.assertTrue(any("cache_potongan=2/2" in p for p in pesan2))
            self.assertTrue(os.path.exists(out2))

            # Perubahan parameter mode_bingkai harus memicu cache miss
            cache_m = ManajerCache(folder_proyek, aktif=True)
            self.assertIsNotNone(cache_m.muat_potongan(klip, 0.0, 1.0, 1.0, "in", 0.10, cfg))
            self.assertIsNone(cache_m.muat_potongan(klip, 0.0, 1.0, 1.0, "in", 0.10, Konfigurasi(mode_bingkai="blur")))


if __name__ == "__main__":
    unittest.main()
