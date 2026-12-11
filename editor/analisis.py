"""Analisis frame dasar (OpenCV), embedding & skor CLIP, dan penyusunan fitur."""

import gc
import math
import os
import statistics
from itertools import accumulate
from typing import Any

import numpy as np

from .cache import ManajerCache
from .konfigurasi import Konfigurasi
from .log import ProgressCallback


def analisis_frame(paths: list[str]) -> dict[str, list[float]]:
    """Hitung metrik ketajaman, terang, kontras, saturasi, dan gerak tiap frame."""
    import cv2

    tajam, terang, kontras, sat, kecil = [], [], [], [], []
    for p in paths:
        img = cv2.imread(p)
        if img is None:
            tajam.append(0.0)
            terang.append(0.0)
            kontras.append(0.0)
            sat.append(0.0)
            kecil.append(None)
            continue
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        tajam.append(float(cv2.Laplacian(gray, cv2.CV_64F).var()))
        terang.append(float(gray.mean()))
        kontras.append(float(gray.std()))
        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
        sat.append(float(hsv[:, :, 1].mean()) / 255.0)
        kecil.append(cv2.resize(gray, (36, 64)).astype("float32"))

    gerak = [0.0]
    for k in range(1, len(paths)):
        if kecil[k] is None or kecil[k - 1] is None:
            gerak.append(0.0)
        else:
            gerak.append(float(abs(kecil[k] - kecil[k - 1]).mean()) / 255.0)
    if len(gerak) > 1:
        gerak[0] = gerak[1]
    return {
        "tajam": tajam,
        "terang": terang,
        "kontras": kontras,
        "sat": sat,
        "gerak": gerak,
    }


def analisis_semua_frame(
    video_sah: list[str],
    paths_per_video: list[list[str]],
    durasi_video: list[float],
    cfg: Konfigurasi,
    cache: ManajerCache | None = None,
    progress: ProgressCallback | None = None,
) -> tuple[list[dict[str, Any]], int]:
    """Analisis frame tiap video dengan dukungan cache fitur dasar."""
    info_video: list[dict[str, Any]] = []
    cache_hit = 0
    for vi, (v, paths) in enumerate(zip(video_sah, paths_per_video)):
        fitur = cache.muat_fitur(v, cfg) if cache is not None else None
        if fitur is not None:
            cache_hit += 1
        else:
            fitur = analisis_frame(paths)
            if cache is not None:
                cache.simpan_fitur(v, cfg, fitur)

        # Salin daftar gerak supaya susun_fitur tidak memodifikasi salinan cache
        info = {
            "tajam": list(fitur["tajam"]),
            "terang": list(fitur["terang"]),
            "kontras": list(fitur["kontras"]),
            "sat": list(fitur["sat"]),
            "gerak": list(fitur["gerak"]),
            "durasi": durasi_video[vi],
        }
        info_video.append(info)
        if progress:
            tag = " (fitur cache)" if fitur is not None and cache_hit > 0 else ""
            # Status ringkas per video ditangani oleh pipeline agar rapi
            _ = tag
    return info_video, cache_hit


def _ekstrak_tensor_fitur(out: Any) -> Any:
    """Kompatibilitas transformers: ambil tensor dari Tensor atau BaseModelOutputWithPooling."""
    if hasattr(out, "pooler_output") and not hasattr(out, "shape"):
        return out.pooler_output
    return out


def _muat_model_clip(cfg: Konfigurasi) -> tuple[Any, Any, str]:
    import torch
    from transformers import CLIPModel, CLIPProcessor

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    try:
        model = CLIPModel.from_pretrained(cfg.model_clip, local_files_only=True).to(device)
        proc = CLIPProcessor.from_pretrained(cfg.model_clip, local_files_only=True)
    except OSError:
        model = CLIPModel.from_pretrained(cfg.model_clip).to(device)
        proc = CLIPProcessor.from_pretrained(cfg.model_clip)
    model.eval()
    return model, proc, device


def _bebaskan_clip(model: Any, proc: Any) -> None:
    import torch

    del model, proc
    gc.collect()
    if torch.backends.mps.is_available():
        torch.mps.empty_cache()


def _pastikan_embedding_video(
    video_sah: list[str],
    paths_per_video: list[list[str]],
    cfg: Konfigurasi,
    cache: ManajerCache | None,
    model: Any | None = None,
    proc: Any | None = None,
    device: str | None = None,
) -> tuple[list[np.ndarray], float, int, Any | None, Any | None, str | None]:
    """Muat embedding visual CLIP dari cache atau hitung dan simpan jika belum ada."""
    import torch
    from PIL import Image

    embed_per_video: list[np.ndarray | None] = []
    logit_scale_val: float | None = None
    cache_hit = 0

    for v in video_sah:
        cached = cache.muat_clip_embed(v, cfg) if cache is not None else None
        if cached is not None:
            embeds, ls = cached
            embed_per_video.append(embeds)
            if logit_scale_val is None:
                logit_scale_val = ls
            cache_hit += 1
        else:
            embed_per_video.append(None)

    perlu_model = any(e is None for e in embed_per_video) or logit_scale_val is None
    if perlu_model and model is None:
        model, proc, device = _muat_model_clip(cfg)

    if model is not None and logit_scale_val is None:
        logit_scale_val = float(model.logit_scale.exp().detach().cpu().item())

    for vi, (v, paths) in enumerate(zip(video_sah, paths_per_video)):
        if embed_per_video[vi] is not None:
            continue
        potongan = []
        for i in range(0, len(paths), cfg.ukuran_batch_clip):
            gambar = [Image.open(p).convert("RGB") for p in paths[i : i + cfg.ukuran_batch_clip]]
            masuk = proc(images=gambar, return_tensors="pt").to(device)
            with torch.no_grad():
                feat = _ekstrak_tensor_fitur(model.get_image_features(**masuk))
                feat = feat / feat.norm(p=2, dim=-1, keepdim=True)
            potongan.append(feat.detach().cpu().numpy().astype(np.float32))
        embeds = (
            np.concatenate(potongan, axis=0)
            if potongan
            else np.zeros((0, 512), dtype=np.float32)
        )
        embed_per_video[vi] = embeds
        if cache is not None and logit_scale_val is not None:
            cache.simpan_clip_embed(v, cfg, embeds, logit_scale_val)

    hasil_embed = [e if e is not None else np.zeros((0, 512), dtype=np.float32) for e in embed_per_video]
    return hasil_embed, float(logit_scale_val or 100.0), cache_hit, model, proc, device


def muat_embedding_untuk_pemilihan(
    video_sah: list[str],
    paths_per_video: list[list[str]],
    cfg: Konfigurasi,
    cache: ManajerCache | None = None,
) -> list[np.ndarray]:
    """Ambil embedding visual CLIP per video dari cache (atau hitung jika belum ada)."""
    model = proc = None
    try:
        embeds, _, _, model, proc, _ = _pastikan_embedding_video(
            video_sah, paths_per_video, cfg, cache
        )
        return embeds
    finally:
        if model is not None:
            _bebaskan_clip(model, proc)


def hitung_clip(
    video_sah: list[str],
    paths_per_video: list[list[str]],
    teks_slot: list[str],
    nama_produk: str | None,
    cfg: Konfigurasi,
    cache: ManajerCache | None = None,
    progress: ProgressCallback | None = None,
) -> tuple[list[float], list[float], list[list[float]], int]:
    """
    Hitung (peluang_produk, peluang_kejut, logit_narasi, clip_cache_hit).
    Embedding visual per video disimpan di _cache/ sehingga re-run atau ganti narasi
    tidak perlu menjalankan vision encoder lagi.
    """
    import torch

    produk_pos = list(cfg.prompt_produk)
    if nama_produk:
        produk_pos += [
            f"a photo of {nama_produk}",
            f"a close-up of {nama_produk}",
            f"a hand holding {nama_produk}",
        ]
    teks = (
        produk_pos
        + cfg.prompt_bukan_produk
        + cfg.prompt_kejut
        + cfg.prompt_biasa
        + list(teks_slot)
    )

    n1 = len(produk_pos)
    n2 = n1 + len(cfg.prompt_bukan_produk)
    n3 = n2 + len(cfg.prompt_kejut)
    n4 = n3 + len(cfg.prompt_biasa)

    model = proc = device = None
    try:
        embed_per_video, logit_scale_val, cache_hit, model, proc, device = (
            _pastikan_embedding_video(video_sah, paths_per_video, cfg, cache)
        )
        if model is None:
            model, proc, device = _muat_model_clip(cfg)
            logit_scale_val = float(model.logit_scale.exp().detach().cpu().item())

        masuk_teks = proc(
            text=teks, return_tensors="pt", padding=True, truncation=True
        ).to(device)
        with torch.no_grad():
            text_feat = _ekstrak_tensor_fitur(model.get_text_features(**masuk_teks))
            text_feat = text_feat / text_feat.norm(p=2, dim=-1, keepdim=True)
            text_feat_t = text_feat.detach().cpu()
    finally:
        if model is not None:
            _bebaskan_clip(model, proc)

    if progress and cache_hit:
        progress(f"   embedding CLIP dari cache: {cache_hit}/{len(video_sah)} video")

    semua_embed = np.concatenate(embed_per_video, axis=0)
    img_t = torch.from_numpy(semua_embed)
    logit = (img_t @ text_feat_t.T) * float(logit_scale_val)  # (gambar, teks)

    produk = torch.softmax(logit[:, :n2], dim=1)[:, :n1].sum(dim=1)
    kejut = torch.softmax(logit[:, n2:n4], dim=1)[:, : len(cfg.prompt_kejut)].sum(dim=1)
    narasi = logit[:, n4:].T  # (slot, gambar)
    return produk.tolist(), kejut.tolist(), narasi.tolist(), cache_hit


def _persen(nilai: list[float], p: float) -> float:
    s = sorted(nilai)
    return s[min(len(s) - 1, int(p * len(s)))] if s else 0.0


def _klip01(x: float) -> float:
    return 0.0 if x < 0 else (1.0 if x > 1 else x)


def _bersihkan_gerak(
    info_video: list[dict[str, Any]], cuts: list[list[int]]
) -> tuple[list[list[float]], float]:
    gerak_bersih = [list(iv["gerak"]) for iv in info_video]
    for v, g in enumerate(gerak_bersih):
        n = len(g)
        tidak_valid = set()
        for kc in cuts[v]:
            tidak_valid.update([kc, kc + 1])
        for k in sorted(tidak_valid):
            if not (0 <= k < n):
                continue
            pengganti = None
            for j in range(k + 1, n):
                if j not in tidak_valid:
                    pengganti = g[j]
                    break
            if pengganti is None:
                for j in range(k - 1, -1, -1):
                    if j not in tidak_valid:
                        pengganti = g[j]
                        break
            g[k] = pengganti if pengganti is not None else 0.0
    semua_gerak = [x for g in gerak_bersih for x in g]
    p90_gerak = max(_persen(semua_gerak, 0.9), 1e-6)
    return gerak_bersih, p90_gerak


def susun_fitur(
    info_video: list[dict[str, Any]],
    produk_prob: list[float],
    kejut_prob: list[float],
    narasi_logit: list[list[float]],
    cuts: list[list[int]],
    cfg: Konfigurasi,
) -> dict[str, Any]:
    """Menyusun tabel prefix-sum fitur per frame untuk pemilihan adegan cepat."""
    off, nfr = [], []
    total = 0
    for iv in info_video:
        off.append(total)
        nfr.append(len(iv["tajam"]))
        total += len(iv["tajam"])

    gerak_bersih, p90_gerak = _bersihkan_gerak(info_video, cuts)

    produk, kual, buruk, kejut = [], [], [], []
    for v, iv in enumerate(info_video):
        med_tajam = statistics.median(iv["tajam"]) if iv["tajam"] else 1.0
        med_tajam = max(med_tajam, 1e-6)
        g_list = gerak_bersih[v]
        for k in range(nfr[v]):
            idx = off[v] + k
            tajam_n = _klip01((iv["tajam"][k] / med_tajam) / 1.5)
            gerak_n = _klip01(g_list[k] / p90_gerak)
            warna_n = _klip01(iv["sat"][k] / 0.6)
            kontras_n = _klip01(iv["kontras"][k] / 70.0)
            impak = 0.5 * warna_n + 0.5 * kontras_n

            p = produk_prob[idx]
            produk.append(p)
            kual.append(0.6 * tajam_n + 0.4 * gerak_n)
            kejut.append(0.45 * kejut_prob[idx] + 0.25 * gerak_n + 0.15 * impak + 0.15 * p)

            jelek = (
                iv["terang"][k] < 12
                or iv["terang"][k] > 245
                or iv["kontras"][k] < 4
                or iv["tajam"][k] < 0.15 * med_tajam
            )
            buruk.append(1.0 if jelek else 0.0)

    narasi = []
    for baris in narasi_logit:
        rata = sum(baris) / len(baris)
        sd = (sum((x - rata) ** 2 for x in baris) / len(baris)) ** 0.5 or 1.0
        narasi.append([1.0 / (1.0 + math.exp(-(x - rata) / sd)) for x in baris])

    def prefix(lst: list[float]) -> list[float]:
        return [0.0] + list(accumulate(lst))

    batas_produk = cfg.ambang_produk_rel * (statistics.median(produk) if produk else 0.0)
    return {
        "off": off,
        "nfr": nfr,
        "durasi": [iv["durasi"] for iv in info_video],
        "P_produk": prefix(produk),
        "P_kual": prefix(kual),
        "P_buruk": prefix(buruk),
        "P_kejut": prefix(kejut),
        "P_narasi": [prefix(b) for b in narasi],
        "batas_produk": batas_produk,
    }


def _softmax_baris(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - np.max(x, axis=-1, keepdims=True))
    return e / np.sum(e, axis=-1, keepdims=True)


def _bangun_prompt_bukti(
    daftar_bukti_proyek: list[str], nama_produk: str | None
) -> dict[str, str]:
    from .konfigurasi import PROMPT_BUKTI_GENERIK

    peta = dict(PROMPT_BUKTI_GENERIK)
    produk_en = nama_produk or "the product"
    for item in daftar_bukti_proyek:
        kunci = item.strip()
        if not kunci:
            continue
        k_norm = kunci.lower().replace(" ", "_")
        if k_norm in peta or kunci in peta:
            continue
        peta[kunci] = f"clear visual proof showing {kunci} of {produk_en}"
    return peta


def analisis_pemahaman_footage(
    video_sah: list[str],
    paths_per_video: list[list[str]],
    info_video: list[dict[str, Any]],
    units: list[dict[str, float | int]],
    cuts: list[list[int]],
    nama_produk: str | None,
    daftar_bukti_proyek: list[str],
    ref_produk_path: str | None,
    cfg: Konfigurasi,
    cache: ManajerCache | None = None,
    progress: ProgressCallback | None = None,
) -> tuple[dict[str, Any], bool]:
    """
    Tahap 3: Pemahaman visual tiap frame dan unit adegan:
    - jenis bidikan (wide, medium, close-up, action)
    - isi adegan & kategori bukti produk (+ daftar_bukti proyek.json)
    - 5 skor komponen terpisah
    - penyaring adegan (kosong, buram, gelap, wajah tanpa produk, duplikat embedding)
    - kemiripan dengan foto referensi produk.jpg (bila ada)
    """
    from .konfigurasi import (
        PROMPT_BRAND_KEMASAN,
        PROMPT_ISI_ADEGAN,
        PROMPT_JENIS_BIDIKAN,
        PROMPT_SARING_KUALITAS,
    )

    if cache is not None:
        cached = cache.muat_pemahaman(
            video_sah, cfg, nama_produk, daftar_bukti_proyek, ref_produk_path
        )
        if cached is not None:
            if progress:
                progress("   pemahaman footage dimuat dari cache")
            return cached, True

    import torch
    from PIL import Image

    peta_bukti = _bangun_prompt_bukti(daftar_bukti_proyek, nama_produk)
    bidikan_keys = list(PROMPT_JENIS_BIDIKAN.keys())
    isi_keys = list(PROMPT_ISI_ADEGAN.keys())
    bukti_keys = list(peta_bukti.keys())
    saring_keys = list(PROMPT_SARING_KUALITAS.keys())

    produk_pos = list(cfg.prompt_produk)
    brand_pos = list(PROMPT_BRAND_KEMASAN)
    if nama_produk:
        produk_pos += [
            f"a photo of {nama_produk}",
            f"a close-up of {nama_produk}",
            f"a hand holding {nama_produk}",
        ]
        brand_pos.append(f"product packaging or brand tag clearly showing {nama_produk}")
    brand_neg = [
        "plain unbranded fabric or clothing with no packaging, no tag, and no brand text",
        "a person wearing plain clothes from afar without visible brand logo or hangtag",
    ]

    semua_teks = (
        [PROMPT_JENIS_BIDIKAN[k] for k in bidikan_keys]
        + [PROMPT_ISI_ADEGAN[k] for k in isi_keys]
        + [peta_bukti[k] for k in bukti_keys]
        + [PROMPT_SARING_KUALITAS[k] for k in saring_keys]
        + produk_pos
        + list(cfg.prompt_bukan_produk)
        + list(cfg.prompt_kejut)
        + list(cfg.prompt_biasa)
        + brand_pos
        + brand_neg
    )

    i0 = 0
    i_bid = i0 + len(bidikan_keys)
    i_isi = i_bid + len(isi_keys)
    i_buk = i_isi + len(bukti_keys)
    i_sar = i_buk + len(saring_keys)
    i_ppos = i_sar + len(produk_pos)
    i_pbuk = i_ppos + len(cfg.prompt_bukan_produk)
    i_kej = i_pbuk + len(cfg.prompt_kejut)
    i_bia = i_kej + len(cfg.prompt_biasa)
    i_br_pos = i_bia + len(brand_pos)
    i_br_neg = i_br_pos + len(brand_neg)

    model = proc = device = None
    ref_embed: np.ndarray | None = None
    try:
        embed_per_video, logit_scale_val, _, model, proc, device = (
            _pastikan_embedding_video(video_sah, paths_per_video, cfg, cache)
        )
        if model is None:
            model, proc, device = _muat_model_clip(cfg)
            logit_scale_val = float(model.logit_scale.exp().detach().cpu().item())

        masuk_teks = proc(
            text=semua_teks, return_tensors="pt", padding=True, truncation=True
        ).to(device)
        with torch.no_grad():
            tf = _ekstrak_tensor_fitur(model.get_text_features(**masuk_teks))
            tf = tf / tf.norm(p=2, dim=-1, keepdim=True)
            text_feat = tf.detach().cpu().numpy().astype(np.float32)

        if ref_produk_path and os.path.exists(ref_produk_path):
            ref_img = Image.open(ref_produk_path).convert("RGB")
            masuk_ref = proc(images=[ref_img], return_tensors="pt").to(device)
            with torch.no_grad():
                rf = _ekstrak_tensor_fitur(model.get_image_features(**masuk_ref))
                rf = rf / rf.norm(p=2, dim=-1, keepdim=True)
                ref_embed = rf.detach().cpu().numpy().astype(np.float32)[0]
    finally:
        if model is not None:
            _bebaskan_clip(model, proc)

    gerak_bersih, p90_gerak = _bersihkan_gerak(info_video, cuts)
    frame_per_video: list[list[dict[str, Any]]] = []

    for vi, (iv, embeds) in enumerate(zip(info_video, embed_per_video)):
        n = len(iv["tajam"])
        med_tajam = max(statistics.median(iv["tajam"]) if iv["tajam"] else 1.0, 1e-6)
        g_list = gerak_bersih[vi]
        if n == 0:
            frame_per_video.append([])
            continue

        logits = (embeds @ text_feat.T) * float(logit_scale_val)  # (n, T)
        ref_sims = (embeds @ ref_embed) if ref_embed is not None else None

        prob_bid_all = _softmax_baris(logits[:, i0:i_bid])
        prob_isi_all = _softmax_baris(logits[:, i_bid:i_isi])
        prob_prod_all = _softmax_baris(logits[:, i_sar:i_pbuk])[:, : len(produk_pos)].sum(axis=1)
        prob_kej_all = _softmax_baris(logits[:, i_pbuk:i_bia])[:, : len(cfg.prompt_kejut)].sum(axis=1)
        prob_brand_all = _softmax_baris(logits[:, i_bia:i_br_neg])[:, : len(brand_pos)].sum(axis=1)

        logit_biasa_mean = np.mean(logits[:, i_kej:i_bia], axis=1)
        logit_ppos_mean = np.mean(logits[:, i_sar:i_ppos], axis=1)
        idx_jelas = i_buk + saring_keys.index("jelas")
        idx_info = i_buk + saring_keys.index("informatif")
        idx_wajah = i_buk + saring_keys.index("wajah_tanpa_produk")
        idx_kosong = i_buk + saring_keys.index("kosong")
        idx_buram = i_buk + saring_keys.index("buram")

        prob_jelas_all = _softmax_baris(
            np.stack([logits[:, idx_jelas], 0.5 * (logits[:, idx_buram] + logits[:, idx_kosong])], axis=1)
        )[:, 0]
        prob_info_all = _softmax_baris(np.stack([logits[:, idx_info], logit_biasa_mean], axis=1))[:, 0]
        prob_wajah_all = _softmax_baris(np.stack([logits[:, idx_wajah], logit_ppos_mean], axis=1))[:, 0]
        prob_kosong_all = _softmax_baris(np.stack([logits[:, idx_kosong], logits[:, idx_jelas]], axis=1))[:, 0]
        prob_buram_clip_all = _softmax_baris(np.stack([logits[:, idx_buram], logits[:, idx_jelas]], axis=1))[:, 0]

        # Skor tiap kategori bukti (dibandingkan dengan latar biasa)
        bukti_logits = logits[:, i_isi:i_buk]
        bukti_probs = np.zeros((n, len(bukti_keys)), dtype=np.float32)
        for bi in range(len(bukti_keys)):
            bukti_probs[:, bi] = _softmax_baris(
                np.stack([bukti_logits[:, bi], logit_biasa_mean], axis=1)
            )[:, 0]

        frames_v: list[dict[str, Any]] = []
        for k in range(n):
            tajam_n = _klip01((iv["tajam"][k] / med_tajam) / 1.5)
            gerak_n = _klip01(g_list[k] / p90_gerak)
            warna_n = _klip01(iv["sat"][k] / 0.6)
            kontras_n = _klip01(iv["kontras"][k] / 70.0)

            # Gabungkan probabilitas CLIP bidikan + data gerak
            skor_bid = {
                bidikan_keys[bi]: float(prob_bid_all[k, bi])
                for bi in range(len(bidikan_keys))
            }
            skor_bid["action"] = float(skor_bid["action"] + 0.45 * max(0.0, gerak_n - 0.25))
            skor_bid["close-up"] = float(skor_bid["close-up"] + 0.08 * (1.0 - gerak_n))
            tot_bid = sum(skor_bid.values()) or 1.0
            skor_bid = {bk: round(bv / tot_bid, 4) for bk, bv in skor_bid.items()}
            jenis_bidikan = max(skor_bid, key=lambda bk: skor_bid[bk])

            skor_isi = {
                isi_keys[ii]: round(float(prob_isi_all[k, ii]), 4)
                for ii in range(len(isi_keys))
            }
            isi_utama = max(skor_isi, key=lambda ik: skor_isi[ik])

            skor_bukti = {
                bukti_keys[bi]: round(float(bukti_probs[k, bi]), 4)
                for bi in range(len(bukti_keys))
            }
            kategori_bukti = [
                bk for bk, bv in sorted(skor_bukti.items(), key=lambda x: x[1], reverse=True)
                if bv >= cfg.ambang_bukti_menonjol
            ]

            produk_p = float(prob_prod_all[k])
            if ref_sims is not None:
                ref_norm = _klip01((float(ref_sims[k]) - 0.20) / 0.65)
                kecocokan_produk = (
                    (1.0 - cfg.bobot_ref_produk) * produk_p
                    + cfg.bobot_ref_produk * ref_norm
                )
            else:
                ref_norm = None
                kecocokan_produk = produk_p

            prob_jelas = float(prob_jelas_all[k])
            prob_info = float(prob_info_all[k])
            prob_wajah = float(prob_wajah_all[k])
            prob_kosong = float(prob_kosong_all[k])
            prob_buram_clip = float(prob_buram_clip_all[k])

            daya_tarik = (
                0.35 * float(prob_kej_all[k])
                + 0.25 * tajam_n
                + 0.20 * warna_n
                + 0.20 * kontras_n
            )
            kejelasan = 0.55 * prob_jelas + 0.25 * tajam_n + 0.20 * (1.0 - prob_wajah)
            gerakan_akt = 0.60 * gerak_n + 0.40 * skor_bid["action"]
            max_bukti = max(skor_bukti.values()) if skor_bukti else 0.0
            detail_atau_ukuran = max(
                skor_isi.get("detail_bahan_jahitan", 0.0),
                skor_isi.get("ukuran_pengukuran", 0.0),
            )
            nilai_info = 0.50 * prob_info + 0.30 * max_bukti + 0.20 * detail_atau_ukuran

            alasan_saring: list[str] = []
            if iv["terang"][k] < 12 or (iv["terang"][k] < 22 and iv["kontras"][k] < 8):
                alasan_saring.append("gelap")
            if (
                iv["terang"][k] > 245
                or iv["kontras"][k] < 4
                or (prob_kosong >= cfg.ambang_kosong_clip and kecocokan_produk < 0.60)
            ):
                alasan_saring.append("kosong")
            if (
                iv["tajam"][k] < 12.0
                or iv["tajam"][k] < 0.15 * med_tajam
                or ((iv["tajam"][k] < 0.40 * med_tajam or iv["tajam"][k] < 25.0) and prob_buram_clip >= 0.65)
            ):
                alasan_saring.append("buram")
            if prob_wajah >= cfg.ambang_wajah_tanpa_produk and kecocokan_produk < 0.45:
                alasan_saring.append("wajah_tanpa_produk")

            frames_v.append({
                "indeks": k,
                "waktu": round(k * cfg.step_sampel, 2),
                "jenis_bidikan": jenis_bidikan,
                "skor_bidikan": skor_bid,
                "isi_utama": isi_utama,
                "skor_isi": skor_isi,
                "kategori_bukti": kategori_bukti,
                "skor_bukti": skor_bukti,
                "skor_brand": round(float(prob_brand_all[k]), 4),
                "skor_komponen": {
                    "daya_tarik_visual": round(_klip01(daya_tarik), 4),
                    "kejelasan_objek": round(_klip01(kejelasan), 4),
                    "gerakan_aktivitas": round(_klip01(gerakan_akt), 4),
                    "nilai_informasi": round(_klip01(nilai_info), 4),
                    "kecocokan_produk": round(_klip01(kecocokan_produk), 4),
                },
                "kemiripan_ref_produk": round(ref_norm, 4) if ref_norm is not None else None,
                "gerak_n": round(gerak_n, 4),
                "tajam": round(float(iv["tajam"][k]), 1),
                "terang": round(float(iv["terang"][k]), 1),
                "alasan_saring": alasan_saring,
                "layak": len(alasan_saring) == 0,
            })
        frame_per_video.append(frames_v)

    # Agregasi per unit adegan + hitung embedding rata-rata unit untuk deduplikasi
    unit_list: list[dict[str, Any]] = []
    unit_embeds: list[np.ndarray] = []

    for ui, u in enumerate(units):
        vi = int(u["video"])
        a = float(u["a"])
        b = float(u["b"])
        frames_v = frame_per_video[vi]
        n = len(frames_v)
        if n == 0:
            continue
        k0 = min(max(int(round(a / cfg.step_sampel)), 0), n - 1)
        k1 = min(max(int(round(b / cfg.step_sampel)) - 1, k0), n - 1)
        slice_f = frames_v[k0 : k1 + 1]

        avg_bid = {
            bk: round(sum(f["skor_bidikan"][bk] for f in slice_f) / len(slice_f), 4)
            for bk in bidikan_keys
        }
        jenis_unit = max(avg_bid, key=lambda bk: avg_bid[bk])

        avg_isi = {
            ik: round(sum(f["skor_isi"][ik] for f in slice_f) / len(slice_f), 4)
            for ik in isi_keys
        }
        isi_unit = max(avg_isi, key=lambda ik: avg_isi[ik])

        avg_bukti = {
            bk: round(sum(f["skor_bukti"][bk] for f in slice_f) / len(slice_f), 4)
            for bk in bukti_keys
        }
        bukti_unit = [
            bk for bk, bv in sorted(avg_bukti.items(), key=lambda x: x[1], reverse=True)
            if bv >= cfg.ambang_bukti_menonjol
        ]
        if not bukti_unit and avg_bukti:
            top_b = max(avg_bukti.items(), key=lambda x: x[1])
            if top_b[1] >= 0.38:
                bukti_unit = [top_b[0]]

        komp_keys = (
            "daya_tarik_visual",
            "kejelasan_objek",
            "gerakan_aktivitas",
            "nilai_informasi",
            "kecocokan_produk",
        )
        avg_komp = {
            ck: round(sum(f["skor_komponen"][ck] for f in slice_f) / len(slice_f), 4)
            for ck in komp_keys
        }

        buruk_count = sum(1 for f in slice_f if not f["layak"])
        rasio_buruk = buruk_count / len(slice_f)
        alasan_unit: list[str] = []
        if rasio_buruk >= 0.5:
            semua_alasan = [al for f in slice_f for al in f["alasan_saring"]]
            for al in ("kosong", "buram", "gelap", "wajah_tanpa_produk"):
                if al in semua_alasan and al not in alasan_unit:
                    alasan_unit.append(al)

        emb_slice = embed_per_video[vi][k0 : k1 + 1]
        mean_emb = np.mean(emb_slice, axis=0)
        norm = float(np.linalg.norm(mean_emb)) or 1.0
        unit_embeds.append((mean_emb / norm).astype(np.float32))

        tengah_k = k0 + (k1 - k0) // 2
        unit_list.append({
            "unit": ui,
            "video": vi,
            "video_file": os.path.basename(video_sah[vi]),
            "a": round(a, 3),
            "b": round(b, 3),
            "durasi": round(b - a, 3),
            "frame_tengah": tengah_k,
            "jenis_bidikan": jenis_unit,
            "skor_bidikan": avg_bid,
            "isi_utama": isi_unit,
            "skor_isi": avg_isi,
            "kategori_bukti": bukti_unit,
            "skor_bukti": avg_bukti,
            "skor_komponen": avg_komp,
            "rasio_frame_buruk": round(rasio_buruk, 3),
            "alasan_saring": alasan_unit,
            "layak": len(alasan_unit) == 0,
            "duplikat": False,
            "mirip_dengan": None,
            "kemiripan_maks": 0.0,
        })

    # Deduplikasi antar unit menggunakan kemiripan embedding kosinus
    if unit_embeds:
        mat = np.stack(unit_embeds, axis=0)
        sim_mat = mat @ mat.T
        urutan = sorted(
            range(len(unit_list)),
            key=lambda idx: (
                1 if unit_list[idx]["layak"] else 0,
                sum(unit_list[idx]["skor_komponen"].values()),
            ),
            reverse=True,
        )
        terjaga: list[int] = []
        for idx in urutan:
            tertinggi = 0.0
            pasangan = None
            for kept in terjaga:
                s = float(sim_mat[idx, kept])
                if s > tertinggi:
                    tertinggi = s
                    pasangan = kept
            unit_list[idx]["kemiripan_maks"] = round(tertinggi, 4)
            if pasangan is not None and tertinggi >= cfg.ambang_mirip_embedding:
                unit_list[idx]["duplikat"] = True
                unit_list[idx]["mirip_dengan"] = int(unit_list[pasangan]["unit"])
                unit_list[idx]["layak"] = False
                if "duplikat" not in unit_list[idx]["alasan_saring"]:
                    unit_list[idx]["alasan_saring"].append("duplikat")
            else:
                terjaga.append(idx)

    distribusi_bidikan: dict[str, int] = {}
    for u in unit_list:
        jb = u["jenis_bidikan"]
        distribusi_bidikan[jb] = distribusi_bidikan.get(jb, 0) + 1

    pemahaman = {
        "memakai_foto_referensi": ref_embed is not None,
        "foto_referensi": os.path.basename(ref_produk_path) if ref_embed is not None and ref_produk_path else None,
        "ringkasan": {
            "total_unit": len(unit_list),
            "unit_layak": sum(1 for u in unit_list if u["layak"]),
            "unit_tersaring": sum(1 for u in unit_list if not u["layak"]),
            "unit_duplikat": sum(1 for u in unit_list if u["duplikat"]),
            "distribusi_bidikan": distribusi_bidikan,
        },
        "unit": unit_list,
        "frame_per_video": frame_per_video,
    }

    if cache is not None:
        cache.simpan_pemahaman(
            video_sah, cfg, nama_produk, daftar_bukti_proyek, ref_produk_path, pemahaman
        )

    return pemahaman, False

