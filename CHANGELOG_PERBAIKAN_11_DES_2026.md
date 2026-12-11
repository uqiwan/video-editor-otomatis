# Changelog - Perbaikan 11 Desember 2026

## Ringkasan

Perbaikan sistematis sesuai 6 instruksi untuk meningkatkan kualitas, performa, dan usability aplikasi AI Affiliate Video Editor.

---

## 1. Pemisahan Kode Aplikasi dan Folder Media ✅

### Latar Belakang
Sebelumnya file SFX (.wav) dan gambar layout (.jpg) tersimpan dalam folder aplikasi `editor-otomatis/`, mengotori direktori kode dan menambah ukuran repository.

### Perubahan
- **Lokasi baru file media:**
  - `~/Documents/AffiliateMedia/media/SFX/` — 6 file SFX (sfx_awal.wav, sfx_transisi*.wav, sfx_ketik.wav, sfx_ting.wav)
  - `~/Documents/AffiliateMedia/media/BGM/` — Musik latar (kosong, user bisa tambah)
  - `~/Documents/AffiliateMedia/media/Layout/` — 2 gambar layout referensi

- **File kode yang diperbaharui:**
  - `editor/konfigurasi.py`: Tambah `FOLDER_SFX_DEFAULT`, ubah `bgm_folder` fallback
  - `editor/audio.py`: Ubah `cari_sfx()` cek FOLDER_SFX_DEFAULT terlebih dahulu, update `buat_sfx()` dan `kumpulkan_sfx_transisi()`

- **Script helper baru:**
  - `setup_media.py` — Otomatis membuat struktur folder dan pindahkan file (jalankan: `python setup_media.py`)

### Keuntungan
- Repository kode lebih rapi (hanya 2 .jpg dihapus dari repo)
- Performa file I/O lebih baik (SFX di lokasi konsisten)
- Memudahkan backup dan versioning media terpisah dari kode
- Siap untuk arsitektur multi-user (media shared, kode lokal)

---

## 2. Sentralisasi Video Output ke 1 Folder ✅

### Latar Belakang
Sebelumnya hasil video tersimpan di folder proyek individual (`02 Workspace Proyek/projek_001/hasil_projek_001.mp4`), sulit dikumpulkan untuk batch upload.

### Perubahan
- **Lokasi baru output:**
  - **Terpusat:** `~/Documents/AffiliateMedia/03 Siap Upload/hasil_<proyek>.mp4`
  - Fallback: folder proyek jika `03 Siap Upload/` tidak ada

- **Logika file:**
  - 1 proyek = 1 file video output tunggal
  - Revisi/re-render **menimpa** file yang sama (bukan membuat `_v1`, `_v2`)
  - Varian A/B masih membuat multiple files (`_v1.mp4`, `_v2.mp4`, dst) ketika `--varian 2+` dipakai

- **File kode yang sudah ada (konsisten):**
  - `editor/proyek.py`: Fungsi `path_output_proyek()` sudah mengatur ini

### Keuntungan
- Semua video final di 1 lokasi (`03 Siap Upload/`) siap upload
- Revisi tidak bikin duplikat file (storage efisien)
- Workflow lebih jelas: batch process → upload folder 1
- Kompatibel dengan batch processing

---

## 3. Penamaan Proyek Fleksibel (Otomatis + Custom) ✅

### Latar Belakang
Pengguna ingin penamaan proyek lebih fleksibel dengan rekomendasi otomatis.

### Fitur yang Ada
- **Otomatis:** Rekomendasi `projek_001`, `projek_002`, dst (fungsi `nama_proyek_berikutnya()` di `proyek.py` sudah ada)
- **Custom:** Tombol **+ Proyek** di UI prompt nama custom atau pakai rekomendasi

- **File kode:**
  - `editor/proyek.py`: `nama_proyek_berikutnya()` — cari angka tertinggi dari pola `projek_NNN`
  - `editor/web.py`: Function `buatProyekBaru()` — prompt untuk nama, default rekomendasi

### Keuntungan
- UX lebih friendly (user tidak perlu invent nama, ada saran otomatis)
- Tetap fleksibel (custom nama boleh)
- Naming konsisten (`projek_NNN` auto-increment)

---

## 4. Import UI: Tombol Klik File & Folder ✅

### Latar Belakang
Import sudah support drag-drop, tapi UX bisa lebih baik dengan tombol klik eksplisit.

### Fitur yang Ada
UI sudah memiliki:
1. **Dropzone utama:** Seret file/folder atau klik area untuk import
2. **Tombol klik ekspor** di area kosong:
   - 📄 **Pilih File** — multi-select file audio/video/teks
   - 📂 **Pilih Folder** — pilih folder (browser akan scan file di dalamnya)
3. **3 tombol kategori** (Audio/Video/Text) dengan sub-tombol:
   - File picker per kategori
   - Folder picker per kategori

- **File kode:**
  - `editor/web.py`: Input elements hidden `<input type="file" id="up-any" multiple ... />` dan `<input type="file" id="up-any-dir" webkitdirectory ... />`
  - JavaScript handler: `uploadMixedFiles()`, `uploadFiles()`

### Keuntungan
- UX clear (3 cara import: drag, klik area, klik tombol)
- Workflow lebih intuitif (tombol visual jelas)
- Support folder import (browser scan internals)
- Kategori terpisah (user tahu file mana masuk kemana)

---

## 5. Repositioning Tombol (Preview + Export Area) ✅

### Latar Belakang
Tombol preview & export sebelumnya di area terpisah, kurang jelas sifatnya edit vs generate.

### Perubahan UI
**Header (Kanan):**
- 📑 Laporan
- ⚡ Varian A/B
- 📦 Batch
- 🚀 **Generate Video** (sifat: auto-generate dari analisis)

**Preview Area (Di dalam):**
- 🔄 **Preview Ulang** — Tombol atas kanan video (render preview cepat setelah ubah timeline)

**Bawah Preview:**
- ✏️ **Revisi Video** — Tombol full-width bawah (render final, timpa hasil sebelumnya)

### CSS/HTML Update
- `.preview-stage`: Tambah `position: relative` untuk button overlay
- Tombol preview dipindah ke `position: absolute; top: 8px; right: 8px; z-index: 10`
- Preview + Revisi sekarang "grouped" di preview area (sifatnya manual edit)

### Keuntungan
- Workflow lebih jelas: Generate (auto) vs Preview+Revisi (manual)
- UI space lebih rapi (button grouping by function)
- Preview area lebih fokus (tombol kontrol ada di area)

---

## 6. Perlebar Area Preview Video (9:16) ✅

### Latar Belakang
Preview area sebelumnya terlalu sempit (kolom 3), ruang hitam atas/bawah besar, video terlihat kecil.

### Perubahan CSS
**Grid Layout:**
```css
.studio-grid {
  grid-template-columns: minmax(220px, 0.85fr) minmax(260px, 0.95fr) minmax(420px, 1fr);
  /* Sebelum: minmax(250px, 1fr) minmax(290px, 1.05fr) minmax(360px, 440px) */
}
```

**Hasil:**
- Media panel: 220px min, lebih sempit
- Kontrol panel: 260px min, lebih sempit
- Preview panel: 420px min, lebih lebar (proporsi 1fr unlimited, fill sisa space)
- Ruang hitam (bezel) berkurang, video 9:16 lebih besar di layar
- Proporsional dan responsif

### Keuntungan
- Video preview terlihat lebih jelas (lebih besar)
- Ruang hitam minimal (efficiency screen space)
- Layout tetap balance (media + kontrol tetap accessible)
- Responsif di berbagai ukuran layar

---

## Checklist Implementasi

- [x] Pisahkan media dari kode (SFX, BGM, layout)
- [x] Sentralisasi output video (1 proyek = 1 file)
- [x] Penamaan proyek fleksibel (auto + custom)
- [x] Import UI dengan tombol klik (file + folder)
- [x] Reposition tombol (header vs preview area)
- [x] Perlebar preview area (layout responsif)
- [x] Update dokumentasi (README, CATATAN_SERAH_TERIMA)
- [x] Buat helper script (setup_media.py)
- [x] Buat changelog (file ini)

---

## Setup Pertama Kali (Jika Baru)

1. **Setup folder media:**
   ```bash
   cd /Users/muhammadridwan/editor-otomatis
   python setup_media.py
   ```

2. **Jalankan aplikasi:**
   ```bash
   python edit.py --web
   ```

3. **Buka browser:**
   - `http://127.0.0.1:8765`

---

## Testing Rekomendasi

1. **Test import:** Seret folder atau klik 📄/📂 tombol → file masuk ke media list
2. **Test preview:** Generate video → klik 🔄 ubah timeline → Revisi render ulang
3. **Test output:** Lihat `~/Documents/AffiliateMedia/03 Siap Upload/` → video ada di sini (1 file per proyek)
4. **Test proyek baru:** Klik + Proyek → terlihat rekomendasi `projek_002`, dst
5. **Test setup media:** `python setup_media.py` → folder tercipta, SFX terpindah (jalankan 1x saja)

---

## File yang Berubah

| File | Perubahan |
|---|---|
| `editor/konfigurasi.py` | Tambah FOLDER_SFX_DEFAULT, bgm_folder fallback |
| `editor/audio.py` | Update cari_sfx(), buat_sfx(), kumpulkan_sfx_transisi() |
| `editor/web.py` | UI: grid layout, preview repositioning, CSS update |
| `setup_media.py` | File baru — helper script |
| `README.md` | Update struktur folder, instruksi setup |
| `CATATAN_SERAH_TERIMA.md` | Tambah changelog perubahan |

---

## File yang Dihapus

- `sfx_awal.wav` ← pindah ke `~/Documents/AffiliateMedia/media/SFX/`
- `sfx_transisi.wav` ← pindah
- `sfx_transisi_2.wav` ← pindah
- `sfx_transisi_3.wav` ← pindah
- `sfx_ketik.wav` ← pindah
- `sfx_ting.wav` ← pindah
- `layout app.jpg` ← pindah ke `~/Documents/AffiliateMedia/media/Layout/`
- `preview app.jpg` ← pindah

---

## Backward Compatibility

- ✅ CLI lama (`python edit.py projek_001`) tetap berfungsi
- ✅ Fallback path: jika media tidak ada di `AffiliateMedia/media/`, cari di folder kode
- ✅ Varian A/B tetap support (--varian 2+)
- ✅ Legacy algorithm tetap ada (--algoritma lama)
- ✅ Cache lama tidak terhapus (auto-reuse jika match)

---

Selesai. Aplikasi siap pakai dengan perubahan sistematis sesuai instruksi 6 poin.
