"""Pengujian unit dan integrasi Tahap 5 (Hook teks kapital mengetik + SFX ketik, CTA ikon keranjang/follow + bounce + ting, tanpa subtitle bawaan, BGM ducking, multi-SFX, loudness)."""

import json
import os
import subprocess
import sys
import tempfile
import unittest

AKAR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if AKAR not in sys.path:
    sys.path.insert(0, AKAR)

from PIL import Image  # noqa: E402

from editor.audio import (  # noqa: E402
    kumpulkan_sfx_transisi,
    pilih_titik_sfx_transisi,
    siapkan_sfx_overlay,
    ukur_loudness_ebur128,
)
from editor.konfigurasi import Konfigurasi  # noqa: E402
from editor.overlay import (  # noqa: E402
    bangun_file_ass,
    buat_aset_cta_ikon,
    buat_aset_hook_ketik,
    buat_cta_text,
    buat_hook_text,
    cari_font_tebal,
    deteksi_jenis_cta,
    hitung_rencana_overlay,
)
from editor.proyek import InfoProyek  # noqa: E402
from editor.render import rakit_dari_rencana  # noqa: E402


class TestTahap5(unittest.TestCase):
    def setUp(self):
        self.cfg = Konfigurasi()

    def test_subtitle_nonaktif_secara_bawaan(self):
        self.assertFalse(self.cfg.subtitle_aktif)
        info = InfoProyek(folder="/tmp", nama="uji")
        slots = [
            {"mulai": 0.0, "akhir": 2.5, "peran_alur": "Hook", "teks_asli": "Coba cek ini"},
        ]
        ov = hitung_rencana_overlay(info, slots, dur_audio=2.5, cfg=self.cfg)
        self.assertFalse(ov["subtitle_aktif"])

    def test_hook_text_kapital_penekanan_dan_maks_dua_baris(self):
        slots = [
            {"mulai": 0.0, "akhir": 2.0, "peran_alur": "Hook", "teks_asli": "Jangan beli sebelum lihat ini"},
            {"mulai": 2.0, "akhir": 5.0, "peran_alur": "Masalah", "teks_asli": "Cari celana formal yang nyaman tapi selalu sesak?"},
        ]

        info_manual = InfoProyek(
            folder="/tmp",
            nama="uji",
            hook_text="Ini satu dua tiga empat lima enam tujuh delapan sembilan sepuluh",
        )
        teks_m, sumber_m = buat_hook_text(info_manual, slots, self.cfg)
        self.assertEqual(sumber_m, "manual")
        self.assertEqual(teks_m, teks_m.upper())
        self.assertLessEqual(len(teks_m.split()), self.cfg.hook_text_kata_maks)

        info_kosong = InfoProyek(folder="/tmp", nama="uji")
        teks_a, sumber_a = buat_hook_text(info_kosong, slots, self.cfg)
        self.assertEqual(sumber_a, "otomatis_masalah")
        self.assertEqual(teks_a, teks_a.upper())
        self.assertFalse(teks_a.startswith("CARI "))
        self.assertTrue(teks_a.endswith(("?", "!")))
        self.assertLessEqual(len(teks_a.split()), self.cfg.hook_text_kata_maks)

        ov = hitung_rencana_overlay(info_kosong, slots, dur_audio=5.0, cfg=self.cfg)
        self.assertGreaterEqual(len(ov["hook_kata_penekanan"]), 1)
        self.assertGreater(len(ov["hook_ketik_timings"]), 0)
        self.assertIsNotNone(cari_font_tebal(self.cfg.font_overlay))

        slots_solusi = [
            {"mulai": 0.0, "akhir": 1.2, "peran_alur": "Hook", "teks_asli": "Capai nggak sih?"},
            {"mulai": 1.2, "akhir": 5.5, "peran_alur": "Masalah", "teks_asli": "Celana formal tapi sesak?"},
            {"mulai": 5.5, "akhir": 8.0, "peran_alur": "Solusi", "teks_asli": "Nih kenalin celana nyaman"},
            {"mulai": 8.0, "akhir": 11.0, "peran_alur": "CTA", "teks_asli": "Cek keranjang kiri"},
        ]
        ov_sol = hitung_rencana_overlay(info_kosong, slots_solusi, dur_audio=11.0, cfg=self.cfg)
        self.assertAlmostEqual(ov_sol["hook_akhir"], 5.5, places=2)

        with tempfile.TemporaryDirectory() as tmp:
            concat_path, ketik_sfx, y_pos = buat_aset_hook_ketik(ov_sol, tmp, self.cfg)
            self.assertIsNotNone(concat_path)
            self.assertTrue(os.path.exists(concat_path))
            self.assertGreater(len(ketik_sfx), 0)
            self.assertLess(y_pos, 400)

    def test_cta_ikon_keranjang_vs_follow_dan_outro(self):
        info = InfoProyek(folder="/tmp", nama="uji")
        slots_keranjang = [
            {"mulai": 0.0, "akhir": 3.0, "peran_alur": "Hook", "teks_asli": "Coba cek ini"},
            {"mulai": 3.0, "akhir": 4.0, "peran_alur": "CTA", "teks_asli": "Cek di kranjang kiri sekarang"},
        ]
        cta_k, _ = buat_cta_text(info, slots_keranjang, self.cfg)
        jenis_k, pos_kiri = deteksi_jenis_cta(info, slots_keranjang, cta_k)
        self.assertEqual(jenis_k, "keranjang")
        self.assertTrue(pos_kiri)

        ov_k = hitung_rencana_overlay(info, slots_keranjang, dur_audio=4.0, cfg=self.cfg)
        self.assertEqual(ov_k["cta_jenis"], "keranjang")
        self.assertAlmostEqual(ov_k["outro_detik"], 1.5, places=2)
        self.assertAlmostEqual(ov_k["durasi_video_total"], 5.5, places=2)

        slots_follow = [
            {"mulai": 0.0, "akhir": 2.5, "peran_alur": "Hook", "teks_asli": "Info penting"},
            {"mulai": 2.5, "akhir": 5.0, "peran_alur": "CTA", "teks_asli": "Jangan lupa follow akun ini ya"},
        ]
        ov_f = hitung_rencana_overlay(info, slots_follow, dur_audio=5.0, cfg=self.cfg)
        self.assertEqual(ov_f["cta_jenis"], "follow")
        self.assertFalse(ov_f["cta_posisi_kiri"])

        with tempfile.TemporaryDirectory() as tmp:
            dir_k = os.path.join(tmp, "k")
            os.makedirs(dir_k, exist_ok=True)
            concat_k, j_k, _ = buat_aset_cta_ikon(ov_k, dir_k, self.cfg)
            self.assertEqual(j_k, "keranjang")
            self.assertTrue(os.path.exists(concat_k))
            with open(concat_k, encoding="utf-8") as f:
                isi_k = f.read()
            self.assertIn("cta_pop_", isi_k)
            self.assertIn("cta_glide_", isi_k)
            self.assertIn("cta_bounce_", isi_k)
            sampel_png = os.path.join(os.path.dirname(concat_k), "cta_glide_20.png")
            with Image.open(sampel_png) as im:
                self.assertEqual(im.mode, "RGBA")
                self.assertEqual(im.size, (self.cfg.lebar, self.cfg.tinggi))

            dir_f = os.path.join(tmp, "f")
            os.makedirs(dir_f, exist_ok=True)
            concat_f, j_f, _ = buat_aset_cta_ikon(ov_f, dir_f, self.cfg)
            self.assertEqual(j_f, "follow")
            self.assertTrue(os.path.exists(concat_f))

    def test_bangun_file_ass_opsional(self):
        slots = [
            {
                "mulai": 0.0,
                "akhir": 1.6,
                "teks_asli": "Celana nyaman banget",
                "kata": [
                    {"kata": "Celana", "mulai": 0.0, "akhir": 0.5},
                    {"kata": "nyaman", "mulai": 0.5, "akhir": 1.0},
                    {"kata": "banget", "mulai": 1.0, "akhir": 1.6},
                ],
            }
        ]
        with tempfile.TemporaryDirectory() as tmp:
            ass_path = os.path.join(tmp, "sub.ass")
            hasil = bangun_file_ass(slots, self.cfg, ass_path)
            self.assertEqual(hasil, ass_path)
            with open(ass_path, encoding="utf-8") as f:
                isi = f.read()
            self.assertIn("PlayResX: 1080", isi)
            self.assertIn("\\c&H0000D7FF&", isi)
            self.assertEqual(isi.count("Dialogue:"), 3)

    def test_pilih_titik_sfx_transisi_variasi_dan_padat(self):
        slots = [
            {"mulai": 0.0, "durasi": 2.5, "padat": False},
            {"mulai": 2.5, "durasi": 2.2, "padat": False},
            {"mulai": 4.7, "durasi": 1.2, "padat": True},
            {"mulai": 5.9, "durasi": 1.1, "padat": True},
            {"mulai": 7.0, "durasi": 1.3, "padat": True},
            {"mulai": 8.3, "durasi": 2.4, "padat": False},
            {"mulai": 10.7, "durasi": 2.1, "padat": False},
        ]
        titik = pilih_titik_sfx_transisi(slots, jumlah_variasi=3, cfg=self.cfg)
        waktu_hasil = [round(t["waktu"], 2) for t in titik]
        self.assertEqual(waktu_hasil, [2.5, 5.9, 8.3, 10.7])
        self.assertEqual([t["sfx_idx"] for t in titik], [0, 1, 2, 0])
        self.assertAlmostEqual(
            titik[1]["volume"],
            self.cfg.volume_sfx_transisi * self.cfg.sfx_padat_skala_volume,
            places=3,
        )

    def test_kumpulkan_sfx_transisi_dan_sfx_overlay(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder_proyek = os.path.join(tmp, "projek_uji")
            folder_utama = os.path.join(tmp, "utama")
            os.makedirs(folder_proyek, exist_ok=True)
            os.makedirs(folder_utama, exist_ok=True)

            sfx1 = os.path.join(folder_proyek, "sfx_transisi.wav")
            subprocess.run(
                [
                    "ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.15",
                    "-ar", "44100", "-ac", "2", sfx1,
                ],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )

            daftar = kumpulkan_sfx_transisi(folder_proyek, folder_utama=folder_utama)
            self.assertGreaterEqual(len(daftar), 3)
            self.assertTrue(all(os.path.exists(p) for p in daftar))

            sfx_ketik, sfx_ting = siapkan_sfx_overlay(folder_proyek, folder_utama=folder_utama)
            self.assertTrue(os.path.exists(sfx_ketik))
            self.assertTrue(os.path.exists(sfx_ting))

    def test_render_hook_ketik_cta_ikon_outro_bgm_dan_ebur128(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder_proyek = os.path.join(tmp, "projek_render")
            folder_utama = os.path.join(tmp, "utama")
            os.makedirs(folder_proyek, exist_ok=True)
            os.makedirs(folder_utama, exist_ok=True)

            klip = os.path.join(folder_proyek, "klip.mp4")
            narasi = os.path.join(folder_proyek, "narasi.wav")
            bgm = os.path.join(tmp, "bgm_test.wav")

            subprocess.run(
                [
                    "ffmpeg", "-y", "-f", "lavfi",
                    "-i", "color=c=0x2B4C7E:s=1080x1920:r=30:d=5",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", klip,
                ],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )
            subprocess.run(
                [
                    "ffmpeg", "-y", "-f", "lavfi",
                    "-i", "sine=frequency=220:duration=2.5",
                    "-af", "volume=-10dB,aformat=sample_rates=44100:channel_layouts=stereo",
                    narasi,
                ],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )
            subprocess.run(
                [
                    "ffmpeg", "-y", "-f", "lavfi",
                    "-i", "sine=frequency=330:duration=6.0",
                    "-af", "volume=-14dB,aformat=sample_rates=44100:channel_layouts=stereo",
                    bgm,
                ],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            )

            slots = [
                {
                    "id": 0,
                    "mulai": 0.0,
                    "akhir": 1.5,
                    "durasi": 1.5,
                    "peran_alur": "Hook",
                    "teks_asli": "Celana nyaman buat harian",
                    "padat": False,
                    "video": "klip.mp4",
                    "video_path": klip,
                    "sumber_mulai": 0.0,
                    "faktor_slowmo": 1.0,
                    "arah_zoom": "in",
                    "kekuatan_zoom": 1.06,
                },
                {
                    "id": 1,
                    "mulai": 1.5,
                    "akhir": 2.5,
                    "durasi": 1.0,
                    "peran_alur": "CTA",
                    "teks_asli": "Cek keranjang kiri sekarang",
                    "padat": False,
                    "video": "klip.mp4",
                    "video_path": klip,
                    "sumber_mulai": 1.5,
                    "faktor_slowmo": 1.0,
                    "arah_zoom": "out",
                    "kekuatan_zoom": 1.04,
                },
            ]
            info = InfoProyek(folder=folder_proyek, nama="uji_t5")
            ov = hitung_rencana_overlay(info, slots, dur_audio=2.5, cfg=self.cfg)
            self.assertAlmostEqual(ov["outro_detik"], 1.5, places=2)
            self.assertFalse(ov["subtitle_aktif"])

            rencana = {
                "proyek": "uji_t5",
                "algoritma": "baru",
                "audio": narasi,
                "durasi_audio": 2.5,
                "slot": slots,
                "overlay": ov,
            }
            out_mp4 = rakit_dari_rencana(
                rencana,
                folder_proyek,
                self.cfg,
                folder_utama=folder_utama,
                bgm_override=bgm,
            )
            self.assertTrue(os.path.exists(out_mp4))

            probe = subprocess.run(
                [
                    "ffprobe", "-v", "error",
                    "-show_entries", "stream=codec_type,width,height,duration:format=duration",
                    "-of", "json", out_mp4,
                ],
                check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
            )
            meta = json.loads(probe.stdout)
            streams = {s["codec_type"]: s for s in meta["streams"]}
            self.assertEqual(streams["video"]["width"], 1080)
            self.assertEqual(streams["video"]["height"], 1920)
            dur_v = float(streams["video"]["duration"])
            dur_a = float(streams["audio"]["duration"])
            self.assertAlmostEqual(dur_v, 4.0, delta=0.12)
            self.assertAlmostEqual(dur_a, 4.0, delta=0.15)

            loud = ukur_loudness_ebur128(out_mp4)
            self.assertIsNotNone(loud["integrated_lufs"])
            self.assertGreaterEqual(loud["integrated_lufs"], -18.0)
            self.assertLessEqual(loud["integrated_lufs"], -10.0)


if __name__ == "__main__":
    unittest.main()
