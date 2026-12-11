"""Orkestrasi pipeline analisis, penyusunan rencana.json, dan rendering video."""

import json
import os
import shutil
import time
from typing import Any

from .analisis import (
    analisis_pemahaman_footage,
    analisis_semua_frame,
    hitung_clip,
    muat_embedding_untuk_pemilihan,
    susun_fitur,
)
from .audio import cari_bgm, ukur_loudness_ebur128
from .cache import ManajerCache, bersihkan_cache
from .footage import (
    buat_contact_sheet_semua_video,
    buat_storyboard_html,
    buat_unit,
    deteksi_semua_adegan,
    ekstrak_frame_video,
)
from .konfigurasi import FOLDER_UTAMA, Konfigurasi
from .log import LoggerSesi, ProgressCallback
from .narasi import analisis_narasi
from .overlay import hitung_rencana_overlay
from .pemilihan import pilih_semua, pilih_semua_baru
from .proyek import (
    baca_skrip_narasi,
    cari_file_media,
    cari_foto_produk,
    durasi_file,
    muat_info_proyek,
    muat_rencana,
    selesaikan_audio,
    simpan_rencana,
    susun_rencana,
    terapkan_preset_proyek,
    validasi_video,
)
from .professional_pipeline import (
    apply_enhancements_to_rencana,
    enhance_pipeline_with_professional_features,
    generate_enhancement_report_html,
)
from .render import rakit_dari_rencana


def _cetak_tabel_slot(slot: list[dict[str, Any]], lapor: Any) -> None:
    lapor("   Tabel slot narasi:")
    for idx, s in enumerate(slot, 1):
        dur = s["akhir"] - s["mulai"]
        peran = s.get("peran_alur") or "-"
        bukti = ", ".join(s.get("label_bukti") or []) or "-"
        teks = s.get("teks_asli") or s.get("teks") or ""
        lapor(
            f"   [{idx:>2}] {s['mulai']:5.2f}-{s['akhir']:5.2f} dtk ({dur:4.2f}s) "
            f"| {peran:<9} | bukti: {bukti:<22} | {teks}"
        )


def jalankan_pipeline(
    folder_proyek: str,
    audio: str | None = None,
    cfg: Konfigurasi | None = None,
    cli_overrides: dict[str, Any] | None = None,
    hanya_rencana: bool = False,
    bersih: bool = False,
    contact_sheet: bool | None = None,
    bgm: str | None = None,
    output: str | None = None,
    preset: str | None = None,
    progress: ProgressCallback | None = None,
) -> dict[str, Any]:
    """
    Jalankan pipeline lengkap (analisis -> rencana.json -> render opsional).
    Tidak memanggil input() maupun SystemExit.
    """
    mulai_total = time.time()
    folder_abs = os.path.abspath(folder_proyek)
    cfg = cfg or Konfigurasi()

    if bersih:
        terhapus = bersihkan_cache(folder_abs)
        if progress and terhapus:
            progress(f"Cache dibersihkan: {len(terhapus)} folder dihapus")

    info_proyek = muat_info_proyek(folder_abs)
    if preset:
        terapkan_preset_proyek(info_proyek, preset)
    kunci_asing = cfg.terapkan_override(info_proyek.pengaturan)
    if cli_overrides:
        cfg.terapkan_override(cli_overrides)

    logger = LoggerSesi(folder_abs, prefix="edit")

    def lapor(pesan: str) -> None:
        logger.catat(pesan, ke_konsol=True, callback=progress)

    lapor(f"Proyek: {info_proyek.nama}")
    if info_proyek.sumber_config:
        lapor(f"Konfigurasi proyek: {os.path.basename(info_proyek.sumber_config)}")
    if kunci_asing:
        lapor(f"   catatan: kunci proyek.json diabaikan: {', '.join(kunci_asing)}")

    daftar_audio, daftar_video = cari_file_media(folder_abs)
    file_audio = selesaikan_audio(daftar_audio, folder_abs, pilihan_audio=audio)
    video_sah, durasi_video, peringatan_video = validasi_video(daftar_video)
    for p in peringatan_video:
        lapor(f"   peringatan: {p}")

    ref_produk_path = cari_foto_produk(folder_abs)
    skrip_path, skrip_teks = baca_skrip_narasi(folder_abs)
    lapor(f"Audio narasi : {os.path.basename(file_audio)}")
    lapor(f"Video sumber : {len(video_sah)} file")
    for v in video_sah:
        lapor(f"   - {os.path.basename(v)}")
    lapor(f"Produk       : {info_proyek.nama_produk or '(tidak diisi, memakai deteksi umum)'}")
    if ref_produk_path:
        lapor(f"Foto produk  : {os.path.basename(ref_produk_path)} (dipakai untuk kecocokan produk)")
    if skrip_path:
        lapor(f"Skrip narasi : {os.path.basename(skrip_path)} ({len(skrip_teks)} karakter)")
    lapor(f"Mode         : {cfg.algoritma} | Cache: {'aktif' if cfg.gunakan_cache else 'nonaktif'}")

    cache = ManajerCache(folder_abs, aktif=cfg.gunakan_cache)
    dur_audio = cfg.snap(durasi_file(file_audio))

    # 1-2/7 Transkripsi & pemahaman narasi
    lapor("1/7 Mentranskripsi & memahami narasi...")
    slot, transkrip_cache = analisis_narasi(
        file_audio,
        dur_audio,
        cfg,
        info_proyek=info_proyek,
        cache=cache,
        progress=lapor,
        initial_prompt=(skrip_teks[:220] if skrip_teks else None),
    )
    padat = sum(1 for s in slot if s["padat"])
    lapor("2/7 Segmentasi narasi selesai...")
    lapor(f"   {len(slot)} potongan visual, {padat} di antaranya bagian padat (cepat)")
    if cfg.algoritma != "lama":
        _cetak_tabel_slot(slot, lapor)

    # 3/7 Deteksi adegan
    lapor("3/7 Mendeteksi adegan di semua video...")
    adegan_video, adegan_cache = deteksi_semua_adegan(
        video_sah, durasi_video, cfg, cache=cache, progress=lapor
    )
    units, cuts = buat_unit(adegan_video, durasi_video, cfg)
    lapor(f"   {len(units)} adegan aman dipakai (bagian transisi sudah dibuang)")

    # 4/7 Ekstraksi & analisis frame
    lapor("4/7 Mengambil dan menganalisis gambar contoh (tiap 0,5 detik)...")
    folder_frame_tmp = os.path.join(folder_abs, "_frames_tmp")
    paths_per_video: list[list[str]] = []
    frame_cache_hit = 0
    pemahaman: dict[str, Any] | None = None
    pemahaman_cache = False
    contact_sheet_paths: list[str] = []
    try:
        for vi, v in enumerate(video_sah):
            paths, dari_cache = ekstrak_frame_video(
                v, vi, cfg, cache=cache, folder_cadangan=folder_frame_tmp
            )
            if dari_cache:
                frame_cache_hit += 1
            paths_per_video.append(paths)
            ket = " (cache)" if dari_cache else ""
            lapor(f"   {os.path.basename(v)}: {len(paths)} gambar{ket}")

        info_video, fitur_cache_hit = analisis_semua_frame(
            video_sah, paths_per_video, durasi_video, cfg, cache=cache, progress=lapor
        )

        # 5/7 Penilaian CLIP + pemahaman footage
        lapor("5/7 AI menilai produk, daya kejut, dan kecocokan narasi...")
        produk_prob, kejut_prob, narasi_logit, clip_cache_hit = hitung_clip(
            video_sah,
            paths_per_video,
            [s["teks"] for s in slot],
            info_proyek.nama_produk,
            cfg,
            cache=cache,
            progress=lapor,
        )

        buat_cs = contact_sheet if contact_sheet is not None else (cfg.algoritma != "lama")
        if cfg.algoritma != "lama" or buat_cs:
            pemahaman, pemahaman_cache = analisis_pemahaman_footage(
                video_sah=video_sah,
                paths_per_video=paths_per_video,
                info_video=info_video,
                units=units,
                cuts=cuts,
                nama_produk=info_proyek.nama_produk,
                daftar_bukti_proyek=info_proyek.daftar_bukti,
                ref_produk_path=ref_produk_path,
                cfg=cfg,
                cache=cache,
                progress=lapor,
            )
            ring_p = pemahaman["ringkasan"]
            lapor(
                f"   Pemahaman footage: {ring_p['unit_layak']}/{ring_p['total_unit']} unit layak, "
                f"{ring_p['unit_tersaring']} tersaring ({ring_p['unit_duplikat']} duplikat)"
            )
            lapor(f"   Distribusi bidikan unit: {ring_p['distribusi_bidikan']}")
            if buat_cs:
                contact_sheet_paths = buat_contact_sheet_semua_video(
                    folder_abs,
                    video_sah,
                    paths_per_video,
                    pemahaman,
                    pakai_relpath=cfg.gunakan_cache,
                )
                for cs in contact_sheet_paths:
                    lapor(f"   Contact sheet: {cs}")

        F = susun_fitur(info_video, produk_prob, kejut_prob, narasi_logit, cuts, cfg)

        # 6/7 Pemilihan potongan
        lapor("6/7 Memilih potongan terbaik...")
        peringatan_pemilihan: list[str] = []
        if cfg.algoritma != "lama" and pemahaman is not None:
            embed_per_video = muat_embedding_untuk_pemilihan(
                video_sah, paths_per_video, cfg, cache=cache
            )
            pilihan, pakai_ulang, peringatan_pemilihan = pilih_semua_baru(
                slot, units, F, pemahaman, embed_per_video, video_sah, cfg
            )
        else:
            pilihan, pakai_ulang = pilih_semua(slot, units, F, cfg)

        for i, p in enumerate(pilihan):
            label = "HOOK" if i == 0 else f"{i + 1:>4}"
            bid_txt = f" [{p['jenis_bidikan']}]" if p.get("jenis_bidikan") else ""
            reused = p.get("pakai_ulang_slot", p["level"] != 1)
            catatan = "  (adegan dipakai ulang)" if reused else ""
            lapor(
                f"   {label} -> {os.path.basename(video_sah[p['video']])} "
                f"[{p['mulai']:.1f}-{p['mulai'] + p['panjang']:.1f} dtk]{bid_txt}{catatan}"
            )
            lapor(f"      alasan: {p['alasan']}")

        for pw in peringatan_pemilihan:
            lapor(f"   PERINGATAN: {pw}")
        if pakai_ulang:
            lapor(
                f"   PERINGATAN: adegan kurang, {pakai_ulang} potongan memakai adegan yang "
                "sama di bagian lain. Tambahkan video sumber agar semua visual unik."
            )

        rencana_path = os.path.join(folder_abs, "rencana.json")
        cache_stats = {
            "transkrip_cache": transkrip_cache,
            "adegan_cache_hit": adegan_cache,
            "frame_cache_hit": frame_cache_hit,
            "fitur_cache_hit": fitur_cache_hit,
            "clip_cache_hit": clip_cache_hit,
            "pemahaman_cache": pemahaman_cache,
            "total_video": len(video_sah),
        }
        catatan_pemahaman: dict[str, Any] = {}
        if pemahaman is not None:
            catatan_pemahaman["pemahaman_footage"] = pemahaman["ringkasan"]
        if peringatan_pemilihan:
            catatan_pemahaman["peringatan_pemilihan"] = peringatan_pemahaman

        overlay_info = None
        if cfg.algoritma != "lama":
            overlay_info = hitung_rencana_overlay(info_proyek, slot, dur_audio, cfg)
            bgm_ditemukan = cari_bgm(folder_abs, cfg, bgm_pilihan=bgm)
            overlay_info["bgm_file"] = bgm_ditemukan
            lapor(
                f"   Overlay: hook='{overlay_info['hook_text']}' ({overlay_info['hook_sumber']}, "
                f"tekan={overlay_info['hook_kata_penekanan']}, {overlay_info['hook_mulai']:.1f}-{overlay_info['hook_akhir']:.1f}s)"
            )
            target_lbl = (
                "tengah->ikon-akun"
                if overlay_info["cta_jenis"] == "follow"
                else ("tengah->kiri-bawah" if overlay_info["cta_posisi_kiri"] else "tengah->tengah-bawah")
            )
            lapor(
                f"            cta_ikon='{overlay_info['cta_jenis']}' "
                f"({target_lbl}, "
                f"{overlay_info['cta_mulai']:.1f}-{overlay_info['cta_akhir']:.1f}s, "
                f"outro={overlay_info['outro_detik']:.2f}s) | subtitle={'aktif' if overlay_info['subtitle_aktif'] else 'dihapus'}"
            )

        terkunci_lama: list[dict[str, Any]] = []
        if cfg.algoritma != "lama" and os.path.exists(rencana_path):
            try:
                with open(rencana_path, encoding="utf-8") as f_old:
                    data_old = json.load(f_old)
                terkunci_lama = [
                    x for x in (data_old.get("slot") or [])
                    if isinstance(x, dict) and x.get("terkunci") is True
                ]
            except (OSError, ValueError):
                terkunci_lama = []

        rencana = susun_rencana(
            info_proyek=info_proyek,
            cfg=cfg,
            file_audio=file_audio,
            dur_audio=dur_audio,
            video_sah=video_sah,
            durasi_video=durasi_video,
            slot=slot,
            pilihan=pilihan,
            pakai_ulang=pakai_ulang,
            catatan_tambahan=catatan_pemahaman,
            overlay_info=overlay_info,
        )
        if terkunci_lama:
            video_abs_map = {os.path.abspath(vp): vi for vi, vp in enumerate(video_sah)}
            slots_baru = rencana["slot"]
            dipakai_baru: set[int] = set()
            jumlah_terkunci = 0
            for old_s in terkunci_lama:
                vp_old = os.path.abspath(str(old_s.get("video_path") or ""))
                if vp_old not in video_abs_map:
                    continue
                oa, ob = float(old_s.get("mulai", 0.0)), float(old_s.get("akhir", 0.0))
                kandidat_idx = None
                overlap_maks = -1.0
                for j, ns in enumerate(slots_baru):
                    if j in dipakai_baru:
                        continue
                    na, nb = float(ns["mulai"]), float(ns["akhir"])
                    ov_len = min(ob, nb) - max(oa, na)
                    if ov_len > overlap_maks:
                        overlap_maks = ov_len
                        kandidat_idx = j
                if kandidat_idx is None or overlap_maks <= 0.1:
                    continue
                dipakai_baru.add(kandidat_idx)
                target_s = slots_baru[kandidat_idx]
                src_dur = float(old_s.get("sumber_durasi") or target_s["durasi"])
                target_s["video_id"] = video_abs_map[vp_old]
                target_s["video_file"] = os.path.basename(vp_old)
                target_s["video_path"] = vp_old
                target_s["sumber_mulai"] = round(float(old_s.get("sumber_mulai", 0.0)), 6)
                target_s["sumber_durasi"] = round(src_dur, 6)
                target_s["faktor_slowmo"] = round(
                    min(cfg.slowmo_maks, max(1.0, float(target_s["durasi"]) / max(0.1, src_dur))),
                    6,
                )
                if old_s.get("arah_zoom") in ("in", "out"):
                    target_s["arah_zoom"] = old_s["arah_zoom"]
                if old_s.get("kekuatan_zoom") is not None:
                    target_s["kekuatan_zoom"] = float(old_s["kekuatan_zoom"])
                for k_meta in ("frame_tengah", "jenis_bidikan", "isi_utama", "skor", "alasan"):
                    if k_meta in old_s:
                        target_s[k_meta] = old_s[k_meta]
                target_s["terkunci"] = True
                jumlah_terkunci += 1
            if jumlah_terkunci:
                lapor(f"   Slot terkunci dipertahankan: {jumlah_terkunci} slot")

        # ===== PROFESSIONAL ENHANCEMENT TIER 1 =====
        if cfg.algoritma != "lama" and pemahaman is not None:
            lapor("8/7 Professional enhancement: hook, demo, CTA, platform optimization...")
            try:
                enhancement_report = enhance_pipeline_with_professional_features(
                    slot=slot,
                    units=units,
                    pemahaman=pemahaman,
                    pilihan=pilihan,
                    info_proyek=info_proyek,
                    cfg=cfg,
                    durasi_audio=dur_audio,
                    progress=lapor,
                )

                # Apply enhancements to rencana
                rencana = apply_enhancements_to_rencana(
                    rencana=rencana,
                    enhancement_report=enhancement_report,
                    cfg=cfg,
                )

                # Save enhancement report
                enhancement_html = os.path.join(folder_abs, "_laporan", "enhancement_report.html")
                os.makedirs(os.path.dirname(enhancement_html), exist_ok=True)
                generate_enhancement_report_html(enhancement_report, enhancement_html)
                lapor(f"   Enhancement report: {enhancement_html}")

                # Log top recommendations
                if enhancement_report["hook_optimization"]["variants"]:
                    best_hook = enhancement_report["hook_optimization"]["variants"][0]
                    lapor(f"   🎯 Recommended hook: {best_hook['text'][:50]}...")
                if enhancement_report["cta_optimization"]["variants"]:
                    best_cta = enhancement_report["cta_optimization"]["variants"][0]
                    lapor(f"   📱 Recommended CTA: {best_cta['text'][:50]}...")

            except Exception as e:
                lapor(f"   ⚠️ Enhancement error (non-critical): {e}")

        simpan_rencana(rencana, rencana_path)
        lapor(f"Rencana edit disimpan: {rencana_path}")

        storyboard_path = None
        if cfg.algoritma != "lama":
            storyboard_path = buat_storyboard_html(
                folder_abs, rencana, paths_per_video, pakai_relpath=cfg.gunakan_cache
            )
            lapor(f"Storyboard uji: {storyboard_path}")
    finally:
        if os.path.exists(folder_frame_tmp):
            shutil.rmtree(folder_frame_tmp, ignore_errors=True)

    output_path = None
    loudness = None
    if not hanya_rencana:
        lapor("7/7 Merakit video 9:16 dengan zoom, overlay, dan audio...")
        output_path = rakit_dari_rencana(
            rencana,
            folder_abs,
            cfg,
            output=output,
            folder_utama=FOLDER_UTAMA,
            bgm_override=bgm,
            progress=lapor,
        )
        if cfg.algoritma != "lama":
            loudness = ukur_loudness_ebur128(output_path)
            if loudness.get("integrated_lufs") is not None:
                lapor(
                    f"   Loudness (ebur128): {loudness['integrated_lufs']:.1f} LUFS | "
                    f"LRA: {loudness['lra_lu']:.1f} LU | Peak: {loudness['true_peak_dbfs']:.1f} dBFS"
                )
        lapor(f"Selesai! Hasil ada di {output_path}")
    else:
        lapor("7/7 Render dilewati (--hanya-rencana).")

    laporan = None
    if cfg.algoritma != "lama":
        from .produksi import buat_laporan_proyek
        laporan = buat_laporan_proyek(rencana, folder_abs, loudness=loudness)
        lapor(f"Laporan proyek : {laporan['html_path']}")

    waktu_total = round(time.time() - mulai_total, 2)
    lapor(f"Waktu proses: {waktu_total} detik")
    log_path = logger.simpan()

    return {
        "rencana_path": rencana_path,
        "output_path": output_path,
        "log_path": log_path,
        "contact_sheets": contact_sheet_paths,
        "storyboard_path": storyboard_path,
        "laporan_path": laporan["html_path"] if laporan else None,
        "laporan": laporan,
        "pemahaman": pemahaman,
        "loudness": loudness,
        "waktu_detik": waktu_total,
        "cache_stats": cache_stats,
        "rencana": rencana,
    }


def render_dari_rencana(
    rencana_path: str,
    cfg: Konfigurasi | None = None,
    bgm: str | None = None,
    output: str | None = None,
    cli_overrides: dict[str, Any] | None = None,
    progress: ProgressCallback | None = None,
) -> dict[str, Any]:
    """Render video langsung dari file rencana.json tanpa menjalankan analisis ulang."""
    mulai_total = time.time()
    rencana = muat_rencana(rencana_path)
    folder_proyek = os.path.dirname(os.path.abspath(rencana_path))

    cfg = cfg or Konfigurasi()
    if isinstance(rencana.get("pengaturan"), dict):
        cfg.terapkan_override(rencana["pengaturan"])
    if cli_overrides:
        cfg.terapkan_override(cli_overrides)

    logger = LoggerSesi(folder_proyek, prefix="render")

    def lapor(pesan: str) -> None:
        logger.catat(pesan, ke_konsol=True, callback=progress)

    lapor(f"Merender dari rencana: {rencana_path}")
    lapor(f"Proyek: {rencana.get('proyek')} ({len(rencana['slot'])} slot)")
    output_path = rakit_dari_rencana(
        rencana,
        folder_proyek,
        cfg,
        output=output,
        folder_utama=FOLDER_UTAMA,
        bgm_override=bgm,
        progress=lapor,
    )
    loudness = ukur_loudness_ebur128(output_path) if rencana.get("algoritma") != "lama" else None
    if loudness and loudness.get("integrated_lufs") is not None:
        lapor(
            f"   Loudness (ebur128): {loudness['integrated_lufs']:.1f} LUFS | "
            f"LRA: {loudness['lra_lu']:.1f} LU | Peak: {loudness['true_peak_dbfs']:.1f} dBFS"
        )
    waktu_total = round(time.time() - mulai_total, 2)
    lapor(f"Selesai! Hasil ada di {output_path}")
    lapor(f"Waktu render: {waktu_total} detik")
    log_path = logger.simpan()

    return {
        "rencana_path": os.path.abspath(rencana_path),
        "output_path": output_path,
        "log_path": log_path,
        "loudness": loudness,
        "waktu_detik": waktu_total,
        "rencana": rencana,
    }
