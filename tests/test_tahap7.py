"""Pengujian Tahap 7: operasi EDL, aturan sinkron & peringatan alur, kunci slot, preview cepat parsial, ekspor final, dan HTTP web UI."""

import http.client
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest

AKAR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if AKAR not in sys.path:
    sys.path.insert(0, AKAR)

from editor.edl import (  # noqa: E402
    daftar_kandidat_slot,
    ekspor_final,
    ekspor_preview_cepat,
    ganti_klip_slot,
    hapus_slot,
    kunci_slot,
    perbarui_overlay_rencana,
    pindah_slot,
    ubah_mulai_dan_durasi_slot,
    validasi_sinkron_dan_alur,
)
from editor.konfigurasi import Konfigurasi  # noqa: E402
from editor.overlay import hitung_rencana_overlay  # noqa: E402
from editor.proyek import InfoProyek, muat_rencana, simpan_rencana  # noqa: E402
from editor.web import buat_server_web  # noqa: E402


def _buat_aset_uji(folder_proyek: str) -> tuple[str, str, str, dict]:
    vid_a = os.path.join(folder_proyek, "vid_a.mp4")
    vid_b = os.path.join(folder_proyek, "vid_b.mp4")
    narasi = os.path.join(folder_proyek, "narasi.wav")

    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi",
            "-i", "color=c=0x1D4ED8:s=720x1280:r=30:d=5.0",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", vid_a,
        ],
        check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi",
            "-i", "color=c=0x15803D:s=720x1280:r=30:d=5.0",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", vid_b,
        ],
        check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "lavfi",
            "-i", "sine=frequency=240:duration=6.0",
            "-af", "volume=-10dB,aformat=sample_rates=44100:channel_layouts=stereo",
            narasi,
        ],
        check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )

    cfg = Konfigurasi(jumlah_worker_render=2, zoom_halus=False)
    slots = [
        {
            "indeks": 0, "mulai": 0.0, "akhir": 1.2, "durasi": 1.2,
            "peran_alur": "Hook", "teks_asli": "Capai nggak sih", "padat": False,
            "video_id": 0, "video_file": "vid_a.mp4", "video_path": vid_a,
            "sumber_mulai": 0.0, "sumber_durasi": 1.2, "faktor_slowmo": 1.0,
            "arah_zoom": "in", "kekuatan_zoom": 0.12, "jenis_bidikan": "close-up",
            "skor": {"total": 0.85, "produk": 0.9, "bukti": 0.8, "narasi": 0.8, "gerakan": 0.7},
            "kandidat_alternatif": [
                {
                    "video_id": 1, "video_file": "vid_b.mp4", "video_path": vid_b,
                    "sumber_mulai": 0.5, "sumber_durasi": 1.2, "alasan": "Alt B hook",
                }
            ],
            "terkunci": False,
        },
        {
            "indeks": 1, "mulai": 1.2, "akhir": 2.4, "durasi": 1.2,
            "peran_alur": "Masalah", "teks_asli": "Celana selalu sesak", "padat": False,
            "video_id": 0, "video_file": "vid_a.mp4", "video_path": vid_a,
            "sumber_mulai": 1.5, "sumber_durasi": 1.2, "faktor_slowmo": 1.0,
            "arah_zoom": "out", "kekuatan_zoom": 0.10, "jenis_bidikan": "wide",
            "skor": {"total": 0.80, "produk": 0.85, "bukti": 0.75, "narasi": 0.8, "gerakan": 0.6},
            "kandidat_alternatif": [
                {
                    "video_id": 1, "video_file": "vid_b.mp4", "video_path": vid_b,
                    "sumber_mulai": 1.8, "sumber_durasi": 1.2, "alasan": "Alt B masalah",
                }
            ],
            "terkunci": False,
        },
        {
            "indeks": 2, "mulai": 2.4, "akhir": 3.6, "durasi": 1.2,
            "peran_alur": "Solusi", "teks_asli": "Nih kenalin produknya", "padat": False,
            "video_id": 1, "video_file": "vid_b.mp4", "video_path": vid_b,
            "sumber_mulai": 0.0, "sumber_durasi": 1.2, "faktor_slowmo": 1.0,
            "arah_zoom": "in", "kekuatan_zoom": 0.10, "jenis_bidikan": "close-up",
            "skor": {"total": 0.82, "produk": 0.92, "bukti": 0.82, "narasi": 0.85, "gerakan": 0.6},
            "kandidat_alternatif": [],
            "terkunci": False,
        },
        {
            "indeks": 3, "mulai": 3.6, "akhir": 4.8, "durasi": 1.2,
            "peran_alur": "Bukti", "teks_asli": "Jahitannya kuat banget", "padat": False,
            "video_id": 0, "video_file": "vid_a.mp4", "video_path": vid_a,
            "sumber_mulai": 3.0, "sumber_durasi": 1.2, "faktor_slowmo": 1.0,
            "arah_zoom": "out", "kekuatan_zoom": 0.10, "jenis_bidikan": "close-up",
            "skor": {"total": 0.79, "produk": 0.88, "bukti": 0.90, "narasi": 0.78, "gerakan": 0.65},
            "kandidat_alternatif": [],
            "terkunci": False,
        },
        {
            "indeks": 4, "mulai": 4.8, "akhir": 6.0, "durasi": 1.2,
            "peran_alur": "CTA", "teks_asli": "Cek keranjang kiri sekarang", "padat": False,
            "video_id": 1, "video_file": "vid_b.mp4", "video_path": vid_b,
            "sumber_mulai": 2.5, "sumber_durasi": 1.2, "faktor_slowmo": 1.0,
            "arah_zoom": "in", "kekuatan_zoom": 0.10, "jenis_bidikan": "close-up",
            "skor": {"total": 0.84, "produk": 0.95, "bukti": 0.80, "narasi": 0.85, "gerakan": 0.55},
            "kandidat_alternatif": [],
            "terkunci": False,
        },
    ]
    info = InfoProyek(folder=folder_proyek, nama=os.path.basename(folder_proyek))
    ov = hitung_rencana_overlay(info, slots, dur_audio=6.0, cfg=cfg)
    rencana = {
        "versi_skema": 2,
        "proyek": os.path.basename(folder_proyek),
        "algoritma": "baru",
        "audio": narasi,
        "durasi_audio": 6.0,
        "produk": {"nama_produk": None, "kategori_produk": None, "daftar_bukti": [], "hook_text": None, "cta_text": None},
        "pengaturan": cfg.ke_dict(),
        "ringkasan": {"jumlah_slot": len(slots), "durasi_total": 6.0},
        "video_sumber": [
            {"id": 0, "file": "vid_a.mp4", "path": vid_a, "durasi": 5.0},
            {"id": 1, "file": "vid_b.mp4", "path": vid_b, "durasi": 5.0},
        ],
        "slot": slots,
        "overlay": ov,
    }
    return vid_a, vid_b, narasi, rencana


def _probe_av(mp4_path: str) -> tuple[int, int, float, float]:
    out = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "stream=codec_type,width,height,duration",
            "-of", "json", mp4_path,
        ],
        check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    streams = {s["codec_type"]: s for s in json.loads(out.stdout)["streams"]}
    return (
        int(streams["video"]["width"]),
        int(streams["video"]["height"]),
        float(streams["video"]["duration"]),
        float(streams["audio"]["duration"]),
    )


class TestTahap7(unittest.TestCase):
    def test_skenario_nyata_ganti_3_hapus_1_geser_1_ubah_hook_preview_dan_ekspor(self):
        with tempfile.TemporaryDirectory() as tmp:
            fp = os.path.join(tmp, "proyek_uji")
            os.makedirs(fp, exist_ok=True)
            _, _, _, rencana = _buat_aset_uji(fp)
            rpath = os.path.join(fp, "rencana.json")
            simpan_rencana(rencana, rpath)

            # 1. Ganti 3 klip
            ganti_klip_slot(rencana, 0, video_id=1, sumber_mulai=1.0)
            ganti_klip_slot(rencana, 1, video_id=1, sumber_mulai=2.2)
            ganti_klip_slot(rencana, 3, video_id=1, sumber_mulai=3.0)
            self.assertEqual(rencana["slot"][0]["video_id"], 1)
            self.assertEqual(rencana["slot"][1]["video_id"], 1)
            self.assertEqual(rencana["slot"][3]["video_id"], 1)

            # 2. Hapus 1 slot -> durasi diserap tetangga, total tetap sinkron 6.0s
            hapus_slot(rencana, 2)
            self.assertEqual(len(rencana["slot"]), 4)
            v1 = validasi_sinkron_dan_alur(rencana)
            self.assertTrue(v1["sinkron"])
            self.assertAlmostEqual(v1["durasi_slot_total"], 6.0, places=3)

            # 3. Geser 1 slot ke posisi tidak baku -> peringatan alur muncul, tetapi tetap sinkron
            pindah_slot(rencana, 3, 1)  # pindahkan CTA ke indeks 1
            v2 = validasi_sinkron_dan_alur(rencana)
            self.assertTrue(v2["sinkron"])
            self.assertGreater(len(v2["peringatan_alur"]), 0)
            # Kembalikan CTA ke posisi akhir
            pindah_slot(rencana, 1, 3)

            # 4. Atur titik mulai & durasi slot, kunci 1 slot, serta ubah hook text
            ubah_mulai_dan_durasi_slot(rencana, 1, sumber_mulai=0.7, durasi_slot=1.5, arah_zoom="in")
            kunci_slot(rencana, 0, True)
            self.assertTrue(rencana["slot"][0]["terkunci"])
            perbarui_overlay_rencana(
                rencana,
                hook_text="TEST HOOK BARU YANG JELAS",
                cta_jenis="follow",
                mode_bingkai="crop",
            )
            self.assertEqual(rencana["overlay"]["hook_text"], "TEST HOOK BARU YANG JELAS")
            self.assertEqual(rencana["overlay"]["cta_jenis"], "follow")

            simpan_rencana(rencana, rpath)
            rencana_muat = muat_rencana(rpath)
            v_final = validasi_sinkron_dan_alur(rencana_muat)
            self.assertTrue(v_final["sinkron"])
            target_total = v_final["durasi_video_total"]

            # 5. Preview cepat beresolusi rendah -> ganti 1 slot -> preview kedua hanya merender ulang slot yang berubah
            prev1 = ekspor_preview_cepat(rencana_muat, fp)
            self.assertEqual(prev1["resolusi"], "360x640")
            self.assertEqual(prev1["cache_hit"], 0)
            pw, ph, pdv, pda = _probe_av(prev1["output_path"])
            self.assertEqual((pw, ph), (360, 640))
            self.assertAlmostEqual(pdv, target_total, delta=0.15)
            self.assertAlmostEqual(pda, target_total, delta=0.18)

            ganti_klip_slot(rencana_muat, 1, video_id=0, sumber_mulai=0.5)
            prev2 = ekspor_preview_cepat(rencana_muat, fp)
            self.assertGreaterEqual(prev2["cache_hit"], 3)

            # 6. Ekspor final 1080x1920 -> sinkron identik dengan preview
            eksp = ekspor_final(rencana_muat, fp, rencana_path=rpath)
            fw, fh, fdv, fda = _probe_av(eksp["output_path"])
            self.assertEqual((fw, fh), (1080, 1920))
            self.assertAlmostEqual(fdv, target_total, delta=0.15)
            self.assertAlmostEqual(fda, target_total, delta=0.18)

    def test_server_web_lokal_api_dan_range_video(self):
        import io
        from editor.web import AplikasiWebEditor, _buat_handler

        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = os.path.join(tmp, "ws")
            out_dir = os.path.join(tmp, "out")
            os.makedirs(ws_dir, exist_ok=True)
            os.makedirs(out_dir, exist_ok=True)
            fp = os.path.join(ws_dir, "proyek_web")
            os.makedirs(fp, exist_ok=True)
            _, _, _, rencana = _buat_aset_uji(fp)
            simpan_rencana(rencana, os.path.join(fp, "rencana.json"))

            app = AplikasiWebEditor(folder_utama=ws_dir, proyek_awal="proyek_web", folder_output=out_dir)
            handler_cls = _buat_handler(app)

            class _MemSocket:
                def __init__(self, raw_req: bytes):
                    self._r = io.BytesIO(raw_req)
                    self._w = io.BytesIO()

                def makefile(self, mode: str, *args, **kwargs):
                    return self._r if "r" in mode else self._w

                def sendall(self, data: bytes) -> None:
                    self._w.write(data)

            def _req(method: str, path: str, body: dict | None = None, headers: dict | None = None):
                hdr = {"Host": "127.0.0.1:8765", **(headers or {})}
                payload = b""
                if body is not None:
                    payload = json.dumps(body).encode("utf-8")
                    hdr["Content-Type"] = "application/json"
                    hdr["Content-Length"] = str(len(payload))
                lines = [f"{method} {path} HTTP/1.1"] + [f"{k}: {v}" for k, v in hdr.items()]
                raw_req = ("\r\n".join(lines) + "\r\n\r\n").encode("utf-8") + payload
                sock = _MemSocket(raw_req)
                handler_cls(sock, ("127.0.0.1", 12345), None)
                raw_resp = sock._w.getvalue()
                head, _, body_bytes = raw_resp.partition(b"\r\n\r\n")
                head_lines = head.decode("utf-8", errors="ignore").split("\r\n")
                status = int(head_lines[0].split(" ", 2)[1])
                resp_hdr = {}
                for hl in head_lines[1:]:
                    if ":" in hl:
                        k, v = hl.split(":", 1)
                        resp_hdr[k.strip()] = v.strip()
                return status, resp_hdr, body_bytes

            st, _, html_raw = _req("GET", "/")
            self.assertEqual(st, 200)
            html_str = html_raw.decode("utf-8")
            self.assertIn("AI Affiliate Video Editor", html_str)
            for penanda in (
                "p-media",
                "p-kontrol",
                "p-preview",
                "p-timeline",
                "webkitdirectory",
                "timeline-track",
                "media-dropzone",
                "media-empty",
                "media-explorer",
                "cat-grid",
                "up-any-dir",
                "btn-import-file",
                "btn-import-folder",
                "up-audio-dir",
                "up-skrip-dir",
                "phone-bezel",
                "phone-screen",
                "aspect-ratio: 9 / 16",
                "webkitGetAsEntry",
                "Preview Ulang",
                "Revisi Video",
                "Generate Video",
                "rekomendasiNama",
                "h-center",
                "media-hint-mid",
                "kontrol-bottom-note",
                "32fr",
                "33fr",
            ):
                self.assertIn(penanda, html_str)

            st, _, d_proyek = _req("GET", "/api/proyek")
            self.assertEqual(st, 200)
            d_proyek_obj = json.loads(d_proyek)
            self.assertIn("proyek_web", d_proyek_obj["proyek_list"])
            self.assertEqual(d_proyek_obj["rekomendasi_nama"], "projek_001")

            # Proyek baru tanpa rencana.json + unggah audio, video, dan skrip narasi opsional
            st, _, p_baru = _req("POST", "/api/proyek/baru", {"nama": "proyek_upload"})
            self.assertEqual(st, 200)
            self.assertEqual(json.loads(p_baru)["proyek"], "proyek_upload")

            st, _, r_kosong = _req("GET", "/api/rencana?proyek=proyek_upload")
            self.assertEqual(st, 200)
            self.assertFalse(json.loads(r_kosong)["has_rencana"])

            def _upload_raw(proyek: str, jenis: str, nama: str, data: bytes):
                hdr = {
                    "Host": "127.0.0.1:8765",
                    "Content-Length": str(len(data)),
                }
                path_u = f"/api/media/upload?proyek={proyek}&jenis={jenis}&nama={nama}"
                raw_req = f"POST {path_u} HTTP/1.1\r\nHost: 127.0.0.1:8765\r\nContent-Length: {len(data)}\r\n\r\n".encode("utf-8") + data
                sock = _MemSocket(raw_req)
                handler_cls(sock, ("127.0.0.1", 12345), None)
                head, _, b = sock._w.getvalue().partition(b"\r\n\r\n")
                st_u = int(head.decode("utf-8", errors="ignore").split("\r\n")[0].split(" ", 2)[1])
                return st_u, json.loads(b.decode("utf-8"))

            with open(os.path.join(fp, "narasi.wav"), "rb") as fa:
                st_u, du = _upload_raw("proyek_upload", "audio", "vo.wav", fa.read())
                self.assertEqual(st_u, 200)
                self.assertEqual(du["file"], "vo.wav")
            with open(os.path.join(fp, "vid_a.mp4"), "rb") as fv:
                st_u, du = _upload_raw("proyek_upload", "video", "../klip1.mp4", fv.read())
                self.assertEqual(st_u, 200)
                self.assertEqual(du["file"], "klip1.mp4")
            st_bad, _ = _upload_raw("proyek_upload", "audio", "jahat.exe", b"abc")
            self.assertEqual(st_bad, 400)

            st, _, _ = _req("POST", "/api/skrip", {"proyek": "proyek_upload", "teks": "Nih kenalin celana Riliza!"})
            self.assertEqual(st, 200)
            st, _, r_setelah = _req("GET", "/api/rencana?proyek=proyek_upload")
            self.assertEqual(st, 200)
            media_up = json.loads(r_setelah)["media"]
            self.assertEqual(media_up["audio"][0]["file"], "vo.wav")
            self.assertEqual(media_up["video"][0]["file"], "klip1.mp4")
            self.assertEqual(media_up["skrip"]["file"], "skrip.txt")
            self.assertIn("Riliza", media_up["skrip"]["teks"])

            st, _, d_renc = _req("GET", "/api/rencana?proyek=proyek_web")
            self.assertEqual(st, 200)
            self.assertTrue(json.loads(d_renc)["validasi"]["sinkron"])

            st, _, d_kand = _req("GET", "/api/kandidat?proyek=proyek_web&slot=0")
            self.assertEqual(st, 200)
            kand_obj = json.loads(d_kand)
            self.assertGreaterEqual(len(kand_obj["alternatif"]), 1)
            self.assertGreaterEqual(len(kand_obj["semua_kandidat"]), 2)

            st, _, jpg_raw = _req("GET", "/api/thumb?proyek=proyek_web&video_id=0&t=0.5")
            self.assertEqual(st, 200)
            self.assertTrue(jpg_raw.startswith(b"\xff\xd8"))

            st, _, _ = _req("POST", "/api/slot/kunci", {"proyek": "proyek_web", "slot_indeks": 0, "terkunci": True})
            self.assertEqual(st, 200)

            st, _, _ = _req("POST", "/api/overlay", {
                "proyek": "proyek_web",
                "hook_text": "HOOK WEB EDIT",
                "cta_jenis": "follow",
                "subtitle_aktif": False,
            })
            self.assertEqual(st, 200)
            renc_disk = muat_rencana(os.path.join(fp, "rencana.json"))
            self.assertTrue(renc_disk["slot"][0]["terkunci"])
            self.assertEqual(renc_disk["overlay"]["hook_text"], "HOOK WEB EDIT")

            st, _, prev_res = _req("POST", "/api/preview", {"proyek": "proyek_web"})
            self.assertEqual(st, 200)
            self.assertEqual(json.loads(prev_res)["resolusi"], "360x640")

            st, hdr, part = _req(
                "GET",
                "/api/video?proyek=proyek_web&jenis=preview",
                headers={"Range": "bytes=0-511"},
            )
            self.assertEqual(st, 206)
            self.assertEqual(len(part), 512)
            self.assertIn("bytes 0-511/", hdr.get("Content-Range", hdr.get("content-range", "")))


if __name__ == "__main__":
    unittest.main()
