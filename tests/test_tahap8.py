"""Uji Tahap 8: Preset konfigurasi, laporan proyek, Varian A/B, antrean batch, Web API & E2E 3 produk nyata."""

import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

AKAR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if AKAR not in sys.path:
    sys.path.insert(0, AKAR)

from editor.cli import _bangun_parser, main as cli_main
from editor.konfigurasi import PRESET_KATEGORI_PRODUK, Konfigurasi
from editor.produksi import (
    buat_laporan_proyek,
    buat_rencana_varian,
    ekspor_varian_ab,
    jalankan_batch,
)
from editor.proyek import muat_info_proyek, simpan_rencana, terapkan_preset_proyek
from editor.web import AplikasiWebEditor, _buat_handler


def _probe_video(path: str) -> tuple[int, int, float]:
    out = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries", "stream=width,height:format=duration",
        "-of", "json", path,
    ]).decode("utf-8")
    d = json.loads(out)
    s = d["streams"][0]
    dur = float(d["format"]["duration"])
    return int(s["width"]), int(s["height"]), dur


def _buat_suara_nyata(teks: str, output_wav: str) -> None:
    """Buat file audio narasi Bahasa Indonesia nyata (via macOS TTS Damayanti -> WAV)."""
    aiff_tmp = output_wav + ".aiff"
    res = subprocess.run(["say", "-v", "Damayanti", "-o", aiff_tmp, teks], capture_output=True)
    if res.returncode == 0 and os.path.exists(aiff_tmp):
        subprocess.run(
            ["ffmpeg", "-y", "-i", aiff_tmp, "-ar", "44100", "-ac", "1", output_wav],
            check=True,
            capture_output=True,
        )
        os.remove(aiff_tmp)
        return
    # Fallback jika voice Damayanti tidak tersedia di environment
    subprocess.run([
        "ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=7.5",
        "-ar", "44100", "-ac", "1", output_wav,
    ], check=True, capture_output=True)


def _potong_klip_nyata(sumber_mp4: str, mulai: float, durasi: float, tujuan_mp4: str) -> None:
    subprocess.run([
        "ffmpeg", "-y", "-ss", f"{mulai:.2f}", "-t", f"{durasi:.2f}",
        "-i", sumber_mp4, "-c", "copy", tujuan_mp4,
    ], check=True, capture_output=True)


def _buat_bgm_nyata(freq: int, path_wav: str) -> None:
    subprocess.run([
        "ffmpeg", "-y", "-f", "lavfi", "-i", f"sine=frequency={freq}:duration=15",
        "-af", "volume=0.35", "-ar", "44100", "-ac", "2", path_wav,
    ], check=True, capture_output=True)


class TestTahap8(unittest.TestCase):
    def test_preset_konfigurasi_dan_laporan_proyek(self):
        self.assertIn("fashion", PRESET_KATEGORI_PRODUK)
        self.assertIn("skincare", PRESET_KATEGORI_PRODUK)
        self.assertIn("elektronik", PRESET_KATEGORI_PRODUK)

        with tempfile.TemporaryDirectory() as tmp:
            fp = os.path.join(tmp, "produk_skin")
            os.makedirs(fp, exist_ok=True)
            with open(os.path.join(fp, "proyek.json"), "w", encoding="utf-8") as f:
                json.dump({
                    "nama_produk": "Serum Niacinamide Glow",
                    "preset": "skincare",
                    "hook_varian": ["KULIT KUSAM BIKIN GA PEDE?", "SERUM GLOWING 7 HARI!"],
                }, f)

            info = muat_info_proyek(fp)
            self.assertEqual(info.kategori_produk, "Skincare & Kecantikan")
            self.assertIn("brand_kemasan", info.daftar_bukti)
            self.assertEqual(len(info.hook_varian), 2)

            fp2 = os.path.join(tmp, "produk_gadget")
            os.makedirs(fp2, exist_ok=True)
            info2 = terapkan_preset_proyek(muat_info_proyek(fp2), "elektronik")
            self.assertEqual(info2.kategori_produk, "Elektronik & Gadget")

            rencana_dummy = {
                "proyek": "produk_skin",
                "algoritma": "baru",
                "audio": os.path.join(fp, "narasi.wav"),
                "durasi_audio": 6.0,
                "produk": {
                    "nama_produk": "Serum Niacinamide Glow",
                    "kategori_produk": "Skincare & Kecantikan",
                    "daftar_bukti": info.daftar_bukti,
                    "preset": "skincare",
                },
                "video_sumber": [{"id": 0, "file": "klip1.mp4", "path": os.path.join(fp, "klip1.mp4"), "durasi": 10.0}],
                "ringkasan": {"peringatan_pemilihan": ["Bukti 'brand_kemasan' tidak ditemukan"]},
                "overlay": {"hook_text": "KULIT KUSAM?", "cta_jenis": "keranjang", "outro_detik": 0.5, "durasi_video_total": 6.5},
                "slot": [
                    {
                        "indeks": 0, "mulai": 0.0, "akhir": 2.5, "durasi": 2.5,
                        "peran_alur": "Hook", "jenis_bidikan": "action", "video_file": "klip1.mp4",
                        "skor": {"skor_akhir": 0.85, "daya_tarik": 0.9}, "label_bukti": [], "alasan": "Gerakan aktif",
                    },
                    {
                        "indeks": 1, "mulai": 2.5, "akhir": 6.0, "durasi": 3.5,
                        "peran_alur": "CTA", "jenis_bidikan": "close-up", "video_file": "klip1.mp4",
                        "skor": {"skor_akhir": 0.72, "kejelasan": 0.8}, "label_bukti": ["tekstur"], "alasan": "Jelas",
                        "level": 2, "pakai_ulang_slot": True,
                    },
                ],
            }
            lap = buat_laporan_proyek(rencana_dummy, fp, loudness={"integrated_lufs": -14.2, "lra_lu": 3.1})
            self.assertTrue(os.path.exists(lap["json_path"]))
            self.assertTrue(os.path.exists(lap["html_path"]))
            self.assertEqual(lap["distribusi_bidikan"]["action"], 1)
            self.assertEqual(lap["ringkasan"]["slot_dipakai_ulang"], 1)
            self.assertGreaterEqual(len(lap["peringatan"]), 2)

    def test_end_to_end_3_produk_berbeda_batch_dan_varian_ab(self):
        from editor.konfigurasi import FOLDER_BANK_FOOTAGE_DEFAULT, FOLDER_WORKSPACE_DEFAULT

        kandidat_f1 = [
            os.path.join(FOLDER_WORKSPACE_DEFAULT, "projek_001", "2026-12-10 11.55.43.mp4"),
            os.path.join(AKAR, "projek1", "2026-12-10 11.55.43.mp4"),
        ]
        kandidat_f2 = [
            os.path.join(FOLDER_WORKSPACE_DEFAULT, "projek_001", "2026-12-10 11.57.58.mp4"),
            os.path.join(AKAR, "projek1", "2026-12-10 11.57.58.mp4"),
        ]
        kandidat_u = [
            os.path.join(FOLDER_BANK_FOOTAGE_DEFAULT, "video.mp4"),
            os.path.join(AKAR, "video.mp4"),
        ]
        v_f1 = next((p for p in kandidat_f1 if os.path.exists(p) and os.access(p, os.R_OK)), None)
        v_f2 = next((p for p in kandidat_f2 if os.path.exists(p) and os.access(p, os.R_OK)), None)
        v_umum = next((p for p in kandidat_u if os.path.exists(p) and os.access(p, os.R_OK)), None)

        def _siapkan_klip(sumber: str | None, mulai: float, tujuan: str, warna: str, geser_x: int) -> None:
            if sumber:
                _potong_klip_nyata(sumber, mulai, 8.0, tujuan)
                return
            subprocess.run([
                "ffmpeg", "-y",
                "-f", "lavfi", "-i", f"testsrc2=size=360x640:rate=25:duration=8",
                "-vf", f"drawbox=x='mod(t*80+{geser_x},260)':y=200:w=90:h=160:color={warna}@0.9:t=fill",
                "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", tujuan,
            ], check=True, capture_output=True)

        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = os.path.join(tmp, "ws")
            out_dir = os.path.join(tmp, "siap_upload")
            bgm_dir = os.path.join(tmp, "bgm")
            os.makedirs(ws_dir, exist_ok=True)
            os.makedirs(out_dir, exist_ok=True)
            os.makedirs(bgm_dir, exist_ok=True)
            _buat_bgm_nyata(220, os.path.join(bgm_dir, "bgm_1_enerjik.wav"))
            _buat_bgm_nyata(330, os.path.join(bgm_dir, "bgm_2_santai.wav"))

            # Produk 1: Fashion (Celana Jumbo)
            p1 = os.path.join(ws_dir, "prod_fashion")
            os.makedirs(p1, exist_ok=True)
            _siapkan_klip(v_f1, 0.0, os.path.join(p1, "klip_f1.mp4"), "yellow", 10)
            _siapkan_klip(v_f2, 0.0, os.path.join(p1, "klip_f2.mp4"), "cyan", 120)
            _buat_suara_nyata(
                "Paha besar susah cari celana? Nih kenalin celana Riliza bahan tebal jahitan rapi. Cek keranjang kiri bawah!",
                os.path.join(p1, "narasi.wav"),
            )
            with open(os.path.join(p1, "proyek.json"), "w", encoding="utf-8") as f:
                json.dump({
                    "nama_produk": "Celana Jumbo Riliza",
                    "preset": "fashion",
                    "hook_varian": ["PAHA BESAR SUSAH CARI CELANA?", "CELANA KERJA SUPER MELAR!"],
                }, f)

            # Produk 2: Elektronik
            p2 = os.path.join(ws_dir, "prod_elektronik")
            os.makedirs(p2, exist_ok=True)
            _siapkan_klip(v_umum, 0.0, os.path.join(p2, "klip_e1.mp4"), "red", 40)
            _siapkan_klip(v_umum, 28.0, os.path.join(p2, "klip_e2.mp4"), "blue", 170)
            _buat_suara_nyata(
                "Baterai cepat habis saat kerja? Kenalin charger mini super ngebut, desain ringkas dan awet. Klik keranjang sekarang!",
                os.path.join(p2, "narasi.wav"),
            )
            with open(os.path.join(p2, "proyek.json"), "w", encoding="utf-8") as f:
                json.dump({
                    "nama_produk": "Mini Charger 65W",
                    "preset": "elektronik",
                    "hook_varian": ["CHARGER LAMBAT BIKIN KESAL?", "NGEBUS KILAT 65 WATT!"],
                }, f)

            # Produk 3: Skincare
            p3 = os.path.join(ws_dir, "prod_skincare")
            os.makedirs(p3, exist_ok=True)
            _siapkan_klip(v_umum, 55.0, os.path.join(p3, "klip_s1.mp4"), "magenta", 70)
            _siapkan_klip(v_umum, 85.0, os.path.join(p3, "klip_s2.mp4"), "green", 210)
            _buat_suara_nyata(
                "Kulit kusam bikin kurang percaya diri? Pakai serum vitamin C ini, cepat meresap dan kemasan praktis. Follow akun ini!",
                os.path.join(p3, "narasi.wav"),
            )
            with open(os.path.join(p3, "proyek.json"), "w", encoding="utf-8") as f:
                json.dump({
                    "nama_produk": "Serum Glow Vitamin C",
                    "preset": "skincare",
                }, f)

            # 1) Uji batch default (1 proyek = tepat 1 video otomatis masuk 1 folder out_dir)
            ring_tunggal = jalankan_batch(
                daftar_proyek=None,
                folder_utama=ws_dir,
                jumlah_varian=1,
                cli_overrides={"bgm_folder": bgm_dir, "folder_output": out_dir, "jumlah_worker_render": 2},
            )
            self.assertEqual(ring_tunggal["total"], 3)
            self.assertEqual(ring_tunggal["sukses"], 3)
            self.assertEqual(ring_tunggal["gagal"], 0)
            for item in ring_tunggal["proyek"]:
                self.assertEqual(os.path.dirname(item["output_path"]), os.path.abspath(out_dir))
                self.assertEqual(os.path.basename(item["output_path"]), f"hasil_{item['proyek']}.mp4")

            # 2) Uji varian A/B pada salah satu proyek (hasil_..._v1.mp4 & _v2.mp4 terpusat di out_dir)
            var_res = ekspor_varian_ab(
                p1,
                jumlah_varian=2,
                cli_overrides={"bgm_folder": bgm_dir, "folder_output": out_dir, "jumlah_worker_render": 2},
            )
            self.assertEqual(len(var_res["varian"]), 2)
            v1, v2 = var_res["varian"][0], var_res["varian"][1]
            self.assertNotEqual(v1["file"], v2["file"])
            self.assertNotEqual(v1["bgm_file"], v2["bgm_file"])
            for vv in (v1, v2):
                self.assertEqual(os.path.dirname(vv["output_path"]), os.path.abspath(out_dir))
                w, h, dur = _probe_video(vv["output_path"])
                self.assertEqual((w, h), (1080, 1920))
                self.assertGreater(dur, 4.0)

    def test_web_endpoint_tahap8_dan_cli_flags(self):
        ap = _bangun_parser()
        args = ap.parse_args(["--batch", "projek1", "projek2", "--varian", "2", "--preset", "fashion"])
        self.assertEqual(args.batch, ["projek1", "projek2"])
        self.assertEqual(args.varian, 2)
        self.assertEqual(args.preset, "fashion")

        with tempfile.TemporaryDirectory() as tmp:
            fp = os.path.join(tmp, "projek_uji")
            os.makedirs(fp, exist_ok=True)
            audio_p = os.path.join(fp, "narasi.wav")
            vid1_p = os.path.join(fp, "klip1.mp4")
            vid2_p = os.path.join(fp, "klip2.mp4")
            subprocess.run(["ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=4", audio_p], check=True, capture_output=True)
            subprocess.run(["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=blue:s=360x640:d=5", vid1_p], check=True, capture_output=True)
            subprocess.run(["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=red:s=360x640:d=5", vid2_p], check=True, capture_output=True)

            rencana = {
                "versi_skema": 2,
                "proyek": "projek_uji",
                "algoritma": "baru",
                "audio": audio_p,
                "durasi_audio": 4.0,
                "produk": {"nama_produk": "Produk Tes", "kategori_produk": "Umum", "daftar_bukti": ["detail_produk"], "hook_varian": ["HOOK A", "HOOK B"]},
                "pengaturan": Konfigurasi().ke_dict(),
                "ringkasan": {"jumlah_slot": 2, "potongan_adegan_dipakai_ulang": 0, "durasi_total": 4.0},
                "video_sumber": [
                    {"id": 0, "file": "klip1.mp4", "path": vid1_p, "durasi": 5.0},
                    {"id": 1, "file": "klip2.mp4", "path": vid2_p, "durasi": 5.0},
                ],
                "overlay": {"hook_text": "HOOK A", "hook_aktif": True, "hook_akhir": 2.0, "cta_aktif": True, "cta_jenis": "keranjang", "cta_text": "Cek keranjang!", "cta_mulai": 2.0, "cta_akhir": 4.5, "outro_detik": 0.5, "durasi_video_total": 4.5},
                "slot": [
                    {
                        "indeks": 0, "mulai": 0.0, "akhir": 2.0, "durasi": 2.0,
                        "teks_asli": "Hook", "teks_terjemahan": "Hook", "padat": False, "kata": [],
                        "video_id": 0, "video_file": "klip1.mp4", "video_path": vid1_p,
                        "sumber_mulai": 0.0, "sumber_durasi": 2.0, "faktor_slowmo": 1.0,
                        "arah_zoom": "in", "kekuatan_zoom": 0.2, "level": 1, "unit": 0, "bin": 0,
                        "jenis_bidikan": "action", "peran_alur": "Hook", "label_bukti": [],
                        "kandidat_alternatif": [{"video_id": 1, "video_file": "klip2.mp4", "video_path": vid2_p, "sumber_mulai": 0.5, "sumber_durasi": 2.0, "alasan": "Alt hook"}],
                        "overlay": {"hook_text": "HOOK A", "cta_text": None, "subtitle": None}, "terkunci": False,
                    },
                    {
                        "indeks": 1, "mulai": 2.0, "akhir": 4.0, "durasi": 2.0,
                        "teks_asli": "Cek keranjang", "teks_terjemahan": "Check cart", "padat": False, "kata": [],
                        "video_id": 1, "video_file": "klip2.mp4", "video_path": vid2_p,
                        "sumber_mulai": 0.0, "sumber_durasi": 2.0, "faktor_slowmo": 1.0,
                        "arah_zoom": "out", "kekuatan_zoom": 0.15, "level": 1, "unit": 1, "bin": 0,
                        "jenis_bidikan": "close-up", "peran_alur": "CTA", "label_bukti": ["detail_produk"],
                        "kandidat_alternatif": [{"video_id": 0, "video_file": "klip1.mp4", "video_path": vid1_p, "sumber_mulai": 1.0, "sumber_durasi": 2.0, "alasan": "Alt bukti"}],
                        "overlay": {"hook_text": None, "cta_text": "Cek keranjang!", "subtitle": None}, "terkunci": False,
                    },
                ],
            }
            simpan_rencana(rencana, os.path.join(fp, "rencana.json"))

            # Uji buat_rencana_varian & ekspor_varian_ab
            rv2, _, meta2 = buat_rencana_varian(rencana, 2, fp, Konfigurasi())
            self.assertEqual(meta2["versi"], "v2")
            self.assertEqual(rv2["overlay"]["hook_text"], "HOOK B")
            self.assertEqual(rv2["slot"][0]["video_file"], "klip2.mp4")

            app = AplikasiWebEditor(folder_utama=tmp, proyek_awal="projek_uji")
            handler_cls = _buat_handler(app)

            class _MemSocket:
                def __init__(self, raw_req: bytes):
                    self._r = io.BytesIO(raw_req)
                    self._w = io.BytesIO()
                def makefile(self, mode: str, *args, **kwargs):
                    return self._r if "r" in mode else self._w
                def sendall(self, data: bytes) -> None:
                    self._w.write(data)

            def _req(method: str, path: str, body: dict | None = None):
                hdr = {"Host": "127.0.0.1:8765"}
                payload = b""
                if body is not None:
                    payload = json.dumps(body).encode("utf-8")
                    hdr["Content-Type"] = "application/json"
                    hdr["Content-Length"] = str(len(payload))
                raw_req = ("\r\n".join([f"{method} {path} HTTP/1.1"] + [f"{k}: {v}" for k, v in hdr.items()]) + "\r\n\r\n").encode("utf-8") + payload
                sock = _MemSocket(raw_req)
                handler_cls(sock, ("127.0.0.1", 12345), None)
                head, _, body_bytes = sock._w.getvalue().partition(b"\r\n\r\n")
                status = int(head.decode("utf-8", errors="ignore").split("\r\n")[0].split(" ", 2)[1])
                return status, body_bytes

            st, html_raw = _req("GET", "/")
            self.assertEqual(st, 200)
            html_str = html_raw.decode("utf-8")
            for m in ("btn-laporan", "btn-varian", "btn-batch", "modal-alat-bg", "bukaAlatVarian", "bukaAlatBatch"):
                self.assertIn(m, html_str)

            st, lap_raw = _req("GET", "/api/laporan?proyek=projek_uji")
            self.assertEqual(st, 200)
            self.assertEqual(json.loads(lap_raw)["proyek"], "projek_uji")

            st, var_raw = _req("POST", "/api/varian", {"proyek": "projek_uji", "jumlah": 2})
            self.assertEqual(st, 200)
            vdata = json.loads(var_raw)
            self.assertEqual(len(vdata["varian"]), 2)

            st, f_raw = _req("GET", f"/api/video?proyek=projek_uji&jenis=file&file={vdata['varian'][1]['file']}")
            self.assertEqual(st, 200)
            self.assertGreater(len(f_raw), 1000)

            # Uji CLI --laporan langsung
            rc = cli_main([fp, "--laporan"])
            self.assertEqual(rc, 0)

    def test_penamaan_otomatis_dan_output_tunggal_revisi(self):
        from editor.proyek import nama_proyek_berikutnya, pastikan_proyek_awal

        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = os.path.join(tmp, "02 Workspace Proyek")
            out_dir = os.path.join(tmp, "03 Siap Upload")
            os.makedirs(ws_dir, exist_ok=True)
            os.makedirs(out_dir, exist_ok=True)

            # Kosong -> otomatis projek_001 dan rekomendasi projek_002
            awal = pastikan_proyek_awal(ws_dir)
            self.assertEqual(awal, "projek_001")
            self.assertEqual(nama_proyek_berikutnya(ws_dir), "projek_002")

            app = AplikasiWebEditor(folder_utama=ws_dir, folder_output=out_dir)
            handler_cls = _buat_handler(app)

            class _MemSocket:
                def __init__(self, raw_req: bytes):
                    self._r = io.BytesIO(raw_req)
                    self._w = io.BytesIO()
                def makefile(self, mode: str, *args, **kwargs):
                    return self._r if "r" in mode else self._w
                def sendall(self, data: bytes) -> None:
                    self._w.write(data)

            def _req(method: str, path: str, body: dict | None = None):
                hdr = {"Host": "127.0.0.1:8765"}
                payload = b""
                if body is not None:
                    payload = json.dumps(body).encode("utf-8")
                    hdr["Content-Type"] = "application/json"
                    hdr["Content-Length"] = str(len(payload))
                raw_req = ("\r\n".join([f"{method} {path} HTTP/1.1"] + [f"{k}: {v}" for k, v in hdr.items()]) + "\r\n\r\n").encode("utf-8") + payload
                sock = _MemSocket(raw_req)
                handler_cls(sock, ("127.0.0.1", 12345), None)
                head, _, body_bytes = sock._w.getvalue().partition(b"\r\n\r\n")
                status = int(head.decode("utf-8", errors="ignore").split("\r\n")[0].split(" ", 2)[1])
                return status, body_bytes

            st, pr = _req("GET", "/api/proyek")
            self.assertEqual(st, 200)
            pobj = json.loads(pr)
            self.assertEqual(pobj["proyek_aktif"], "projek_001")
            self.assertEqual(pobj["rekomendasi_nama"], "projek_002")

            # Buat projek_002 lalu cek rekomendasi projek_003 dan buat custom
            st, _ = _req("POST", "/api/proyek/baru", {"nama": "projek_002"})
            self.assertEqual(st, 200)
            st, pr2 = _req("GET", "/api/proyek")
            self.assertEqual(json.loads(pr2)["rekomendasi_nama"], "projek_003")
            st, pr_cust = _req("POST", "/api/proyek/baru", {"nama": "custom_produk_unik"})
            self.assertEqual(st, 200)
            self.assertEqual(json.loads(pr_cust)["proyek"], "custom_produk_unik")

            # Isi media nyata ke projek_001 lalu uji Generate Video (auto-export 1 video) + Revisi Video (menimpa file yang sama)
            p1_dir = os.path.join(ws_dir, "projek_001")
            _buat_suara_nyata("Nih kenalin produk praktis sehari-hari. Cek keranjang kiri bawah!", os.path.join(p1_dir, "vo.wav"))
            subprocess.run([
                "ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=25:duration=6",
                "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", os.path.join(p1_dir, "klip.mp4"),
            ], check=True, capture_output=True)

            st, gen_raw = _req("POST", "/api/analisis", {"proyek": "projek_001", "ekspor_otomatis": True})
            self.assertEqual(st, 200)
            gen = json.loads(gen_raw)
            out_expected = os.path.join(out_dir, "hasil_projek_001.mp4")
            self.assertEqual(gen["output_path"], os.path.abspath(out_expected))
            self.assertTrue(os.path.exists(out_expected))
            mtime_awal = os.path.getmtime(out_expected)

            # Edit overlay -> Revisi Video menimpa file yang sama (tetap 1 file untuk projek_001)
            st, _ = _req("POST", "/api/overlay", {"proyek": "projek_001", "hook_text": "REVISI HOOK BARU"})
            self.assertEqual(st, 200)
            st, rev_raw = _req("POST", "/api/ekspor", {"proyek": "projek_001"})
            self.assertEqual(st, 200)
            rev = json.loads(rev_raw)
            self.assertEqual(rev["output_path"], os.path.abspath(out_expected))
            self.assertGreaterEqual(os.path.getmtime(out_expected), mtime_awal)
            files_out = [x for x in os.listdir(out_dir) if x.endswith(".mp4")]
            self.assertEqual(files_out, ["hasil_projek_001.mp4"])


if __name__ == "__main__":
    unittest.main()
