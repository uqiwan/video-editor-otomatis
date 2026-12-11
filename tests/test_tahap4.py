"""Pengujian unit dan integrasi untuk Tahap 4 (mesin pemilihan baru & storyboard)."""

import json
import os
import sys
import unittest

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from editor.konfigurasi import Konfigurasi
from editor.pemilihan import pilih_semua_baru


class TestTahap4PemilihanDanStoryboard(unittest.TestCase):
    def _buat_data_uji(self, n_units=6, n_slots=5):
        cfg = Konfigurasi()
        units = [{"video": u % 2, "a": float(u * 4), "b": float(u * 4 + 3.5)} for u in range(n_units)]
        n_frames_per_vid = 60
        F = {
            "off": [0, n_frames_per_vid],
            "nfr": [n_frames_per_vid, n_frames_per_vid],
            "durasi": [30.0, 30.0],
            "P_narasi": [[float(k) * 0.5 for k in range(n_frames_per_vid * 2 + 1)] for _ in range(n_slots)],
            "batas_produk": 0.4,
        }

        frames_v0, frames_v1 = [], []
        for k in range(n_frames_per_vid):
            # v0 bergantian close-up (tajam/lambat) & action
            is_act = k >= 24 and k < 36
            frames_v0.append({
                "indeks": k,
                "jenis_bidikan": "action" if is_act else "close-up",
                "skor_bidikan": {"wide": 0.05, "medium": 0.1, "close-up": 0.1 if is_act else 0.8, "action": 0.75 if is_act else 0.05},
                "isi_utama": "detail_bahan_jahitan",
                "skor_isi": {"detail_bahan_jahitan": 0.8, "tampak_keseluruhan": 0.2},
                "skor_bukti": {"bahan": 0.85, "jahitan": 0.75 if k < 24 else 0.2, "ukuran": 0.2},
                "skor_komponen": {
                    "daya_tarik_visual": 0.85 if is_act else 0.55,
                    "kejelasan_objek": 0.85,
                    "gerakan_aktivitas": 0.80 if is_act else 0.15,
                    "nilai_informasi": 0.80,
                    "kecocokan_produk": 0.90,
                },
                "layak": True,
            })
            # v1 berupa wide shot
            frames_v1.append({
                "indeks": k,
                "jenis_bidikan": "wide",
                "skor_bidikan": {"wide": 0.8, "medium": 0.1, "close-up": 0.05, "action": 0.05},
                "isi_utama": "produk_dikenakan_model",
                "skor_isi": {"produk_dikenakan_model": 0.85, "tampak_keseluruhan": 0.15},
                "skor_bukti": {"bahan": 0.3, "jahitan": 0.2, "ukuran": 0.85},
                "skor_komponen": {
                    "daya_tarik_visual": 0.65,
                    "kejelasan_objek": 0.78,
                    "gerakan_aktivitas": 0.45,
                    "nilai_informasi": 0.70,
                    "kecocokan_produk": 0.85,
                },
                "layak": True,
            })

        unit_list = []
        for ui, u in enumerate(units):
            v = u["video"]
            unit_list.append({
                "unit": ui,
                "video": v,
                "jenis_bidikan": "wide" if v == 1 else "close-up",
                "isi_utama": "produk_dikenakan_model" if v == 1 else "detail_bahan_jahitan",
                "kategori_bukti": ["ukuran"] if v == 1 else ["bahan"],
                "skor_bukti": {"bahan": 0.85 if v == 0 else 0.3},
                "alasan_saring": [],
                "layak": True,
                "duplikat": False,
            })

        pemahaman = {"unit": unit_list, "frame_per_video": [frames_v0, frames_v1]}
        rng = np.random.default_rng(42)
        emb0 = rng.normal(size=(n_frames_per_vid, 512)).astype(np.float32)
        emb0 /= np.linalg.norm(emb0, axis=1, keepdims=True)
        emb1 = rng.normal(size=(n_frames_per_vid, 512)).astype(np.float32)
        emb1 /= np.linalg.norm(emb1, axis=1, keepdims=True)
        return cfg, units, F, pemahaman, [emb0, emb1], ["/tmp/v0.mp4", "/tmp/v1.mp4"]

    def test_hook_hindari_closeup_lambat_variasi_bidikan_dan_3_alternatif(self):
        cfg, units, F, pemahaman, embeds, video_sah = self._buat_data_uji(n_units=6, n_slots=5)
        slots = [
            {"mulai": 0.0, "akhir": 2.0, "peran_alur": "Hook", "label_bukti": []},
            {"mulai": 2.0, "akhir": 4.0, "peran_alur": "Masalah", "label_bukti": ["ukuran"]},
            {"mulai": 4.0, "akhir": 6.5, "peran_alur": "Bukti", "label_bukti": ["bahan"]},
            {"mulai": 6.5, "akhir": 9.0, "peran_alur": "Keinginan", "label_bukti": []},
            {"mulai": 9.0, "akhir": 11.5, "peran_alur": "CTA", "label_bukti": []},
        ]
        pilihan, _, peringatan = pilih_semua_baru(
            slots, units, F, pemahaman, embeds, video_sah, cfg
        )
        self.assertEqual(len(pilihan), 5)
        self.assertEqual(peringatan, [])
        # Hook harus memilih action (bukan close-up lambat)
        self.assertNotEqual(pilihan[0]["jenis_bidikan"], "close-up")
        # Tidak boleh ada > 2 bidikan sejenis berturut-turut
        bid = [p["jenis_bidikan"] for p in pilihan]
        for idx in range(len(bid) - 2):
            self.assertFalse(bid[idx] == bid[idx + 1] == bid[idx + 2])
        # Setiap slot punya alasan dan maksimal 3 alternatif
        for p in pilihan:
            self.assertTrue(p["alasan"])
            self.assertLessEqual(len(p["kandidat_alternatif"]), 3)
            self.assertGreaterEqual(len(p["kandidat_alternatif"]), 1)

    def test_peringatan_bukti_tidak_ditemukan(self):
        cfg, units, F, pemahaman, embeds, video_sah = self._buat_data_uji(n_units=4, n_slots=3)
        slots = [
            {"mulai": 0.0, "akhir": 2.0, "peran_alur": "Hook", "label_bukti": []},
            {"mulai": 2.0, "akhir": 4.0, "peran_alur": "Bukti", "label_bukti": ["resleting_anti_karat"]},
            {"mulai": 4.0, "akhir": 6.0, "peran_alur": "CTA", "label_bukti": []},
        ]
        _, _, peringatan = pilih_semua_baru(
            slots, units, F, pemahaman, embeds, video_sah, cfg
        )
        self.assertEqual(len(peringatan), 1)
        self.assertIn("resleting_anti_karat", peringatan[0])

    def test_solusi_kenalin_produk_prioritaskan_brand_kemasan(self):
        cfg, units, F, pemahaman, embeds, video_sah = self._buat_data_uji(n_units=6, n_slots=3)
        # Tandai unit 2 (v0, frame 16..23) sebagai kemasan/nametag bermerek
        for k in range(16, 24):
            pemahaman["frame_per_video"][0][k]["skor_brand"] = 0.95
            pemahaman["frame_per_video"][0][k]["skor_bukti"]["brand_kemasan"] = 0.95
        for v in (0, 1):
            for idx_f, f in enumerate(pemahaman["frame_per_video"][v]):
                if not (v == 0 and 16 <= idx_f < 24):
                    f["skor_brand"] = 0.10
                    f["skor_bukti"]["brand_kemasan"] = 0.10

        slots = [
            {"mulai": 0.0, "akhir": 2.0, "peran_alur": "Hook", "label_bukti": []},
            {"mulai": 2.0, "akhir": 4.0, "peran_alur": "Solusi", "teks_asli": "Nih, kenalin celana realiza.", "label_bukti": []},
            {"mulai": 4.0, "akhir": 6.0, "peran_alur": "CTA", "label_bukti": []},
        ]
        pilihan, _, peringatan = pilih_semua_baru(
            slots, units, F, pemahaman, embeds, video_sah, cfg
        )
        self.assertEqual(peringatan, [])
        self.assertEqual(pilihan[1]["video"], 0)
        self.assertGreaterEqual(pilihan[1]["skor_brand"], 0.9)
        self.assertIn("merek/kemasan/nametag", pilihan[1]["alasan"])

    def test_hook_wajib_gerakan_atau_aktivitas_dan_daya_tarik_tinggi(self):
        cfg, units, F, pemahaman, embeds, video_sah = self._buat_data_uji(n_units=6, n_slots=3)
        # Buat semua wide shot (v1) sangat tajam & jelas namun statis (gerakan=0.10),
        # sedangkan v0 hanya punya gerakan tinggi di frame 24..35 (action/demo)
        for f in pemahaman["frame_per_video"][1]:
            f["skor_komponen"]["kejelasan_objek"] = 0.98
            f["skor_komponen"]["kecocokan_produk"] = 0.98
            f["skor_komponen"]["daya_tarik_visual"] = 0.70
            f["skor_komponen"]["gerakan_aktivitas"] = 0.10
        slots = [
            {"mulai": 0.0, "akhir": 2.0, "peran_alur": "Hook", "label_bukti": []},
            {"mulai": 2.0, "akhir": 4.0, "peran_alur": "Bukti", "label_bukti": ["ukuran"]},
            {"mulai": 4.0, "akhir": 6.0, "peran_alur": "CTA", "label_bukti": []},
        ]
        pilihan, _, peringatan = pilih_semua_baru(
            slots, units, F, pemahaman, embeds, video_sah, cfg
        )
        self.assertEqual(peringatan, [])
        # Hook harus memilih klip aktif (gerakan >= 0.40, bukan wide statis)
        self.assertTrue(pilihan[0]["hook_aktif"])
        self.assertGreaterEqual(pilihan[0]["gerakan"], cfg.ambang_gerak_hook_min)
        self.assertIn("Hook atraktif", pilihan[0]["alasan"])

        # Jika seluruh footage dibuat statis, harus muncul peringatan jujur
        for v in (0, 1):
            for f in pemahaman["frame_per_video"][v]:
                f["jenis_bidikan"] = "wide"
                f["skor_bidikan"] = {"wide": 0.9, "medium": 0.05, "close-up": 0.03, "action": 0.02}
                f["skor_komponen"]["gerakan_aktivitas"] = 0.10
        _, _, peringatan_statis = pilih_semua_baru(
            slots, units, F, pemahaman, embeds, video_sah, cfg
        )
        self.assertTrue(any("minim gerakan" in p for p in peringatan_statis))

    def test_rencana_dan_storyboard_projek1_tahap4(self):
        rencana_path = os.path.join(ROOT, "projek1", "rencana.json")
        sb_path = os.path.join(ROOT, "projek1", "_laporan", "storyboard_projek1.html")
        if not (os.path.exists(rencana_path) and os.path.exists(sb_path)):
            self.skipTest("rencana.json atau storyboard_projek1.html belum ada")
        with open(rencana_path, encoding="utf-8") as f:
            rencana = json.load(f)
        if rencana.get("algoritma") == "lama":
            self.skipTest("rencana.json sedang dalam mode lama")

        slots = rencana["slot"]
        for s in slots:
            self.assertTrue(s.get("jenis_bidikan"))
            self.assertIn("bukti", s.get("skor") or {})
            self.assertIn("penalti_pengulangan", s.get("skor") or {})
            self.assertTrue(s.get("alasan"))
            self.assertEqual(len(s.get("kandidat_alternatif") or []), 3)

        # Tidak lebih dari 2 bidikan sejenis berturut-turut
        bid = [s["jenis_bidikan"] for s in slots]
        for idx in range(len(bid) - 2):
            self.assertFalse(bid[idx] == bid[idx + 1] == bid[idx + 2])

        with open(sb_path, encoding="utf-8") as f:
            html_isi = f.read()
        self.assertIn("Storyboard Uji:", html_isi)
        self.assertIn("3 Alternatif", html_isi)


if __name__ == "__main__":
    unittest.main()
