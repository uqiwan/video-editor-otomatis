"""Pengelolaan SFX bervariasi, BGM dengan ducking, normalisasi loudness, dan ukur ebur128."""

import os
import re
from typing import Any

from .konfigurasi import EKSTENSI_AUDIO, FOLDER_SFX_DEFAULT, FOLDER_UTAMA, Konfigurasi
from .log import ProgressCallback
from .proyek import jalankan_perintah


def cari_sfx(nama: str, folder_proyek: str, folder_utama: str = FOLDER_UTAMA) -> str | None:
    """Cari satu file SFX di folder proyek, lalu di FOLDER_SFX_DEFAULT, lalu di folder utama."""
    for lokasi in (folder_proyek, FOLDER_SFX_DEFAULT, folder_utama):
        if not lokasi or not os.path.isdir(lokasi):
            continue
        for ext in (".wav", ".mp3", ".m4a"):
            p = os.path.join(lokasi, nama + ext)
            if os.path.exists(p):
                return p
    return None


def buat_sfx(
    folder_proyek: str,
    folder_utama: str = FOLDER_UTAMA,
    progress: ProgressCallback | None = None,
) -> tuple[str, str]:
    """Pastikan sfx_awal dan sfx_transisi dasar tersedia (kompatibel mode lama)."""
    sfx_awal = cari_sfx("sfx_awal", folder_proyek, folder_utama)
    sfx_trans = cari_sfx("sfx_transisi", folder_proyek, folder_utama)

    target_folder = FOLDER_SFX_DEFAULT if os.path.isdir(FOLDER_SFX_DEFAULT) else folder_utama

    if sfx_awal is None:
        sfx_awal = os.path.join(target_folder, "sfx_awal.wav")
        if progress:
            progress("   membuat efek suara pembuka otomatis (sfx_awal.wav)")
        jalankan_perintah([
            "ffmpeg", "-y",
            "-f", "lavfi", "-i", "sine=frequency=60:duration=0.7",
            "-f", "lavfi", "-i", "anoisesrc=color=white:duration=0.5:amplitude=0.8",
            "-filter_complex",
            "[0:a]afade=t=out:st=0.05:d=0.65,volume=2.2[thump];"
            "[1:a]highpass=f=1500,afade=t=in:d=0.12,afade=t=out:st=0.12:d=0.38,volume=0.6[hiss];"
            "[thump][hiss]amix=inputs=2:duration=longest:normalize=0,"
            "aformat=sample_rates=44100:channel_layouts=stereo,alimiter=limit=0.9[o]",
            "-map", "[o]", sfx_awal,
        ])

    if sfx_trans is None:
        sfx_trans = os.path.join(target_folder, "sfx_transisi.wav")
        if progress:
            progress("   membuat efek suara transisi otomatis (sfx_transisi.wav)")
        jalankan_perintah([
            "ffmpeg", "-y",
            "-f", "lavfi", "-i", "anoisesrc=color=pink:duration=0.35:amplitude=0.9",
            "-af",
            "highpass=f=500,lowpass=f=7000,"
            "afade=t=in:d=0.15,afade=t=out:st=0.15:d=0.20,"
            "aformat=sample_rates=44100:channel_layouts=stereo",
            sfx_trans,
        ])

    return sfx_awal, sfx_trans


def kumpulkan_sfx_transisi(
    folder_proyek: str,
    folder_utama: str = FOLDER_UTAMA,
    progress: ProgressCallback | None = None,
) -> list[str]:
    """Kumpulkan beberapa variasi SFX transisi (buat variasi tambahan bila baru ada 1)."""
    _, sfx_dasar = buat_sfx(folder_proyek, folder_utama, progress=progress)

    def _scan(lokasi: str) -> list[str]:
        if not lokasi or not os.path.isdir(lokasi):
            return []
        ditemukan = []
        for nama in sorted(os.listdir(lokasi), key=str.lower):
            if nama.startswith("."):
                continue
            low = nama.lower()
            ext = os.path.splitext(low)[1]
            if low.startswith("sfx_transisi") and ext in (".wav", ".mp3", ".m4a"):
                ditemukan.append(os.path.join(lokasi, nama))
        return ditemukan

    daftar = _scan(folder_proyek)
    if len(daftar) < 2:
        # Pastikan variasi default ke-2 dan ke-3 tersedia di FOLDER_SFX_DEFAULT atau folder_utama
        target_folder = FOLDER_SFX_DEFAULT if os.path.isdir(FOLDER_SFX_DEFAULT) else folder_utama
        sfx2 = os.path.join(target_folder, "sfx_transisi_2.wav")
        sfx3 = os.path.join(target_folder, "sfx_transisi_3.wav")
        if not os.path.exists(sfx2):
            jalankan_perintah([
                "ffmpeg", "-y",
                "-f", "lavfi", "-i", "anoisesrc=color=white:duration=0.24:amplitude=0.75",
                "-af",
                "highpass=f=1200,lowpass=f=8500,"
                "afade=t=in:d=0.08,afade=t=out:st=0.08:d=0.16,"
                "aformat=sample_rates=44100:channel_layouts=stereo",
                sfx2,
            ])
        if not os.path.exists(sfx3):
            jalankan_perintah([
                "ffmpeg", "-y",
                "-f", "lavfi", "-i", "sine=frequency=110:duration=0.30",
                "-f", "lavfi", "-i", "anoisesrc=color=pink:duration=0.30:amplitude=0.7",
                "-filter_complex",
                "[0:a]afade=t=out:st=0.03:d=0.27,volume=0.9[b];"
                "[1:a]highpass=f=400,lowpass=f=4500,afade=t=in:d=0.10,afade=t=out:st=0.10:d=0.20[n];"
                "[b][n]amix=inputs=2:duration=longest:normalize=0,"
                "aformat=sample_rates=44100:channel_layouts=stereo",
                sfx3,
            ])
        nama_ada = {os.path.basename(p).lower() for p in daftar}
        for kandidat in _scan(FOLDER_SFX_DEFAULT):
            if os.path.basename(kandidat).lower() not in nama_ada:
                daftar.append(kandidat)
                nama_ada.add(os.path.basename(kandidat).lower())
        for kandidat in _scan(folder_utama):
            if os.path.basename(kandidat).lower() not in nama_ada:
                daftar.append(kandidat)
                nama_ada.add(os.path.basename(kandidat).lower())

    return daftar or [sfx_dasar]


def cari_bgm(
    folder_proyek: str,
    cfg: Konfigurasi,
    bgm_pilihan: str | None = None,
) -> str | None:
    """Cari file musik latar di proyek/bgm/, proyek, atau folder bgm/ utama."""
    if not cfg.bgm_aktif:
        return None
    if bgm_pilihan:
        kandidat = os.path.expanduser(bgm_pilihan)
        for p in (kandidat, os.path.join(folder_proyek, kandidat), os.path.join(cfg.bgm_folder, kandidat)):
            if os.path.isfile(p):
                return os.path.abspath(p)
        return None

    for lokasi in (os.path.join(folder_proyek, "bgm"), cfg.bgm_folder):
        if not os.path.isdir(lokasi):
            continue
        for nama in sorted(os.listdir(lokasi), key=str.lower):
            if nama.startswith("."):
                continue
            p = os.path.join(lokasi, nama)
            if os.path.isfile(p) and os.path.splitext(nama)[1].lower() in EKSTENSI_AUDIO:
                return os.path.abspath(p)
    return None


def siapkan_sfx_overlay(
    folder_proyek: str,
    folder_utama: str = FOLDER_UTAMA,
) -> tuple[str, str]:
    """Siapkan atau buat sfx_ketik.wav (ketikan halus) dan sfx_ting.wav (bel muncul CTA)."""
    def _cari(nama: str) -> str | None:
        for lokasi in (folder_proyek, folder_utama):
            p = os.path.join(lokasi, nama)
            if os.path.exists(p):
                return p
        return None

    sfx_ketik = _cari("sfx_ketik.wav")
    if sfx_ketik is None:
        sfx_ketik = os.path.join(folder_utama, "sfx_ketik.wav")
        jalankan_perintah([
            "ffmpeg", "-y",
            "-f", "lavfi", "-i", "anoisesrc=color=white:duration=0.036:amplitude=0.8",
            "-f", "lavfi", "-i", "sine=frequency=2400:duration=0.036",
            "-filter_complex",
            "[0:a]highpass=f=1800,lowpass=f=6500,afade=t=out:st=0.005:d=0.031,volume=0.85[n];"
            "[1:a]afade=t=out:st=0.002:d=0.030,volume=0.35[t];"
            "[n][t]amix=inputs=2:duration=longest:normalize=0,"
            "aformat=sample_rates=44100:channel_layouts=stereo",
            sfx_ketik,
        ])

    sfx_ting = _cari("sfx_ting.wav")
    if sfx_ting is None:
        sfx_ting = os.path.join(folder_utama, "sfx_ting.wav")
        jalankan_perintah([
            "ffmpeg", "-y",
            "-f", "lavfi", "-i", "sine=frequency=1567.98:duration=0.45",
            "-f", "lavfi", "-i", "sine=frequency=3135.96:duration=0.38",
            "-f", "lavfi", "-i", "sine=frequency=4703.94:duration=0.25",
            "-filter_complex",
            "[0:a]afade=t=in:d=0.004,afade=t=out:st=0.02:d=0.43,volume=0.85[f1];"
            "[1:a]afade=t=in:d=0.003,afade=t=out:st=0.015:d=0.365,volume=0.38[f2];"
            "[2:a]afade=t=in:d=0.002,afade=t=out:st=0.01:d=0.24,volume=0.16[f3];"
            "[f1][f2][f3]amix=inputs=3:duration=longest:normalize=0,"
            "aformat=sample_rates=44100:channel_layouts=stereo",
            sfx_ting,
        ])

    return sfx_ketik, sfx_ting


def bangun_filter_audio(titik_transisi: list[float], cfg: Konfigurasi) -> str:
    """Bangun string filter_complex ffmpeg mode lama (narasi + sfx_awal + 1 sfx_transisi)."""
    n = len(titik_transisi)
    bagian = ["[1:a]aformat=sample_rates=44100:channel_layouts=stereo[voice]"]
    label = ["[voice]"]

    bagian.append(
        f"[2:a]aformat=sample_rates=44100:channel_layouts=stereo,"
        f"volume={cfg.volume_sfx_awal}[sa]"
    )
    label.append("[sa]")

    if n > 0:
        pecah = "".join(f"[t{i}]" for i in range(n))
        if n > 1:
            bagian.append(
                f"[3:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"volume={cfg.volume_sfx_transisi},asplit={n}{pecah}"
            )
        else:
            bagian.append(
                f"[3:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"volume={cfg.volume_sfx_transisi}[t0]"
            )
        for i, t in enumerate(titik_transisi):
            ms = max(0, int((t - cfg.sfx_maju) * 1000))
            bagian.append(f"[t{i}]adelay={ms}|{ms}[d{i}]")
            label.append(f"[d{i}]")

    bagian.append(
        "".join(label)
        + f"amix=inputs={len(label)}:duration=first:dropout_transition=0:normalize=0,"
        "alimiter=limit=0.95[aout]"
    )
    return ";".join(bagian)


def pilih_titik_sfx_transisi(
    slots: list[dict[str, Any]],
    jumlah_variasi: int,
    cfg: Konfigurasi,
) -> list[dict[str, Any]]:
    """
    Tentukan daftar transisi yang diberi SFX bervariasi (bergantian),
    dan kurangi frekuensi/volume pada bagian padat.
    """
    titik: list[dict[str, Any]] = []
    hitung_padat = 0
    for i in range(1, len(slots)):
        s_cur = slots[i]
        s_prev = slots[i - 1]
        is_padat = bool(s_cur.get("padat") or s_prev.get("padat") or (float(s_cur["durasi"]) < 1.8))
        if is_padat:
            hitung_padat += 1
            if cfg.sfx_padat_interval > 1 and (hitung_padat % cfg.sfx_padat_interval == 1):
                continue
            vol = cfg.volume_sfx_transisi * cfg.sfx_padat_skala_volume
        else:
            hitung_padat = 0
            vol = cfg.volume_sfx_transisi

        titik.append({
            "waktu": float(s_cur["mulai"]),
            "sfx_idx": len(titik) % max(1, jumlah_variasi),
            "volume": round(vol, 4),
            "padat": is_padat,
        })
    return titik


def bangun_filter_audio_tahap5(
    slots: list[dict[str, Any]],
    dur_audio: float,
    dur_total_video: float,
    sfx_trans_list: list[str],
    bgm_path: str | None,
    cfg: Konfigurasi,
    sfx_ketik_path: str | None = None,
    ketik_timings: list[float] | None = None,
    sfx_ting_path: str | None = None,
    cta_ting_waktu: float | None = None,
) -> tuple[str, list[dict[str, Any]]]:
    """
    Bangun filter_complex audio Tahap 5:
    - Input 1: narasi (ditambah apad jika outro_detik > 0)
    - Input 2: sfx_awal
    - Input 3..3+K-1: variasi sfx_transisi
    - Input opsional: sfx_ketik (ketikan hook), sfx_ting (muncul ikon CTA), BGM (sidechain ducking)
    - Akhir: loudnorm (-14 LUFS) + alimiter
    """
    outro_detik = max(0.0, dur_total_video - dur_audio)
    apad = f",apad=pad_dur={outro_detik + 0.05:.3f}" if outro_detik > 0.01 else ""
    bagian = [
        f"[1:a]aformat=sample_rates=44100:channel_layouts=stereo{apad},"
        f"atrim=0:{dur_total_video:.3f},asetpts=PTS-STARTPTS[voice_base]"
    ]

    if bgm_path:
        bagian.append("[voice_base]asplit=2[voice][voice_sc]")
    else:
        bagian.append("[voice_base]anull[voice]")
    label_mix = ["[voice]"]

    # sfx_awal (input 2)
    bagian.append(
        f"[2:a]aformat=sample_rates=44100:channel_layouts=stereo,"
        f"volume={cfg.volume_sfx_awal}[sa]"
    )
    label_mix.append("[sa]")

    # Variasi sfx_transisi (input 3 .. 3+M-1)
    titik = pilih_titik_sfx_transisi(slots, len(sfx_trans_list), cfg)
    per_sfx_idx: dict[int, list[tuple[int, dict[str, Any]]]] = {}
    for ti, item in enumerate(titik):
        per_sfx_idx.setdefault(item["sfx_idx"], []).append((ti, item))

    for sfx_i, daftar in per_sfx_idx.items():
        inp_idx = 3 + sfx_i
        if len(daftar) > 1:
            split_lbls = "".join(f"[ts_{sfx_i}_{k}]" for k in range(len(daftar)))
            bagian.append(
                f"[{inp_idx}:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"asplit={len(daftar)}{split_lbls}"
            )
            for k, (ti, item) in enumerate(daftar):
                ms = max(0, int((item["waktu"] - cfg.sfx_maju) * 1000))
                bagian.append(
                    f"[ts_{sfx_i}_{k}]volume={item['volume']},adelay={ms}|{ms}[dt_{ti}]"
                )
                label_mix.append(f"[dt_{ti}]")
        else:
            ti, item = daftar[0]
            ms = max(0, int((item["waktu"] - cfg.sfx_maju) * 1000))
            bagian.append(
                f"[{inp_idx}:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"volume={item['volume']},adelay={ms}|{ms}[dt_{ti}]"
            )
            label_mix.append(f"[dt_{ti}]")

    next_inp = 3 + len(sfx_trans_list)

    # sfx_ketik (opsional untuk efek ketik hook teks)
    if sfx_ketik_path and ketik_timings:
        ketik_inp = next_inp
        next_inp += 1
        if len(ketik_timings) > 1:
            split_k = "".join(f"[sk_{i}]" for i in range(len(ketik_timings)))
            bagian.append(
                f"[{ketik_inp}:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"volume={cfg.volume_sfx_ketik},asplit={len(ketik_timings)}{split_k}"
            )
            for i, t_k in enumerate(ketik_timings):
                ms = max(0, int(round(float(t_k) * 1000)))
                bagian.append(f"[sk_{i}]adelay={ms}|{ms}[dk_{i}]")
                label_mix.append(f"[dk_{i}]")
        else:
            ms = max(0, int(round(float(ketik_timings[0]) * 1000)))
            bagian.append(
                f"[{ketik_inp}:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"volume={cfg.volume_sfx_ketik},adelay={ms}|{ms}[dk_0]"
            )
            label_mix.append("[dk_0]")

    # sfx_ting (opsional saat muncul ikon CTA)
    if sfx_ting_path and cta_ting_waktu is not None:
        ting_inp = next_inp
        next_inp += 1
        ms_ting = max(0, int(round(float(cta_ting_waktu) * 1000)))
        bagian.append(
            f"[{ting_inp}:a]aformat=sample_rates=44100:channel_layouts=stereo,"
            f"volume={cfg.volume_sfx_ting},adelay={ms_ting}|{ms_ting}[d_ting]"
        )
        label_mix.append("[d_ting]")

    if bgm_path:
        bgm_inp = next_inp
        fade_in = min(cfg.bgm_fade_in, dur_total_video * 0.25)
        fade_out = min(cfg.bgm_fade_out, dur_total_video * 0.4)
        st_out = max(0.0, dur_total_video - fade_out)
        bagian.append(
            f"[{bgm_inp}:a]aformat=sample_rates=44100:channel_layouts=stereo,"
            f"atrim=0:{dur_total_video:.3f},asetpts=PTS-STARTPTS,"
            f"volume={cfg.bgm_volume},"
            f"afade=t=in:st=0:d={fade_in:.3f},"
            f"afade=t=out:st={st_out:.3f}:d={fade_out:.3f}[bgm_prep]"
        )
        bagian.append(
            "[bgm_prep][voice_sc]sidechaincompress="
            "threshold=0.018:ratio=6:attack=25:release=280:makeup=1[bgm_duck]"
        )
        label_mix.append("[bgm_duck]")

    bagian.append(
        "".join(label_mix)
        + f"amix=inputs={len(label_mix)}:duration=first:dropout_transition=0:normalize=0,"
        f"loudnorm=I={cfg.target_lufs:.1f}:TP=-1.5:LRA=11,"
        "alimiter=limit=0.95[aout]"
    )
    return ";".join(bagian), titik


def ukur_loudness_ebur128(media_path: str) -> dict[str, float | None]:
    """Ukur loudness nyata menggunakan filter ebur128 pada ffmpeg."""
    hasil = jalankan_perintah([
        "ffmpeg", "-nostats", "-i", media_path,
        "-af", "ebur128=peak=true", "-f", "null", "-",
    ])
    teks = hasil.stderr.decode(errors="ignore")
    # Cari ringkasan terakhir di akhir output ebur128
    m_i = re.findall(r"I:\s*(-?\d+(?:\.\d+)?)\s*LUFS", teks)
    m_lra = re.findall(r"LRA:\s*(-?\d+(?:\.\d+)?)\s*LU", teks)
    m_tp = re.findall(r"Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS", teks)
    return {
        "integrated_lufs": float(m_i[-1]) if m_i else None,
        "lra_lu": float(m_lra[-1]) if m_lra else None,
        "true_peak_dbfs": float(m_tp[-1]) if m_tp else None,
    }
