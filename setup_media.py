#!/usr/bin/env python3
"""
Setup folder media terpisah untuk AffiliateMedia.
Pindahkan file SFX & gambar dari folder kode ke folder media eksternal.
"""
import os
import shutil

FOLDER_KODE = os.path.dirname(os.path.abspath(__file__))
FOLDER_MEDIA = os.path.expanduser("~/Documents/AffiliateMedia")

def setup_struktur_folder():
    """Buat struktur folder AffiliateMedia."""
    folders = [
        "01 Bank Footage",
        "02 Workspace Proyek",
        "03 Siap Upload",
        "04 laporan batch",
        "media/SFX",
        "media/BGM",
        "media/Layout",
    ]
    for f in folders:
        path = os.path.join(FOLDER_MEDIA, f)
        os.makedirs(path, exist_ok=True)
        print(f"✓ {path}")

def pindahkan_sfx():
    """Pindahkan file SFX dari folder kode ke folder media (jika ada)."""
    target = os.path.join(FOLDER_MEDIA, "media/SFX")
    pindah = 0
    for nama in os.listdir(FOLDER_KODE):
        if nama.startswith("sfx_") and nama.endswith(".wav"):
            src = os.path.join(FOLDER_KODE, nama)
            dst = os.path.join(target, nama)
            if os.path.isfile(src) and not os.path.exists(dst):
                shutil.copy2(src, dst)
                os.remove(src)
                print(f"✓ Pindah {nama} → {target}")
                pindah += 1
    if pindah == 0:
        print("  (Tidak ada file SFX yang perlu dipindah)")

def pindahkan_layout():
    """Pindahkan gambar layout dari folder kode ke folder media (jika ada)."""
    target = os.path.join(FOLDER_MEDIA, "media/Layout")
    pindah = 0
    for nama in ["layout app.jpg", "preview app.jpg"]:
        src = os.path.join(FOLDER_KODE, nama)
        dst = os.path.join(target, nama)
        if os.path.isfile(src) and not os.path.exists(dst):
            shutil.copy2(src, dst)
            os.remove(src)
            print(f"✓ Pindah {nama} → {target}")
            pindah += 1
    if pindah == 0:
        print("  (Tidak ada gambar layout yang perlu dipindah)")

def bersihkan_cache_lokal():
    """Hapus folder cache dan hasil video lokal di folder kode."""
    hapus = []
    for root, dirs, files in os.walk(FOLDER_KODE):
        if os.path.basename(root).startswith(("_cache", "_frames", "_temp", "_log")):
            hapus.append(root)
        for f in files:
            if f.startswith("hasil_") and f.endswith(".mp4"):
                hapus.append(os.path.join(root, f))
    for p in hapus:
        if os.path.isdir(p):
            shutil.rmtree(p, ignore_errors=True)
            print(f"✓ Hapus cache: {os.path.relpath(p, FOLDER_KODE)}")
        elif os.path.isfile(p):
            os.remove(p)
            print(f"✓ Hapus hasil: {os.path.relpath(p, FOLDER_KODE)}")
    if not hapus:
        print("  (Tidak ada cache atau hasil video lokal)")

if __name__ == "__main__":
    print("=" * 60)
    print("Setup Folder Media Terpisah - AffiliateMedia")
    print("=" * 60)
    print("\n1. Membuat struktur folder...")
    setup_struktur_folder()
    print("\n2. Memindahkan file SFX...")
    pindahkan_sfx()
    print("\n3. Memindahkan gambar layout...")
    pindahkan_layout()
    print("\n4. Membersihkan cache & hasil lokal...")
    bersihkan_cache_lokal()
    print("\n✅ Setup selesai!")
    print(f"\nFolder media: {FOLDER_MEDIA}")
    print("Video output akan tersimpan di: 03 Siap Upload/")
