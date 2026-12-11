#!/usr/bin/env python3
"""
TAHAP 0 - Persiapan, pengaman, dan baseline untuk editor-otomatis

Letakkan file ini di folder yang sama dengan edit.py, lalu jalankan:

  python tahap0.py                    -> backup, cek lingkungan, requirements.txt, git
  python tahap0.py --baseline projek1 -> jalankan versi lama pada projek1 dan catat
                                         waktu, hasil, dan peringatannya

Skrip ini TIDAK mengubah edit.py.
Laporan disimpan di laporan_lingkungan.txt dan folder _baseline/.
"""
import argparse
import codecs
import filecmp
import glob
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime
from importlib import metadata

FOLDER = os.path.dirname(os.path.abspath(__file__))
EKSTENSI_AUDIO = (".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac")
EKSTENSI_VIDEO = (".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v")
LAPORAN = []


def cetak(teks=""):
    print(teks)
    LAPORAN.append(teks)


def judul(teks):
    cetak()
    cetak("=" * 60)
    cetak(teks)
    cetak("=" * 60)


def jalankan(cmd, timeout=60, cwd=None):
    """Jalankan perintah, kembalikan (kode, stdout, stderr) tanpa pernah error."""
    try:
        h = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                           timeout=timeout, cwd=cwd)
        return (h.returncode, h.stdout.decode(errors="ignore"),
                h.stderr.decode(errors="ignore"))
    except FileNotFoundError:
        return 127, "", f"perintah tidak ditemukan: {cmd[0]}"
    except subprocess.TimeoutExpired:
        return 124, "", "waktu habis"


# -----------------------------------------------------------------
# Langkah 1: backup edit.py
# -----------------------------------------------------------------
def langkah_backup():
    judul("1. Backup edit.py menjadi edit_legacy.py")
    sumber = os.path.join(FOLDER, "edit.py")
    tujuan = os.path.join(FOLDER, "edit_legacy.py")
    if not os.path.exists(sumber):
        cetak(f"[GAGAL] edit.py tidak ditemukan di {FOLDER}")
        return False
    if os.path.exists(tujuan):
        if filecmp.cmp(sumber, tujuan, shallow=False):
            cetak("[OK] edit_legacy.py sudah ada dan identik dengan edit.py")
        else:
            cetak("[PERINGATAN] edit_legacy.py sudah ada tetapi BERBEDA dari edit.py. "
                  "Tidak ditimpa, agar salinan lama tetap aman.")
        return True
    shutil.copy2(sumber, tujuan)
    cetak("[OK] edit_legacy.py dibuat (salinan persis edit.py, tidak diubah)")
    return True


# -----------------------------------------------------------------
# Langkah 2: cek lingkungan
# -----------------------------------------------------------------
def parse_nama(teks, panjang_flag):
    nama = set()
    for baris in teks.splitlines():
        bagian = baris.split(None, 2)
        if len(bagian) >= 2 and len(bagian[0]) == panjang_flag \
                and set(bagian[0]) <= set("TSCVAD.|FXBI"):
            nama.add(bagian[1])
    return nama


def cari_font():
    kandidat = [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/Library/Fonts/Arial Unicode.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for k in kandidat:
        if os.path.exists(k):
            return k
    umum = glob.glob("/usr/share/fonts/**/*.ttf", recursive=True)
    return umum[0] if umum else None


def tes_overlay(hasil):
    """Uji NYATA: render satu frame dengan drawtext dan dengan filter ass."""
    font = cari_font()
    with tempfile.TemporaryDirectory() as tmp:
        if font:
            kode, _, err = jalankan([
                "ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=black:s=540x960:d=0.2",
                "-vf", f"drawtext=fontfile='{font}':text='Tes Hook 123':fontsize=48:"
                       "fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2",
                "-frames:v", "1", os.path.join(tmp, "dt.png")], timeout=60)
            ok = kode == 0 and os.path.exists(os.path.join(tmp, "dt.png"))
            hasil["drawtext_nyata"] = ok
            cetak(f"[{'OK' if ok else 'GAGAL'}] Tes render drawtext (font: {font})")
            if not ok:
                cetak("       " + err.strip().splitlines()[-1] if err.strip() else "")
        else:
            hasil["drawtext_nyata"] = False
            cetak("[GAGAL] Tidak ada file font .ttf yang ditemukan untuk tes drawtext")

        ass = ("[Script Info]\nScriptType: v4.00+\nPlayResX: 540\nPlayResY: 960\n\n"
               "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, "
               "OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, "
               "Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, "
               "MarginV, Encoding\nStyle: Default,Arial,48,&H00FFFFFF,&H000000FF,&H00000000,"
               "&H00000000,-1,0,0,0,100,100,0,0,1,2,0,2,10,10,40,1\n\n[Events]\nFormat: Layer, "
               "Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
               "Dialogue: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,Tes subtitle\n")
        with open(os.path.join(tmp, "t.ass"), "w", encoding="utf-8") as f:
            f.write(ass)
        kode, _, err = jalankan([
            "ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=black:s=540x960:d=0.2",
            "-vf", "ass=t.ass", "-frames:v", "1", "ass.png"], timeout=60, cwd=tmp)
        ok = kode == 0 and os.path.exists(os.path.join(tmp, "ass.png"))
        hasil["ass_nyata"] = ok
        cetak(f"[{'OK' if ok else 'GAGAL'}] Tes render subtitle ASS (filter ass)")


def info_video(path):
    kode, out, _ = jalankan([
        "ffprobe", "-v", "error", "-select_streams", "v:0",
        "-show_entries",
        "stream=width,height,r_frame_rate,avg_frame_rate,pix_fmt,color_transfer,"
        "codec_name:stream_side_data=rotation:format=duration",
        "-of", "json", path], timeout=60)
    if kode != 0:
        return None
    try:
        d = json.loads(out)
        s = d["streams"][0]
    except (ValueError, KeyError, IndexError):
        return None
    w, h = int(s.get("width", 0)), int(s.get("height", 0))
    rot = 0
    for sd in s.get("side_data_list", []) or []:
        if "rotation" in sd:
            rot = int(float(sd["rotation"]))
    if abs(rot) in (90, 270):
        w, h = h, w
    orient = "portrait" if h > w else ("landscape" if w > h else "persegi")
    ct = s.get("color_transfer", "") or ""
    return {
        "w": w, "h": h, "orient": orient, "codec": s.get("codec_name", "?"),
        "pix_fmt": s.get("pix_fmt", "?"), "hdr": ct in ("arib-std-b67", "smpte2084"),
        "vfr": s.get("r_frame_rate") != s.get("avg_frame_rate"),
        "durasi": float(d.get("format", {}).get("duration", 0) or 0),
    }


def durasi_audio(path):
    kode, out, _ = jalankan(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                             "-of", "default=nw=1:nk=1", path])
    try:
        return float(out.strip())
    except ValueError:
        return 0.0


def ada_filter(nama):
    """Cek filter dengan bertanya langsung ke ffmpeg (andal di semua versi ffmpeg)."""
    kode, out, err = jalankan(["ffmpeg", "-hide_banner", "-h", f"filter={nama}"])
    teks = out + err
    return f"Filter {nama}" in teks and "Unknown filter" not in teks


def cek_ffmpeg(hasil):
    judul("2a. ffmpeg dan ffprobe")
    kode, out, _ = jalankan(["ffmpeg", "-version"])
    if kode != 0:
        cetak("[GAGAL] ffmpeg tidak ditemukan. Di Mac: brew install ffmpeg")
        hasil["ffmpeg"] = False
        return
    hasil["ffmpeg"] = True
    cetak("[OK] " + out.splitlines()[0])
    kode, _, _ = jalankan(["ffprobe", "-version"])
    cetak(f"[{'OK' if kode == 0 else 'GAGAL'}] ffprobe")

    _, out, _ = jalankan(["ffmpeg", "-hide_banner", "-buildconf"])
    cetak("Pustaka bawaan build ffmpeg:")
    for lib, guna in [("libx264", "encode video (WAJIB)"),
                      ("libfreetype", "teks drawtext (hook/CTA)"),
                      ("libass", "subtitle ASS"),
                      ("libfontconfig", "pencarian font otomatis"),
                      ("libzimg", "tone-mapping HDR (zscale)")]:
        ada = f"--enable-{lib}" in out
        hasil[lib] = ada
        cetak(f"   [{'OK' if ada else '--'}] {lib:14s} {guna}")

    cetak("Filter ffmpeg:")
    for f, guna in [("amix", "dipakai sekarang (WAJIB)"), ("adelay", "dipakai sekarang (WAJIB)"),
                    ("alimiter", "dipakai sekarang (WAJIB)"), ("drawtext", "hook text, CTA"),
                    ("ass", "subtitle"), ("subtitles", "subtitle"),
                    ("sidechaincompress", "ducking musik"), ("loudnorm", "normalisasi volume"),
                    ("ebur128", "mengukur loudness (uji Tahap 5)"),
                    ("zscale", "HDR ke SDR"), ("tonemap", "HDR ke SDR"),
                    ("minterpolate", "slow-mo interpolasi (opsional)"),
                    ("zoompan", "zoom alternatif"), ("boxblur", "latar blur"),
                    ("xfade", "transisi (opsional)")]:
        ada = ada_filter(f)
        hasil["filter_" + f] = ada
        cetak(f"   [{'OK' if ada else '--'}] {f:18s} {guna}")

    _, enc, _ = jalankan(["ffmpeg", "-hide_banner", "-encoders"])
    nama_enc = parse_nama(enc, 6)
    cetak("Encoder:")
    for e, guna in [("libx264", "WAJIB"), ("aac", "WAJIB"),
                    ("h264_videotoolbox", "encode cepat via GPU Mac (opsional)")]:
        ada = e in nama_enc
        hasil["enc_" + e] = ada
        cetak(f"   [{'OK' if ada else '--'}] {e:18s} {guna}")

    cetak("Tes nyata overlay teks:")
    tes_overlay(hasil)


def cek_python(hasil, lewati_torch):
    judul("2b. Python dan paket")
    cetak(f"Python     : {sys.version.split()[0]}  ({sys.executable})")
    venv = sys.prefix != getattr(sys, "base_prefix", sys.prefix)
    cetak(f"Virtualenv : {'ya' if venv else 'tidak (disarankan memakai venv)'}")
    if sys.version_info < (3, 9):
        cetak("[PERINGATAN] Python di bawah 3.9; sebagian paket modern mungkin tidak cocok")

    paket = [("openai-whisper", "wajib"), ("scenedetect", "wajib"),
             ("opencv-python", "wajib"), ("torch", "wajib"), ("transformers", "wajib"),
             ("Pillow", "wajib"), ("numpy", "wajib"),
             ("mlx-whisper", "opsional, Whisper lebih cepat di Mac"),
             ("faster-whisper", "opsional, alternatif Whisper"),
             ("streamlit", "opsional, untuk Tahap 7"), ("fastapi", "opsional, untuk Tahap 7")]
    terpasang = {}
    for nama, ket in paket:
        alternatif = [nama]
        if nama == "opencv-python":
            alternatif += ["opencv-python-headless", "opencv-contrib-python"]
        versi = None
        for a in alternatif:
            try:
                versi = (a, metadata.version(a))
                break
            except metadata.PackageNotFoundError:
                continue
        if versi:
            terpasang[versi[0]] = versi[1]
            cetak(f"   [OK] {versi[0]:24s} {versi[1]}")
        else:
            tanda = "GAGAL" if ket == "wajib" else "--"
            cetak(f"   [{tanda}] {nama:24s} belum terpasang  ({ket})")
    hasil["paket"] = terpasang

    if lewati_torch:
        cetak("   (pengecekan torch/MPS dilewati)")
    elif "torch" in terpasang:
        kode, out, err = jalankan(
            [sys.executable, "-c",
             "import torch;print(torch.__version__, torch.backends.mps.is_built(), "
             "torch.backends.mps.is_available())"], timeout=240)
        if kode == 0 and out.split():
            bagian = out.split()
            built, avail = bagian[1] == "True", bagian[2] == "True"
            hasil["mps"] = avail
            cetak(f"   torch {bagian[0]}: MPS built={built}, tersedia={avail}")
            if platform.machine() == "arm64" and not avail:
                cetak("   [PERINGATAN] Mac Apple Silicon tetapi MPS tidak tersedia; "
                      "CLIP akan berjalan di CPU (lebih lambat)")
        else:
            cetak("   [PERINGATAN] Gagal memeriksa torch: " + err.strip()[-200:])

    cetak("Model AI yang sudah diunduh (agar tidak kaget saat proses pertama):")
    wh = glob.glob(os.path.expanduser("~/.cache/whisper/*.pt"))
    cetak("   Whisper : " + (", ".join(os.path.basename(x) for x in wh) if wh
                             else "belum ada (akan diunduh saat pertama dijalankan)"))
    hf = os.environ.get("HF_HOME", os.path.expanduser("~/.cache/huggingface"))
    clip = glob.glob(os.path.join(hf, "hub", "models--openai--clip-vit-base-patch32"))
    cetak("   CLIP    : " + ("sudah ada" if clip
                             else "belum ada (akan diunduh saat pertama dijalankan)"))


def cek_sistem(hasil):
    judul("2c. Sistem")
    cetak(f"Platform : {platform.platform()}")
    arm = platform.machine() == "arm64"
    cetak(f"Chip      : {platform.machine()}"
          + (" (Apple Silicon)" if arm and sys.platform == "darwin" else ""))
    cetak(f"CPU core  : {os.cpu_count()}")
    kode, out, _ = jalankan(["sysctl", "-n", "hw.memsize"])
    if kode == 0 and out.strip().isdigit():
        cetak(f"RAM       : {int(out.strip()) / 1024 ** 3:.0f} GB")
    bebas = shutil.disk_usage(FOLDER).free / 1024 ** 3
    cetak(f"Disk bebas: {bebas:.0f} GB")
    if bebas < 20:
        cetak("[PERINGATAN] Ruang disk kurang dari 20 GB; render dan cache bisa penuh")


def cek_proyek(hasil):
    judul("2d. Isi folder proyek (untuk memilih proyek uji)")
    abaikan = {"env", "venv", "__pycache__", "editor", "bgm", "node_modules"}
    ringkas = []
    for d in sorted(os.listdir(FOLDER)):
        p = os.path.join(FOLDER, d)
        if not os.path.isdir(p) or d.startswith((".", "_")) or d in abaikan:
            continue
        audio, video = [], []
        for n in sorted(os.listdir(p), key=str.lower):
            if n.startswith(".") or n.lower().startswith(("hasil", "sfx_")):
                continue
            ext = os.path.splitext(n)[1].lower()
            if ext in EKSTENSI_AUDIO:
                audio.append(os.path.join(p, n))
            elif ext in EKSTENSI_VIDEO:
                video.append(os.path.join(p, n))
        if not audio and not video:
            continue
        cetak(f"Proyek '{d}': {len(audio)} audio, {len(video)} video")
        for a in audio:
            cetak(f"   audio {os.path.basename(a)}  {durasi_audio(a):.0f} dtk")
        orient, hdr, total = {}, 0, 0.0
        for v in video:
            iv = info_video(v)
            if iv is None:
                cetak(f"   video {os.path.basename(v)}  [GAGAL dibaca ffprobe]")
                continue
            orient[iv["orient"]] = orient.get(iv["orient"], 0) + 1
            hdr += 1 if iv["hdr"] else 0
            total += iv["durasi"]
            tanda = (" HDR" if iv["hdr"] else "") + (" VFR" if iv["vfr"] else "")
            cetak(f"   video {os.path.basename(v)}  {iv['w']}x{iv['h']} {iv['orient']} "
                  f"{iv['durasi']:.0f} dtk {iv['codec']}{tanda}")
        ringkas.append({"nama": d, "video": len(video), "audio": len(audio),
                        "orient": orient, "hdr": hdr, "menit": total / 60})
    if not ringkas:
        cetak("Belum ada folder proyek berisi audio/video di folder ini.")
        cetak("Siapkan dua proyek uji (lihat Tahap 0 pada dokumen instruksi).")
        return
    cetak()
    cetak("Saran proyek uji:")
    punya_audio = [r for r in ringkas if r["audio"] and r["video"] >= 2]
    if punya_audio:
        a = min(punya_audio, key=lambda r: r["video"])
        cetak(f"   Proyek A (footage sedikit)  : '{a['nama']}' ({a['video']} video)")
        b = max(punya_audio, key=lambda r: (len(r["orient"]) + (1 if r["hdr"] else 0),
                                              r["video"]))
        if b["nama"] != a["nama"]:
            cetak(f"   Proyek B (footage campuran) : '{b['nama']}' ({b['video']} video, "
                  f"orientasi {b['orient']}, HDR: {b['hdr']})")
        else:
            cetak("   Proyek B: belum ada proyek kedua yang berbeda; siapkan satu lagi "
                  "(footage banyak, campuran landscape/portrait, idealnya ada video HDR iPhone)")
    else:
        cetak("   Belum ada proyek dengan 1 audio dan minimal 2 video.")


# -----------------------------------------------------------------
# Langkah 3: requirements.txt
# -----------------------------------------------------------------
def tulis_requirements(hasil):
    judul("3. requirements.txt")
    paket = hasil.get("paket", {})
    wajib = ["openai-whisper", "scenedetect", "opencv-python", "opencv-python-headless",
             "opencv-contrib-python", "torch", "transformers", "Pillow", "numpy"]
    baris = [f"{n}=={paket[n]}" for n in wajib if n in paket]
    if not baris:
        cetak("[PERINGATAN] Tidak ada paket terdeteksi di Python ini; requirements.txt tidak dibuat. "
              "Jalankan skrip ini dari virtualenv yang dipakai untuk edit.py.")
        return None
    tujuan = os.path.join(FOLDER, "requirements.txt")
    if os.path.exists(tujuan):
        with open(tujuan, encoding="utf-8") as f:
            buatan_skrip = f.readline().startswith("# Dibuat otomatis oleh tahap0.py")
        if not buatan_skrip:
            tujuan = os.path.join(FOLDER, "requirements.generated.txt")
            cetak("requirements.txt buatan Anda sudah ada, hasil ditulis ke "
                  "requirements.generated.txt")
    with open(tujuan, "w", encoding="utf-8") as f:
        f.write("# Dibuat otomatis oleh tahap0.py dari lingkungan yang berjalan\n")
        f.write("# ffmpeg dan ffprobe dipasang terpisah (Mac: brew install ffmpeg)\n")
        f.write("\n".join(baris) + "\n")
    cetak(f"[OK] {os.path.basename(tujuan)} ditulis ({len(baris)} paket, versi dikunci)")
    return tujuan


# -----------------------------------------------------------------
# Langkah 4: git
# -----------------------------------------------------------------
def langkah_git():
    judul("4. Kontrol versi (git)")
    kode, out, _ = jalankan(["git", "--version"])
    if kode != 0:
        cetak("[PERINGATAN] git tidak ditemukan; lewati. Di Mac: xcode-select --install")
        return
    cetak("[OK] " + out.strip())
    if not os.path.isdir(os.path.join(FOLDER, ".git")):
        kode, _, err = jalankan(["git", "init"], cwd=FOLDER)
        if kode != 0:
            cetak("[GAGAL] git init: " + err.strip())
            return
        cetak("[OK] git init")
    else:
        cetak("[OK] repositori git sudah ada")

    gi = os.path.join(FOLDER, ".gitignore")
    if not os.path.exists(gi):
        with open(gi, "w", encoding="utf-8") as f:
            f.write("# Folder lingkungan dan hasil sementara\n"
                    "env/\nvenv/\n__pycache__/\n_cache/\n_frames/\n_temp/\n_log/\n_baseline/\n"
                    ".DS_Store\nlaporan_lingkungan.txt\n"
                    "# Media (terlalu besar untuk git)\n")
            for e in EKSTENSI_VIDEO + EKSTENSI_AUDIO:
                f.write(f"*{e}\n")
        cetak("[OK] .gitignore dibuat (media dan folder sementara tidak ikut git)")

    berkas = [b for b in ("edit.py", "edit_legacy.py", "tahap0.py", ".gitignore",
                          "requirements.txt") if os.path.exists(os.path.join(FOLDER, b))]
    jalankan(["git", "add"] + berkas, cwd=FOLDER)
    cfg = ["git"]
    _, nama, _ = jalankan(["git", "config", "user.name"], cwd=FOLDER)
    _, surel, _ = jalankan(["git", "config", "user.email"], cwd=FOLDER)
    if not nama.strip() or not surel.strip():
        cfg += ["-c", "user.name=editor-otomatis", "-c", "user.email=editor@localhost"]
        cetak("   (identitas git belum diatur; commit memakai identitas sementara)")
    kode, out, err = jalankan(cfg + ["commit", "-m",
                                     "Tahap 0: baseline edit.py dan edit_legacy.py"], cwd=FOLDER)
    if kode == 0:
        cetak("[OK] commit awal dibuat")
    elif "nothing to commit" in (out + err):
        cetak("[OK] tidak ada perubahan baru untuk di-commit")
    else:
        cetak("[PERINGATAN] commit gagal: " + (err or out).strip()[-300:])


# -----------------------------------------------------------------
# Ringkasan
# -----------------------------------------------------------------
def ringkasan(hasil):
    judul("RINGKASAN")
    if not hasil.get("ffmpeg"):
        cetak("ffmpeg belum terpasang. Pasang dulu sebelum lanjut ke Tahap 1.")
        return
    wajib_ok = all([hasil.get("libx264"), hasil.get("filter_amix"), hasil.get("filter_adelay"),
                    hasil.get("filter_alimiter"), hasil.get("enc_libx264")])
    cetak(f"Kebutuhan dasar edit.py (x264, amix, adelay, alimiter): "
          f"{'terpenuhi' if wajib_ok else 'BELUM terpenuhi'}")
    if hasil.get("drawtext_nyata"):
        teknik = "drawtext (tes render berhasil)"
    elif hasil.get("ass_nyata"):
        teknik = "ASS (drawtext gagal, ASS berhasil)"
    else:
        teknik = "overlay PNG dibuat dengan Pillow (drawtext dan ASS tidak berfungsi)"
    cetak(f"Teknik overlay teks yang direkomendasikan : {teknik}")
    cetak(f"Subtitle kata per kata lewat ASS           : "
          f"{'bisa' if hasil.get('ass_nyata') else 'tidak bisa di build ffmpeg ini'}")
    cetak(f"Ducking musik (sidechaincompress)          : "
          f"{'bisa' if hasil.get('filter_sidechaincompress') else 'tidak tersedia'}")
    cetak(f"HDR ke SDR (zscale+tonemap)                : "
          f"{'bisa' if hasil.get('filter_zscale') and hasil.get('filter_tonemap') else 'tidak tersedia'}")
    cetak(f"Encode cepat GPU (videotoolbox)            : "
          f"{'tersedia' if hasil.get('enc_h264_videotoolbox') else 'tidak tersedia'}")
    kurang = [n for n in ("openai-whisper", "scenedetect", "torch", "transformers",
                          "Pillow", "numpy") if n not in hasil.get("paket", {})]
    if kurang:
        cetak("Paket wajib yang belum terpasang        : " + ", ".join(kurang))


# -----------------------------------------------------------------
# Baseline
# -----------------------------------------------------------------
def jalankan_baseline(nama):
    legacy = os.path.join(FOLDER, "edit_legacy.py")
    if not os.path.exists(legacy):
        print("edit_legacy.py belum ada. Jalankan dulu: python tahap0.py")
        return 1
    folder_proyek = None
    for k in (os.path.expanduser(nama), os.path.join(FOLDER, nama)):
        if os.path.isdir(k):
            folder_proyek = os.path.abspath(k)
            break
    if not folder_proyek:
        print(f"Folder proyek '{nama}' tidak ditemukan.")
        return 1
    proyek = os.path.basename(folder_proyek)
    dir_base = os.path.join(FOLDER, "_baseline")
    os.makedirs(dir_base, exist_ok=True)
    log_path = os.path.join(dir_base, f"{proyek}_log.txt")

    print(f"Menjalankan versi lama pada '{proyek}' ...")
    print("(Jika ada beberapa audio, jawab pertanyaannya seperti biasa.)\n")
    mulai = time.time()
    tahap = {}
    env = dict(os.environ, PYTHONUNBUFFERED="1")
    proc = subprocess.Popen([sys.executable, legacy, folder_proyek], cwd=FOLDER,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env)
    dekoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
    sisa, penuh = "", []
    while True:
        potong = os.read(proc.stdout.fileno(), 4096)
        if not potong:
            break
        teks = dekoder.decode(potong)
        sys.stdout.write(teks)
        sys.stdout.flush()
        penuh.append(teks)
        sisa += teks
        while "\n" in sisa:
            baris, sisa = sisa.split("\n", 1)
            m = re.search(r"(?<!\w)([1-7])/7 [A-Z]", baris)
            if m:
                tahap[m.group(1)] = round(time.time() - mulai, 1)
    proc.wait()
    total = round(time.time() - mulai, 1)
    log = "".join(penuh)
    with open(log_path, "w", encoding="utf-8") as f:
        f.write(log)

    output = os.path.join(folder_proyek, f"hasil_{proyek}.mp4")
    hasil = {
        "proyek": proyek, "tanggal": datetime.now().isoformat(timespec="seconds"),
        "kode_keluar": proc.returncode, "waktu_total_detik": total,
        "waktu_mulai_tiap_tahap_detik": tahap,
        "jumlah_peringatan": len(re.findall(r"peringatan", log, flags=re.I)),
        "catatan_manual": "",
    }
    if proc.returncode == 0 and os.path.exists(output):
        salinan = os.path.join(dir_base, f"{proyek}_hasil_lama.mp4")
        shutil.copy2(output, salinan)
        iv = info_video(salinan)
        hasil["file_hasil"] = salinan
        hasil["ukuran_mb"] = round(os.path.getsize(salinan) / 1024 ** 2, 1)
        if iv:
            hasil["resolusi"] = f"{iv['w']}x{iv['h']}"
            hasil["durasi_detik"] = round(iv["durasi"], 2)
        hasil["jumlah_potongan"] = len(re.findall(r"potongan \d+/\d+", log))
        hasil["potongan_adegan_dipakai_ulang"] = len(re.findall(r"adegan dipakai ulang", log))
    else:
        print("\n[GAGAL] Versi lama tidak menghasilkan video. Lihat log:", log_path)

    json_path = os.path.join(dir_base, f"{proyek}.json")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(hasil, f, ensure_ascii=False, indent=2)
    print("\n" + "=" * 60)
    print(f"Baseline '{proyek}' tersimpan di {dir_base}")
    print(f"  waktu total : {total} detik")
    print(f"  catatan     : {json_path}")
    print("  Tonton hasilnya, lalu isi 'catatan_manual' di file JSON dengan "
          "kelemahan yang Anda lihat.")
    return 0 if proc.returncode == 0 else 1


# -----------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description="Tahap 0: persiapan dan baseline")
    ap.add_argument("--baseline", metavar="PROYEK",
                    help="jalankan versi lama pada folder proyek ini dan catat hasilnya")
    ap.add_argument("--lewati-git", action="store_true")
    ap.add_argument("--lewati-torch", action="store_true",
                    help="lewati pengecekan torch/MPS (lebih cepat)")
    args = ap.parse_args()

    if args.baseline:
        sys.exit(jalankan_baseline(args.baseline))

    cetak(f"TAHAP 0 - {datetime.now():%Y-%m-%d %H:%M}  folder: {FOLDER}")
    hasil = {}
    langkah_backup()
    cek_ffmpeg(hasil)
    cek_python(hasil, args.lewati_torch)
    cek_sistem(hasil)
    cek_proyek(hasil)
    tulis_requirements(hasil)
    if not args.lewati_git:
        langkah_git()
    ringkasan(hasil)

    laporan = os.path.join(FOLDER, "laporan_lingkungan.txt")
    with open(laporan, "w", encoding="utf-8") as f:
        f.write("\n".join(LAPORAN) + "\n")
    print(f"\nLaporan lengkap disimpan di: {laporan}")


if __name__ == "__main__":
    main()
