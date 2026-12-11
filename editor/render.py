"""Rendering potongan video (Tahap 6: mode bingkai, HDR->SDR, zoom halus, slow-mo, cache & paralel), overlay, dan perakitan akhir."""

from concurrent.futures import ThreadPoolExecutor, as_completed
import os
import shutil
import time
from typing import Any

from .audio import (
    bangun_filter_audio,
    bangun_filter_audio_tahap5,
    buat_sfx,
    cari_bgm,
    kumpulkan_sfx_transisi,
    siapkan_sfx_overlay,
)
from .cache import ManajerCache
from .konfigurasi import FOLDER_UTAMA, Konfigurasi
from .kualitas import (
    InfoVideo,
    bangun_prefix_hdr_ke_sdr,
    deteksi_info_video,
    hitung_dimensi_foreground,
    hitung_fokus_produk_x,
    siapkan_lut_hdr_ke_sdr,
)
from .log import ProgressCallback
from .overlay import (
    bangun_file_ass,
    bangun_filter_overlay_video,
    buat_aset_cta_ikon,
    buat_aset_hook_ketik,
)
from .proyek import jalankan_perintah, path_output_proyek


def _rantai_slowmo(faktor: float, cfg: Konfigurasi, mode_legacy: bool) -> str:
    if mode_legacy or cfg.mode_slowmo == "duplikat":
        return f"setpts=PTS*{faktor:.4f}," if faktor > 1.001 else ""
    if faktor <= 1.001:
        return ""
    if cfg.mode_slowmo == "interpolasi":
        return (
            f"setpts=PTS*{faktor:.4f},"
            f"minterpolate=fps={cfg.fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,"
        )
    # mode_slowmo == "hold": putar 1x mulus lalu biarkan tpad hold frame akhir bila perlu
    return ""


def render_potongan(
    file_video: str,
    mulai_sumber: float,
    butuh_detik: float,
    faktor: float,
    arah_zoom: str,
    kekuatan_zoom: float,
    nama_file: str,
    cfg: Konfigurasi,
    *,
    info_video: InfoVideo | None = None,
    folder_lut: str | None = None,
    fokus_x: float | None = None,
    threads_ffmpeg: int | None = None,
    mode_legacy: bool = False,
) -> None:
    """Render satu potongan 9:16 dengan mode bingkai, HDR->SDR, slow-mo, hold-frame, dan zoom halus."""
    jumlah_frame = max(1, round(butuh_detik * cfg.fps))
    stop_dur = max(10, int(butuh_detik) + 5)
    slowmo = _rantai_slowmo(faktor, cfg, mode_legacy)
    thread_args = ["-threads", str(threads_ffmpeg)] if threads_ffmpeg else []

    if mode_legacy:
        w0 = int(round(cfg.lebar * (1 + kekuatan_zoom) / 2.0)) * 2
        h0 = int(round(cfg.tinggi * (1 + kekuatan_zoom) / 2.0)) * 2
        if arah_zoom == "in":
            z = f"(1+{kekuatan_zoom}*t/{butuh_detik:.3f})"
        else:
            z = f"(1+{kekuatan_zoom}*(1-t/{butuh_detik:.3f}))"
        vf = (
            f"scale={w0}:{h0}:force_original_aspect_ratio=increase,"
            f"crop={w0}:{h0},setsar=1,{slowmo}fps={cfg.fps},"
            f"tpad=stop_mode=clone:stop_duration={stop_dur},"
            f"scale=w='trunc({cfg.lebar}*{z}/2)*2':h='trunc({cfg.tinggi}*{z}/2)*2':eval=frame,"
            f"crop={cfg.lebar}:{cfg.tinggi},setsar=1"
        )
        jalankan_perintah([
            "ffmpeg", "-y", "-ss", f"{mulai_sumber:.3f}", "-i", file_video,
            "-an", "-vf", vf, "-frames:v", str(jumlah_frame),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
            "-pix_fmt", "yuv420p", nama_file,
        ])
        return

    info = info_video or deteksi_info_video(file_video)
    hdr_prefix = bangun_prefix_hdr_ke_sdr(info, folder_lut=folder_lut) if cfg.hdr_ke_sdr else ""
    hdr_seg = f"{hdr_prefix}," if hdr_prefix else ""

    den = max(1, jumlah_frame - 1)
    if arah_zoom == "in":
        z_expr = f"1+{kekuatan_zoom:.4f}*min(1,in/{den})"
    else:
        z_expr = f"1+{kekuatan_zoom:.4f}*(1-min(1,in/{den}))"

    skala_ss = max(1.0, float(cfg.skala_supersample_zoom))
    mode_bingkai = str(cfg.mode_bingkai or "crop").lower()

    if mode_bingkai == "blur":
        fg_w, fg_h = hitung_dimensi_foreground(info.lebar, info.tinggi, cfg.lebar, cfg.tinggi)
        if cfg.zoom_halus and kekuatan_zoom > 0.001:
            fw_ss = int(round(fg_w * skala_ss / 2.0)) * 2
            fh_ss = int(round(fg_h * skala_ss / 2.0)) * 2
            fg_chain = (
                f"scale={fw_ss}:{fh_ss}:flags=bilinear,"
                f"zoompan=z='{z_expr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
                f"d=1:s={fg_w}x{fg_h}:fps={cfg.fps}"
            )
        else:
            fg_chain = f"scale={fg_w}:{fg_h}:flags=bilinear"

        filter_cmp = (
            f"[0:v]{hdr_seg}{slowmo}fps={cfg.fps},"
            f"tpad=stop_mode=clone:stop_duration={stop_dur},split=2[vbg][vfg];"
            f"[vbg]scale={cfg.lebar}:{cfg.tinggi}:force_original_aspect_ratio=increase,"
            f"crop={cfg.lebar}:{cfg.tinggi},boxblur=26:2,eq=brightness=-0.06[bg];"
            f"[vfg]{fg_chain}[fg];"
            f"[bg][fg]overlay=(W-w)/2:(H-h)/2:shortest=1,setsar=1,format=yuv420p[vout]"
        )
        jalankan_perintah([
            "ffmpeg", "-y", *thread_args, "-ss", f"{mulai_sumber:.3f}", "-i", file_video,
            "-an", "-filter_complex", filter_cmp, "-map", "[vout]",
            "-frames:v", str(jumlah_frame),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
            "-pix_fmt", "yuv420p", nama_file,
        ])
        return

    # Mode "crop" (bawaan) atau "crop_produk"
    if mode_bingkai == "crop_produk":
        fx = fokus_x if fokus_x is not None else hitung_fokus_produk_x(file_video, mulai_sumber, butuh_detik)
        crop_x = f"(iw-ow)*{fx:.3f}"
    else:
        crop_x = "(iw-ow)/2"

    if cfg.zoom_halus and kekuatan_zoom > 0.001:
        sw = int(round(cfg.lebar * skala_ss / 2.0)) * 2
        sh = int(round(cfg.tinggi * skala_ss / 2.0)) * 2
        vf = (
            f"{hdr_seg}{slowmo}fps={cfg.fps},"
            f"scale={sw}:{sh}:force_original_aspect_ratio=increase:flags=bilinear,"
            f"crop={sw}:{sh}:{crop_x}:(ih-oh)/2,setsar=1,"
            f"tpad=stop_mode=clone:stop_duration={stop_dur},"
            f"zoompan=z='{z_expr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d=1:s={cfg.lebar}x{cfg.tinggi}:fps={cfg.fps},"
            f"setsar=1,format=yuv420p"
        )
    else:
        w0 = int(round(cfg.lebar * (1 + kekuatan_zoom) / 2.0)) * 2
        h0 = int(round(cfg.tinggi * (1 + kekuatan_zoom) / 2.0)) * 2
        z = (
            f"(1+{kekuatan_zoom}*t/{butuh_detik:.3f})"
            if arah_zoom == "in"
            else f"(1+{kekuatan_zoom}*(1-t/{butuh_detik:.3f}))"
        )
        vf = (
            f"{hdr_seg}{slowmo}fps={cfg.fps},"
            f"scale={w0}:{h0}:force_original_aspect_ratio=increase,"
            f"crop={w0}:{h0}:{crop_x}:(ih-oh)/2,setsar=1,"
            f"tpad=stop_mode=clone:stop_duration={stop_dur},"
            f"scale=w='trunc({cfg.lebar}*{z}/2)*2':h='trunc({cfg.tinggi}*{z}/2)*2':eval=frame,"
            f"crop={cfg.lebar}:{cfg.tinggi},setsar=1,format=yuv420p"
        )

    jalankan_perintah([
        "ffmpeg", "-y", *thread_args, "-ss", f"{mulai_sumber:.3f}", "-i", file_video,
        "-an", "-vf", vf, "-frames:v", str(jumlah_frame),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-pix_fmt", "yuv420p", nama_file,
    ])


def rakit_dari_rencana(
    rencana: dict[str, Any],
    folder_proyek: str,
    cfg: Konfigurasi,
    output: str | None = None,
    folder_utama: str = FOLDER_UTAMA,
    bgm_override: str | None = None,
    progress: ProgressCallback | None = None,
) -> str:
    """Render seluruh potongan sesuai rencana.json (paralel + cache potongan), tambah overlay + audio, dan ekspor mp4."""
    nama_proyek = rencana.get("proyek") or os.path.basename(os.path.abspath(folder_proyek))
    output_abs = path_output_proyek(
        nama_proyek,
        folder_proyek,
        output_dir=cfg.folder_output,
        output_kustom=output,
    )

    folder_temp = os.path.join(folder_proyek, "_temp")
    shutil.rmtree(folder_temp, ignore_errors=True)
    os.makedirs(folder_temp, exist_ok=True)

    slots = rencana["slot"]
    dur_audio = float(rencana["durasi_audio"])
    file_audio = os.path.abspath(rencana["audio"])
    overlay_info = rencana.get("overlay")
    mode_baru = (rencana.get("algoritma") != "lama") and (overlay_info is not None)

    outro_detik = float(overlay_info.get("outro_detik", 0.0)) if mode_baru else 0.0
    dur_total_video = (
        float(overlay_info.get("durasi_video_total") or (dur_audio + outro_detik))
        if mode_baru
        else dur_audio
    )

    try:
        t_klip_mulai = time.time()
        daftar: list[str] = [""] * len(slots)

        if not mode_baru:
            for i, s in enumerate(slots):
                butuh = float(s["akhir"]) - float(s["mulai"])
                nama = os.path.join(folder_temp, f"p{i:03d}.mp4")
                arah = s.get("arah_zoom") or ("in" if i % 2 == 0 else "out")
                kekuatan = float(s.get("kekuatan_zoom") or (cfg.zoom_hook if i == 0 else cfg.zoom_maks))
                render_potongan(
                    s["video_path"],
                    float(s["sumber_mulai"]),
                    butuh,
                    float(s["faktor_slowmo"]),
                    arah,
                    kekuatan,
                    nama,
                    cfg,
                    mode_legacy=True,
                )
                daftar[i] = nama
                if progress:
                    progress(f"   potongan {i + 1}/{len(slots)} ({butuh:.1f} detik, zoom {arah})")
        else:
            folder_lut = os.path.join(os.path.abspath(folder_proyek), "_cache", "lut")
            info_cache: dict[str, InfoVideo] = {}
            for s in slots:
                vp = os.path.abspath(s["video_path"])
                if vp not in info_cache:
                    info_cache[vp] = deteksi_info_video(vp)

            jumlah_hdr = sum(1 for iv in info_cache.values() if iv.is_hdr)
            if cfg.hdr_ke_sdr and jumlah_hdr > 0:
                for iv in info_cache.values():
                    if iv.is_hdr:
                        siapkan_lut_hdr_ke_sdr(iv.color_transfer, folder_lut=folder_lut)

            cache_p = ManajerCache(
                folder_proyek,
                aktif=bool(cfg.gunakan_cache and cfg.cache_potongan),
            )

            tugas_render: list[tuple[int, dict[str, Any], float, str, float, str, InfoVideo, float | None]] = []
            cache_hit = 0
            for i, s in enumerate(slots):
                butuh = float(s["akhir"]) - float(s["mulai"])
                if i == len(slots) - 1 and outro_detik > 0.0:
                    butuh += outro_detik
                arah = s.get("arah_zoom") or ("in" if i % 2 == 0 else "out")
                kekuatan = float(s.get("kekuatan_zoom") or (cfg.zoom_hook if i == 0 else cfg.zoom_maks))
                vp = os.path.abspath(s["video_path"])
                iv = info_cache[vp]

                cached = cache_p.muat_potongan(
                    vp,
                    float(s["sumber_mulai"]),
                    butuh,
                    float(s["faktor_slowmo"]),
                    arah,
                    kekuatan,
                    cfg,
                )
                if cached is not None:
                    daftar[i] = os.path.abspath(cached)
                    cache_hit += 1
                    if progress:
                        ekstra = f" (+{outro_detik:.1f}s outro)" if (i == len(slots) - 1 and outro_detik > 0) else ""
                        progress(f"   potongan {i + 1}/{len(slots)} ({butuh:.1f} detik, zoom {arah}{ekstra}, cache)")
                else:
                    out_p = os.path.join(folder_temp, f"p{i:03d}.mp4")
                    fx = (
                        hitung_fokus_produk_x(vp, float(s["sumber_mulai"]), butuh)
                        if cfg.mode_bingkai == "crop_produk"
                        else None
                    )
                    tugas_render.append((i, s, butuh, arah, kekuatan, out_p, iv, fx))

            workers = max(1, min(int(cfg.jumlah_worker_render), max(1, len(tugas_render))))

            def _kerjakan(item: tuple[int, dict[str, Any], float, str, float, str, InfoVideo, float | None]) -> tuple[int, str, float, str]:
                i, s, butuh, arah, kekuatan, out_p, iv, fx = item
                vp = os.path.abspath(s["video_path"])
                render_potongan(
                    vp,
                    float(s["sumber_mulai"]),
                    butuh,
                    float(s["faktor_slowmo"]),
                    arah,
                    kekuatan,
                    out_p,
                    cfg,
                    info_video=iv,
                    folder_lut=folder_lut,
                    fokus_x=fx,
                    threads_ffmpeg=(2 if workers > 1 else None),
                    mode_legacy=False,
                )
                saved = cache_p.simpan_potongan(
                    vp,
                    float(s["sumber_mulai"]),
                    butuh,
                    float(s["faktor_slowmo"]),
                    arah,
                    kekuatan,
                    cfg,
                    out_p,
                )
                return i, os.path.abspath(saved), butuh, arah

            if tugas_render:
                if workers == 1:
                    for item in tugas_render:
                        i, res_p, butuh, arah = _kerjakan(item)
                        daftar[i] = res_p
                        if progress:
                            ekstra = f" (+{outro_detik:.1f}s outro)" if (i == len(slots) - 1 and outro_detik > 0) else ""
                            progress(f"   potongan {i + 1}/{len(slots)} ({butuh:.1f} detik, zoom {arah}{ekstra})")
                else:
                    with ThreadPoolExecutor(max_workers=workers) as pool:
                        futures = {pool.submit(_kerjakan, item): item[0] for item in tugas_render}
                        for fut in as_completed(futures):
                            i, res_p, butuh, arah = fut.result()
                            daftar[i] = res_p
                            if progress:
                                ekstra = f" (+{outro_detik:.1f}s outro)" if (i == len(slots) - 1 and outro_detik > 0) else ""
                                progress(f"   potongan {i + 1}/{len(slots)} ({butuh:.1f} detik, zoom {arah}{ekstra})")

            dur_klip = time.time() - t_klip_mulai
            if progress:
                progress(
                    f"   kualitas: bingkai={cfg.mode_bingkai}, zoom_halus={'aktif' if cfg.zoom_halus else 'nonaktif'}, "
                    f"slowmo={cfg.mode_slowmo}, HDR={jumlah_hdr}/{len(info_cache)}, "
                    f"cache_potongan={cache_hit}/{len(slots)}, worker={workers} ({dur_klip:.2f}s)"
                )

        file_daftar = os.path.join(folder_temp, "daftar.txt")
        with open(file_daftar, "w", encoding="utf-8") as f:
            for d in daftar:
                path_item = os.path.basename(d) if not mode_baru else os.path.abspath(d)
                aman = path_item.replace("'", "'\\''")
                f.write(f"file '{aman}'\n")

        if not mode_baru:
            sfx_awal, sfx_trans = buat_sfx(folder_proyek, folder_utama, progress=progress)
            titik_transisi = [float(s["mulai"]) for s in slots[1:]]
            filter_audio = bangun_filter_audio(titik_transisi, cfg)
            jalankan_perintah(
                [
                    "ffmpeg", "-y",
                    "-f", "concat", "-safe", "0", "-i", "daftar.txt",
                    "-i", file_audio, "-i", os.path.abspath(sfx_awal), "-i", os.path.abspath(sfx_trans),
                    "-filter_complex", filter_audio,
                    "-map", "0:v", "-map", "[aout]",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                    "-t", f"{dur_audio:.3f}", "-movflags", "+faststart", output_abs,
                ],
                cwd=folder_temp,
            )
            return output_abs

        # --- Mode Tahap 5/6: Hook ketik + CTA ikon minimalis + SFX ketik/ting + BGM ducking + loudnorm ---
        sfx_awal, _ = buat_sfx(folder_proyek, folder_utama, progress=progress)
        sfx_trans_list = kumpulkan_sfx_transisi(folder_proyek, folder_utama, progress=progress)
        sfx_ketik_path, sfx_ting_path = siapkan_sfx_overlay(folder_proyek, folder_utama)

        bgm_path = bgm_override or overlay_info.get("bgm_file") or cari_bgm(folder_proyek, cfg)
        if bgm_path and not os.path.exists(bgm_path):
            bgm_path = None
        if progress:
            progress(
                f"   audio: {len(sfx_trans_list)} variasi SFX transisi, SFX ketik + SFX ting aktif"
                + (f", BGM={os.path.basename(bgm_path)} (ducking aktif)" if bgm_path else ", tanpa BGM (folder bgm/ kosong)")
            )

        ass_filename = None
        if overlay_info.get("subtitle_aktif"):
            ass_path = os.path.join(folder_temp, "subtitles.ass")
            if bangun_file_ass(slots, cfg, ass_path):
                ass_filename = "subtitles.ass"

        hook_concat_path, ketik_timings, hook_y = buat_aset_hook_ketik(
            overlay_info, folder_temp, cfg
        )
        cta_concat_path, cta_jenis, cta_kiri = buat_aset_cta_ikon(overlay_info, folder_temp, cfg)

        use_ketik = bool(hook_concat_path and ketik_timings)
        cta_ting_waktu = (
            float(overlay_info.get("cta_mulai", 0.0))
            if (cta_concat_path and overlay_info.get("cta_aktif"))
            else None
        )

        filter_audio, titik_sfx = bangun_filter_audio_tahap5(
            slots=slots,
            dur_audio=dur_audio,
            dur_total_video=dur_total_video,
            sfx_trans_list=sfx_trans_list,
            bgm_path=bgm_path,
            cfg=cfg,
            sfx_ketik_path=sfx_ketik_path if use_ketik else None,
            ketik_timings=ketik_timings if use_ketik else None,
            sfx_ting_path=sfx_ting_path if cta_ting_waktu is not None else None,
            cta_ting_waktu=cta_ting_waktu,
        )
        if progress:
            if cta_jenis == "follow":
                pos_txt = "tengah->ikon-akun"
            elif cta_kiri:
                pos_txt = "tengah->kiri-bawah"
            else:
                pos_txt = "tengah->tengah-bawah"
            progress(
                f"   transisi ber-SFX: {len(titik_sfx)}/{max(0, len(slots) - 1)} perpindahan"
                + (f" | hook ketik: {len(ketik_timings)} ketukan" if use_ketik else "")
                + (f" | ikon CTA: {cta_jenis} ({pos_txt})" if cta_concat_path else "")
            )

        cmd = [
            "ffmpeg", "-y",
            "-f", "concat", "-safe", "0", "-i", "daftar.txt",
            "-i", file_audio,
            "-i", os.path.abspath(sfx_awal),
        ]
        for s_p in sfx_trans_list:
            cmd.extend(["-i", os.path.abspath(s_p)])
        inp_counter = 3 + len(sfx_trans_list)

        if use_ketik:
            cmd.extend(["-i", os.path.abspath(sfx_ketik_path)])
            inp_counter += 1
        if cta_ting_waktu is not None:
            cmd.extend(["-i", os.path.abspath(sfx_ting_path)])
            inp_counter += 1
        if bgm_path:
            cmd.extend(["-stream_loop", "-1", "-i", os.path.abspath(bgm_path)])
            inp_counter += 1

        hook_inp_idx = None
        if hook_concat_path:
            hook_inp_idx = inp_counter
            inp_counter += 1
            cmd.extend(["-f", "concat", "-safe", "0", "-i", os.path.abspath(hook_concat_path)])

        cta_inp_idx = None
        if cta_concat_path:
            cta_inp_idx = inp_counter
            inp_counter += 1
            cmd.extend(["-f", "concat", "-safe", "0", "-i", os.path.abspath(cta_concat_path)])

        overlay_vf, v_out_lbl = bangun_filter_overlay_video(
            overlay_info,
            ass_filename,
            cfg,
            hook_inp_idx=hook_inp_idx,
            hook_y=hook_y,
            cta_inp_idx=cta_inp_idx,
        )

        if overlay_vf and v_out_lbl:
            filter_gabungan = f"{overlay_vf};{filter_audio}"
            cmd.extend([
                "-filter_complex", filter_gabungan,
                "-map", v_out_lbl, "-map", "[aout]",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
            ])
        else:
            cmd.extend([
                "-filter_complex", filter_audio,
                "-map", "0:v", "-map", "[aout]",
                "-c:v", "copy",
            ])

        cmd.extend([
            "-c:a", "aac", "-b:a", "192k",
            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
            "-t", f"{dur_total_video:.3f}", "-movflags", "+faststart", output_abs,
        ])
        jalankan_perintah(cmd, cwd=folder_temp)
    finally:
        shutil.rmtree(folder_temp, ignore_errors=True)

    return output_abs
