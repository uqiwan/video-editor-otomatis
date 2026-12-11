# Catatan Serah Terima: AI Affiliate Video Editor

Terakhir diperbarui: 11 Desember 2026

## Perubahan yang dilakukan (11 Des 2026)

### 1. Pemisahan Kode dan Media
- File SFX (`sfx_*.wav`) dan gambar layout (`layout app.jpg`, `preview app.jpg`) dipindahkan dari `editor-otomatis/` ke `~/Documents/AffiliateMedia/media/`
- Struktur folder baru:
  - `~/Documents/AffiliateMedia/01 Bank Footage/` — stok video mentah
  - `~/Documents/AffiliateMedia/02 Workspace Proyek/` — folder proyek
  - `~/Documents/AffiliateMedia/03 Siap Upload/` — **1 folder terpusat untuk semua video output**
  - `~/Documents/AffiliateMedia/04 laporan batch/` — ringkasan batch
  - `~/Documents/AffiliateMedia/media/SFX/` — efek suara
  - `~/Documents/AffiliateMedia/media/BGM/` — musik latar
  - `~/Documents/AffiliateMedia/media/Layout/` — gambar referensi

### 2. Peningkatan Performa
- `konfigurasi.py`: path BGM/SFX otomatis mengarah ke `AffiliateMedia/media/` jika tersedia
- `audio.py`: cari SFX di `FOLDER_SFX_DEFAULT` terlebih dahulu sebelum folder kode

### 3. UI Web Studio
- Tombol **"Preview Ulang"** dipindahkan ke dalam area preview (atas kanan video)
- Tombol **"Revisi Video"** tetap di bawah video (sifatnya seperti edit manual)
- Tombol **"Generate Video"** (sebelumnya "Analisis & Susun Timeline") tetap di header kanan
- 4 tombol lainnya (Laporan, Varian A/B, Batch, Generate) rata kanan
- Area preview lebih lebar (`minmax(420px, 1fr)`), proporsional 9:16
- Tombol import: **📄 Pilih File** dan **📂 Pilih Folder** sudah ada (dropzone + klik)

### 4. Penamaan Proyek Fleksibel
- Nama otomatis: `projek_001`, `projek_002`, dst (sudah ada di `nama_proyek_berikutnya()`)
- User bisa pakai nama custom saat membuat proyek baru

### 5. Output Video Sentralisasi
- 1 proyek = 1 file output (`hasil_<proyek>.mp4`)
- Jika `folder_output` diisi, semua video masuk ke satu folder terpusat
- Revisi akan menimpa file yang sama (bukan membuat `_v1`, `_v2` baru)

### 6. Helper Script
- `setup_media.py`: setup struktur folder dan pindahkan file media otomatis

## Pesan untuk AI yang melanjutkan

Baca catatan ini, `Instruksi_Pengembangan_AI_Affiliate_Video_Editor.md`, dan kode terlampir. Jika catatan ini berbeda dengan kode, kode yang benar; beri tahu saya. Jangan mulai tahap baru tanpa persetujuan saya. Gunakan bahasa Indonesia.

## Proyek

- Aplikasi terminal untuk mengedit video affiliate otomatis (9:16, TikTok/Reels/Shorts).
- Folder di Mac: `/Users/muhammadridwan/editor-otomatis`, virtualenv `env/`.
- Folder media terpisah: `~/Documents/AffiliateMedia/`
- Cara pakai: `python edit.py projek1`
- Setup media: `python setup_media.py` (opsional, untuk pindahkan file)
- Rencana: Tahap 0 sampai 8, dijelaskan di dokumen instruksi.

## Berkas

| Berkas | Fungsi |
|---|---|
| `edit.py` | Wrapper CLI ke paket `editor/` |
| `edit_legacy.py` | Salinan identik kode lama, jangan diubah |
| `tahap0.py` | Skrip pembantu Tahap 0 (backup, cek lingkungan, baseline) |
| `setup_media.py` | Setup struktur folder media terpisah |
| `requirements.txt` | Versi paket yang dikunci |
| `laporan_lingkungan.txt` | Hasil pengecekan lingkungan |
| `_baseline/` | Hasil, log, dan angka versi lama |
| `editor/` | Paket kode ( CLI, analisis, audio, cache, edl, footage, konfigurasi, log, narasi, overlay, pemilihan, pipeline, produksi, proyek, render, web) |

## Cara kerja `edit.py` sekarang

Whisper `small` (terjemahan ke Inggris) → bagi narasi menjadi slot → deteksi adegan (scenedetect) → ambil frame tiap 0,5 detik → nilai dengan CLIP ViT-B/32 → pilih hook dan potongan → render dengan ffmpeg beserta zoom dan SFX.

## Lingkungan

- macOS arm64 (Apple Silicon), 8 core, RAM 8 GB, disk bebas 49 GB.
- Python 3.14.5, ffmpeg 9.0.1.
- `drawtext` dan ASS lulus tes render. `h264_videotoolbox` tersedia.
- `zscale`/libzimg tidak ada (berpengaruh ke HDR di Tahap 6).
- SFX & BGM tersimpan di `~/Documents/AffiliateMedia/media/` (terpisah dari kode).
