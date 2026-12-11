"""Manajemen cache _cache/ untuk transkrip, adegan, frame, fitur dasar, dan embedding CLIP."""

import glob
import hashlib
import json
import os
import shutil
from typing import Any

import numpy as np

from .konfigurasi import (
    VERSI_CACHE_ADEGAN,
    VERSI_CACHE_CLIP,
    VERSI_CACHE_FITUR,
    VERSI_CACHE_FRAME,
    VERSI_CACHE_PEMAHAMAN,
    VERSI_CACHE_POTONGAN,
    VERSI_CACHE_TRANSKRIP,
    Konfigurasi,
)


def sidik_file(path: str) -> dict[str, Any]:
    """Identitas berkas berdasarkan path absolut, ukuran, dan waktu modifikasi."""
    abs_path = os.path.abspath(path)
    st = os.stat(abs_path)
    return {
        "path": abs_path,
        "ukuran": st.st_size,
        "mtime_ns": st.st_mtime_ns,
    }


def buat_kunci_hash(payload: dict[str, Any]) -> str:
    """Hash deterministik SHA-256 (24 karakter hex) dari kamus parameter."""
    mentah = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(mentah.encode("utf-8")).hexdigest()[:24]


class ManajerCache:
    """Mengelola penyimpanan dan pembacaan cache per proyek di folder _cache/."""

    def __init__(self, folder_proyek: str, aktif: bool = True):
        self.folder_proyek = os.path.abspath(folder_proyek)
        self.aktif = aktif
        self.root = os.path.join(self.folder_proyek, "_cache")

    def _dir(self, sub: str) -> str:
        d = os.path.join(self.root, sub)
        os.makedirs(d, exist_ok=True)
        return d

    # --- Transkrip ---
    def kunci_transkrip(self, audio_path: str, cfg: Konfigurasi) -> tuple[str, dict[str, Any]]:
        payload = {
            "versi": VERSI_CACHE_TRANSKRIP,
            "file": sidik_file(audio_path),
            "backend": cfg.whisper_backend,
            "model": cfg.model_whisper,
            "bahasa": cfg.bahasa,
            "terjemahkan": cfg.terjemahkan,
            "mode": "legacy" if cfg.algoritma == "lama" else "dua_jalur",
        }
        return buat_kunci_hash(payload), payload

    def muat_transkrip(self, audio_path: str, cfg: Konfigurasi) -> dict[str, Any] | None:
        if not self.aktif:
            return None
        kunci, payload = self.kunci_transkrip(audio_path, cfg)
        p = os.path.join(self.root, "transkrip", f"{kunci}.json")
        if not os.path.exists(p):
            return None
        try:
            with open(p, encoding="utf-8") as f:
                data = json.load(f)
            if data.get("kunci") == payload:
                return data
        except (OSError, ValueError):
            return None
        return None

    def simpan_transkrip(self, audio_path: str, cfg: Konfigurasi, data: dict[str, Any]) -> None:
        if not self.aktif:
            return
        kunci, payload = self.kunci_transkrip(audio_path, cfg)
        p = os.path.join(self._dir("transkrip"), f"{kunci}.json")
        isi = dict(data, kunci=payload)
        with open(p, "w", encoding="utf-8") as f:
            json.dump(isi, f, ensure_ascii=False, indent=2)

    # --- Adegan ---
    def kunci_adegan(self, video_path: str, cfg: Konfigurasi) -> tuple[str, dict[str, Any]]:
        payload = {
            "versi": VERSI_CACHE_ADEGAN,
            "file": sidik_file(video_path),
            "detector": "ContentDetector",
            "threshold": cfg.ambang_adegan,
        }
        return buat_kunci_hash(payload), payload

    def muat_adegan(self, video_path: str, cfg: Konfigurasi) -> list[tuple[float, float]] | None:
        if not self.aktif:
            return None
        kunci, payload = self.kunci_adegan(video_path, cfg)
        p = os.path.join(self.root, "adegan", f"{kunci}.json")
        if not os.path.exists(p):
            return None
        try:
            with open(p, encoding="utf-8") as f:
                data = json.load(f)
            if data.get("kunci") == payload and "adegan" in data:
                return [(float(a), float(b)) for a, b in data["adegan"]]
        except (OSError, ValueError, TypeError):
            return None
        return None

    def simpan_adegan(self, video_path: str, cfg: Konfigurasi, adegan: list[tuple[float, float]]) -> None:
        if not self.aktif:
            return
        kunci, payload = self.kunci_adegan(video_path, cfg)
        p = os.path.join(self._dir("adegan"), f"{kunci}.json")
        with open(p, "w", encoding="utf-8") as f:
            json.dump({"kunci": payload, "adegan": adegan}, f, ensure_ascii=False, indent=2)

    # --- Frame ---
    def kunci_frame(self, video_path: str, cfg: Konfigurasi) -> tuple[str, dict[str, Any]]:
        payload = {
            "versi": VERSI_CACHE_FRAME,
            "file": sidik_file(video_path),
            "step_sampel": cfg.step_sampel,
            "tinggi": cfg.tinggi_frame_sampel,
            "kualitas": cfg.kualitas_frame_sampel,
        }
        return buat_kunci_hash(payload), payload

    def folder_frame_video(self, video_path: str, cfg: Konfigurasi) -> str:
        kunci, _ = self.kunci_frame(video_path, cfg)
        return self._dir(os.path.join("frames", kunci))

    def muat_frame(self, video_path: str, cfg: Konfigurasi) -> list[str] | None:
        if not self.aktif:
            return None
        kunci, payload = self.kunci_frame(video_path, cfg)
        folder = os.path.join(self.root, "frames", kunci)
        meta = os.path.join(folder, "meta.json")
        if not os.path.exists(meta):
            return None
        try:
            with open(meta, encoding="utf-8") as f:
                data = json.load(f)
            if data.get("kunci") != payload:
                return None
            paths = [os.path.join(folder, n) for n in data.get("files", [])]
            if paths and all(os.path.exists(p) for p in paths):
                return paths
        except (OSError, ValueError):
            return None
        return None

    def simpan_frame(self, video_path: str, cfg: Konfigurasi, paths: list[str]) -> None:
        kunci, payload = self.kunci_frame(video_path, cfg)
        folder = self._dir(os.path.join("frames", kunci))
        meta = os.path.join(folder, "meta.json")
        with open(meta, "w", encoding="utf-8") as f:
            json.dump(
                {"kunci": payload, "files": [os.path.basename(p) for p in paths]},
                f,
                ensure_ascii=False,
                indent=2,
            )

    # --- Fitur Dasar Frame ---
    def kunci_fitur(self, video_path: str, cfg: Konfigurasi) -> tuple[str, dict[str, Any]]:
        _, frame_payload = self.kunci_frame(video_path, cfg)
        payload = {"versi": VERSI_CACHE_FITUR, "frame": frame_payload}
        return buat_kunci_hash(payload), payload

    def muat_fitur(self, video_path: str, cfg: Konfigurasi) -> dict[str, Any] | None:
        if not self.aktif:
            return None
        kunci, payload = self.kunci_fitur(video_path, cfg)
        p = os.path.join(self.root, "fitur_frame", f"{kunci}.json")
        if not os.path.exists(p):
            return None
        try:
            with open(p, encoding="utf-8") as f:
                data = json.load(f)
            if data.get("kunci") == payload and "fitur" in data:
                return data["fitur"]
        except (OSError, ValueError):
            return None
        return None

    def simpan_fitur(self, video_path: str, cfg: Konfigurasi, fitur: dict[str, Any]) -> None:
        if not self.aktif:
            return
        kunci, payload = self.kunci_fitur(video_path, cfg)
        p = os.path.join(self._dir("fitur_frame"), f"{kunci}.json")
        with open(p, "w", encoding="utf-8") as f:
            json.dump({"kunci": payload, "fitur": fitur}, f)

    # --- Embedding CLIP ---
    def kunci_clip(self, video_path: str, cfg: Konfigurasi) -> tuple[str, dict[str, Any]]:
        _, frame_payload = self.kunci_frame(video_path, cfg)
        payload = {
            "versi": VERSI_CACHE_CLIP,
            "frame": frame_payload,
            "model_clip": cfg.model_clip,
        }
        return buat_kunci_hash(payload), payload

    def muat_clip_embed(self, video_path: str, cfg: Konfigurasi) -> tuple[np.ndarray, float] | None:
        if not self.aktif:
            return None
        kunci, payload = self.kunci_clip(video_path, cfg)
        d = os.path.join(self.root, "clip_embed")
        meta = os.path.join(d, f"{kunci}.json")
        npz = os.path.join(d, f"{kunci}.npz")
        if not (os.path.exists(meta) and os.path.exists(npz)):
            return None
        try:
            with open(meta, encoding="utf-8") as f:
                data = json.load(f)
            if data.get("kunci") != payload:
                return None
            with np.load(npz) as arr:
                embeds = arr["image_embeds"].astype(np.float32)
            logit_scale = float(data["logit_scale"])
            return embeds, logit_scale
        except (OSError, ValueError, KeyError):
            return None

    def simpan_clip_embed(
        self, video_path: str, cfg: Konfigurasi, image_embeds: np.ndarray, logit_scale: float
    ) -> None:
        if not self.aktif:
            return
        kunci, payload = self.kunci_clip(video_path, cfg)
        d = self._dir("clip_embed")
        meta = os.path.join(d, f"{kunci}.json")
        npz = os.path.join(d, f"{kunci}.npz")
        np.savez_compressed(npz, image_embeds=image_embeds.astype(np.float32))
        with open(meta, "w", encoding="utf-8") as f:
            json.dump({"kunci": payload, "logit_scale": float(logit_scale)}, f)

    # --- Pemahaman Footage (Tahap 3) ---
    def kunci_pemahaman(
        self,
        video_list: list[str],
        cfg: Konfigurasi,
        nama_produk: str | None,
        daftar_bukti: list[str],
        ref_produk_path: str | None,
    ) -> tuple[str, dict[str, Any]]:
        payload = {
            "versi": VERSI_CACHE_PEMAHAMAN,
            "videos": [
                {
                    "clip": self.kunci_clip(v, cfg)[1],
                    "adegan": self.kunci_adegan(v, cfg)[1],
                }
                for v in video_list
            ],
            "nama_produk": nama_produk,
            "daftar_bukti": list(daftar_bukti),
            "ref_produk": sidik_file(ref_produk_path) if ref_produk_path else None,
            "parameter": {
                "batas_adegan_panjang": cfg.batas_adegan_panjang,
                "margin_transisi": cfg.margin_transisi,
                "ambang_mirip_embedding": cfg.ambang_mirip_embedding,
                "ambang_wajah_tanpa_produk": cfg.ambang_wajah_tanpa_produk,
                "ambang_kosong_clip": cfg.ambang_kosong_clip,
                "ambang_bukti_menonjol": cfg.ambang_bukti_menonjol,
                "bobot_ref_produk": cfg.bobot_ref_produk,
            },
        }
        return buat_kunci_hash(payload), payload

    def muat_pemahaman(
        self,
        video_list: list[str],
        cfg: Konfigurasi,
        nama_produk: str | None,
        daftar_bukti: list[str],
        ref_produk_path: str | None,
    ) -> dict[str, Any] | None:
        if not self.aktif:
            return None
        kunci, payload = self.kunci_pemahaman(
            video_list, cfg, nama_produk, daftar_bukti, ref_produk_path
        )
        p = os.path.join(self.root, "pemahaman", f"{kunci}.json")
        if not os.path.exists(p):
            return None
        try:
            with open(p, encoding="utf-8") as f:
                data = json.load(f)
            if data.get("kunci") == payload and "pemahaman" in data:
                return data["pemahaman"]
        except (OSError, ValueError):
            return None
        return None

    def simpan_pemahaman(
        self,
        video_list: list[str],
        cfg: Konfigurasi,
        nama_produk: str | None,
        daftar_bukti: list[str],
        ref_produk_path: str | None,
        pemahaman: dict[str, Any],
    ) -> None:
        if not self.aktif:
            return
        kunci, payload = self.kunci_pemahaman(
            video_list, cfg, nama_produk, daftar_bukti, ref_produk_path
        )
        p = os.path.join(self._dir("pemahaman"), f"{kunci}.json")
        with open(p, "w", encoding="utf-8") as f:
            json.dump({"kunci": payload, "pemahaman": pemahaman}, f, ensure_ascii=False, indent=2)

    # --- Potongan Render (Tahap 6) ---
    def kunci_potongan(
        self,
        video_path: str,
        mulai_sumber: float,
        butuh_detik: float,
        faktor: float,
        arah_zoom: str,
        kekuatan_zoom: float,
        cfg: Konfigurasi,
    ) -> tuple[str, dict[str, Any]]:
        payload = {
            "versi": VERSI_CACHE_POTONGAN,
            "file": sidik_file(video_path),
            "mulai_sumber": round(float(mulai_sumber), 4),
            "butuh_detik": round(float(butuh_detik), 4),
            "faktor": round(float(faktor), 4),
            "arah_zoom": str(arah_zoom),
            "kekuatan_zoom": round(float(kekuatan_zoom), 4),
            "lebar": int(cfg.lebar),
            "tinggi": int(cfg.tinggi),
            "fps": int(cfg.fps),
            "mode_bingkai": str(cfg.mode_bingkai),
            "hdr_ke_sdr": bool(cfg.hdr_ke_sdr),
            "zoom_halus": bool(cfg.zoom_halus),
            "skala_supersample_zoom": round(float(cfg.skala_supersample_zoom), 3),
            "mode_slowmo": str(cfg.mode_slowmo),
        }
        return buat_kunci_hash(payload), payload

    def muat_potongan(
        self,
        video_path: str,
        mulai_sumber: float,
        butuh_detik: float,
        faktor: float,
        arah_zoom: str,
        kekuatan_zoom: float,
        cfg: Konfigurasi,
    ) -> str | None:
        if not self.aktif:
            return None
        kunci, payload = self.kunci_potongan(
            video_path, mulai_sumber, butuh_detik, faktor, arah_zoom, kekuatan_zoom, cfg
        )
        meta_p = os.path.join(self.root, "potongan", f"{kunci}.json")
        mp4_p = os.path.join(self.root, "potongan", f"{kunci}.mp4")
        if not (os.path.exists(meta_p) and os.path.exists(mp4_p) and os.path.getsize(mp4_p) > 1000):
            return None
        try:
            with open(meta_p, encoding="utf-8") as f:
                meta = json.load(f)
            if meta.get("kunci") == payload:
                return mp4_p
        except (OSError, ValueError):
            return None
        return None

    def simpan_potongan(
        self,
        video_path: str,
        mulai_sumber: float,
        butuh_detik: float,
        faktor: float,
        arah_zoom: str,
        kekuatan_zoom: float,
        cfg: Konfigurasi,
        file_hasil: str,
    ) -> str:
        if not self.aktif or not os.path.exists(file_hasil):
            return file_hasil
        kunci, payload = self.kunci_potongan(
            video_path, mulai_sumber, butuh_detik, faktor, arah_zoom, kekuatan_zoom, cfg
        )
        folder_p = self._dir("potongan")
        mp4_p = os.path.join(folder_p, f"{kunci}.mp4")
        meta_p = os.path.join(folder_p, f"{kunci}.json")
        shutil.copy2(file_hasil, mp4_p)
        with open(meta_p, "w", encoding="utf-8") as f:
            json.dump({"kunci": payload}, f, ensure_ascii=False, indent=2)
        return mp4_p


def bersihkan_cache(folder_proyek: str) -> list[str]:
    """Hapus _cache, _frames, dan _temp di folder proyek (untuk opsi --bersih)."""
    terhapus = []
    for nama in ("_cache", "_frames", "_temp"):
        p = os.path.join(folder_proyek, nama)
        if os.path.exists(p):
            shutil.rmtree(p, ignore_errors=True)
            terhapus.append(p)
    # Bersihkan sisa folder frame lama di luar cache jika ada
    for sisa in glob.glob(os.path.join(glob.escape(folder_proyek), "_temp_*")):
        shutil.rmtree(sisa, ignore_errors=True)
        terhapus.append(sisa)
    return terhapus
