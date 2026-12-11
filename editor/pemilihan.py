"""Pemilihan potongan video: algoritma lama (Tahap 1) dan mesin editor affiliate baru (Tahap 4)."""

import os
from typing import Any

import numpy as np

from .exceptions import MediaError
from .konfigurasi import Konfigurasi


def _rata(P: list[float], off: int, k0: int, k1: int) -> float:
    return (P[off + k1 + 1] - P[off + k0]) / (k1 - k0 + 1)


def _bin(F: dict[str, Any], v: int, tengah: float) -> int:
    jumlah_bin = max(3, int(round(F["durasi"][v] / 6.0)))
    return min(jumlah_bin - 1, int(tengah / max(F["durasi"][v], 1e-6) * jumlah_bin))


def jendela_slot(
    i: int,
    butuh: float,
    units: list[dict[str, float | int]],
    F: dict[str, Any],
    cfg: Konfigurasi,
    mode_hook: bool = False,
) -> list[dict[str, Any]]:
    """Semua kemungkinan potongan untuk slot i (mode lama)."""
    hasil = []
    for ui, u in enumerate(units):
        v = int(u["video"])
        a = float(u["a"])
        b = float(u["b"])
        panjang = min(butuh, b - a)
        if panjang * cfg.slowmo_maks < butuh - 1e-6:
            continue
        faktor = butuh / panjang
        mulai_list = []
        s = a
        while s + panjang <= b + 1e-6:
            mulai_list.append(s)
            s += cfg.step_sampel
        if not mulai_list or mulai_list[-1] < b - panjang - 0.01:
            mulai_list.append(b - panjang)

        n = F["nfr"][v]
        for s in mulai_list:
            k0 = min(max(int(round(s / cfg.step_sampel)), 0), n - 1)
            k1 = min(max(int(round((s + panjang) / cfg.step_sampel)) - 1, k0), n - 1)
            o = F["off"][v]
            produk_m = _rata(F["P_produk"], o, k0, k1)
            buruk_m = _rata(F["P_buruk"], o, k0, k1)
            kual_m = _rata(F["P_kual"], o, k0, k1)
            kejut_m = _rata(F["P_kejut"], o, k0, k1)
            nar_m = _rata(F["P_narasi"][i], o, k0, k1)
            if mode_hook:
                dasar = kejut_m * (0.5 + 0.5 * produk_m)
            else:
                dasar = (
                    cfg.bobot_produk * produk_m
                    + cfg.bobot_kualitas * kual_m
                    + cfg.bobot_narasi * nar_m
                )
            hasil.append({
                "unit": ui,
                "video": v,
                "mulai": s,
                "panjang": panjang,
                "faktor": faktor,
                "dasar": dasar,
                "produk": produk_m,
                "kualitas": kual_m,
                "kejut": kejut_m,
                "narasi": nar_m,
                "buruk": buruk_m,
                "bin": _bin(F, v, s + panjang / 2),
                "mode_hook": mode_hook,
            })
    return hasil


def _tumpang_tindih(w: dict[str, Any], terpilih: list[tuple[int, float, float]]) -> bool:
    for v, s, e in terpilih:
        if v == w["video"] and w["mulai"] < e + 0.3 and w["mulai"] + w["panjang"] > s - 0.3:
            return True
    return False


def pilih_semua(
    slot: list[dict[str, Any]],
    units: list[dict[str, float | int]],
    F: dict[str, Any],
    cfg: Konfigurasi,
) -> tuple[list[dict[str, Any]], int]:
    """
    Algoritma pemilihan lama (identik dengan edit_legacy.py)
    untuk opsi --algoritma lama.
    """
    S = len(slot)
    hasil: list[dict[str, Any] | None] = [None] * S
    unit_terpakai: set[int] = set()
    terpilih_video: list[tuple[int, float, float]] = []
    hitung_bin: dict[tuple[int, int], int] = {}
    pakai_ulang = 0

    def catat(
        i: int,
        w: dict[str, Any],
        level: int,
        nilai_akhir: float,
        penalti_sebaran: float,
        penalti_level: float,
        alasan: str,
    ) -> None:
        unit_terpakai.add(w["unit"])
        terpilih_video.append((w["video"], w["mulai"], w["mulai"] + w["panjang"]))
        kunci = (w["video"], w["bin"])
        hitung_bin[kunci] = hitung_bin.get(kunci, 0) + 1
        entri = dict(w)
        entri["level"] = level
        entri["skor_detail"] = {
            "total": round(float(nilai_akhir), 4),
            "dasar": round(float(w["dasar"]), 4),
            "produk": round(float(w["produk"]), 4),
            "kualitas": round(float(w["kualitas"]), 4),
            "kejut": round(float(w["kejut"]), 4),
            "narasi": round(float(w["narasi"]), 4),
            "buruk": round(float(w["buruk"]), 4),
            "penalti_sebaran": round(float(penalti_sebaran), 4),
            "penalti_level": round(float(penalti_level), 4),
        }
        entri["alasan"] = alasan
        hasil[i] = entri

    butuh = [s["akhir"] - s["mulai"] for s in slot]

    jend_hook = jendela_slot(0, butuh[0], units, F, cfg, mode_hook=True)
    layak = [w for w in jend_hook if w["buruk"] <= 0.25 and w["produk"] >= F["batas_produk"]]
    alasan_hook = "Hook terbaik (kejut x produk, fokus produk memenuhi ambang)"
    if not layak:
        layak = [w for w in jend_hook if w["buruk"] <= 0.25] or jend_hook
        alasan_hook = "Hook fallback (ambang produk tidak terpenuhi)"
    if layak:
        terbaik_hook = max(layak, key=lambda w: w["dasar"])
        catat(0, terbaik_hook, 1, terbaik_hook["dasar"], 0.0, 0.0, alasan_hook)

    jend = {i: jendela_slot(i, butuh[i], units, F, cfg) for i in range(1, S)}
    sisa = [i for i in range(1, S)]
    if hasil[0] is None:
        sisa = [0] + sisa
        jend[0] = jendela_slot(0, butuh[0], units, F, cfg)

    while sisa:
        terbaik = None
        for level in (1, 2, 3, 4):
            for i in sisa:
                for w in jend[i]:
                    if level <= 3 and w["buruk"] > 0.25:
                        continue
                    if level <= 2 and w["produk"] < F["batas_produk"]:
                        continue
                    if level == 1 and w["unit"] in unit_terpakai:
                        continue
                    if 2 <= level <= 3 and _tumpang_tindih(w, terpilih_video):
                        continue
                    pen_sebaran = cfg.penalti_rata * hitung_bin.get((w["video"], w["bin"]), 0)
                    pen_level = 0.25 if level in (2, 3) else (0.6 if level == 4 else 0.0)
                    nilai = w["dasar"] - pen_sebaran - pen_level
                    if terbaik is None or nilai > terbaik[0]:
                        terbaik = (nilai, i, w, level, pen_sebaran, pen_level)
            if terbaik is not None:
                break
        if terbaik is None:
            raise MediaError(
                "Gagal memilih potongan untuk semua narasi. Tambahkan video sumber."
            )
        nilai, i, w, level, pen_sebaran, pen_level = terbaik
        if level >= 2:
            pakai_ulang += 1
        ket_level = "adegan unik" if level == 1 else f"fallback level {level} (adegan dipakai ulang)"
        alasan = (
            f"{ket_level}; skor={nilai:.3f} "
            f"(produk={w['produk']:.2f}, kual={w['kualitas']:.2f}, narasi={w['narasi']:.2f})"
        )
        catat(i, w, level, nilai, pen_sebaran, pen_level, alasan)
        sisa.remove(i)

    if any(p is None for p in hasil):
        raise MediaError("Gagal memilih potongan untuk semua narasi. Tambahkan video sumber.")

    return [p for p in hasil if p is not None], pakai_ulang


# ----------------------------------------------------------------------
# Tahap 4: Mesin Pemilihan Adegan Baru (7 Kriteria, Anti-Pengulangan, Variasi Bidikan, Cakupan Bukti)
# ----------------------------------------------------------------------
def _cocokkan_label_bukti(
    label_diminta: list[str], skor_bukti_map: dict[str, float]
) -> list[str]:
    if not label_diminta or not skor_bukti_map:
        return []
    norm_keys = {k.lower().replace(" ", "_"): k for k in skor_bukti_map}
    cocok = []
    for lb in label_diminta:
        if lb in skor_bukti_map:
            cocok.append(lb)
        else:
            lb_n = lb.lower().replace(" ", "_")
            if lb_n in norm_keys:
                cocok.append(norm_keys[lb_n])
    return cocok


def _slot_perkenalan_brand(slot_info: dict[str, Any]) -> bool:
    peran = slot_info.get("peran_alur") or ""
    if peran == "Solusi":
        return True
    teks = (slot_info.get("teks_asli") or "").lower()
    return any(k in teks for k in ("kenalin", "kenalkan", "memperkenalkan", "ini dia", "produk ini"))


def _bangun_kandidat_tahap4(
    i: int,
    slot_info: dict[str, Any],
    units: list[dict[str, float | int]],
    F: dict[str, Any],
    pemahaman: dict[str, Any],
    embed_per_video: list[np.ndarray],
    cfg: Konfigurasi,
) -> list[dict[str, Any]]:
    butuh = float(slot_info["akhir"]) - float(slot_info["mulai"])
    peran = slot_info.get("peran_alur") or ("Hook" if i == 0 else "Bukti")
    bobot = cfg.bobot_peran.get(peran) or cfg.bobot_peran.get("Bukti") or {}
    label_diminta = list(slot_info.get("label_bukti") or [])
    perkenalan_brand = _slot_perkenalan_brand(slot_info)

    unit_map = {int(u["unit"]): u for u in pemahaman.get("unit", [])}
    frames_all = pemahaman.get("frame_per_video", [])
    hasil: list[dict[str, Any]] = []

    for ui, u in enumerate(units):
        v = int(u["video"])
        a = float(u["a"])
        b = float(u["b"])
        panjang = min(butuh, b - a)
        if panjang * cfg.slowmo_maks < butuh - 1e-6:
            continue
        faktor = butuh / panjang
        mulai_list = []
        s = a
        while s + panjang <= b + 1e-6:
            mulai_list.append(s)
            s += cfg.step_sampel
        if not mulai_list or mulai_list[-1] < b - panjang - 0.01:
            mulai_list.append(b - panjang)

        u_info = unit_map.get(ui, {})
        alasan_u = set(u_info.get("alasan_saring") or [])
        cacat_teknis = bool(alasan_u & {"kosong", "buram", "gelap", "wajah_tanpa_produk"})
        unit_duplikat = bool(u_info.get("duplikat", False))

        frames_v = frames_all[v] if v < len(frames_all) else []
        n = len(frames_v) if frames_v else F["nfr"][v]
        embeds_v = embed_per_video[v] if v < len(embed_per_video) else np.zeros((0, 512), dtype=np.float32)

        for s in mulai_list:
            k0 = min(max(int(round(s / cfg.step_sampel)), 0), max(0, n - 1))
            k1 = min(max(int(round((s + panjang) / cfg.step_sampel)) - 1, k0), max(0, n - 1))
            frame_tengah = k0 + (k1 - k0) // 2
            o = F["off"][v]
            nar_m = _rata(F["P_narasi"][i], o, k0, k1)

            if frames_v:
                sl = frames_v[k0 : k1 + 1]
                daya_tarik = sum(f["skor_komponen"]["daya_tarik_visual"] for f in sl) / len(sl)
                kejelasan = sum(f["skor_komponen"]["kejelasan_objek"] for f in sl) / len(sl)
                gerakan = sum(f["skor_komponen"]["gerakan_aktivitas"] for f in sl) / len(sl)
                informasi = sum(f["skor_komponen"]["nilai_informasi"] for f in sl) / len(sl)
                produk_m = sum(f["skor_komponen"]["kecocokan_produk"] for f in sl) / len(sl)
                buruk_m = sum(1.0 for f in sl if not f["layak"]) / len(sl)

                bid_keys = list(sl[0]["skor_bidikan"].keys())
                avg_bid = {bk: sum(f["skor_bidikan"][bk] for f in sl) / len(sl) for bk in bid_keys}
                jenis_bidikan = max(avg_bid, key=lambda bk: avg_bid[bk])

                isi_keys = list(sl[0]["skor_isi"].keys())
                avg_isi = {ik: sum(f["skor_isi"][ik] for f in sl) / len(sl) for ik in isi_keys}
                isi_utama = max(avg_isi, key=lambda ik: avg_isi[ik])

                bukti_keys = list(sl[0]["skor_bukti"].keys())
                avg_bukti = {bk: sum(f["skor_bukti"][bk] for f in sl) / len(sl) for bk in bukti_keys}
                kat_bukti = [
                    bk for bk, bv in sorted(avg_bukti.items(), key=lambda x: x[1], reverse=True)
                    if bv >= cfg.ambang_bukti_menonjol
                ]
                skor_brand = sum(
                    f.get("skor_brand", avg_bukti.get("brand_kemasan", produk_m)) for f in sl
                ) / len(sl)
            else:
                daya_tarik = _rata(F["P_kejut"], o, k0, k1)
                kejelasan = _rata(F["P_kual"], o, k0, k1)
                gerakan = _rata(F["P_kual"], o, k0, k1)
                informasi = 0.5
                produk_m = _rata(F["P_produk"], o, k0, k1)
                buruk_m = _rata(F["P_buruk"], o, k0, k1)
                jenis_bidikan = u_info.get("jenis_bidikan", "medium")
                isi_utama = u_info.get("isi_utama", "tampak_keseluruhan")
                avg_bukti = dict(u_info.get("skor_bukti") or {})
                kat_bukti = list(u_info.get("kategori_bukti") or [])
                skor_brand = float(avg_bukti.get("brand_kemasan", produk_m))

            cocok_bukti = _cocokkan_label_bukti(label_diminta, avg_bukti)
            if perkenalan_brand:
                brand_kombinasi = 0.70 * skor_brand + 0.30 * avg_bukti.get("brand_kemasan", skor_brand)
                bukti_m = 0.75 * brand_kombinasi + 0.25 * produk_m
                bukti_terpenuhi = skor_brand >= 0.55 or avg_bukti.get("brand_kemasan", 0.0) >= 0.55
            elif cocok_bukti:
                skor_label = sum(avg_bukti[k] for k in cocok_bukti) / len(cocok_bukti)
                maks_label = max(avg_bukti[k] for k in cocok_bukti)
                bukti_m = 0.65 * skor_label + 0.35 * produk_m
                bukti_terpenuhi = maks_label >= cfg.ambang_bukti_terpenuhi
            elif label_diminta:
                bukti_m = produk_m
                bukti_terpenuhi = False
            else:
                bukti_top = max(avg_bukti.values()) if avg_bukti else produk_m
                bukti_m = 0.70 * produk_m + 0.30 * bukti_top
                bukti_terpenuhi = True

            if len(embeds_v) > k1:
                emb_mean = np.mean(embeds_v[k0 : k1 + 1], axis=0)
                norm = float(np.linalg.norm(emb_mean)) or 1.0
                emb_w = (emb_mean / norm).astype(np.float32)
            else:
                emb_w = np.zeros(512, dtype=np.float32)

            dasar = (
                bobot.get("daya_tarik", 0.2) * daya_tarik
                + bobot.get("narasi", 0.2) * nar_m
                + bobot.get("kejelasan", 0.2) * kejelasan
                + bobot.get("gerakan", 0.1) * gerakan
                + bobot.get("informasi", 0.1) * informasi
                + bobot.get("bukti", 0.2) * bukti_m
            )
            if perkenalan_brand:
                # Beri dorongan tambahan pada tampilan kemasan/brand/nametag saat perkenalan produk
                dasar += 0.20 * skor_brand

            pen_hook_lambat = 0.0
            pen_hook_statis = 0.0
            hook_aktif = True
            if i == 0:
                hook_aktif = (gerakan >= cfg.ambang_gerak_hook_min) or (jenis_bidikan == "action")
                if not hook_aktif:
                    pen_hook_statis = cfg.penalti_hook_statis
                    dasar -= pen_hook_statis
                    if jenis_bidikan == "close-up":
                        pen_hook_lambat = cfg.penalti_hook_closeup_lambat
                        dasar -= pen_hook_lambat
                elif daya_tarik >= 0.60 and kejelasan >= 0.65:
                    dasar += cfg.bonus_hook_atraktif

            hasil.append({
                "unit": ui,
                "video": v,
                "mulai": s,
                "panjang": panjang,
                "faktor": faktor,
                "frame_tengah": frame_tengah,
                "bin": _bin(F, v, s + panjang / 2),
                "dasar": dasar,
                "daya_tarik": daya_tarik,
                "narasi": nar_m,
                "kejelasan": kejelasan,
                "gerakan": gerakan,
                "informasi": informasi,
                "bukti": bukti_m,
                "skor_brand": skor_brand,
                "produk": produk_m,
                "buruk": buruk_m,
                "cacat_teknis": cacat_teknis,
                "unit_duplikat": unit_duplikat,
                "jenis_bidikan": jenis_bidikan,
                "isi_utama": isi_utama,
                "kategori_bukti": kat_bukti,
                "bukti_terpenuhi": bukti_terpenuhi,
                "perkenalan_brand": perkenalan_brand,
                "hook_aktif": hook_aktif,
                "pen_hook_statis": pen_hook_statis,
                "pen_hook_lambat": pen_hook_lambat,
                "embed": emb_w,
            })

    return hasil


def _nilai_konteks_kandidat(
    i: int,
    w: dict[str, Any],
    level: int,
    peran: str,
    hasil: list[dict[str, Any] | None],
    hitung_bin: dict[tuple[int, int], int],
    cfg: Konfigurasi,
) -> tuple[float, dict[str, float]]:
    bobot = cfg.bobot_peran.get(peran) or cfg.bobot_peran.get("Bukti") or {}
    w_ulang = float(bobot.get("penalti_ulang", 0.45))

    sim_semua = 0.0
    sim_tetangga = 0.0
    tetangga_closeup_mirip = False

    for j, h in enumerate(hasil):
        if h is None or j == i:
            continue
        sim = float(np.dot(w["embed"], h["embed"]))
        if sim > sim_semua:
            sim_semua = sim
        if abs(j - i) == 1:
            if sim > sim_tetangga:
                sim_tetangga = sim
            if (
                w["jenis_bidikan"] == "close-up"
                and h["jenis_bidikan"] == "close-up"
                and sim >= 0.88
            ):
                tetangga_closeup_mirip = True

    pen_embed_semua = max(0.0, (sim_semua - cfg.ambang_penalti_embedding) / max(1e-6, 1.0 - cfg.ambang_penalti_embedding))
    pen_embed_tetangga = max(0.0, (sim_tetangga - 0.82) / 0.18)
    pen_embed = w_ulang * (0.55 * pen_embed_semua + 0.45 * pen_embed_tetangga)

    pen_closeup = cfg.penalti_closeup_berturut if tetangga_closeup_mirip else 0.0

    # Variasi bidikan: hindari > 2 bidikan sejenis berturut-turut
    S = len(hasil)
    jb = w["jenis_bidikan"]
    tripel_sama = False
    for start_t in (i - 2, i - 1, i):
        if 0 <= start_t and start_t + 2 < S:
            trio = []
            for pos in (start_t, start_t + 1, start_t + 2):
                if pos == i:
                    trio.append(jb)
                elif hasil[pos] is not None:
                    trio.append(hasil[pos]["jenis_bidikan"])
                else:
                    trio.append(None)
            if trio[0] == trio[1] == trio[2] == jb:
                tripel_sama = True
                break
    pen_bidikan = cfg.penalti_bidikan_berturut if tripel_sama else 0.0

    pen_sebaran = 0.10 * hitung_bin.get((w["video"], w["bin"]), 0)
    pen_level = 0.0 if level == 1 else (0.18 if level == 2 else 0.55)
    pen_ulang_total = pen_embed + pen_closeup + pen_sebaran + pen_level

    total = w["dasar"] - pen_ulang_total - pen_bidikan
    return total, {
        "total": round(float(total), 4),
        "dasar": round(float(w["dasar"]), 4),
        "daya_tarik": round(float(w["daya_tarik"]), 4),
        "narasi": round(float(w["narasi"]), 4),
        "kejelasan": round(float(w["kejelasan"]), 4),
        "gerakan": round(float(w["gerakan"]), 4),
        "informasi": round(float(w["informasi"]), 4),
        "bukti": round(float(w["bukti"]), 4),
        "produk": round(float(w["produk"]), 4),
        "kemiripan_maks": round(float(sim_semua), 4),
        "penalti_pengulangan": round(float(pen_ulang_total), 4),
        "penalti_bidikan": round(float(pen_bidikan), 4),
        "penalti_closeup": round(float(pen_closeup), 4),
        "penalti_sebaran": round(float(pen_sebaran), 4),
        "penalti_level": round(float(pen_level), 4),
        "penalti_hook_statis": round(float(w.get("pen_hook_statis", 0.0)), 4),
        "penalti_hook_lambat": round(float(w["pen_hook_lambat"]), 4),
    }


def _kandidat_lolos_level(
    w: dict[str, Any],
    level: int,
    unit_terpakai: set[int],
    terpilih_video: list[tuple[int, float, float]],
    batas_produk: float,
) -> bool:
    if level == 1:
        return (
            not w["cacat_teknis"]
            and not w["unit_duplikat"]
            and w["buruk"] <= 0.35
            and w["produk"] >= batas_produk
            and w["unit"] not in unit_terpakai
            and not _tumpang_tindih(w, terpilih_video)
        )
    if level == 2:
        # Boleh memakai unit duplikat atau unit yang berbeda titik waktunya selama bersih & tidak overlap
        return (
            not w["cacat_teknis"]
            and w["buruk"] <= 0.35
            and not _tumpang_tindih(w, terpilih_video)
        )
    if level == 3:
        # Boleh memakai ulang tanpa cacat teknis jika potongan bersih habis
        return not w["cacat_teknis"] and w["buruk"] <= 0.45
    return True


def _format_alasan_tahap4(
    i: int,
    S: int,
    peran: str,
    label_diminta: list[str],
    w: dict[str, Any],
    skor: dict[str, float],
    level: int,
    peringatan_bukti: bool,
) -> str:
    bagian = []
    if i == 0:
        status_hook = "Hook atraktif (ada gerakan/aktivitas)" if w.get("hook_aktif") else "Hook fallback (footage minim gerak)"
        bagian.append(
            f"{status_hook} [{w['jenis_bidikan']}]: tarik={w['daya_tarik']:.2f}, "
            f"gerak={w['gerakan']:.2f}, jelas={w['kejelasan']:.2f}, produk={w['produk']:.2f}"
        )
        if w["pen_hook_lambat"] > 0:
            bagian.append("penalti close-up lambat")
    elif i == S - 1:
        bagian.append(
            f"Penutup ({w['jenis_bidikan']}): visual produk jelas={w['kejelasan']:.2f}, "
            f"produk={w['produk']:.2f}"
        )
    else:
        bagian.append(f"Peran {peran} ({w['jenis_bidikan']})")
        if w.get("perkenalan_brand"):
            if w["bukti_terpenuhi"] and not peringatan_bukti:
                bagian.append(f"tampilkan merek/kemasan/nametag (brand={w['skor_brand']:.2f})")
            else:
                bagian.append(f"merek/kemasan kurang menonjol (brand={w['skor_brand']:.2f}, pakai terbaik)")
        elif label_diminta:
            if w["bukti_terpenuhi"] and not peringatan_bukti:
                bagian.append(f"bukti cocok untuk [{', '.join(label_diminta)}]")
            else:
                bagian.append(f"bukti [{', '.join(label_diminta)}] belum memadai (pakai terbaik)")
        bagian.append(
            f"bukti={w['bukti']:.2f}, info={w['informasi']:.2f}, narasi={w['narasi']:.2f}"
        )

    if skor["kemiripan_maks"] > 0:
        bagian.append(f"sim_maks={skor['kemiripan_maks']:.2f}")
    if level >= 2:
        bagian.append(f"fallback L{level}")
    return "; ".join(bagian)


def pilih_semua_baru(
    slot: list[dict[str, Any]],
    units: list[dict[str, float | int]],
    F: dict[str, Any],
    pemahaman: dict[str, Any],
    embed_per_video: list[np.ndarray],
    video_sah: list[str],
    cfg: Konfigurasi,
) -> tuple[list[dict[str, Any]], int, list[str]]:
    """
    Mesin pemilihan adegan Tahap 4:
    - Skor 7 kriteria dengan bobot per peran
    - Hook 1-3 detik terkuat (wajib ada gerakan/aktivitas & daya tarik tinggi; hindari statis/close-up lambat)
    - Solusi / perkenalan produk memilih visual merek/kemasan/nametag
    - Penutup produk terbaik & jelas
    - Cakupan bukti dengan peringatan jujur bila tidak ada
    - Anti pengulangan embedding + anti close-up berturut pada bagian sama
    - Variasi bidikan + 3 kandidat alternatif per slot
    """
    S = len(slot)
    hasil: list[dict[str, Any] | None] = [None] * S
    unit_terpakai: set[int] = set()
    terpilih_video: list[tuple[int, float, float]] = []
    hitung_bin: dict[tuple[int, int], int] = {}
    pakai_ulang = 0
    peringatan: list[str] = []

    kandidat_per_slot = {
        i: _bangun_kandidat_tahap4(
            i, slot[i], units, F, pemahaman, embed_per_video, cfg
        )
        for i in range(S)
    }
    for i in range(S):
        if not kandidat_per_slot[i]:
            raise MediaError(
                f"Tidak ada kandidat adegan yang cukup panjang untuk slot {i + 1}."
            )

    def pilih_untuk_slot(i: int, flag_bukti_kurang: bool = False) -> None:
        nonlocal pakai_ulang
        peran = slot[i].get("peran_alur") or ("Hook" if i == 0 else "Bukti")
        label_diminta = list(slot[i].get("label_bukti") or [])
        kands = kandidat_per_slot[i]
        perkenalan_brand = _slot_perkenalan_brand(slot[i])

        butuh_gerak_hook = (i == 0)
        flag_hook_statis = False
        if butuh_gerak_hook:
            punya_gerak = [
                w for w in kands
                if w.get("hook_aktif") and not w["cacat_teknis"] and w["buruk"] <= 0.35
            ]
            if not punya_gerak:
                flag_hook_statis = True
                peringatan.append(
                    "Slot #1 (Hook): seluruh footage minim gerakan/aktivitas; memakai visual dengan daya tarik tertinggi yang tersedia."
                )

        # Untuk slot dengan kebutuhan bukti atau perkenalan merek, prioritaskan bukti_terpenuhi=True
        butuh_cek_bukti = perkenalan_brand or (
            bool(label_diminta) and (peran == "Bukti" or len(label_diminta) > 0)
        )
        if butuh_cek_bukti:
            punya_bukti = [
                w for w in kands
                if w["bukti_terpenuhi"] and not w["cacat_teknis"] and w["buruk"] <= 0.35
            ]
            if not punya_bukti:
                flag_bukti_kurang = True
                if perkenalan_brand:
                    peringatan.append(
                        f"Slot #{i + 1} ({peran}) memperkenalkan produk, tetapi tidak ditemukan visual "
                        "kemasan/merek/nametag yang jelas; memakai tampilan produk terbaik yang tersedia."
                    )
                else:
                    peringatan.append(
                        f"Slot #{i + 1} ({peran}) menyebut bukti [{', '.join(label_diminta)}], "
                        "tetapi footage tidak memiliki kategori bukti yang memadai; memakai visual terbaik yang ada."
                    )

        terbaik = None
        if butuh_gerak_hook and not flag_hook_statis:
            mode_prefs = [True, False]
        elif butuh_cek_bukti and not flag_bukti_kurang:
            mode_prefs = [True, False]
        else:
            mode_prefs = [False]

        for prefer in mode_prefs:
            for level in (1, 2, 3, 4):
                for w in kands:
                    if prefer:
                        if butuh_gerak_hook and not w.get("hook_aktif"):
                            continue
                        if not butuh_gerak_hook and not w["bukti_terpenuhi"]:
                            continue
                    if not _kandidat_lolos_level(
                        w, level, unit_terpakai, terpilih_video, F["batas_produk"]
                    ):
                        continue
                    nilai, skor_detail = _nilai_konteks_kandidat(
                        i, w, level, peran, hasil, hitung_bin, cfg
                    )
                    if terbaik is None or nilai > terbaik[0]:
                        terbaik = (nilai, w, level, skor_detail)
                if terbaik is not None:
                    break
            if terbaik is not None:
                break

        if terbaik is None:
            raise MediaError(f"Gagal memilih potongan untuk slot {i + 1}.")

        _, w, level, skor_detail = terbaik
        is_reused = (w["unit"] in unit_terpakai) or _tumpang_tindih(w, terpilih_video)
        if level >= 2 and is_reused:
            pakai_ulang += 1

        unit_terpakai.add(w["unit"])
        terpilih_video.append((w["video"], w["mulai"], w["mulai"] + w["panjang"]))
        kunci = (w["video"], w["bin"])
        hitung_bin[kunci] = hitung_bin.get(kunci, 0) + 1

        entri = dict(w)
        entri["level"] = level
        entri["pakai_ulang_slot"] = is_reused
        entri["skor_detail"] = skor_detail
        entri["alasan"] = _format_alasan_tahap4(
            i, S, peran, label_diminta, w, skor_detail, level, flag_bukti_kurang
        )
        hasil[i] = entri

    # Urutan pemilihan editor: Hook (0) -> Solusi/perkenalan merek -> Penutup (S-1) -> Bukti -> sisa berurutan
    urutan: list[int] = [0]
    for i in range(1, S - 1):
        if _slot_perkenalan_brand(slot[i]):
            urutan.append(i)
    if S >= 2 and (S - 1) not in urutan:
        urutan.append(S - 1)
    bukti_idx = [
        i for i in range(1, S - 1)
        if i not in urutan and (slot[i].get("peran_alur") == "Bukti" or slot[i].get("label_bukti"))
    ]
    bukti_idx.sort(key=lambda idx: (-len(slot[idx].get("label_bukti") or []), idx))
    urutan.extend(bukti_idx)
    for i in range(1, S - 1):
        if i not in urutan:
            urutan.append(i)

    for i in urutan:
        pilih_untuk_slot(i)

    # Susun 3 kandidat alternatif terbaik yang berbeda per slot
    for i in range(S):
        utama = hasil[i]
        assert utama is not None
        peran = slot[i].get("peran_alur") or ("Hook" if i == 0 else "Bukti")
        scored_alt: list[tuple[float, dict[str, Any], dict[str, float]]] = []
        for w in kandidat_per_slot[i]:
            if w["cacat_teknis"]:
                continue
            if w["video"] == utama["video"] and abs(w["mulai"] - utama["mulai"]) < 1.2:
                continue
            nilai, skor_d = _nilai_konteks_kandidat(
                i, w, 1 if w["unit"] != utama["unit"] else 2, peran, hasil, hitung_bin, cfg
            )
            scored_alt.append((nilai, w, skor_d))

        scored_alt.sort(key=lambda x: x[0], reverse=True)
        alternatif: list[dict[str, Any]] = []
        seen_bucket: list[tuple[int, float]] = [(utama["video"], utama["mulai"])]
        for _, w, skor_d in scored_alt:
            if any(w["video"] == sv and abs(w["mulai"] - sm) < 1.5 for sv, sm in seen_bucket):
                continue
            seen_bucket.append((w["video"], w["mulai"]))
            alternatif.append({
                "video_id": int(w["video"]),
                "video_file": os.path.basename(video_sah[w["video"]]),
                "video_path": video_sah[w["video"]],
                "sumber_mulai": round(float(w["mulai"]), 6),
                "sumber_durasi": round(float(w["panjang"]), 6),
                "faktor_slowmo": round(float(w["faktor"]), 6),
                "frame_tengah": int(w["frame_tengah"]),
                "jenis_bidikan": w["jenis_bidikan"],
                "isi_utama": w["isi_utama"],
                "kategori_bukti": list(w["kategori_bukti"]),
                "skor": skor_d,
                "alasan": (
                    f"Alternatif ({w['jenis_bidikan']}, {w['isi_utama']}): "
                    f"skor={skor_d['total']:.3f}, produk={w['produk']:.2f}"
                ),
            })
            if len(alternatif) >= cfg.jumlah_kandidat_alternatif:
                break
        utama["kandidat_alternatif"] = alternatif

    hasil_bersih = [
        {k: v for k, v in p.items() if k != "embed"}
        for p in hasil
        if p is not None
    ]
    return hasil_bersih, pakai_ulang, peringatan
