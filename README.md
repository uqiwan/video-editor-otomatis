# AI Affiliate Video Editor (`editor-otomatis`)

Aplikasi otomatisasi edit video affiliate vertikal **9:16** (TikTok, Reels, Shorts) berbasis Python, `ffmpeg`, Whisper, dan CLIP dengan struktur alur penjualan **Hook → Masalah → Solusi → Bukti Produk → Keinginan → CTA**.

---

## 1. Fitur Utama

- **Pemahaman Narasi & Durasi Dinamis**: Transkripsi audio dua jalur (teks Indonesia asli + terjemahan Inggris untuk CLIP), segmentasi jeda bicara, hook maks 3 detik, deteksi peran alur & label bukti produk (berbasis aturan + `kata_kunci.json`, LLM opsional lewat `OPENAI_API_KEY`).
- **Pemahaman Footage (CLIP + OpenCV)**: Menyaring adegan buram/gelap/kosong/duplikat, mengklasifikasi jenis bidikan (`wide`, `medium`, `close-up`, `action`) & bukti produk, serta dukungan foto produk referensi (`produk.jpg`).
- **Mesin Pemilihan 7 Kriteria & Anti-Pengulangan**: Skor berbeda tiap peran, penalti pengulangan embedding & dua close-up sejenis berturut-turut, prioritas kemasan/merek di bagian Solusi, serta 3 kandidat alternatif per slot.
- **Overlay Modern & Audio Broadcast**:
  - **Hook Text** HURUF KAPITAL maks 2 baris dengan animasi ketik + `sfx_ketik.wav`, bertahan hingga tahap Solusi.
  - **Ikon CTA** otomatis (keranjang kiri bawah atau ikon follow) dengan transisi ukuran besar di tengah ke posisi target + `sfx_ting.wav` dan outro otomatis bila waktu baca kurang.
  - **Subtitle** nonaktif secara bawaan (bisa diaktifkan via UI/opsi).
  - **Audio**: SFX transisi bervariasi, musik latar (`bgm/`) dengan ducking otomatis, dan normalisasi loudness target **-14 LUFS**.
- **Kualitas Render 9:16**: Mode bingkai `crop`, `blur` (utuh + latar buram), dan `crop_produk`; tone-mapping HDR→SDR iPhone; zoom sub-piksel halus; slow-mo (`duplikat` / `interpolasi` / `hold`); render potongan paralel & cache pintar (`_cache/`).
- **Web Studio Lokal (`--web`)**: Tampilan satu layar penuh untuk unggah file/folder (*drag & drop* maupun tombol Audio/Video/Text), kontrol Hook/CTA/Skrip, timeline horizontal geser/kunci/ganti klip, preview proporsional 9:16, **Varian A/B**, **Laporan Proyek**, dan **Batch**.
- **Varian A/B & Batch**: Hasilkan versi `hasil_<proyek>_v1.mp4`, `v2.mp4`, dst. dengan hook/urutan bukti/BGM berbeda, serta proses banyak proyek dalam satu antrean.
- **Kompatibilitas Legacy**: Skrip lama tetap tersimpan di `edit_legacy.py` dan bisa dijalankan langsung atau lewat `--algoritma lama`.

---

## 2. Pemisahan Kode Aplikasi vs Folder Media (`AffiliateMedia`)

Kode program di `editor-otomatis/` terpisah sepenuhnya dari file media, `_cache/`, dan hasil render video. Secara bawaan aplikasi memakai folder kerja:

```text
editor-otomatis/                      # Khusus kode aplikasi & env/
├── edit.py
├── web.py
├── edit_legacy.py
├── kata_kunci.json
└── editor/

~/Documents/AffiliateMedia/           # Khusus media input, workspace & hasil
├── 01 Bank Footage/                  # Stok video mentah reusable
├── 02 Workspace Proyek/              # Folder proyek (projek_001, projek_002, ...)
│   └── projek_001/
│       ├── narasi.mp3
│       ├── klip1.mp4 ...
│       ├── skrip.txt                 # Opsional
│       ├── produk.jpg                # Opsional
│       ├── proyek.json               # Opsional
│       ├── rencana.json
│       ├── _cache/
│       └── _laporan/
├── 03 Siap Upload/                   # 1 folder terpusat semua video final (1 proyek = 1 file)
│   └── hasil_projek_001.mp4
├── 04 laporan batch/                 # Ringkasan antrean batch HTML & JSON
└── media/                            # File SFX, BGM, layout (terpisah dari kode)
    ├── SFX/                          # sfx_awal.wav, sfx_transisi*.wav, sfx_ketik.wav, sfx_ting.wav
    ├── BGM/                          # Musik latar opsional
    └── Layout/                       # Gambar referensi UI
```

> **Setup Otomatis:** Jalankan `python setup_media.py` untuk membuat struktur folder dan memindahkan file SFX/gambar dari folder kode.

> Anda juga dapat mengubah lokasi lewat argumen `--workspace` dan `--output-dir` di CLI.

### Contoh `proyek.json` Sederhana (Semua Field Opsional)

```json
{
  "nama_produk": "Celana Jumbo Pria Riliza",
  "preset": "fashion",
  "hook_text": "PAHA BESAR SUSAH CARI CELANA?",
  "hook_varian": [
    "PAHA BESAR SUSAH CARI CELANA?",
    "CELANA KERJA SUPER MELAR ANTI BEGAH!"
  ],
  "cta_text": "Cek keranjang kiri bawah!",
  "mode_bingkai": "crop"
}
```

Preset bawaan yang tersedia untuk `--preset` maupun field `"preset"`: `umum`, `fashion`, `skincare`, `elektronik`, `rumah_tangga`. File `produk.txt` lama juga tetap didukung otomatis.

---

## 3. Cara Pemakaian

### A. Aplikasi Web Studio (Direkomendasikan)

```bash
./env/bin/python edit.py --web
# atau
./env/bin/python web.py --port 8765
```

Buka `http://127.0.0.1:8765` di browser:
- Saat pertama dibuka otomatis siap di `projek_001` (klik `+ Proyek` merekomendasikan `projek_002`, `projek_003`, ... atau nama custom).
- **Import +**: seret file/folder atau klik **📄 Pilih File** / **📂 Pilih Folder** untuk memasukkan audio, video, dan teks sekaligus.
- Klik **🚀 Generate Video** di kanan atas untuk menganalisis sekaligus langsung menghasilkan video final ke `03 Siap Upload/`.
- Jika ingin mengubah urutan/klip di timeline bawah, klik **🔄 Preview Ulang** (di dalam area preview) lalu **✏️ Revisi Video** (di bawah video preview) untuk menimpa hasil video pada proyek yang sama.
- Video output tersimpan terpusat di `03 Siap Upload/hasil_<proyek>.mp4` — **1 proyek = 1 video**, revisi akan menimpa file yang sama.

### B. Baris Perintah (CLI)

| Kebutuhan | Perintah |
|---|---|
| Proses lengkap 1 proyek | `./env/bin/python edit.py projek_001` |
| Pakai preset kategori | `./env/bin/python edit.py projek_002 --preset skincare` |
| Hanya analisis & buat `rencana.json` | `./env/bin/python edit.py projek_001 --hanya-rencana` |
| Render ulang / revisi dari `rencana.json` | `./env/bin/python edit.py projek_001 --render-dari-rencana` |
| Buat 2 Varian A/B (`_v1.mp4`, `_v2.mp4`) | `./env/bin/python edit.py projek_001 --varian 2` |
| Antrean batch beberapa proyek | `./env/bin/python edit.py --batch projek_001 projek_002` |
| Batch semua proyek siap (1 video per proyek) | `./env/bin/python edit.py --batch-semua` |
| Buat & cetak ringkasan laporan | `./env/bin/python edit.py projek_001 --laporan` |
| Mode bingkai landscape blur | `./env/bin/python edit.py projek_001 --mode-bingkai blur` |
| Jalankan algoritma lama (baseline) | `./env/bin/python edit.py projek_001 --algoritma lama` |

---

## 4. Berkas Hasil & Laporan

- `~/Documents/AffiliateMedia/03 Siap Upload/hasil_<proyek>.mp4` — Video final 1080×1920 (1 proyek = 1 video; revisi menimpa file yang sama).
- `~/Documents/AffiliateMedia/02 Workspace Proyek/<proyek>/rencana.json` — Daftar keputusan edit (EDL).
- `~/Documents/AffiliateMedia/02 Workspace Proyek/<proyek>/_laporan/` — Laporan proyek, storyboard, dan contact sheet.
- `~/Documents/AffiliateMedia/04 laporan batch/batch_*.html` & `.json` — Ringkasan hasil antrean batch multi-proyek.

---

## 5. Catatan Fitur Opsional

- **LLM (`--gunakan-llm`)**: Bersifat opsional untuk klasifikasi peran & hook text; hanya aktif jika variabel lingkungan `OPENAI_API_KEY` diisi. Tanpa API key, sistem berjalan penuh memakai aturan lokal `kata_kunci.json` dan melaporkan fallback secara jujur.
- **Pengujian Otomatis**: Jalankan `./env/bin/python -m unittest discover -s tests -v`.
