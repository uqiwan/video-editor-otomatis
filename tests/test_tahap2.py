"""Pengujian unit dan integrasi untuk Tahap 2 (pemahaman narasi dan durasi dinamis)."""

import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from editor.konfigurasi import Konfigurasi
from editor.narasi import PERAN_URUT, segmentasi_dinamis
from editor.proyek import InfoProyek


class TestTahap2SegmentasiDanPeran(unittest.TestCase):
    def _buat_kata(self, kalimat_kata, dur_kata=0.32, jeda=0.05):
        t = 0.0
        hasil = []
        for idx, k in enumerate(kalimat_kata):
            if isinstance(k, tuple):
                w, gap = k
            else:
                w, gap = k, jeda
            hasil.append({"word": w, "start": t, "end": t + dur_kata})
            t += dur_kata + gap
        return hasil, t

    def test_hook_maks_3_detik_dan_total_durasi_presisi(self):
        # Kalimat pertama sangat panjang tanpa tanda baca -> hook harus dipotong <= 3.0 detik
        kata_panjang = [
            "Pernah", "nggak", "sih", "kamu", "merasa", "celana", "kerja",
            "yang", "biasa", "dipakai", "seharian", "terasa", "sempit",
            "dan", "gampang", "robek.",
        ]
        words_id, total_t = self._buat_kata(kata_panjang, dur_kata=0.32, jeda=0.06)
        dur_audio = round(total_t + 0.5, 2)
        data = {
            "seg_id": [{"start": 0.0, "end": dur_audio, "text": " ".join(kata_panjang), "words": words_id}],
            "seg_en": [{"start": 0.0, "end": dur_audio, "text": "Have you ever felt work pants feel tight and rip easily.", "words": []}],
        }
        cfg = Konfigurasi()
        slots = segmentasi_dinamis(data, dur_audio, cfg)
        self.assertGreaterEqual(len(slots), 2)
        dur_hook = slots[0]["akhir"] - slots[0]["mulai"]
        self.assertLessEqual(dur_hook, 3.0)
        self.assertGreaterEqual(dur_hook, 1.0)
        self.assertAlmostEqual(sum(s["akhir"] - s["mulai"] for s in slots), cfg.snap(dur_audio), places=3)
        self.assertEqual(slots[0]["peran_alur"], "Hook")

    def test_alur_peran_label_bukti_dan_kepadatan_indonesia(self):
        kalimat = [
            ("Capai", 0.04), ("nggak", 0.04), ("sih?", 0.40),
            ("Cari", 0.04), ("celana", 0.04), ("formal", 0.04), ("jumbo,", 0.25),
            ("tapi", 0.04), ("malah", 0.04), ("sesak", 0.04), ("dan", 0.04), ("gampang", 0.04), ("robek.", 0.42),
            ("Nih,", 0.08), ("kenalin", 0.04), ("celana", 0.04), ("jumbo", 0.04), ("terbaik.", 0.40),
            ("Bahannya", 0.04), ("tebal", 0.04), ("adem,", 0.30),
            ("jahitannya", 0.04), ("super", 0.04), ("kuat.", 0.40),
            ("Bikin", 0.04), ("tampilan", 0.04), ("makin", 0.04), ("rapi", 0.04), ("setiap", 0.04), ("saat.", 0.42),
            ("Langsung", 0.04), ("cek", 0.04), ("keranjang", 0.04), ("kiri", 0.04), ("bawah", 0.04), ("ya.", 0.10),
        ]
        words_id, total_t = self._buat_kata(kalimat, dur_kata=0.30)
        dur_audio = round(total_t, 2)
        data = {
            "seg_id": [{"start": 0.0, "end": dur_audio, "text": "", "words": words_id}],
            "seg_en": [{"start": 0.0, "end": dur_audio, "text": "Tired? formal jumbo pants tight material stitching neat cart.", "words": []}],
        }
        cfg = Konfigurasi()
        info = InfoProyek(folder=".", nama="uji", daftar_bukti=["karet pinggang"])
        slots = segmentasi_dinamis(data, dur_audio, cfg, info_proyek=info)

        peran_ditemukan = [s["peran_alur"] for s in slots]
        self.assertEqual(peran_ditemukan[0], "Hook")
        self.assertIn("Masalah", peran_ditemukan)
        self.assertIn("Solusi", peran_ditemukan)
        self.assertIn("Bukti", peran_ditemukan)
        self.assertEqual(peran_ditemukan[-1], "CTA")
        for s in slots:
            self.assertIn(s["peran_alur"], PERAN_URUT)
            self.assertEqual(s["metode_peran"], "aturan")
            # Kepadatan dihitung dari kata teks_asli (Indonesia)
            kata_id_count = len(s["teks_asli"].split())
            expected_density = round(kata_id_count / (s["akhir"] - s["mulai"]), 2)
            self.assertAlmostEqual(s["kepadatan_kata"], expected_density, places=2)

        semua_label = {lb for s in slots for lb in s["label_bukti"]}
        self.assertIn("bahan", semua_label)
        self.assertIn("jahitan", semua_label)
        self.assertIn("ajakan_pembelian", semua_label)

    def test_llm_fallback_jujur_tanpa_api_key(self):
        words_id, total_t = self._buat_kata([("Halo", 0.05), ("guys!", 0.4), ("Cek", 0.05), ("keranjang", 0.05), ("sekarang.", 0.1)])
        data = {
            "seg_id": [{"start": 0.0, "end": total_t, "text": "", "words": words_id}],
            "seg_en": [{"start": 0.0, "end": total_t, "text": "Hello guys check cart now.", "words": []}],
        }
        cfg = Konfigurasi(gunakan_llm=True, llm_api_key_env="KEY_YANG_TIDAK_ADA_XYZ")
        slots = segmentasi_dinamis(data, total_t, cfg)
        self.assertTrue(all(s["metode_peran"] == "aturan" for s in slots))

    def test_rencana_projek1_tahap2_valid(self):
        rencana_path = os.path.join(ROOT, "projek1", "rencana.json")
        if not os.path.exists(rencana_path):
            self.skipTest("rencana.json belum ada")
        with open(rencana_path, encoding="utf-8") as f:
            rencana = json.load(f)
        if rencana.get("algoritma") == "lama":
            self.skipTest("rencana.json sedang dalam mode lama")
        slots = rencana["slot"]
        self.assertGreaterEqual(len(slots), 5)
        self.assertLessEqual(slots[0]["durasi"], 3.0)
        self.assertEqual(slots[0]["peran_alur"], "Hook")
        self.assertAlmostEqual(sum(s["durasi"] for s in slots), rencana["durasi_audio"], places=2)
        for s in slots:
            self.assertTrue(s["teks_asli"])
            self.assertTrue(s["teks_terjemahan"])
            self.assertTrue(s["kata"])
            self.assertIn(s["peran_alur"], PERAN_URUT)


if __name__ == "__main__":
    unittest.main()
