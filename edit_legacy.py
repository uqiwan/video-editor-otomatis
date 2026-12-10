import os
import sys
import glob
import math
import shutil
import statistics
import subprocess
from itertools import accumulate

# =====================================================
# CARA PAKAI
#   python edit.py projek1
# Semua file audio dan video di dalam folder projek1 dipakai otomatis
# (nama file bebas). Hasilnya disimpan di folder projek1 juga.
#
# OPSIONAL: buat file teks bernama produk.txt di folder proyek, isi dengan
# nama produk dalam BAHASA INGGRIS, misalnya:  face serum bottle
# Ini membantu AI mengenali produk dengan lebih tepat.
# =====================================================

# =====================================================
# PENGATURAN (ubah angka di sini kalau perlu)
# =====================================================
LEBAR = 1080                # 9:16 = 1080 x 1920
TINGGI = 1920
FPS = 30

# --- ritme potongan ---
DURASI_NORMAL = 3.0         # target potongan bagian biasa (detik)
DURASI_MAKS = 5.0           # potongan tidak boleh lebih lama dari ini
DURASI_PADAT = 2.5          # target potongan bagian padat informasi (2-3 detik)
AMBANG_PADAT = 3.0          # kata per detik; di atas ini dianggap padat
DURASI_MIN = 1.5            # kalimat lebih pendek dari ini digabung ke kalimat berikutnya

# --- narasi ---
BAHASA = "id"               # bahasa narasi: "id" Indonesia, "en" Inggris
TERJEMAHKAN = True          # True = narasi diterjemahkan ke Inggris agar cocok dengan CLIP
MODEL_WHISPER = "small"     # "small" cepat, "medium" lebih akurat

# --- efek suara ---
VOLUME_SFX_AWAL = 0.9       # volume efek suara pembuka (stop scroll)
VOLUME_SFX_TRANSISI = 0.5   # volume efek suara tiap pergantian visual
SFX_MAJU = 0.08             # efek suara dimulai sedikit sebelum potongan (detik)

# --- zoom ---
ZOOM_MAKS = 0.15            # zoom in / zoom out 15% di tiap potongan
ZOOM_HOOK = 0.22            # zoom hook (potongan pertama) dibuat lebih kuat

# --- pemilihan adegan ---
STEP_SAMPEL = 0.5           # AI memeriksa gambar tiap 0,5 detik
MARGIN_TRANSISI = 0.5       # detik di awal dan akhir adegan yang TIDAK diambil (area transisi)
BATAS_ADEGAN_PANJANG = 8.0  # adegan lebih panjang dari ini dibagi jadi beberapa adegan terpisah
SLOWMO_MAKS = 1.5           # adegan pendek boleh diperlambat sampai 1,5x agar cukup durasi
BOBOT_PRODUK = 0.45         # seberapa penting produk terlihat jelas
BOBOT_KUALITAS = 0.25       # seberapa penting gambar tajam dan bergerak (bagian puncak)
BOBOT_NARASI = 0.30         # seberapa penting visual sesuai isi narasi
PENALTI_RATA = 0.15         # dorongan agar adegan tersebar rata dari awal sampai akhir video
AMBANG_PRODUK_REL = 0.6     # potongan dengan skor produk di bawah 60% rata-rata dibuang

EKSTENSI_AUDIO = (".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac")
EKSTENSI_VIDEO = (".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v")

# Prompt AI (bahasa Inggris, karena CLIP paling paham bahasa Inggris)
PROMPT_PRODUK = [
    "a close-up photo of a product",
    "a hand holding a product up to the camera",
    "a product being used or demonstrated",
    "a product package on a table, the product is the main subject",
    "a clear detailed shot of the product showing its features",
]
PROMPT_BUKAN_PRODUK = [
    "a person's face talking to the camera with no product",
    "a blurry frame",
    "a black screen or a white screen",
    "an empty room or landscape with no product",
    "text on a plain background",
    "a blurry transition between two scenes",
]
PROMPT_KEJUT = [
    "an amazing dramatic shocking moment",
    "a dramatic before and after transformation result",
    "an extreme close-up with vivid colors and impressive detail",
    "an eye-catching product demonstration with splash, sparks or fast motion",
    "a satisfying wow moment that makes people stop scrolling",
]
PROMPT_BIASA = [
    "a boring plain static scene",
    "a dull empty background",
    "a dark blurry frame",
    "a person standing still talking",
]

# Efek suara: skrip mencari file sfx_awal.wav/.mp3 dan sfx_transisi.wav/.mp3
# 1) di folder proyek (khusus proyek itu), lalu
# 2) di folder utama tempat edit.py berada (dipakai semua proyek).
# Kalau tidak ada, skrip membuat efek suara sederhana secara otomatis
# dan menyimpannya di folder utama.

FOLDER_UTAMA = os.path.dirname(os.path.abspath(__file__))


def run(cmd):
    hasil = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if hasil.returncode != 0:
        print("ERROR dari ffmpeg:")
        print(hasil.stderr.decode(errors="ignore")[-1500:])
        raise SystemExit(1)


def durasi_file(path):
    out = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", path])
    return float(out.decode().strip())


def snap(t):
    """Bulatkan waktu ke kelipatan 1 frame supaya video dan audio tidak bergeser."""
    return round(t * FPS) / FPS


# -----------------------------------------------------
# Folder proyek dan file-nya
# -----------------------------------------------------
def pilih_folder():
    if len(sys.argv) > 1:
        nama = " ".join(sys.argv[1:]).strip()
    else:
        daftar = sorted(
            d for d in os.listdir(FOLDER_UTAMA)
            if os.path.isdir(os.path.join(FOLDER_UTAMA, d))
            and not d.startswith((".", "_")) and d not in ("env", "__pycache__"))
        if not daftar:
            print("Belum ada folder proyek. Buat folder dulu (misalnya projek1) "
                  "dan isi dengan audio dan video.")
            raise SystemExit(1)
        print("Folder proyek yang tersedia:")
        for i, d in enumerate(daftar, 1):
            print(f"  {i}. {d}")
        jawab = input("Ketik nomor atau nama folder: ").strip()
        if jawab.isdigit() and 1 <= int(jawab) <= len(daftar):
            nama = daftar[int(jawab) - 1]
        else:
            nama = jawab

    nama = os.path.expanduser(nama)
    for k in (nama, os.path.join(FOLDER_UTAMA, nama)):
        if os.path.isdir(k):
            return os.path.abspath(k)
    print(f"Folder '{nama}' tidak ditemukan.")
    raise SystemExit(1)


def cari_file(folder):
    audio, video = [], []
    for nama in sorted(os.listdir(folder), key=str.lower):
        if nama.startswith(".") or nama.lower().startswith(("hasil", "sfx_")):
            continue
        p = os.path.join(folder, nama)
        if not os.path.isfile(p):
            continue
        ext = os.path.splitext(nama)[1].lower()
        if ext in EKSTENSI_AUDIO:
            audio.append(p)
        elif ext in EKSTENSI_VIDEO:
            video.append(p)
    return audio, video


def pilih_audio(audio):
    if not audio:
        print("Tidak ada file audio (mp3/wav/m4a) di folder ini.")
        raise SystemExit(1)
    if len(audio) == 1:
        return audio[0]
    print("Ada lebih dari satu file audio. Pilih yang jadi narasi:")
    for i, a in enumerate(audio, 1):
        print(f"  {i}. {os.path.basename(a)}")
    while True:
        jawab = input("Ketik nomornya: ").strip()
        if jawab.isdigit() and 1 <= int(jawab) <= len(audio):
            return audio[int(jawab) - 1]


def baca_nama_produk(folder):
    p = os.path.join(folder, "produk.txt")
    if os.path.exists(p):
        with open(p, encoding="utf-8") as f:
            baris = f.readline().strip()
        if baris:
            return baris
    return None


def bersihkan(*folder):
    for f in folder:
        shutil.rmtree(f, ignore_errors=True)


# -----------------------------------------------------
# Efek suara
# -----------------------------------------------------
def cari_sfx(nama, folder_proyek):
    for lokasi in (folder_proyek, FOLDER_UTAMA):
        for ext in (".wav", ".mp3", ".m4a"):
            p = os.path.join(lokasi, nama + ext)
            if os.path.exists(p):
                return p
    return None


def buat_sfx(folder_proyek):
    sfx_awal = cari_sfx("sfx_awal", folder_proyek)
    sfx_trans = cari_sfx("sfx_transisi", folder_proyek)

    if sfx_awal is None:
        sfx_awal = os.path.join(FOLDER_UTAMA, "sfx_awal.wav")
        print("   membuat efek suara pembuka otomatis (sfx_awal.wav)")
        run(["ffmpeg", "-y",
             "-f", "lavfi", "-i", "sine=frequency=60:duration=0.7",
             "-f", "lavfi", "-i", "anoisesrc=color=white:duration=0.5:amplitude=0.8",
             "-filter_complex",
             "[0:a]afade=t=out:st=0.05:d=0.65,volume=2.2[thump];"
             "[1:a]highpass=f=1500,afade=t=in:d=0.12,afade=t=out:st=0.12:d=0.38,volume=0.6[hiss];"
             "[thump][hiss]amix=inputs=2:duration=longest:normalize=0,"
             "aformat=sample_rates=44100:channel_layouts=stereo,alimiter=limit=0.9[o]",
             "-map", "[o]", sfx_awal])

    if sfx_trans is None:
        sfx_trans = os.path.join(FOLDER_UTAMA, "sfx_transisi.wav")
        print("   membuat efek suara transisi otomatis (sfx_transisi.wav)")
        run(["ffmpeg", "-y",
             "-f", "lavfi", "-i", "anoisesrc=color=pink:duration=0.35:amplitude=0.9",
             "-af",
             "highpass=f=500,lowpass=f=7000,"
             "afade=t=in:d=0.15,afade=t=out:st=0.15:d=0.20,"
             "aformat=sample_rates=44100:channel_layouts=stereo",
             sfx_trans])

    return sfx_awal, sfx_trans


# -----------------------------------------------------
# Membagi narasi menjadi slot potongan visual
# -----------------------------------------------------
def gabung_segmen_pendek(segmen):
    """Kalimat yang terlalu pendek digabung ke kalimat berikutnya."""
    hasil = []
    i = 0
    while i < len(segmen):
        s = dict(segmen[i])
        while (s["akhir"] - s["mulai"]) < DURASI_MIN and i + 1 < len(segmen):
            i += 1
            s["teks"] = s["teks"] + " " + segmen[i]["teks"]
            s["akhir"] = segmen[i]["akhir"]
        hasil.append(s)
        i += 1
    if len(hasil) > 1 and (hasil[-1]["akhir"] - hasil[-1]["mulai"]) < DURASI_MIN:
        akhir = hasil.pop()
        hasil[-1]["teks"] += " " + akhir["teks"]
        hasil[-1]["akhir"] = akhir["akhir"]
    return hasil


def bagi_slot(segmen):
    """Mengubah daftar kalimat menjadi slot potongan (mulai, akhir, teks, padat)."""
    slot = []
    for s in gabung_segmen_pendek(segmen):
        d = s["akhir"] - s["mulai"]
        kata = s["teks"].split()
        kecepatan = len(kata) / d if d > 0 else 0
        padat = kecepatan >= AMBANG_PADAT
        target = DURASI_PADAT if padat else DURASI_NORMAL
        n = max(math.ceil(d / DURASI_MAKS), round(d / target), 1)

        for k in range(n):
            a = snap(s["mulai"] + d * k / n)
            b = snap(s["mulai"] + d * (k + 1) / n)
            if k == n - 1:
                b = snap(s["akhir"])
            i1 = int(len(kata) * k / n)
            i2 = int(len(kata) * (k + 1) / n)
            teks = " ".join(kata[i1:i2]) or s["teks"]
            slot.append({"mulai": a, "akhir": b, "teks": teks, "padat": padat})
    return slot


# -----------------------------------------------------
# Deteksi adegan dan pembuatan "unit adegan"
# -----------------------------------------------------
def deteksi_semua_adegan(daftar_video):
    from scenedetect import detect, ContentDetector
    adegan_video = []
    for v in daftar_video:
        try:
            adegan = detect(v, ContentDetector(threshold=27))
            potong = [(a.get_seconds(), b.get_seconds()) for a, b in adegan]
        except Exception as e:
            print(f"   peringatan: gagal mendeteksi adegan di {os.path.basename(v)} ({e})")
            potong = []
        if not potong:
            potong = [(0.0, durasi_file(v))]
        print(f"   {os.path.basename(v)}: {len(potong)} adegan")
        adegan_video.append(potong)
    return adegan_video


def buat_unit(adegan_video, durasi_video):
    """
    Mengubah daftar adegan menjadi unit yang aman dipakai:
    - bagian transisi (awal dan akhir adegan) dibuang,
    - adegan yang terlalu panjang dibagi beberapa unit,
    - adegan yang terlalu pendek (setelah dibuang transisinya) diabaikan.
    Juga mengembalikan posisi pergantian adegan (cut) tiap video.
    """
    unit = []
    cuts = []
    for vi, daftar in enumerate(adegan_video):
        dur = durasi_video[vi]
        cuts_v = []
        for a, b in daftar:
            if a > 0.05:
                cuts_v.append(int(round(a / STEP_SAMPEL)))
            a_aman = a + (MARGIN_TRANSISI if a > 0.05 else 0.0)
            b_aman = b - (MARGIN_TRANSISI if b < dur - 0.05 else 0.0)
            panjang = b_aman - a_aman
            if panjang < 1.0:
                continue
            n = max(1, math.ceil(panjang / BATAS_ADEGAN_PANJANG))
            lebar = panjang / n
            for k in range(n):
                unit.append({"video": vi, "a": a_aman + k * lebar,
                             "b": a_aman + (k + 1) * lebar})
        cuts.append(cuts_v)
    return unit, cuts


# -----------------------------------------------------
# Ekstraksi dan analisis gambar contoh (tiap 0,5 detik)
# -----------------------------------------------------
def ekstrak_frame(video, folder_frame, nomor):
    pola = os.path.join(folder_frame, f"v{nomor}_%05d.jpg")
    run(["ffmpeg", "-y", "-i", video,
         "-vf", f"fps={1 / STEP_SAMPEL:g},scale=-2:384",
         "-q:v", "3", "-start_number", "0", pola])
    return sorted(glob.glob(os.path.join(glob.escape(folder_frame), f"v{nomor}_*.jpg")))


def analisis_frame(paths):
    import cv2
    tajam, terang, kontras, sat, kecil = [], [], [], [], []
    for p in paths:
        img = cv2.imread(p)
        if img is None:
            tajam.append(0.0); terang.append(0.0); kontras.append(0.0); sat.append(0.0)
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
    return {"tajam": tajam, "terang": terang, "kontras": kontras,
            "sat": sat, "gerak": gerak}


# -----------------------------------------------------
# Penilaian AI (CLIP): produk, daya kejut, kecocokan narasi
# -----------------------------------------------------
def hitung_clip(semua_path, teks_slot, nama_produk):
    """
    Mengembalikan (peluang_produk, peluang_kejut, logit_narasi) untuk setiap gambar.
    logit_narasi[i][k] = kecocokan kalimat ke-i dengan gambar ke-k.
    """
    import torch
    from transformers import CLIPModel, CLIPProcessor
    from PIL import Image

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    model = CLIPModel.from_pretrained("openai/clip-vit-base-patch32").to(device)
    proc = CLIPProcessor.from_pretrained("openai/clip-vit-base-patch32")

    produk_pos = list(PROMPT_PRODUK)
    if nama_produk:
        produk_pos += [f"a photo of {nama_produk}",
                       f"a close-up of {nama_produk}",
                       f"a hand holding {nama_produk}"]
    teks = produk_pos + PROMPT_BUKAN_PRODUK + PROMPT_KEJUT + PROMPT_BIASA + list(teks_slot)

    n1 = len(produk_pos)
    n2 = n1 + len(PROMPT_BUKAN_PRODUK)
    n3 = n2 + len(PROMPT_KEJUT)
    n4 = n3 + len(PROMPT_BIASA)

    potongan = []
    UKURAN_BATCH = 48
    for i in range(0, len(semua_path), UKURAN_BATCH):
        gambar = [Image.open(p).convert("RGB") for p in semua_path[i:i + UKURAN_BATCH]]
        masuk = proc(text=teks, images=gambar, return_tensors="pt",
                     padding=True, truncation=True).to(device)
        with torch.no_grad():
            out = model(**masuk)
        potongan.append(out.logits_per_image.cpu())
    logit = torch.cat(potongan, dim=0)                      # (gambar, teks)

    produk = torch.softmax(logit[:, :n2], dim=1)[:, :n1].sum(dim=1)
    kejut = torch.softmax(logit[:, n2:n4], dim=1)[:, :len(PROMPT_KEJUT)].sum(dim=1)
    narasi = logit[:, n4:].T                                # (slot, gambar)
    return produk.tolist(), kejut.tolist(), narasi.tolist()


# -----------------------------------------------------
# Menyusun fitur akhir per gambar contoh
# -----------------------------------------------------
def _persen(nilai, p):
    s = sorted(nilai)
    return s[min(len(s) - 1, int(p * len(s)))] if s else 0.0


def _klip01(x):
    return 0.0 if x < 0 else (1.0 if x > 1 else x)


def susun_fitur(info_video, produk_prob, kejut_prob, narasi_logit, cuts):
    """
    info_video[v] berisi hasil analisis_frame + 'durasi'.
    Semua daftar produk_prob/kejut_prob/narasi_logit berurutan per video.
    """
    off, nfr = [], []
    total = 0
    for iv in info_video:
        off.append(total)
        nfr.append(len(iv["tajam"]))
        total += len(iv["tajam"])

    # gerak: nilai di titik pergantian adegan tidak valid, diganti tetangganya
    for v, iv in enumerate(info_video):
        n = nfr[v]
        tidak_valid = set()
        for kc in cuts[v]:
            tidak_valid.update([kc, kc + 1])
        g = iv["gerak"]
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

    semua_gerak = [x for iv in info_video for x in iv["gerak"]]
    p90_gerak = max(_persen(semua_gerak, 0.9), 1e-6)

    produk, kual, buruk, kejut = [], [], [], []
    for v, iv in enumerate(info_video):
        med_tajam = statistics.median(iv["tajam"]) if iv["tajam"] else 1.0
        med_tajam = max(med_tajam, 1e-6)
        for k in range(nfr[v]):
            g = off[v] + k
            tajam_n = _klip01((iv["tajam"][k] / med_tajam) / 1.5)
            gerak_n = _klip01(iv["gerak"][k] / p90_gerak)
            warna_n = _klip01(iv["sat"][k] / 0.6)
            kontras_n = _klip01(iv["kontras"][k] / 70.0)
            impak = 0.5 * warna_n + 0.5 * kontras_n

            p = produk_prob[g]
            produk.append(p)
            kual.append(0.6 * tajam_n + 0.4 * gerak_n)
            kejut.append(0.45 * kejut_prob[g] + 0.25 * gerak_n + 0.15 * impak + 0.15 * p)

            jelek = (iv["terang"][k] < 12 or iv["terang"][k] > 245
                     or iv["kontras"][k] < 4
                     or iv["tajam"][k] < 0.15 * med_tajam)
            buruk.append(1.0 if jelek else 0.0)

    # narasi: z-score per kalimat lalu diubah ke 0..1
    narasi = []
    for baris in narasi_logit:
        rata = sum(baris) / len(baris)
        sd = (sum((x - rata) ** 2 for x in baris) / len(baris)) ** 0.5 or 1.0
        narasi.append([1.0 / (1.0 + math.exp(-(x - rata) / sd)) for x in baris])

    def prefix(lst):
        return [0.0] + list(accumulate(lst))

    batas_produk = AMBANG_PRODUK_REL * (statistics.median(produk) if produk else 0.0)
    return {
        "off": off, "nfr": nfr,
        "durasi": [iv["durasi"] for iv in info_video],
        "P_produk": prefix(produk), "P_kual": prefix(kual),
        "P_buruk": prefix(buruk), "P_kejut": prefix(kejut),
        "P_narasi": [prefix(b) for b in narasi],
        "batas_produk": batas_produk,
    }


# -----------------------------------------------------
# Memilih potongan: hook, adegan unik, sebaran rata
# -----------------------------------------------------
def _rata(P, off, k0, k1):
    return (P[off + k1 + 1] - P[off + k0]) / (k1 - k0 + 1)


def _bin(F, v, tengah):
    jumlah_bin = max(3, int(round(F["durasi"][v] / 6.0)))
    return min(jumlah_bin - 1, int(tengah / max(F["durasi"][v], 1e-6) * jumlah_bin))


def jendela_slot(i, butuh, units, F, mode_hook=False):
    """Semua kemungkinan potongan untuk slot i (di dalam bagian aman tiap unit)."""
    hasil = []
    for ui, u in enumerate(units):
        v, a, b = u["video"], u["a"], u["b"]
        panjang = min(butuh, b - a)
        if panjang * SLOWMO_MAKS < butuh - 1e-6:
            continue
        faktor = butuh / panjang
        mulai_list = []
        s = a
        while s + panjang <= b + 1e-6:
            mulai_list.append(s)
            s += STEP_SAMPEL
        if not mulai_list or mulai_list[-1] < b - panjang - 0.01:
            mulai_list.append(b - panjang)

        n = F["nfr"][v]
        for s in mulai_list:
            k0 = min(max(int(round(s / STEP_SAMPEL)), 0), n - 1)
            k1 = min(max(int(round((s + panjang) / STEP_SAMPEL)) - 1, k0), n - 1)
            o = F["off"][v]
            produk_m = _rata(F["P_produk"], o, k0, k1)
            buruk_m = _rata(F["P_buruk"], o, k0, k1)
            if mode_hook:
                dasar = _rata(F["P_kejut"], o, k0, k1) * (0.5 + 0.5 * produk_m)
            else:
                kual_m = _rata(F["P_kual"], o, k0, k1)
                nar_m = _rata(F["P_narasi"][i], o, k0, k1)
                dasar = (BOBOT_PRODUK * produk_m + BOBOT_KUALITAS * kual_m
                         + BOBOT_NARASI * nar_m)
            hasil.append({
                "unit": ui, "video": v, "mulai": s, "panjang": panjang,
                "faktor": faktor, "dasar": dasar, "produk": produk_m,
                "buruk": buruk_m, "bin": _bin(F, v, s + panjang / 2),
            })
    return hasil


def _tumpang_tindih(w, terpilih):
    for (v, s, e) in terpilih:
        if v == w["video"] and w["mulai"] < e + 0.3 and w["mulai"] + w["panjang"] > s - 0.3:
            return True
    return False


def pilih_semua(slot, units, F):
    """
    Memilih potongan untuk semua slot.
    - Slot pertama = HOOK: potongan dengan daya kejut paling tinggi.
    - Tiap potongan memakai adegan yang berbeda. Hanya kalau adegan tidak cukup,
      adegan yang sama dipakai lagi di bagian lain (dengan peringatan).
    - Potongan tidak mengambil bagian transisi dan harus fokus produk.
    - Penalti sebaran supaya terambil rata dari awal sampai akhir video.
    """
    S = len(slot)
    hasil = [None] * S
    unit_terpakai = set()
    terpilih_video = []
    hitung_bin = {}
    pakai_ulang = 0

    def catat(i, w, level):
        unit_terpakai.add(w["unit"])
        terpilih_video.append((w["video"], w["mulai"], w["mulai"] + w["panjang"]))
        kunci = (w["video"], w["bin"])
        hitung_bin[kunci] = hitung_bin.get(kunci, 0) + 1
        hasil[i] = dict(w, level=level)

    butuh = [s["akhir"] - s["mulai"] for s in slot]

    # --- HOOK ---
    jend_hook = jendela_slot(0, butuh[0], units, F, mode_hook=True)
    layak = [w for w in jend_hook if w["buruk"] <= 0.25 and w["produk"] >= F["batas_produk"]]
    if not layak:
        layak = [w for w in jend_hook if w["buruk"] <= 0.25] or jend_hook
    if layak:
        catat(0, max(layak, key=lambda w: w["dasar"]), 1)

    # --- slot lain, dipilih dari skor terbaik secara global ---
    jend = {i: jendela_slot(i, butuh[i], units, F) for i in range(1, S)}
    sisa = [i for i in range(1, S)]
    if hasil[0] is None:
        sisa = [0] + sisa
        jend[0] = jendela_slot(0, butuh[0], units, F)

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
                    nilai = w["dasar"] - PENALTI_RATA * hitung_bin.get((w["video"], w["bin"]), 0)
                    if level in (2, 3):
                        nilai -= 0.25
                    elif level == 4:
                        nilai -= 0.6
                    if terbaik is None or nilai > terbaik[0]:
                        terbaik = (nilai, i, w, level)
            if terbaik is not None:
                break
        if terbaik is None:
            print("Peringatan: tidak ada potongan yang cocok untuk sebagian narasi.")
            break
        _, i, w, level = terbaik
        if level >= 2:
            pakai_ulang += 1
        catat(i, w, level)
        sisa.remove(i)

    return hasil, pakai_ulang


# -----------------------------------------------------
# Merakit video
# -----------------------------------------------------
def render_potongan(file_video, mulai_sumber, butuh_detik, faktor, arah_zoom,
                    kekuatan_zoom, nama_file):
    jumlah_frame = max(1, round(butuh_detik * FPS))
    w0 = int(round(LEBAR * (1 + kekuatan_zoom) / 2.0)) * 2
    h0 = int(round(TINGGI * (1 + kekuatan_zoom) / 2.0)) * 2
    if arah_zoom == "in":
        z = f"(1+{kekuatan_zoom}*t/{butuh_detik:.3f})"
    else:
        z = f"(1+{kekuatan_zoom}*(1-t/{butuh_detik:.3f}))"
    slowmo = f"setpts=PTS*{faktor:.4f}," if faktor > 1.001 else ""
    vf = (
        f"scale={w0}:{h0}:force_original_aspect_ratio=increase,"
        f"crop={w0}:{h0},setsar=1,{slowmo}fps={FPS},"
        f"tpad=stop_mode=clone:stop_duration=10,"
        f"scale=w='trunc({LEBAR}*{z}/2)*2':h='trunc({TINGGI}*{z}/2)*2':eval=frame,"
        f"crop={LEBAR}:{TINGGI},setsar=1"
    )
    run(["ffmpeg", "-y", "-ss", f"{mulai_sumber:.3f}", "-i", file_video,
         "-an", "-vf", vf, "-frames:v", str(jumlah_frame),
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
         "-pix_fmt", "yuv420p", nama_file])


def rakit(slot, pilihan, daftar_video, dur_audio, file_audio, sfx_awal, sfx_trans,
          folder_temp, output):
    os.makedirs(folder_temp, exist_ok=True)
    daftar = []
    for i, (s, p) in enumerate(zip(slot, pilihan)):
        butuh = s["akhir"] - s["mulai"]
        nama = os.path.join(folder_temp, f"p{i:03d}.mp4")
        arah = "in" if i % 2 == 0 else "out"
        kekuatan = ZOOM_HOOK if i == 0 else ZOOM_MAKS
        render_potongan(daftar_video[p["video"]], p["mulai"], butuh, p["faktor"],
                        arah, kekuatan, nama)
        daftar.append(nama)
        print(f"   potongan {i + 1}/{len(slot)} ({butuh:.1f} detik, zoom {arah})")

    file_daftar = os.path.join(folder_temp, "daftar.txt")
    with open(file_daftar, "w") as f:
        for d in daftar:
            aman = d.replace("'", "'\\''")
            f.write(f"file '{aman}'\n")

    # filter audio: suara narasi + efek suara pembuka + efek suara tiap transisi
    titik_transisi = [s["mulai"] for s in slot[1:]]
    n = len(titik_transisi)
    bagian = ["[1:a]aformat=sample_rates=44100:channel_layouts=stereo[voice]"]
    label = ["[voice]"]

    bagian.append(
        f"[2:a]aformat=sample_rates=44100:channel_layouts=stereo,"
        f"volume={VOLUME_SFX_AWAL}[sa]")
    label.append("[sa]")

    if n > 0:
        pecah = "".join(f"[t{i}]" for i in range(n))
        if n > 1:
            bagian.append(
                f"[3:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"volume={VOLUME_SFX_TRANSISI},asplit={n}{pecah}")
        else:
            bagian.append(
                f"[3:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"volume={VOLUME_SFX_TRANSISI}[t0]")
        for i, t in enumerate(titik_transisi):
            ms = max(0, int((t - SFX_MAJU) * 1000))
            bagian.append(f"[t{i}]adelay={ms}|{ms}[d{i}]")
            label.append(f"[d{i}]")

    bagian.append(
        "".join(label) +
        f"amix=inputs={len(label)}:duration=first:dropout_transition=0:normalize=0,"
        "alimiter=limit=0.95[aout]")
    filter_audio = ";".join(bagian)

    run(["ffmpeg", "-y",
         "-f", "concat", "-safe", "0", "-i", file_daftar,
         "-i", file_audio, "-i", sfx_awal, "-i", sfx_trans,
         "-filter_complex", filter_audio,
         "-map", "0:v", "-map", "[aout]",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
         "-t", f"{dur_audio:.3f}", "-movflags", "+faststart", output])


# -----------------------------------------------------
# Program utama
# -----------------------------------------------------
def main():
    folder = pilih_folder()
    nama_proyek = os.path.basename(folder)
    print(f"Proyek: {nama_proyek}")

    audio, video = cari_file(folder)
    file_audio = pilih_audio(audio)

    video_sah = []
    for v in video:
        try:
            durasi_file(v)
            video_sah.append(v)
        except Exception:
            print(f"   peringatan: {os.path.basename(v)} tidak bisa dibaca, dilewati")
    if not video_sah:
        print("Tidak ada file video (mp4/mov/mkv) di folder ini.")
        raise SystemExit(1)

    nama_produk = baca_nama_produk(folder)
    print(f"Audio narasi : {os.path.basename(file_audio)}")
    print(f"Video sumber : {len(video_sah)} file")
    for v in video_sah:
        print(f"   - {os.path.basename(v)}")
    print(f"Produk       : {nama_produk or '(tidak diisi, memakai deteksi umum)'}")

    output = os.path.join(folder, f"hasil_{nama_proyek}.mp4")
    folder_frame = os.path.join(folder, "_frames")
    folder_temp = os.path.join(folder, "_temp")
    bersihkan(folder_frame, folder_temp)
    os.makedirs(folder_frame, exist_ok=True)

    import whisper

    dur_audio = snap(durasi_file(file_audio))
    durasi_video = [durasi_file(v) for v in video_sah]

    print("1/7 Mentranskripsi audio...")
    wmodel = whisper.load_model(MODEL_WHISPER)
    opsi = {"language": BAHASA}
    if TERJEMAHKAN and BAHASA != "en":
        opsi["task"] = "translate"
    hasil = wmodel.transcribe(file_audio, **opsi)
    seg = hasil["segments"]
    segmen = [{"mulai": 0.0 if i == 0 else seg[i - 1]["end"],
               "akhir": dur_audio if i == len(seg) - 1 else s["end"],
               "teks": s["text"].strip()}
              for i, s in enumerate(seg)]
    if not segmen:
        print("Tidak ada suara terdeteksi di audio.")
        raise SystemExit(1)

    print("2/7 Membagi narasi menjadi potongan 3-5 detik...")
    slot = bagi_slot(segmen)
    padat = sum(1 for s in slot if s["padat"])
    print(f"   {len(slot)} potongan visual, {padat} di antaranya bagian padat (cepat)")

    print("3/7 Mendeteksi adegan di semua video...")
    adegan_video = deteksi_semua_adegan(video_sah)
    units, cuts = buat_unit(adegan_video, durasi_video)
    print(f"   {len(units)} adegan aman dipakai (bagian transisi sudah dibuang)")
    if not units:
        print("Tidak ada adegan yang cukup panjang di video sumber.")
        raise SystemExit(1)

    print("4/7 Mengambil dan menganalisis gambar contoh (tiap 0,5 detik)...")
    info_video, semua_path = [], []
    for vi, v in enumerate(video_sah):
        paths = ekstrak_frame(v, folder_frame, vi)
        info = analisis_frame(paths)
        info["durasi"] = durasi_video[vi]
        info_video.append(info)
        semua_path.extend(paths)
        print(f"   {os.path.basename(v)}: {len(paths)} gambar")

    print("5/7 AI menilai produk, daya kejut, dan kecocokan narasi...")
    produk_prob, kejut_prob, narasi_logit = hitung_clip(
        semua_path, [s["teks"] for s in slot], nama_produk)
    F = susun_fitur(info_video, produk_prob, kejut_prob, narasi_logit, cuts)

    print("6/7 Memilih potongan terbaik...")
    pilihan, pakai_ulang = pilih_semua(slot, units, F)
    if any(p is None for p in pilihan):
        print("Gagal memilih potongan untuk semua narasi. Tambahkan video sumber.")
        raise SystemExit(1)
    for i, p in enumerate(pilihan):
        label = "HOOK" if i == 0 else f"{i + 1:>4}"
        catatan = "" if p["level"] == 1 else "  (adegan dipakai ulang)"
        print(f"   {label} -> {os.path.basename(video_sah[p['video']])} "
              f"[{p['mulai']:.1f}-{p['mulai'] + p['panjang']:.1f} dtk]{catatan}")
    if pakai_ulang:
        print(f"   PERINGATAN: adegan kurang, {pakai_ulang} potongan memakai adegan yang "
              f"sama di bagian lain. Tambahkan video sumber agar semua visual unik.")

    print("7/7 Merakit video 9:16 dengan zoom dan efek suara...")
    sfx_awal, sfx_trans = buat_sfx(folder)
    rakit(slot, pilihan, video_sah, dur_audio, file_audio, sfx_awal, sfx_trans,
          folder_temp, output)
    bersihkan(folder_frame, folder_temp)
    print("Selesai! Hasil ada di", output)


if __name__ == "__main__":
    main()
