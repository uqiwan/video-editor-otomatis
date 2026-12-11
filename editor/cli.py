"""Antarmuka baris perintah (CLI) untuk AI Affiliate Video Editor."""

import argparse
import os
import sys
from typing import Sequence

from .cache import bersihkan_cache
from .exceptions import AudioAmbiguError, EditorError
from .konfigurasi import (
    FOLDER_UTAMA,
    Konfigurasi,
    resolusi_output_default,
    resolusi_workspace_default,
)
from .pipeline import jalankan_pipeline, render_dari_rencana
from .proyek import (
    cari_file_media,
    daftar_folder_proyek,
    pastikan_proyek_awal,
    selesaikan_folder_proyek,
)


def _bangun_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(
        prog="edit.py",
        description="Editor video affiliate otomatis 9:16 (TikTok/Reels/Shorts)",
    )
    ap.add_argument(
        "proyek",
        nargs="?",
        help="Nama atau path folder proyek (contoh: projek1)",
    )
    ap.add_argument(
        "--folder",
        dest="folder",
        help="Path atau nama folder proyek (alternatif argumen posisi)",
    )
    ap.add_argument(
        "--audio",
        help="Nama atau path file audio narasi (wajib jika lebih dari satu audio di mode non-interaktif)",
    )
    ap.add_argument(
        "--tanpa-cache",
        action="store_true",
        help="Abaikan cache dan jalankan analisis dari awal",
    )
    ap.add_argument(
        "--hanya-rencana",
        action="store_true",
        help="Jalankan analisis dan simpan rencana.json tanpa merender video",
    )
    ap.add_argument(
        "--render-dari-rencana",
        nargs="?",
        const="__AUTO__",
        metavar="PATH",
        help="Render langsung dari rencana.json (opsional: path file rencana.json)",
    )
    ap.add_argument(
        "--bersih",
        action="store_true",
        help="Hapus folder _cache, _frames, dan _temp di folder proyek",
    )
    ap.add_argument(
        "--output",
        help="Path file video output kustom (.mp4)",
    )
    ap.add_argument(
        "--algoritma",
        choices=("lama", "baru"),
        default="baru",
        help="Pilihan algoritma pemrosesan (default: baru; gunakan 'lama' untuk perilaku legacy)",
    )
    ap.add_argument(
        "--whisper-backend",
        choices=("openai-whisper", "mlx-whisper", "faster-whisper"),
        help="Backend Whisper untuk transkripsi audio",
    )
    ap.add_argument(
        "--gunakan-llm",
        action="store_true",
        help="Aktifkan klasifikasi peran opsional lewat LLM (hanya aktif jika API key tersedia)",
    )
    ap.add_argument(
        "--contact-sheet",
        action="store_true",
        help="Paksa pembuatan contact sheet HTML per video di _laporan/",
    )
    ap.add_argument(
        "--bgm",
        help="Nama atau path file musik latar (opsional; default cari di bgm/)",
    )
    ap.add_argument(
        "--tanpa-bgm",
        action="store_true",
        help="Nonaktifkan musik latar walaupun folder bgm/ terisi",
    )
    ap.add_argument(
        "--tanpa-overlay",
        action="store_true",
        help="Nonaktifkan overlay Hook text dan ikon CTA",
    )
    ap.add_argument(
        "--mode-bingkai",
        choices=("crop", "blur", "crop_produk"),
        help="Mode pembingkaian 9:16 (crop tengah, blur latar untuk landscape, atau crop_produk)",
    )
    ap.add_argument(
        "--slowmo",
        choices=("duplikat", "interpolasi", "hold"),
        help="Mode slow-mo potongan saat sumber lebih pendek dari slot",
    )
    ap.add_argument(
        "--worker",
        type=int,
        help="Jumlah worker paralel saat merender potongan (default: 3)",
    )
    ap.add_argument(
        "--tanpa-hdr",
        action="store_true",
        help="Nonaktifkan konversi otomatis HDR ke SDR",
    )
    ap.add_argument(
        "--tanpa-zoom-halus",
        action="store_true",
        help="Nonaktifkan zoom sub-piksel supersampling",
    )
    ap.add_argument(
        "--tanpa-cache-potongan",
        action="store_true",
        help="Abaikan cache potongan hasil render",
    )
    ap.add_argument(
        "--web",
        action="store_true",
        help="Buka aplikasi web lokal untuk preview, storyboard, edit slot & ekspor",
    )
    ap.add_argument(
        "--port",
        type=int,
        default=8765,
        help="Port server web lokal untuk --web (default: 8765)",
    )
    ap.add_argument(
        "--varian",
        type=int,
        default=1,
        help="Hasilkan N varian A/B (hasil_<proyek>_v1.mp4, _v2.mp4, ...) dengan variasi hook/bukti/BGM",
    )
    ap.add_argument(
        "--batch",
        nargs="+",
        metavar="PROYEK",
        help="Jalankan antrean batch untuk beberapa folder proyek sekaligus",
    )
    ap.add_argument(
        "--batch-semua",
        action="store_true",
        help="Jalankan antrean batch untuk semua proyek yang memiliki audio & video",
    )
    ap.add_argument(
        "--laporan",
        action="store_true",
        help="Buat dan tampilkan ringkasan laporan proyek dari rencana.json",
    )
    ap.add_argument(
        "--preset",
        choices=("umum", "fashion", "skincare", "elektronik", "rumah_tangga"),
        help="Preset kategori & daftar bukti otomatis bila proyek.json belum mengisinya",
    )
    ap.add_argument(
        "--workspace",
        help="Folder workspace proyek (default: AffiliateMedia/02 Workspace Proyek)",
    )
    ap.add_argument(
        "--output-dir",
        help="Folder terpusat untuk video output (default: AffiliateMedia/03 Siap Upload)",
    )
    return ap


def _pilih_folder_interaktif(workspace: str) -> str:
    daftar = daftar_folder_proyek(workspace)
    if not daftar:
        raise EditorError(
            f"Belum ada folder proyek di '{workspace}'. "
            "Buat folder dulu (misalnya projek_001) dan isi dengan audio serta video."
        )
    if not sys.stdin.isatty():
        raise EditorError(
            "Folder proyek belum ditentukan. Jalankan misalnya: python edit.py projek_001"
        )
    print("Folder proyek yang tersedia:")
    for i, d in enumerate(daftar, 1):
        print(f"  {i}. {d}")
    jawab = input("Ketik nomor atau nama folder: ").strip()
    if jawab.isdigit() and 1 <= int(jawab) <= len(daftar):
        return daftar[int(jawab) - 1]
    return jawab


def _pilih_audio_interaktif(folder_proyek: str) -> str:
    audio_list, _ = cari_file_media(folder_proyek)
    print("Ada lebih dari satu file audio. Pilih yang jadi narasi:")
    for i, a in enumerate(audio_list, 1):
        print(f"  {i}. {os.path.basename(a)}")
    while True:
        jawab = input("Ketik nomornya: ").strip()
        if jawab.isdigit() and 1 <= int(jawab) <= len(audio_list):
            return audio_list[int(jawab) - 1]


def main(argv: Sequence[str] | None = None) -> int:
    ap = _bangun_parser()
    args = ap.parse_args(argv)

    try:
        workspace_aktif = (
            os.path.abspath(os.path.expanduser(args.workspace))
            if args.workspace
            else resolusi_workspace_default()
        )
        output_dir_aktif = (
            os.path.abspath(os.path.expanduser(args.output_dir))
            if args.output_dir
            else resolusi_output_default()
        )

        cli_overrides: dict[str, object] = {
            "algoritma": args.algoritma,
            "gunakan_cache": not args.tanpa_cache,
            "workspace_proyek": workspace_aktif,
        }
        if output_dir_aktif:
            cli_overrides["folder_output"] = output_dir_aktif
        if args.whisper_backend:
            cli_overrides["whisper_backend"] = args.whisper_backend
        if args.gunakan_llm:
            cli_overrides["gunakan_llm"] = True
        if args.tanpa_bgm:
            cli_overrides["bgm_aktif"] = False
        if args.tanpa_overlay:
            cli_overrides["hook_text_aktif"] = False
            cli_overrides["cta_aktif"] = False
            cli_overrides["subtitle_aktif"] = False
        if args.mode_bingkai:
            cli_overrides["mode_bingkai"] = args.mode_bingkai
        if args.slowmo:
            cli_overrides["mode_slowmo"] = args.slowmo
        if args.worker is not None:
            cli_overrides["jumlah_worker_render"] = max(1, int(args.worker))
        if args.tanpa_hdr:
            cli_overrides["hdr_ke_sdr"] = False
        if args.tanpa_zoom_halus:
            cli_overrides["zoom_halus"] = False
        if args.tanpa_cache_potongan:
            cli_overrides["cache_potongan"] = False

        target_proyek = args.folder or args.proyek

        if args.web:
            from .web import jalankan_server_web

            proyek_awal = None
            if target_proyek:
                folder_p = selesaikan_folder_proyek(target_proyek, workspace_aktif)
                proyek_awal = os.path.basename(folder_p)
            else:
                proyek_awal = pastikan_proyek_awal(workspace_aktif)
            jalankan_server_web(
                folder_utama=workspace_aktif,
                folder_output=output_dir_aktif,
                proyek_awal=proyek_awal,
                port=args.port,
            )
            return 0

        # Mode antrean batch multi-proyek
        if args.batch is not None or args.batch_semua:
            from .produksi import jalankan_batch

            daftar_target = None if args.batch_semua else list(args.batch or [])
            ring = jalankan_batch(
                daftar_proyek=daftar_target,
                folder_utama=workspace_aktif,
                jumlah_varian=max(1, int(args.varian or 1)),
                cli_overrides=cli_overrides,
                hanya_rencana=args.hanya_rencana,
                bgm=args.bgm,
                preset=args.preset,
                progress=print,
            )
            print(
                f"Batch selesai: {ring['sukses']}/{ring['total']} sukses, "
                f"{ring['gagal']} gagal ({ring['waktu_detik']}s). Laporan: {ring['html_path']}"
            )
            return 1 if ring["gagal"] > 0 else 0

        # Mode render langsung dari path rencana.json eksplisit
        if args.render_dari_rencana and args.render_dari_rencana != "__AUTO__":
            rencana_path = os.path.abspath(os.path.expanduser(args.render_dari_rencana))
            if int(args.varian or 1) >= 2:
                from .produksi import ekspor_varian_ab

                ekspor_varian_ab(
                    os.path.dirname(rencana_path),
                    jumlah_varian=int(args.varian),
                    cfg=Konfigurasi(),
                    bgm=args.bgm,
                    cli_overrides=cli_overrides,
                    progress=print,
                )
            else:
                render_dari_rencana(
                    rencana_path,
                    bgm=args.bgm,
                    output=args.output,
                    cli_overrides=cli_overrides,
                    progress=print,
                )
            return 0

        if not target_proyek:
            target_proyek = _pilih_folder_interaktif(workspace_aktif)

        folder_proyek = selesaikan_folder_proyek(target_proyek, workspace_aktif)

        if args.laporan:
            from .produksi import buat_laporan_proyek
            from .proyek import muat_rencana

            rencana_data = muat_rencana(os.path.join(folder_proyek, "rencana.json"))
            lap = buat_laporan_proyek(rencana_data, folder_proyek)
            print(
                f"Laporan proyek '{lap['proyek']}': "
                f"{lap['ringkasan']['jumlah_slot']} slot, "
                f"peringatan={len(lap['peringatan'])}, HTML={lap['html_path']}"
            )
            return 0

        if args.render_dari_rencana == "__AUTO__":
            rencana_path = os.path.join(folder_proyek, "rencana.json")
            if int(args.varian or 1) >= 2:
                from .produksi import ekspor_varian_ab

                ekspor_varian_ab(
                    folder_proyek,
                    jumlah_varian=int(args.varian),
                    cfg=Konfigurasi(),
                    bgm=args.bgm,
                    cli_overrides=cli_overrides,
                    progress=print,
                )
            else:
                render_dari_rencana(
                    rencana_path,
                    bgm=args.bgm,
                    output=args.output,
                    cli_overrides=cli_overrides,
                    progress=print,
                )
            return 0

        cs_opt = True if args.contact_sheet else None
        cfg = Konfigurasi()
        buat_varian = int(args.varian or 1) >= 2 and not args.hanya_rencana
        hanya_ren = args.hanya_rencana or buat_varian
        try:
            jalankan_pipeline(
                folder_proyek=folder_proyek,
                audio=args.audio,
                cfg=cfg,
                cli_overrides=cli_overrides,
                hanya_rencana=hanya_ren,
                bersih=args.bersih,
                contact_sheet=cs_opt,
                bgm=args.bgm,
                output=args.output,
                preset=args.preset,
                progress=print,
            )
        except AudioAmbiguError:
            if not sys.stdin.isatty():
                raise
            audio_dipilih = _pilih_audio_interaktif(folder_proyek)
            jalankan_pipeline(
                folder_proyek=folder_proyek,
                audio=audio_dipilih,
                cfg=cfg,
                cli_overrides=cli_overrides,
                hanya_rencana=hanya_ren,
                bersih=False,
                contact_sheet=cs_opt,
                bgm=args.bgm,
                output=args.output,
                preset=args.preset,
                progress=print,
            )

        if buat_varian:
            from .produksi import ekspor_varian_ab

            hasil_v = ekspor_varian_ab(
                folder_proyek,
                jumlah_varian=int(args.varian),
                cfg=Konfigurasi(),
                bgm=args.bgm,
                cli_overrides=cli_overrides,
                progress=print,
            )
            for item in hasil_v["varian"]:
                print(f"   Varian {item['versi']}: {item['output_path']} ({item['ringkasan_perubahan']})")
        return 0

    except EditorError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("\nDibatalkan oleh pengguna.", file=sys.stderr)
        return 130
