"""Transkripsi audio dua jalur, segmentasi berbasis isi/jeda, peran alur, dan label bukti."""

import gc
import json
import math
import os
import re
import urllib.error
import urllib.request
from typing import Any

from .cache import ManajerCache
from .exceptions import MediaError, ProyekError
from .konfigurasi import Konfigurasi
from .log import ProgressCallback

PERAN_URUT = ("Hook", "Masalah", "Solusi", "Bukti", "Keinginan", "CTA")
KATA_HUBUNG_PISAH = {
    "tapi", "tetapi", "namun", "sedangkan", "padahal",
    "dan", "lalu", "kemudian", "sehingga", "karena",
}


def _normalisasi_segmen(raw_segments: list[dict[str, Any]]) -> list[dict[str, Any]]:
    hasil = []
    for s in raw_segments:
        words = []
        for w in s.get("words") or []:
            teks_w = str(w.get("word", "")).strip()
            if not teks_w:
                continue
            words.append({
                "word": teks_w,
                "start": float(w["start"]),
                "end": float(w["end"]),
            })
        hasil.append({
            "start": float(s["start"]),
            "end": float(s["end"]),
            "text": str(s["text"]).strip(),
            "words": words,
        })
    return hasil


def _transkripsi_openai_whisper(
    file_audio: str,
    cfg: Konfigurasi,
    tasks: tuple[tuple[str, bool], ...],
    initial_prompt: str | None = None,
) -> dict[str, list[dict[str, Any]]]:
    import whisper

    wmodel = whisper.load_model(cfg.model_whisper)
    keluaran: dict[str, list[dict[str, Any]]] = {}
    try:
        for task_name, word_ts in tasks:
            kwargs: dict[str, Any] = {
                "language": cfg.bahasa,
                "task": task_name,
                "word_timestamps": word_ts,
            }
            if initial_prompt and task_name == "transcribe":
                kwargs["initial_prompt"] = initial_prompt
            hasil = wmodel.transcribe(file_audio, **kwargs)
            keluaran[task_name] = _normalisasi_segmen(hasil.get("segments", []))
        return keluaran
    finally:
        del wmodel
        gc.collect()


def _transkripsi_mlx_whisper(
    file_audio: str,
    cfg: Konfigurasi,
    tasks: tuple[tuple[str, bool], ...],
    initial_prompt: str | None = None,
) -> dict[str, list[dict[str, Any]]]:
    try:
        import mlx_whisper
    except ImportError as exc:
        raise MediaError(
            "Backend 'mlx-whisper' dipilih tetapi paket mlx-whisper belum terpasang."
        ) from exc

    repo_map = {
        "tiny": "mlx-community/whisper-tiny-mlx",
        "base": "mlx-community/whisper-base-mlx",
        "small": "mlx-community/whisper-small-mlx",
        "medium": "mlx-community/whisper-medium-mlx",
        "large-v3": "mlx-community/whisper-large-v3-mlx",
    }
    repo = repo_map.get(cfg.model_whisper, cfg.model_whisper)
    keluaran: dict[str, list[dict[str, Any]]] = {}
    try:
        for task_name, word_ts in tasks:
            kwargs: dict[str, Any] = {
                "path_or_hf_repo": repo,
                "language": cfg.bahasa,
                "task": task_name,
                "word_timestamps": word_ts,
            }
            if initial_prompt and task_name == "transcribe":
                kwargs["initial_prompt"] = initial_prompt
            hasil = mlx_whisper.transcribe(file_audio, **kwargs)
            keluaran[task_name] = _normalisasi_segmen(hasil.get("segments", []))
        return keluaran
    finally:
        gc.collect()


def _transkripsi_faster_whisper(
    file_audio: str,
    cfg: Konfigurasi,
    tasks: tuple[tuple[str, bool], ...],
    initial_prompt: str | None = None,
) -> dict[str, list[dict[str, Any]]]:
    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        raise MediaError(
            "Backend 'faster-whisper' dipilih tetapi paket faster-whisper belum terpasang."
        ) from exc

    model = WhisperModel(cfg.model_whisper, device="cpu", compute_type="int8")
    keluaran: dict[str, list[dict[str, Any]]] = {}
    try:
        for task_name, word_ts in tasks:
            kwargs: dict[str, Any] = {
                "language": cfg.bahasa,
                "task": task_name,
                "word_timestamps": word_ts,
            }
            if initial_prompt and task_name == "transcribe":
                kwargs["initial_prompt"] = initial_prompt
            segments, _ = model.transcribe(file_audio, **kwargs)
            raw = []
            for s in segments:
                words = []
                if word_ts and getattr(s, "words", None):
                    words = [
                        {"word": str(w.word).strip(), "start": float(w.start), "end": float(w.end)}
                        for w in s.words
                        if str(w.word).strip()
                    ]
                raw.append({
                    "start": float(s.start),
                    "end": float(s.end),
                    "text": str(s.text).strip(),
                    "words": words,
                })
            keluaran[task_name] = raw
        return keluaran
    finally:
        del model
        gc.collect()


def _jalankan_backend_whisper(
    file_audio: str,
    cfg: Konfigurasi,
    tasks: tuple[tuple[str, bool], ...],
    initial_prompt: str | None = None,
) -> dict[str, list[dict[str, Any]]]:
    backend = cfg.whisper_backend
    if backend == "openai-whisper":
        return _transkripsi_openai_whisper(file_audio, cfg, tasks, initial_prompt=initial_prompt)
    if backend == "mlx-whisper":
        return _transkripsi_mlx_whisper(file_audio, cfg, tasks, initial_prompt=initial_prompt)
    if backend == "faster-whisper":
        return _transkripsi_faster_whisper(file_audio, cfg, tasks, initial_prompt=initial_prompt)
    raise MediaError(f"Backend Whisper tidak dikenal: {backend}")


def transkripsi_audio(
    file_audio: str,
    dur_audio: float,
    cfg: Konfigurasi,
    cache: ManajerCache | None = None,
    progress: ProgressCallback | None = None,
) -> tuple[list[dict[str, Any]], bool]:
    """Transkripsi mode lama (satu jalur, kompatibel dengan edit_legacy.py)."""
    dari_cache = False
    raw_seg: list[dict[str, Any]] | None = None

    if cache is not None:
        cached = cache.muat_transkrip(file_audio, cfg)
        if cached and "segments" in cached:
            raw_seg = cached["segments"]
            dari_cache = True
            if progress:
                progress(f"   transkrip dimuat dari cache ({os.path.basename(file_audio)})")

    if raw_seg is None:
        task_name = "translate" if (cfg.terjemahkan and cfg.bahasa != "en") else "transcribe"
        hasil = _jalankan_backend_whisper(file_audio, cfg, ((task_name, False),))
        raw_seg = hasil.get(task_name, [])
        if cache is not None and raw_seg:
            cache.simpan_transkrip(file_audio, cfg, {"segments": raw_seg})

    if not raw_seg:
        raise MediaError("Tidak ada suara terdeteksi di audio.")

    segmen = [
        {
            "mulai": 0.0 if i == 0 else float(raw_seg[i - 1]["end"]),
            "akhir": dur_audio if i == len(raw_seg) - 1 else float(s["end"]),
            "teks": str(s["text"]).strip(),
        }
        for i, s in enumerate(raw_seg)
    ]
    return segmen, dari_cache


def transkripsi_dua_jalur(
    file_audio: str,
    cfg: Konfigurasi,
    cache: ManajerCache | None = None,
    progress: ProgressCallback | None = None,
    initial_prompt: str | None = None,
) -> tuple[dict[str, Any], bool]:
    """
    Transkripsi dua jalur:
    - Jalur asli (Indonesia) lengkap dengan timestamp per kata.
    - Jalur terjemahan Inggris (untuk CLIP) dengan timestamp per kata.
    """
    if cache is not None:
        cached = cache.muat_transkrip(file_audio, cfg)
        if cached and "seg_id" in cached and "seg_en" in cached:
            if progress:
                progress(f"   transkrip dua jalur dimuat dari cache ({os.path.basename(file_audio)})")
            return {"seg_id": cached["seg_id"], "seg_en": cached["seg_en"]}, True

    perlu_translate = cfg.terjemahkan and cfg.bahasa != "en"
    tasks: tuple[tuple[str, bool], ...] = (
        (("transcribe", True), ("translate", True))
        if perlu_translate
        else (("transcribe", True),)
    )
    hasil = _jalankan_backend_whisper(file_audio, cfg, tasks, initial_prompt=initial_prompt)
    seg_id = hasil.get("transcribe", [])
    seg_en = hasil.get("translate", []) if perlu_translate else seg_id

    if not seg_id:
        raise MediaError("Tidak ada suara terdeteksi di audio.")

    data = {"seg_id": seg_id, "seg_en": seg_en}
    if cache is not None:
        cache.simpan_transkrip(file_audio, cfg, data)
    return data, False


def gabung_segmen_pendek(segmen: list[dict[str, Any]], durasi_min: float) -> list[dict[str, Any]]:
    """Kalimat yang terlalu pendek digabung ke kalimat berikutnya (mode lama)."""
    hasil = []
    i = 0
    while i < len(segmen):
        s = dict(segmen[i])
        while (s["akhir"] - s["mulai"]) < durasi_min and i + 1 < len(segmen):
            i += 1
            s["teks"] = s["teks"] + " " + segmen[i]["teks"]
            s["akhir"] = segmen[i]["akhir"]
        hasil.append(s)
        i += 1
    if len(hasil) > 1 and (hasil[-1]["akhir"] - hasil[-1]["mulai"]) < durasi_min:
        akhir = hasil.pop()
        hasil[-1]["teks"] += " " + akhir["teks"]
        hasil[-1]["akhir"] = akhir["akhir"]
    return hasil


def bagi_slot(segmen: list[dict[str, Any]], cfg: Konfigurasi) -> list[dict[str, Any]]:
    """Segmentasi narasi mode lama (interval dari DURASI_NORMAL/PADAT)."""
    slot = []
    for s in gabung_segmen_pendek(segmen, cfg.durasi_min):
        d = s["akhir"] - s["mulai"]
        kata = s["teks"].split()
        kecepatan = len(kata) / d if d > 0 else 0.0
        padat = kecepatan >= cfg.ambang_padat
        target = cfg.durasi_padat if padat else cfg.durasi_normal
        n = max(math.ceil(d / cfg.durasi_maks), round(d / target), 1)

        for k in range(n):
            a = cfg.snap(s["mulai"] + d * k / n)
            b = cfg.snap(s["mulai"] + d * (k + 1) / n)
            if k == n - 1:
                b = cfg.snap(s["akhir"])
            i1 = int(len(kata) * k / n)
            i2 = int(len(kata) * (k + 1) / n)
            teks = " ".join(kata[i1:i2]) or s["teks"]
            slot.append({
                "mulai": a,
                "akhir": b,
                "teks": teks,
                "teks_asli": None if cfg.terjemahkan and cfg.bahasa != "en" else teks,
                "teks_terjemahan": teks,
                "padat": padat,
                "kepadatan_kata": round(kecepatan, 2),
                "kata": [],
                "peran_alur": None,
                "metode_peran": None,
                "label_bukti": [],
            })
    return slot


# ----------------------------------------------------------------------
# Tahap 2: Segmentasi berbasis isi & jeda, peran alur, dan label bukti
# ----------------------------------------------------------------------
def _bersihkan_kata(teks: str) -> str:
    return re.sub(r"^[^\w]+|[^\w]+$", "", teks.lower())


def _kumpulkan_kata(segmen_list: list[dict[str, Any]]) -> list[dict[str, Any]]:
    semua: list[dict[str, Any]] = []
    for s in segmen_list:
        words = s.get("words") or []
        if words:
            for w in words:
                t = str(w["word"]).strip()
                if t:
                    semua.append({
                        "word": t,
                        "start": float(w["start"]),
                        "end": float(w["end"]),
                    })
        else:
            # Fallback jika backend tidak mengembalikan timestamp per kata
            tokens = str(s.get("text", "")).split()
            if not tokens:
                continue
            a = float(s["start"])
            b = float(s["end"])
            lebar = max(b - a, 0.1) / len(tokens)
            for idx, tok in enumerate(tokens):
                semua.append({
                    "word": tok,
                    "start": a + idx * lebar,
                    "end": a + (idx + 1) * lebar,
                })
    return semua


def _pecah_klausa_dari_kata(
    kata_list: list[dict[str, Any]], cfg: Konfigurasi
) -> list[list[dict[str, Any]]]:
    """Kelompokkan kata menjadi klausa berdasarkan tanda baca, jeda bicara, dan kata hubung."""
    if not kata_list:
        return []
    klausa: list[list[dict[str, Any]]] = []
    buf: list[dict[str, Any]] = []

    for i, w in enumerate(kata_list):
        buf.append(w)
        if i == len(kata_list) - 1:
            break

        next_w = kata_list[i + 1]
        jeda = next_w["start"] - w["end"]
        teks_w = w["word"]
        dur_buf = w["end"] - buf[0]["start"]

        akhir_kalimat = teks_w.endswith((".", "?", "!"))
        tanda_koma = teks_w.endswith((",", ";", ":"))
        next_bersih = _bersihkan_kata(next_w["word"])

        pisah = False
        if akhir_kalimat:
            pisah = True
        elif tanda_koma and len(buf) >= 2 and dur_buf >= 0.85:
            pisah = True
        elif jeda >= cfg.jeda_klausa_min and len(buf) >= 2 and dur_buf >= 0.75:
            pisah = True
        elif (
            dur_buf >= 2.2
            and next_bersih in KATA_HUBUNG_PISAH
            and (len(buf) >= 4)
        ):
            pisah = True

        if pisah:
            klausa.append(buf)
            buf = []

    if buf:
        klausa.append(buf)
    return klausa


def _titik_batas_alami(w_kiri: dict[str, Any], w_kanan: dict[str, Any]) -> float:
    return (float(w_kiri["end"]) + float(w_kanan["start"])) / 2.0


def _bentuk_hook(
    klausa: list[list[dict[str, Any]]], dur_audio: float, cfg: Konfigurasi
) -> tuple[list[dict[str, Any]], float, list[list[dict[str, Any]]]]:
    """
    Pastikan slot hook berdurasi dalam [durasi_hook_min, durasi_hook_maks] (1-3 detik).
    Mengembalikan (kata_hook, waktu_akhir_hook, sisa_klausa).
    """
    if not klausa:
        return [], min(dur_audio, cfg.durasi_hook_maks), []

    k0 = list(klausa[0])
    sisa = [list(k) for k in klausa[1:]]

    # Jika klausa pertama terlalu pendek dan klausa berikutnya muat di batas hook <= 3.0s
    while sisa:
        end_k0 = k0[-1]["end"]
        next_start = sisa[0][0]["start"]
        mid = (end_k0 + next_start) / 2.0
        gabung_end = sisa[0][-1]["end"]
        gabung_next = sisa[1][0]["start"] if len(sisa) > 1 else dur_audio
        gabung_mid = (gabung_end + gabung_next) / 2.0

        # Jika jeda sendiri sudah memungkinkan hook >= 1.0 dtk sebelum kata berikut dimulai,
        # pertahankan batas klausa alami tanpa menggabungkan Masalah ke dalam Hook!
        if mid < cfg.durasi_hook_min and next_start >= cfg.durasi_hook_min and end_k0 <= cfg.durasi_hook_maks:
            batas = min(next_start - 0.03, max(cfg.durasi_hook_min + 0.05, mid))
            batas = min(batas, cfg.durasi_hook_maks)
            return k0, batas, sisa

        if mid < cfg.durasi_hook_min and gabung_mid <= cfg.durasi_hook_maks:
            k0.extend(sisa.pop(0))
            continue
        break

    # Jika klausa pertama melebihi durasi_hook_maks (3.0s), pecah di batas kata <= 3.0s
    batas_akhir = (
        _titik_batas_alami(k0[-1], sisa[0][0]) if sisa else dur_audio
    )
    if batas_akhir > cfg.durasi_hook_maks:
        kandidat_idx = None
        # Prioritaskan koma / jeda / kata hubung dalam rentang 1.1..3.0s
        for idx in range(len(k0) - 1):
            t_mid = _titik_batas_alami(k0[idx], k0[idx + 1])
            if cfg.durasi_hook_min <= t_mid <= cfg.durasi_hook_maks:
                if (
                    k0[idx]["word"].endswith((",", ";", ":", "?", "!", "."))
                    or (k0[idx + 1]["start"] - k0[idx]["end"]) >= 0.12
                    or _bersihkan_kata(k0[idx + 1]["word"]) in KATA_HUBUNG_PISAH
                ):
                    kandidat_idx = idx
        if kandidat_idx is None:
            for idx in range(len(k0) - 1):
                t_mid = _titik_batas_alami(k0[idx], k0[idx + 1])
                if t_mid <= cfg.durasi_hook_maks - 0.05:
                    kandidat_idx = idx
        if kandidat_idx is not None and kandidat_idx + 1 < len(k0):
            potong_hook = k0[: kandidat_idx + 1]
            sisa_awal = k0[kandidat_idx + 1 :]
            batas = min(
                cfg.durasi_hook_maks,
                _titik_batas_alami(potong_hook[-1], sisa_awal[0]),
            )
            return potong_hook, batas, [sisa_awal] + sisa
        # Jika hanya satu kata super panjang, paksa potong di durasi_hook_maks
        return k0, min(dur_audio, cfg.durasi_hook_maks), sisa

    batas = max(cfg.durasi_hook_min, batas_akhir) if (not sisa or sisa[0][0]["start"] >= cfg.durasi_hook_min) else batas_akhir
    batas = min(batas, cfg.durasi_hook_maks, dur_audio)
    return k0, batas, sisa


def _pecah_slot_panjang(
    words: list[dict[str, Any]],
    mulai: float,
    akhir: float,
    cfg: Konfigurasi,
    batas_maks: float,
) -> list[tuple[list[dict[str, Any]], float, float]]:
    """Pecah slot yang terlalu panjang pada titik jeda/koma/hubung terbaik."""
    dur = akhir - mulai
    if dur <= batas_maks or len(words) < 4:
        return [(words, mulai, akhir)]

    target_tengah = mulai + dur / 2.0
    terbaik_idx = None
    skor_terbaik = -1e9
    for idx in range(1, len(words) - 2):
        t_mid = _titik_batas_alami(words[idx], words[idx + 1])
        d1 = t_mid - mulai
        d2 = akhir - t_mid
        if d1 < cfg.rentang_slot_min or d2 < cfg.rentang_slot_min:
            continue
        jeda = words[idx + 1]["start"] - words[idx]["end"]
        tanda = 0.6 if words[idx]["word"].endswith((",", ";", ":", ".", "?", "!")) else 0.0
        hubung = 0.4 if _bersihkan_kata(words[idx + 1]["word"]) in KATA_HUBUNG_PISAH else 0.0
        pusat = -abs(t_mid - target_tengah) * 0.25
        skor = jeda * 2.0 + tanda + hubung + pusat
        if skor > skor_terbaik:
            skor_terbaik = skor
            terbaik_idx = idx

    if terbaik_idx is None:
        return [(words, mulai, akhir)]

    t_pisah = _titik_batas_alami(words[terbaik_idx], words[terbaik_idx + 1])
    kiri = _pecah_slot_panjang(words[: terbaik_idx + 1], mulai, t_pisah, cfg, batas_maks)
    kanan = _pecah_slot_panjang(words[terbaik_idx + 1 :], t_pisah, akhir, cfg, batas_maks)
    return kiri + kanan


def _muat_kata_kunci(path_kata_kunci: str) -> dict[str, Any]:
    if not os.path.exists(path_kata_kunci):
        raise ProyekError(f"File kata_kunci.json tidak ditemukan: {path_kata_kunci}")
    try:
        with open(path_kata_kunci, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, json.JSONDecodeError) as exc:
        raise ProyekError(f"Gagal membaca kata_kunci.json: {exc}") from exc
    if "peran_alur" not in data or "label_bukti" not in data:
        raise ProyekError("Format kata_kunci.json harus memiliki 'peran_alur' dan 'label_bukti'.")
    return data


def ekstrak_label_bukti(
    teks_asli: str,
    kata_kunci: dict[str, Any],
    daftar_bukti_proyek: list[str] | None = None,
) -> list[str]:
    """Ekstrak kebutuhan visual / label bukti yang disebut di narasi Indonesia."""
    teks_rendah = teks_asli.lower()
    kata_set = {_bersihkan_kata(t) for t in teks_rendah.split() if _bersihkan_kata(t)}
    terdeteksi: list[str] = []

    for label, daftar in kata_kunci.get("label_bukti", {}).items():
        cocok = False
        for pola in daftar:
            p = pola.lower().strip()
            if " " in p:
                if p in teks_rendah:
                    cocok = True
                    break
            elif p in kata_set:
                cocok = True
                break
        if cocok and label not in terdeteksi:
            terdeteksi.append(label)

    # Cocokkan juga daftar_bukti khusus dari proyek.json (jika ada)
    for item in daftar_bukti_proyek or []:
        norm = item.strip().lower()
        if not norm:
            continue
        token_item = [_bersihkan_kata(t) for t in norm.split() if len(_bersihkan_kata(t)) >= 4]
        cocok_item = norm in teks_rendah
        if not cocok_item and token_item:
            butuh_cocok = min(2, len(token_item))
            jumlah_cocok = sum(1 for t in token_item if t in kata_set)
            cocok_item = jumlah_cocok >= butuh_cocok
        if cocok_item and item not in terdeteksi:
            terdeteksi.append(item)

    return terdeteksi


def _petakan_teks_inggris(
    mulai: float,
    akhir: float,
    kata_en: list[dict[str, Any]],
    seg_en: list[dict[str, Any]],
) -> str:
    """Ambil potongan terjemahan Inggris yang berkorespondensi dengan rentang [mulai, akhir]."""
    cocok_kata = []
    for w in kata_en:
        mid = (w["start"] + w["end"]) / 2.0
        if mulai <= mid <= akhir:
            cocok_kata.append(w["word"])
    if cocok_kata:
        return " ".join(cocok_kata).strip()

    # Fallback: irisan segmen Inggris terbesar dengan rentang waktu slot
    terbaik = ""
    irisan_terbesar = 0.0
    for s in seg_en:
        ov = min(akhir, float(s["end"])) - max(mulai, float(s["start"]))
        if ov > irisan_terbesar:
            irisan_terbesar = ov
            terbaik = str(s["text"]).strip()
    return terbaik


def _skor_peran_aturan(
    teks_asli: str,
    indeks: int,
    total_slot: int,
    pos_rel: float,
    label_bukti: list[str],
    kata_kunci: dict[str, Any],
) -> dict[str, float]:
    teks_rendah = teks_asli.lower()
    kata_set = {_bersihkan_kata(t) for t in teks_rendah.split() if _bersihkan_kata(t)}
    aturan_peran = kata_kunci.get("peran_alur", {})
    skor: dict[str, float] = {}
    cocok_masalah = 0

    for peran in PERAN_URUT:
        konfig = aturan_peran.get(peran, {})
        val = 0.0
        jml_cocok = 0

        for frasa in konfig.get("frasa_kunci", []):
            if frasa.lower() in teks_rendah:
                val += 2.2
                jml_cocok += 1
        for kata in konfig.get("kata_kunci", []):
            if kata.lower() in kata_set:
                val += 1.2
                jml_cocok += 1

        if peran == "Masalah":
            cocok_masalah = jml_cocok

        pos_range = konfig.get("posisi_ideal", [0.0, 1.0])
        p_min, p_max = float(pos_range[0]), float(pos_range[1])
        if p_min <= pos_rel <= p_max:
            val += 1.5
        else:
            jarak = p_min - pos_rel if pos_rel < p_min else pos_rel - p_max
            val += max(-1.5, 0.4 - jarak * 3.5)

        if peran == "Hook":
            if indeks == 0:
                val += 2.2
                if "?" in teks_asli or "!" in teks_asli:
                    val += 0.8
            else:
                val -= 2.5

        if peran == "Bukti" and label_bukti and cocok_masalah == 0:
            # Bukti spesifik memperkuat peran Bukti (kecuali slot ini jelas keluhan Masalah)
            bukti_non_cta = [lb for lb in label_bukti if lb != "ajakan_pembelian"]
            if bukti_non_cta:
                val += min(1.5, 0.5 * len(bukti_non_cta))

        if peran == "CTA" and indeks == total_slot - 1 and pos_rel >= 0.7:
            val += 0.8

        skor[peran] = val
    return skor


def _klasifikasi_peran_aturan(
    slots: list[dict[str, Any]],
    dur_audio: float,
    kata_kunci: dict[str, Any],
) -> list[str]:
    """Klasifikasi peran alur berbasis aturan kata kunci + posisi + progresi alur (Viterbi)."""
    n = len(slots)
    if n == 0:
        return []

    tabel_skor: list[dict[str, float]] = []
    for i, s in enumerate(slots):
        pos_rel = ((s["mulai"] + s["akhir"]) / 2.0) / max(dur_audio, 1e-6)
        tabel_skor.append(
            _skor_peran_aturan(
                s["teks_asli"], i, n, pos_rel, s.get("label_bukti", []), kata_kunci
            )
        )

    idx_peran = {p: k for k, p in enumerate(PERAN_URUT)}
    dp = [dict(tabel_skor[0])]
    back: list[dict[str, str]] = [{}]

    for i in range(1, n):
        dp_i: dict[str, float] = {}
        back_i: dict[str, str] = {}
        for p_curr in PERAN_URUT:
            best_val = -1e9
            best_prev = PERAN_URUT[0]
            for p_prev in PERAN_URUT:
                step = idx_peran[p_curr] - idx_peran[p_prev]
                if step == 0:
                    trans = 0.25 if p_curr != "Hook" else -2.0
                elif step == 1:
                    trans = 0.65
                elif step == 2:
                    trans = 0.2
                elif step > 2:
                    trans = 0.0
                else:
                    # Mundur alur diberi penalti agar alur mengalir
                    trans = -1.2 * abs(step)
                kandidat = dp[i - 1][p_prev] + trans + tabel_skor[i][p_curr]
                if kandidat > best_val:
                    best_val = kandidat
                    best_prev = p_prev
            dp_i[p_curr] = best_val
            back_i[p_curr] = best_prev
        dp.append(dp_i)
        back.append(back_i)

    terakhir = max(PERAN_URUT, key=lambda p: dp[-1][p])
    urutan = [terakhir]
    for i in range(n - 1, 0, -1):
        urutan.append(back[i][urutan[-1]])
    urutan.reverse()
    return urutan


def _klasifikasi_peran_llm(
    slots: list[dict[str, Any]],
    cfg: Konfigurasi,
    info_proyek: Any | None = None,
) -> list[str] | None:
    """
    Klasifikasi peran opsional via API LLM jika API key dikonfigurasi.
    Mengembalikan None jika key tidak ada atau panggilan gagal (fallback ke aturan).
    """
    api_key = os.environ.get(cfg.llm_api_key_env, "").strip()
    if not (cfg.gunakan_llm and api_key):
        return None

    daftar_teks = [
        {"indeks": i, "waktu": f"{s['mulai']:.2f}-{s['akhir']:.2f}", "teks": s["teks_asli"]}
        for i, s in enumerate(slots)
    ]
    produk = getattr(info_proyek, "nama_produk", None) or "produk affiliate"
    prompt = (
        f"Klasifikasikan setiap segmen voice over untuk '{produk}' ke tepat satu peran dari: "
        f"{', '.join(PERAN_URUT)}. Balas hanya JSON array string berurutan sepanjang {len(slots)}.\n"
        f"Segmen: {json.dumps(daftar_teks, ensure_ascii=False)}"
    )
    payload = json.dumps({
        "model": cfg.llm_model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.0,
    }).encode("utf-8")

    req = urllib.request.Request(
        "https://api.openai.com/v1/chat/completions",
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        konten = body["choices"][0]["message"]["content"].strip()
        # Ambil JSON array jika dibungkus markdown code block
        m = re.search(r"\[.*\]", konten, flags=re.S)
        hasil = json.loads(m.group(0) if m else konten)
        if isinstance(hasil, list) and len(hasil) == len(slots) and all(x in PERAN_URUT for x in hasil):
            return [str(x) for x in hasil]
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError, OSError):
        return None
    return None


def segmentasi_dinamis(
    data_transkrip: dict[str, Any],
    dur_audio: float,
    cfg: Konfigurasi,
    info_proyek: Any | None = None,
    progress: ProgressCallback | None = None,
) -> list[dict[str, Any]]:
    """
    Ubah transkrip dua jalur menjadi slot dinamis (1.2-5 dtk, hook <= 3 dtk),
    lengkap dengan kepadatan kata Indonesia asli, label bukti, dan peran alur.
    """
    seg_id = data_transkrip["seg_id"]
    seg_en = data_transkrip["seg_en"]
    kata_id = _kumpulkan_kata(seg_id)
    kata_en = _kumpulkan_kata(seg_en)
    kata_kunci = _muat_kata_kunci(cfg.path_kata_kunci)
    daftar_bukti_proyek = getattr(info_proyek, "daftar_bukti", None) or []

    klausa = _pecah_klausa_dari_kata(kata_id, cfg)
    if not klausa:
        raise MediaError("Transkrip tidak mengandung kata yang dapat disegmentasi.")

    # 1. Bentuk Hook (1.0 - 3.0 detik)
    kata_hook, batas_hook, sisa_klausa = _bentuk_hook(klausa, dur_audio, cfg)
    unit_mentah: list[tuple[list[dict[str, Any]], float, float, bool]] = [
        (kata_hook, 0.0, batas_hook, True)
    ]

    # 2. Susun rentang waktu klausa sisa di dalam [batas_hook, dur_audio]
    if sisa_klausa:
        rentang_sisa: list[tuple[list[dict[str, Any]], float, float]] = []
        t_mulai = batas_hook
        for idx, k in enumerate(sisa_klausa):
            if idx < len(sisa_klausa) - 1:
                t_akhir = _titik_batas_alami(k[-1], sisa_klausa[idx + 1][0])
            else:
                t_akhir = dur_audio
            rentang_sisa.append((k, t_mulai, max(t_mulai, t_akhir)))
            t_mulai = max(t_mulai, t_akhir)

        # Gabung klausa yang lebih pendek dari rentang_slot_min (1.2 detik)
        tergabung: list[tuple[list[dict[str, Any]], float, float]] = []
        idx = 0
        while idx < len(rentang_sisa):
            w_cur, a_cur, b_cur = rentang_sisa[idx]
            while (b_cur - a_cur) < cfg.rentang_slot_min and idx + 1 < len(rentang_sisa):
                idx += 1
                w_next, _, b_next = rentang_sisa[idx]
                w_cur = w_cur + w_next
                b_cur = b_next
            tergabung.append((w_cur, a_cur, b_cur))
            idx += 1

        if len(tergabung) > 1 and (tergabung[-1][2] - tergabung[-1][1]) < cfg.rentang_slot_min:
            w_last, _, b_last = tergabung.pop()
            w_prev, a_prev, _ = tergabung[-1]
            tergabung[-1] = (w_prev + w_last, a_prev, b_last)

        # Pecah klausa terlalu panjang (> 5.0 detik, atau bagian padat non-bukti > 3.5 detik)
        for w_cur, a_cur, b_cur in tergabung:
            dur_cur = max(b_cur - a_cur, 1e-6)
            teks_cek = " ".join(w["word"] for w in w_cur)
            kepadatan_cek = len(w_cur) / dur_cur
            label_cek = ekstrak_label_bukti(teks_cek, kata_kunci, daftar_bukti_proyek)
            batas_maks = (
                3.5
                if (kepadatan_cek >= cfg.ambang_padat and not label_cek)
                else cfg.rentang_slot_maks
            )
            for w_part, a_part, b_part in _pecah_slot_panjang(
                w_cur, a_cur, b_cur, cfg, batas_maks
            ):
                unit_mentah.append((w_part, a_part, b_part, False))

    # 3. Snap ke frame dan susun struktur slot final
    slots: list[dict[str, Any]] = []
    for idx, (words, a_raw, b_raw, is_hook) in enumerate(unit_mentah):
        a = 0.0 if idx == 0 else slots[-1]["akhir"]
        b = cfg.snap(dur_audio) if idx == len(unit_mentah) - 1 else cfg.snap(b_raw)
        if is_hook:
            b = min(b, cfg.snap(cfg.durasi_hook_maks))
        if b <= a:
            b = cfg.snap(a + 1.0 / cfg.fps)

        teks_asli = " ".join(w["word"] for w in words).strip()
        dur_slot = max(b - a, 1e-6)
        jumlah_kata = len(teks_asli.split())
        kepadatan = jumlah_kata / dur_slot
        padat = kepadatan >= cfg.ambang_padat
        teks_inggris = (
            _petakan_teks_inggris(a, b, kata_en, seg_en)
            if (cfg.terjemahkan and cfg.bahasa != "en")
            else teks_asli
        )
        if not teks_inggris:
            teks_inggris = teks_asli

        label_bukti = ekstrak_label_bukti(teks_asli, kata_kunci, daftar_bukti_proyek)
        slots.append({
            "mulai": a,
            "akhir": b,
            "teks": teks_inggris,
            "teks_asli": teks_asli,
            "teks_terjemahan": teks_inggris,
            "padat": padat,
            "kepadatan_kata": round(kepadatan, 2),
            "kata": [
                {"kata": w["word"], "mulai": round(w["start"], 3), "akhir": round(w["end"], 3)}
                for w in words
            ],
            "peran_alur": None,
            "metode_peran": None,
            "label_bukti": label_bukti,
        })

    # 4. Klasifikasi peran alur (LLM opsional -> fallback aturan)
    peran_llm = _klasifikasi_peran_llm(slots, cfg, info_proyek=info_proyek)
    if peran_llm is not None:
        metode = "llm"
        peran_list = peran_llm
        if progress:
            progress("   klasifikasi peran alur menggunakan LLM")
    else:
        metode = "aturan"
        peran_list = _klasifikasi_peran_aturan(slots, dur_audio, kata_kunci)
        if cfg.gunakan_llm and progress:
            progress("   LLM tidak aktif/gagal; memakai klasifikasi peran berbasis aturan")

    for s, peran in zip(slots, peran_list):
        s["peran_alur"] = peran
        s["metode_peran"] = metode

    return slots


def analisis_narasi(
    file_audio: str,
    dur_audio: float,
    cfg: Konfigurasi,
    info_proyek: Any | None = None,
    cache: ManajerCache | None = None,
    progress: ProgressCallback | None = None,
    initial_prompt: str | None = None,
) -> tuple[list[dict[str, Any]], bool]:
    """
    Titik masuk pemrosesan narasi:
    - algoritma == 'lama': perilaku identik edit_legacy.py.
    - algoritma == 'baru': transkripsi dua jalur + segmentasi dinamis + peran + label bukti.
    """
    if cfg.algoritma == "lama":
        segmen, dari_cache = transkripsi_audio(
            file_audio, dur_audio, cfg, cache=cache, progress=progress
        )
        return bagi_slot(segmen, cfg), dari_cache

    data_transkrip, dari_cache = transkripsi_dua_jalur(
        file_audio, cfg, cache=cache, progress=progress, initial_prompt=initial_prompt
    )
    slots = segmentasi_dinamis(
        data_transkrip, dur_audio, cfg, info_proyek=info_proyek, progress=progress
    )
    return slots, dari_cache
