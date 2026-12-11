"""Pengelolaan folder proyek, proyek.json, produk.txt, rencana.json, dan penemuan media."""

from dataclasses import dataclass, field
from datetime import datetime
import json
import os
import re
import subprocess
from typing import Any

from .exceptions import AudioAmbiguError, FfmpegError, MediaError, ProyekError, RencanaError
from .konfigurasi import (
    EKSTENSI_AUDIO,
    EKSTENSI_VIDEO,
    FOLDER_UTAMA,
    PRESET_KATEGORI_PRODUK,
    VERSI_SKEMA_RENCANA,
    Konfigurasi,
    resolusi_output_default,
    resolusi_workspace_default,
)
from .overlay import template_overlay_kosong


@dataclass
class InfoProyek:
    """Metadata proyek dari proyek.json dan produk.txt."""

    folder: str
    nama: str
    nama_produk: str | None = None
    kategori_produk: str | None = None
    daftar_bukti: list[str] = field(default_factory=list)
    hook_text: str | None = None
    cta_text: str | None = None
    bahasa: str | None = None
    pengaturan: dict[str, Any] = field(default_factory=dict)
    sumber_config: str | None = None
    preset: str | None = None
    hook_varian: list[str] = field(default_factory=list)


def jalankan_perintah(cmd: list[str], cwd: str | None = None) -> subprocess.CompletedProcess:
    """Jalankan perintah eksternal dan lempar FfmpegError bila gagal."""
    try:
        hasil = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=cwd)
    except FileNotFoundError as exc:
        raise FfmpegError(f"Perintah tidak ditemukan: {cmd[0]}") from exc
    if hasil.returncode != 0:
        err = hasil.stderr.decode(errors="ignore")[-1500:]
        raise FfmpegError(f"Perintah gagal ({cmd[0]}): {err}")
    return hasil


def durasi_file(path: str) -> float:
    """Baca durasi media (detik) menggunakan ffprobe."""
    hasil = jalankan_perintah([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", path,
    ])
    teks = hasil.stdout.decode(errors="ignore").strip()
    try:
        return float(teks)
    except ValueError as exc:
        raise MediaError(f"Durasi media tidak terbaca untuk {os.path.basename(path)}: {teks!r}") from exc


def daftar_folder_proyek(folder_utama: str | None = None) -> list[str]:
    """Daftar subfolder proyek yang valid di folder workspace."""
    akar = os.path.abspath(folder_utama or resolusi_workspace_default())
    if not os.path.isdir(akar):
        return []
    abaikan = {"env", "venv", "__pycache__", "editor", "bgm", "node_modules", "tests", "frames"}
    return sorted(
        d for d in os.listdir(akar)
        if os.path.isdir(os.path.join(akar, d))
        and not d.startswith((".", "_"))
        and d not in abaikan
    )


def nama_proyek_berikutnya(folder_workspace: str | None = None) -> str:
    """Rekomendasikan nama proyek berurutan (projek_001, projek_002, ...)."""
    daftar = daftar_folder_proyek(folder_workspace)
    maks = 0
    for d in daftar:
        m = re.match(r"^projek_(\d+)$", d.strip(), re.IGNORECASE)
        if m:
            maks = max(maks, int(m.group(1)))
    return f"projek_{maks + 1:03d}"


def pastikan_proyek_awal(folder_workspace: str | None = None, proyek_awal: str | None = None) -> str:
    """Pastikan workspace memiliki proyek awal; buat projek_001 otomatis jika masih kosong."""
    akar = os.path.abspath(folder_workspace or resolusi_workspace_default())
    os.makedirs(akar, exist_ok=True)
    daftar = daftar_folder_proyek(akar)
    if proyek_awal and proyek_awal in daftar:
        return proyek_awal
    if not daftar:
        awal = "projek_001"
        os.makedirs(os.path.join(akar, awal), exist_ok=True)
        return awal
    return daftar[0]


def selesaikan_folder_proyek(nama_atau_path: str, folder_utama: str | None = None) -> str:
    """Ubah nama proyek atau path menjadi path absolut folder yang ada."""
    kandidat = os.path.expanduser(nama_atau_path.strip())
    akar_ws = os.path.abspath(folder_utama or resolusi_workspace_default())
    kandidat_path = [kandidat, os.path.join(akar_ws, kandidat)]
    if os.path.abspath(FOLDER_UTAMA) != akar_ws:
        kandidat_path.append(os.path.join(FOLDER_UTAMA, kandidat))
    for p in kandidat_path:
        if os.path.isdir(p):
            return os.path.abspath(p)
    raise ProyekError(f"Folder proyek '{nama_atau_path}' tidak ditemukan.")


def path_output_proyek(
    nama_proyek: str,
    folder_proyek: str,
    output_dir: str | None = None,
    output_kustom: str | None = None,
) -> str:
    """Tentukan path output tunggal per proyek (terpusat di folder_output bila aktif, menimpa saat revisi)."""
    if output_kustom:
        out_abs = os.path.abspath(os.path.expanduser(output_kustom))
        os.makedirs(os.path.dirname(out_abs), exist_ok=True)
        return out_abs
    target_dir = output_dir if output_dir is not None else resolusi_output_default()
    if target_dir:
        dir_abs = os.path.abspath(os.path.expanduser(target_dir))
        os.makedirs(dir_abs, exist_ok=True)
        return os.path.join(dir_abs, f"hasil_{nama_proyek}.mp4")
    return os.path.join(os.path.abspath(folder_proyek), f"hasil_{nama_proyek}.mp4")


def baca_nama_produk_txt(folder: str) -> str | None:
    """Baca baris pertama produk.txt (kompatibilitas versi lama)."""
    p = os.path.join(folder, "produk.txt")
    if os.path.exists(p):
        with open(p, encoding="utf-8") as f:
            baris = f.readline().strip()
        if baris:
            return baris
    return None


def cari_foto_produk(folder: str) -> str | None:
    """Cari foto produk referensi (produk.jpg/.jpeg/.png) di folder proyek."""
    for nama in ("produk.jpg", "produk.jpeg", "produk.png"):
        p = os.path.join(folder, nama)
        if os.path.isfile(p):
            return os.path.abspath(p)
    return None


def baca_skrip_narasi(folder: str) -> tuple[str | None, str]:
    """Cari dan baca dokumen skrip narasi opsional (.txt/.srt/.md selain produk.txt)."""
    prioritas = ("skrip.txt", "narasi.txt", "script.txt")
    for nama in prioritas:
        p = os.path.join(folder, nama)
        if os.path.isfile(p):
            try:
                with open(p, encoding="utf-8") as f:
                    return os.path.abspath(p), f.read().strip()
            except OSError:
                return os.path.abspath(p), ""

    abaikan_txt = {"produk.txt", "requirements.txt", "laporan_lingkungan.txt"}
    for nama in sorted(os.listdir(folder), key=str.lower):
        if nama.startswith(".") or nama.lower() in abaikan_txt:
            continue
        if os.path.splitext(nama.lower())[1] in (".txt", ".srt", ".md"):
            p = os.path.join(folder, nama)
            if os.path.isfile(p):
                try:
                    with open(p, encoding="utf-8") as f:
                        return os.path.abspath(p), f.read().strip()
                except OSError:
                    return os.path.abspath(p), ""
    return None, ""


def muat_info_proyek(folder_proyek: str) -> InfoProyek:
    """Muat proyek.json (semua field opsional) dengan fallback produk.txt."""
    abs_folder = os.path.abspath(folder_proyek)
    nama = os.path.basename(abs_folder)
    proyek_json = os.path.join(abs_folder, "proyek.json")
    data: dict[str, Any] = {}
    sumber = None

    if os.path.exists(proyek_json):
        try:
            with open(proyek_json, encoding="utf-8") as f:
                data = json.load(f)
            if not isinstance(data, dict):
                raise ProyekError("Isi proyek.json harus berupa objek JSON.")
            sumber = proyek_json
        except json.JSONDecodeError as exc:
            raise ProyekError(f"proyek.json tidak valid: {exc}") from exc

    nama_produk = data.get("nama_produk")
    if isinstance(nama_produk, str):
        nama_produk = nama_produk.strip() or None
    if nama_produk is None:
        nama_produk = baca_nama_produk_txt(abs_folder)

    pengaturan = dict(data.get("pengaturan") or {})
    if data.get("bahasa"):
        pengaturan.setdefault("bahasa", data["bahasa"])

    kunci_meta = {
        "nama_produk", "kategori_produk", "daftar_bukti",
        "hook_text", "cta_text", "bahasa", "pengaturan",
        "preset", "hook_varian",
    }
    for k, v in data.items():
        if k not in kunci_meta:
            pengaturan[k] = v

    daftar_bukti = data.get("daftar_bukti") or []
    if not isinstance(daftar_bukti, list):
        raise ProyekError("Field 'daftar_bukti' di proyek.json harus berupa daftar (list).")

    hook_varian_raw = data.get("hook_varian") or []
    if not isinstance(hook_varian_raw, list):
        hook_varian_raw = [str(hook_varian_raw)]
    hook_varian = [str(x).strip() for x in hook_varian_raw if str(x).strip()]

    preset_nama = (str(data.get("preset") or "").strip().lower() or None)
    kategori = data.get("kategori_produk")
    daftar_bukti_final = [str(x) for x in daftar_bukti]

    if preset_nama and preset_nama in PRESET_KATEGORI_PRODUK:
        p_def = PRESET_KATEGORI_PRODUK[preset_nama]
        if not kategori:
            kategori = p_def["kategori_produk"]
        if not daftar_bukti_final:
            daftar_bukti_final = list(p_def["daftar_bukti"])

    return InfoProyek(
        folder=abs_folder,
        nama=nama,
        nama_produk=nama_produk,
        kategori_produk=kategori,
        daftar_bukti=daftar_bukti_final,
        hook_text=data.get("hook_text"),
        cta_text=data.get("cta_text"),
        bahasa=data.get("bahasa"),
        pengaturan=pengaturan,
        sumber_config=sumber,
        preset=preset_nama,
        hook_varian=hook_varian,
    )


def terapkan_preset_proyek(info_proyek: InfoProyek, preset: str | None) -> InfoProyek:
    """Isi kategori_produk dan daftar_bukti dari preset jika belum terisi."""
    if not preset:
        return info_proyek
    k = preset.strip().lower()
    if k not in PRESET_KATEGORI_PRODUK:
        pilihan = ", ".join(sorted(PRESET_KATEGORI_PRODUK))
        raise ProyekError(f"Preset '{preset}' tidak dikenal. Pilihan: {pilihan}")
    p_def = PRESET_KATEGORI_PRODUK[k]
    info_proyek.preset = k
    if not info_proyek.kategori_produk:
        info_proyek.kategori_produk = p_def["kategori_produk"]
    if not info_proyek.daftar_bukti:
        info_proyek.daftar_bukti = list(p_def["daftar_bukti"])
    return info_proyek


def cari_file_media(folder_proyek: str) -> tuple[list[str], list[str]]:
    """Cari file audio dan video di folder proyek (mengabaikan hasil_* dan sfx_*)."""
    audio, video = [], []
    for nama in sorted(os.listdir(folder_proyek), key=str.lower):
        if nama.startswith(".") or nama.lower().startswith(("hasil", "sfx_")):
            continue
        p = os.path.join(folder_proyek, nama)
        if not os.path.isfile(p):
            continue
        ext = os.path.splitext(nama)[1].lower()
        if ext in EKSTENSI_AUDIO:
            audio.append(p)
        elif ext in EKSTENSI_VIDEO:
            video.append(p)
    return audio, video


def selesaikan_audio(audio_list: list[str], folder_proyek: str, pilihan_audio: str | None = None) -> str:
    """Pilih satu file audio secara deterministik tanpa input()."""
    if not audio_list:
        raise MediaError("Tidak ada file audio (mp3/wav/m4a/aac/ogg/flac) di folder proyek.")

    if pilihan_audio:
        kandidat = os.path.expanduser(pilihan_audio)
        for p in (kandidat, os.path.join(folder_proyek, kandidat)):
            if os.path.isfile(p):
                return os.path.abspath(p)
        for a in audio_list:
            if os.path.basename(a) == pilihan_audio:
                return a
        raise MediaError(f"File audio '{pilihan_audio}' tidak ditemukan di proyek.")

    if len(audio_list) == 1:
        return audio_list[0]

    daftar = ", ".join(os.path.basename(a) for a in audio_list)
    raise AudioAmbiguError(
        f"Ditemukan {len(audio_list)} file audio ({daftar}). Gunakan --audio untuk memilih."
    )


def validasi_video(video_list: list[str]) -> tuple[list[str], list[float], list[str]]:
    """Validasi setiap video dengan ffprobe. Mengembalikan (video_sah, durasi, peringatan)."""
    video_sah, durasi_video, peringatan = [], [], []
    for v in video_list:
        try:
            d = durasi_file(v)
            video_sah.append(v)
            durasi_video.append(d)
        except Exception:
            peringatan.append(f"{os.path.basename(v)} tidak bisa dibaca, dilewati")
    if not video_sah:
        raise MediaError("Tidak ada file video yang valid (mp4/mov/mkv/avi/webm/m4v) di folder proyek.")
    return video_sah, durasi_video, peringatan


def susun_rencana(
    info_proyek: InfoProyek,
    cfg: Konfigurasi,
    file_audio: str,
    dur_audio: float,
    video_sah: list[str],
    durasi_video: list[float],
    slot: list[dict[str, Any]],
    pilihan: list[dict[str, Any]],
    pakai_ulang: int,
    catatan_tambahan: dict[str, Any] | None = None,
    overlay_info: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Susun struktur EDL rencana.json lengkap dengan skor komponen dan kolom cadangan."""
    daftar_slot = []
    for i, (s, p) in enumerate(zip(slot, pilihan)):
        butuh = round(s["akhir"] - s["mulai"], 6)
        arah_zoom = "in" if i % 2 == 0 else "out"
        kekuatan_zoom = cfg.zoom_hook if i == 0 else cfg.zoom_maks
        teks = s["teks"]
        slot_overlay = template_overlay_kosong()
        if overlay_info:
            if overlay_info.get("hook_aktif") and float(s["mulai"]) < float(overlay_info.get("hook_akhir", 0.0)):
                slot_overlay["hook_text"] = overlay_info.get("hook_text")
            if overlay_info.get("cta_aktif") and (i == len(slot) - 1 or s.get("peran_alur") == "CTA"):
                slot_overlay["cta_text"] = overlay_info.get("cta_text")
            if overlay_info.get("subtitle_aktif"):
                slot_overlay["subtitle"] = s.get("teks_asli")

        daftar_slot.append({
            "indeks": i,
            "mulai": round(s["mulai"], 6),
            "akhir": round(s["akhir"], 6),
            "durasi": butuh,
            "teks_asli": s.get("teks_asli"),
            "teks_terjemahan": s.get("teks_terjemahan", teks),
            "padat": bool(s.get("padat", False)),
            "kepadatan_kata": s.get("kepadatan_kata"),
            "kata": s.get("kata", []),
            "video_id": int(p["video"]),
            "video_file": os.path.basename(video_sah[p["video"]]),
            "video_path": video_sah[p["video"]],
            "sumber_mulai": round(float(p["mulai"]), 6),
            "sumber_durasi": round(float(p["panjang"]), 6),
            "faktor_slowmo": round(float(p["faktor"]), 6),
            "arah_zoom": arah_zoom,
            "kekuatan_zoom": kekuatan_zoom,
            "level": int(p["level"]),
            "unit": int(p["unit"]),
            "bin": int(p["bin"]),
            "frame_tengah": p.get("frame_tengah"),
            "jenis_bidikan": p.get("jenis_bidikan"),
            "isi_utama": p.get("isi_utama"),
            "kategori_bukti_klip": list(p.get("kategori_bukti", [])),
            "skor": dict(p.get("skor_detail", {})),
            "alasan": p.get("alasan", ""),
            "peran_alur": s.get("peran_alur"),
            "metode_peran": s.get("metode_peran"),
            "label_bukti": list(s.get("label_bukti", [])),
            "kandidat_alternatif": list(p.get("kandidat_alternatif", [])),
            "overlay": slot_overlay,
            "terkunci": False,
        })

    rencana: dict[str, Any] = {
        "versi_skema": VERSI_SKEMA_RENCANA,
        "proyek": info_proyek.nama,
        "dibuat_pada": datetime.now().isoformat(timespec="seconds"),
        "algoritma": cfg.algoritma,
        "audio": file_audio,
        "durasi_audio": round(dur_audio, 6),
        "produk": {
            "nama_produk": info_proyek.nama_produk,
            "kategori_produk": info_proyek.kategori_produk,
            "daftar_bukti": info_proyek.daftar_bukti,
            "hook_text": info_proyek.hook_text,
            "cta_text": info_proyek.cta_text,
            "preset": info_proyek.preset,
            "hook_varian": list(info_proyek.hook_varian),
        },
        "pengaturan": cfg.ke_dict(),
        "ringkasan": {
            "jumlah_slot": len(daftar_slot),
            "potongan_adegan_dipakai_ulang": int(pakai_ulang),
            "durasi_total": round(sum(x["durasi"] for x in daftar_slot), 6),
            **(catatan_tambahan or {}),
        },
        "video_sumber": [
            {
                "id": vi,
                "file": os.path.basename(v),
                "path": v,
                "durasi": round(durasi_video[vi], 6),
            }
            for vi, v in enumerate(video_sah)
        ],
        "slot": daftar_slot,
    }
    if overlay_info is not None:
        rencana["overlay"] = overlay_info
    return rencana


def simpan_rencana(rencana: dict[str, Any], path: str) -> str:
    """Simpan objek rencana.json secara rapi."""
    with open(path, "w", encoding="utf-8") as f:
        json.dump(rencana, f, ensure_ascii=False, indent=2)
    return path


def muat_rencana(path: str) -> dict[str, Any]:
    """Baca dan validasi struktur dasar rencana.json."""
    if not os.path.exists(path):
        raise RencanaError(f"File rencana tidak ditemukan: {path}")
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, json.JSONDecodeError) as exc:
        raise RencanaError(f"Gagal membaca rencana.json ({path}): {exc}") from exc

    if not isinstance(data, dict) or "slot" not in data or not isinstance(data["slot"], list):
        raise RencanaError("Format rencana.json tidak valid: kolom 'slot' tidak ditemukan.")
    if not data["slot"]:
        raise RencanaError("rencana.json tidak memiliki slot untuk dirender.")
    if not data.get("audio") or not os.path.exists(data["audio"]):
        raise RencanaError(f"File audio pada rencana.json tidak ditemukan: {data.get('audio')}")
    for item in data["slot"]:
        vp = item.get("video_path")
        if not vp or not os.path.exists(vp):
            raise RencanaError(f"Video sumber pada slot {item.get('indeks')} tidak ditemukan: {vp}")
    return data
