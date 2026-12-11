"""Pengujian unit dan integrasi untuk Tahap 3 (pemahaman footage)."""

import glob
import json
import os
import sys
import tempfile
import unittest

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from editor.analisis import analisis_pemahaman_footage, analisis_semua_frame
from editor.cache import ManajerCache
from editor.footage import buat_contact_sheet_semua_video
from editor.konfigurasi import Konfigurasi


class TestTahap3PemahamanFootage(unittest.TestCase):
    def test_saring_kosong_buram_duplikat_dan_foto_referensi(self):
        # Uji pada frame sintetis/nyata: 1 frame produk (dari cache projek1 bila ada,
        # atau gambar berpola tajam), 1 frame kosong/gelap, 1 frame buram, dan 2 unit identik.
        contoh_nyata = sorted(glob.glob(os.path.join(ROOT, "projek1", "_cache", "frames", "*", "f_00036.jpg")))
        with tempfile.TemporaryDirectory() as tmp:
            v1 = os.path.join(tmp, "v1.mp4")
            v2 = os.path.join(tmp, "v2.mp4")
            ref_path = os.path.join(tmp, "produk.jpg")
            with open(v1, "wb") as f:
                f.write(b"v1")
            with open(v2, "wb") as f:
                f.write(b"v2")

            # Buat gambar tajam + duplikatnya + gambar gelap + gambar putih kosong
            f_tajam = os.path.join(tmp, "tajam.jpg")
            if contoh_nyata:
                img_tajam = cv2.imread(contoh_nyata[0])
            else:
                img_tajam = np.zeros((384, 216, 3), dtype=np.uint8)
                cv2.rectangle(img_tajam, (40, 60), (176, 320), (130, 130, 140), -1)
                for y in range(60, 320, 8):
                    cv2.line(img_tajam, (40, y), (176, y), (90, 90, 100), 1)
            cv2.imwrite(f_tajam, img_tajam)
            cv2.imwrite(ref_path, img_tajam)

            f_buram = os.path.join(tmp, "buram.jpg")
            img_buram = cv2.GaussianBlur(img_tajam, (51, 51), 20)
            cv2.imwrite(f_buram, img_buram)

            f_kosong = os.path.join(tmp, "kosong.jpg")
            img_kosong = np.full((384, 216, 3), 252, dtype=np.uint8)
            cv2.imwrite(f_kosong, img_kosong)

            f_gelap = os.path.join(tmp, "gelap.jpg")
            img_gelap = np.full((384, 216, 3), 5, dtype=np.uint8)
            cv2.imwrite(f_gelap, img_gelap)

            # v1 punya 3 unit: tajam (0..2s), gelap+kosong (2..4s), buram (4..6s)
            paths_v1 = [f_tajam, f_tajam, f_tajam, f_tajam, f_gelap, f_kosong, f_gelap, f_kosong, f_buram, f_buram, f_buram, f_buram]
            # v2 identik dengan unit 0 di v1 -> harus terdeteksi sebagai duplikat
            paths_v2 = [f_tajam, f_tajam, f_tajam, f_tajam]

            cfg = Konfigurasi()
            cache = ManajerCache(tmp, aktif=True)
            info_video, _ = analisis_semua_frame(
                [v1, v2], [paths_v1, paths_v2], [6.0, 2.0], cfg, cache=None
            )
            units = [
                {"video": 0, "a": 0.0, "b": 2.0},
                {"video": 0, "a": 2.0, "b": 4.0},
                {"video": 0, "a": 4.0, "b": 6.0},
                {"video": 1, "a": 0.0, "b": 2.0},
            ]
            cuts = [[], []]

            pemahaman, dari_cache = analisis_pemahaman_footage(
                video_sah=[v1, v2],
                paths_per_video=[paths_v1, paths_v2],
                info_video=info_video,
                units=units,
                cuts=cuts,
                nama_produk="grey formal trousers",
                daftar_bukti_proyek=["detail bahan"],
                ref_produk_path=ref_path,
                cfg=cfg,
                cache=cache,
            )
            self.assertFalse(dari_cache)
            self.assertTrue(pemahaman["memakai_foto_referensi"])
            u_list = pemahaman["unit"]
            self.assertEqual(len(u_list), 4)

            # Unit 0 atau Unit 3 dipertahankan layak; kembarannya ditandai duplikat (cos ~ 1.0)
            self.assertTrue(u_list[0]["layak"] or u_list[3]["layak"])
            self.assertTrue(u_list[0]["duplikat"] or u_list[3]["duplikat"])
            dup_u = u_list[3] if u_list[3]["duplikat"] else u_list[0]
            self.assertGreaterEqual(dup_u["kemiripan_maks"], 0.99)

            # Unit 1 (gelap+kosong) & Unit 2 (buram) harus tersaring
            self.assertFalse(u_list[1]["layak"])
            self.assertTrue("gelap" in u_list[1]["alasan_saring"] or "kosong" in u_list[1]["alasan_saring"])
            self.assertFalse(u_list[2]["layak"])
            self.assertIn("buram", u_list[2]["alasan_saring"])

            # Kemiripan foto referensi tinggi pada frame tajam
            self.assertGreater(pemahaman["frame_per_video"][0][0]["kemiripan_ref_produk"], 0.9)

            # Panggil ulang -> harus hit cache
            pemahaman2, dari_cache2 = analisis_pemahaman_footage(
                video_sah=[v1, v2],
                paths_per_video=[paths_v1, paths_v2],
                info_video=info_video,
                units=units,
                cuts=cuts,
                nama_produk="grey formal trousers",
                daftar_bukti_proyek=["detail bahan"],
                ref_produk_path=ref_path,
                cfg=cfg,
                cache=cache,
            )
            self.assertTrue(dari_cache2)
            self.assertEqual(pemahaman2["ringkasan"], pemahaman["ringkasan"])

            # Contact sheet HTML harus terbuat dan valid
            cs_paths = buat_contact_sheet_semua_video(
                tmp, [v1, v2], [paths_v1, paths_v2], pemahaman, pakai_relpath=False
            )
            self.assertEqual(len(cs_paths), 2)
            for p_html in cs_paths:
                self.assertTrue(os.path.exists(p_html))
                with open(p_html, encoding="utf-8") as f:
                    isi = f.read()
                self.assertIn("Contact Sheet:", isi)
                self.assertIn("Daya Tarik", isi)

    def test_contact_sheet_projek1_tersedia(self):
        laporan_dir = os.path.join(ROOT, "projek1", "_laporan")
        if not os.path.isdir(laporan_dir):
            self.skipTest("_laporan belum dibuat")
        html_files = glob.glob(os.path.join(laporan_dir, "contact_sheet_*.html"))
        self.assertGreaterEqual(len(html_files), 2)
        for p in html_files:
            with open(p, encoding="utf-8") as f:
                isi = f.read()
            self.assertIn("Unit Adegan", isi)
            self.assertIn("Semua Sampel Frame", isi)


if __name__ == "__main__":
    unittest.main()
