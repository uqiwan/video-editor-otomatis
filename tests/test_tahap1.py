"""Pengujian unit dan integrasi untuk Tahap 1 (fondasi arsitektur)."""

import json
import os
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from editor.cache import ManajerCache, bersihkan_cache
from editor.exceptions import AudioAmbiguError, MediaError, ProyekError, RencanaError
from editor.konfigurasi import Konfigurasi
from editor.proyek import (
    muat_info_proyek,
    muat_rencana,
    selesaikan_audio,
    selesaikan_folder_proyek,
)


class TestKonfigurasiDanProyek(unittest.TestCase):
    def test_folder_tidak_ditemukan_melempar_proyek_error(self):
        with self.assertRaises(ProyekError):
            selesaikan_folder_proyek("folder_yang_pasti_tidak_ada_xyz", ROOT)

    def test_proyek_json_opsional_dan_produk_txt_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            with open(os.path.join(tmp, "produk.txt"), "w", encoding="utf-8") as f:
                f.write("men jumbo trousers\n")
            info = muat_info_proyek(tmp)
            self.assertEqual(info.nama_produk, "men jumbo trousers")
            self.assertEqual(info.daftar_bukti, [])

            with open(os.path.join(tmp, "proyek.json"), "w", encoding="utf-8") as f:
                json.dump(
                    {
                        "nama_produk": "celana jumbo pria",
                        "kategori_produk": "fashion",
                        "daftar_bukti": ["detail bahan", "jahitan"],
                        "hook_text": "Celana anti sesak!",
                        "cta_text": "Cek keranjang kiri bawah",
                        "bahasa": "id",
                        "pengaturan": {"durasi_maks": 4.5},
                    },
                    f,
                )
            info2 = muat_info_proyek(tmp)
            self.assertEqual(info2.nama_produk, "celana jumbo pria")
            self.assertEqual(info2.kategori_produk, "fashion")
            self.assertEqual(info2.daftar_bukti, ["detail bahan", "jahitan"])
            self.assertEqual(info2.hook_text, "Celana anti sesak!")
            self.assertEqual(info2.cta_text, "Cek keranjang kiri bawah")
            cfg = Konfigurasi()
            asing = cfg.terapkan_override(info2.pengaturan)
            self.assertEqual(asing, [])
            self.assertEqual(cfg.durasi_maks, 4.5)
            self.assertEqual(cfg.bahasa, "id")

    def test_audio_ambigu_tanpa_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            a1 = os.path.join(tmp, "a1.mp3")
            a2 = os.path.join(tmp, "a2.mp3")
            open(a1, "wb").close()
            open(a2, "wb").close()
            with self.assertRaises(MediaError):
                selesaikan_audio([], tmp)
            with self.assertRaises(AudioAmbiguError):
                selesaikan_audio([a1, a2], tmp)
            self.assertEqual(selesaikan_audio([a1, a2], tmp, "a2.mp3"), a2)

    def test_muat_rencana_tidak_valid(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(RencanaError):
                muat_rencana(os.path.join(tmp, "tidak_ada.json"))
            bad = os.path.join(tmp, "bad.json")
            with open(bad, "w") as f:
                f.write("{broken")
            with self.assertRaises(RencanaError):
                muat_rencana(bad)


class TestCache(unittest.TestCase):
    def test_cache_transkrip_dan_bersihkan(self):
        with tempfile.TemporaryDirectory() as tmp:
            audio = os.path.join(tmp, "narasi.mp3")
            with open(audio, "wb") as f:
                f.write(b"dummy-audio-1")
            cfg = Konfigurasi()
            cache = ManajerCache(tmp, aktif=True)
            cache.simpan_transkrip(audio, cfg, {"segments": [{"start": 0.0, "end": 1.0, "text": "tes"}]})
            self.assertIsNotNone(cache.muat_transkrip(audio, cfg))

            # Ubah pengaturan model -> cache miss
            cfg2 = Konfigurasi(model_whisper="medium")
            self.assertIsNone(cache.muat_transkrip(audio, cfg2))

            # Ubah isi/ukuran file -> cache miss
            with open(audio, "wb") as f:
                f.write(b"dummy-audio-berubah-ukuran")
            self.assertIsNone(cache.muat_transkrip(audio, cfg))

            terhapus = bersihkan_cache(tmp)
            self.assertTrue(any(p.endswith("_cache") for p in terhapus))
            self.assertFalse(os.path.exists(os.path.join(tmp, "_cache")))


class TestBaselineDanCLI(unittest.TestCase):
    def test_cli_help(self):
        h = subprocess.run(
            [sys.executable, os.path.join(ROOT, "edit.py"), "--help"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        self.assertEqual(h.returncode, 0)
        for flag in ("--folder", "--audio", "--tanpa-cache", "--hanya-rencana", "--render-dari-rencana", "--bersih"):
            self.assertIn(flag, h.stdout)

    def test_rencana_projek1_cocok_baseline(self):
        rencana_path = os.path.join(ROOT, "projek1", "rencana.json")
        log_lama_path = os.path.join(ROOT, "_baseline", "projek1_log.txt")
        if not (os.path.exists(rencana_path) and os.path.exists(log_lama_path)):
            self.skipTest("rencana.json atau _baseline/projek1_log.txt belum ada")

        with open(rencana_path, encoding="utf-8") as f:
            rencana = json.load(f)
        if rencana.get("algoritma") != "lama":
            self.skipTest("rencana.json saat ini memakai algoritma baru (Tahap 2+)")

        with open(log_lama_path, encoding="utf-8") as f:
            log_lama = f.read()

        pola = re.findall(r"(?:HOOK|\d+)\s+->\s+(.+?)\s+\[(\d+\.\d+)-(\d+\.\d+) dtk\]", log_lama)
        self.assertEqual(len(pola), len(rencana["slot"]))
        for (vfile, s_mulai, s_akhir), slot in zip(pola, rencana["slot"]):
            self.assertEqual(slot["video_file"], vfile)
            self.assertAlmostEqual(slot["sumber_mulai"], float(s_mulai), places=1)
            self.assertAlmostEqual(slot["sumber_mulai"] + slot["sumber_durasi"], float(s_akhir), places=1)


if __name__ == "__main__":
    unittest.main()
