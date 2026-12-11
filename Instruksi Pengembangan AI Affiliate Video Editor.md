# Instruksi Pengembangan AI Affiliate Video Editor

Gabungan rekomendasi hasil analisis `edit.py` dan instruksi Muhammad Ridwan · 10 Desember 2026

## 1. Tujuan

Meningkatkan kualitas video affiliate yang dihasilkan aplikasi di `editor-otomatis` agar **menghentikan scroll, mempertahankan perhatian, dan mendorong pembelian**.

Alur target: **Hook → Masalah → Solusi → Bukti Produk → Keinginan Membeli → CTA**. Tidak semua bagian wajib dipakai secara kaku; disesuaikan dengan isi voice over, jenis produk, dan footage yang tersedia. Hasil akhir harus terasa diedit oleh editor affiliate profesional, bukan sekadar kumpulan klip yang dipotong otomatis.

## 2. Hasil penggabungan dua instruksi

**Sama di kedua instruksi (digabung menjadi satu pekerjaan)**

- Hook yang kuat dan pemilihan adegan berdasarkan skor → Tahap 4.
- Anti pengulangan visual → Tahap 3 dan 4 (kemiripan embedding gambar).
- Pratinjau dan kontrol pengguna (ganti, hapus, atur ulang) → fondasi di Tahap 1 (`rencana.json`), alat uji di Tahap 4 (storyboard), antarmuka penuh di Tahap 7.
- Durasi potongan mengikuti isi, bukan interval kaku → Tahap 2.
- Kesesuaian visual dengan narasi dan kejelasan produk → Tahap 3 dan 4.
- Teks di layar (subtitle dari saya; hook text dan CTA dari Anda) → Tahap 5.

**Hanya dari instruksi Anda (menjadi prioritas utama)**

- Struktur alur penjualan dan peran tiap bagian narasi.
- Variasi wide, medium, close-up, dan action shot.
- Product proof: bukti nyata keunggulan produk, per kategori produk.
- CTA di penutup dengan waktu baca yang cukup.
- Hook text overlay.
- Alternatif visual per adegan.
- Tujuh kriteria skor, termasuk nilai informasi dan bukti keunggulan.
- Aturan kerja: periksa arsitektur dulu, bertahap, jangan merusak fitur lama, semua fitur harus benar-benar berfungsi.

**Hanya dari rekomendasi saya (menjadi fondasi dan pelengkap)**

- Refactor modular, `rencana.json`, cache, dan CLI tanpa `input()`.
- Musik latar dengan ducking dan normalisasi volume; SFX transisi bervariasi.
- Mode bingkai untuk video landscape, penanganan HDR, zoom halus, slow-mo lebih baik, render paralel.
- Foto produk referensi, mode varian A/B, batch.
- Transkrip Indonesia asli dipisah dari terjemahan Inggris.

**Dipertajam saat digabung**

- **Hook:** instruksi Anda meminta 1–3 detik, sedangkan kode sekarang bisa menghasilkan hook hingga 5 detik. Slot hook dibatasi maksimal 3 detik, dan pemilihannya juga mempertimbangkan kecocokan dengan kalimat pertama narasi, tidak murni daya kejut.
- **Pratinjau:** dibuat dua langkah. Storyboard HTML statis lebih dulu (Tahap 4) agar kualitas pemilihan bisa dinilai secara visual, baru antarmuka interaktif (Tahap 7).

## 3. Aturan pengerjaan (berlaku di semua tahap)

1. **Periksa dulu, ubah kemudian.** Sebelum mengerjakan tiap tahap, tulis ringkasan rencana: berkas yang akan diubah dan risikonya.
2. **Jangan merusak fitur lama.** `edit.py` asli disimpan sebagai `edit_legacy.py` dan tetap bisa dijalankan. Algoritma lama tetap tersedia lewat opsi sampai algoritma baru lulus uji banding.
3. **Setiap tahap harus menghasilkan aplikasi yang berjalan.** Tidak ada tahap yang berakhir dengan kondisi setengah jadi.
4. **Bukan simulasi.** Setiap fitur diuji pada footage dan narasi nyata. Fitur yang bergantung pada layanan eksternal (misalnya LLM) harus ditandai jelas, punya fallback yang jujur, dan tidak berpura-pura bekerja.
5. **Keputusan harus bisa dijelaskan.** Alasan pemilihan tiap adegan (skor per komponen) dicatat di `rencana.json` dan log.
6. **Laporan di akhir tahap:** apa yang berubah, hasil uji (angka dan contoh nyata), masalah yang ditemukan, dan apa yang belum selesai.
7. **Berhenti untuk persetujuan.** Tahap berikutnya baru dimulai setelah Anda menyetujui hasil tahap sebelumnya.
8. **Gunakan kontrol versi.** Satu commit per tahap supaya mudah dikembalikan.

## 4. Ringkasan tahap

- **Tahap 0:** Persiapan, pengaman, dan baseline.
- **Tahap 1:** Fondasi arsitektur (modul, `rencana.json`, cache, CLI).
- **Tahap 2:** Pemahaman narasi dan durasi dinamis.
- **Tahap 3:** Pemahaman footage (jenis bidikan, bukti, kemiripan).
- **Tahap 4:** Mesin pemilihan adegan baru dan storyboard uji.
- **Tahap 5:** Hook text, CTA, subtitle, dan audio.
- **Tahap 6:** Kualitas render.
- **Tahap 7:** Preview dan kontrol (aplikasi web lokal).
- **Tahap 8:** Varian, batch, dan finalisasi.

## Tahap 0: Persiapan, pengaman, dan baseline

**Tujuan:** punya titik pembanding dan lingkungan yang terbukti siap sebelum ada yang diubah.

**Pekerjaan**

- Salin `edit.py` menjadi `edit_legacy.py` (tidak diubah) dan inisialisasi git di `editor-otomatis`.
- Siapkan dua proyek uji:
  - **Proyek A:** footage sedikit (sekitar 3–5 klip) dengan narasi 30–45 detik.
  - **Proyek B:** footage banyak dan campuran (landscape dan portrait, kalau ada satu video HDR dari iPhone).
  - Gunakan produk nyata, misalnya celana pria jumbo, agar penilaian bukti produk bermakna.
- Jalankan versi lama pada kedua proyek. Simpan hasil, waktu proses, dan catatan kelemahan sebagai baseline.
- Periksa lingkungan: versi Python dan ffmpeg, dukungan `drawtext` atau `subtitles` pada ffmpeg (libfreetype atau libass), ketersediaan font, dan ketersediaan MPS.
- Buat `requirements.txt` dengan versi yang dikunci.

**Cara uji dan lulus jika**

- Baseline kedua proyek tersimpan dan bisa dibuka.
- Laporan lingkungan menyebut dengan jelas teknik overlay teks mana yang bisa dipakai di Mac Anda.
- Tidak ada kode lama yang berubah.

## Tahap 1: Fondasi arsitektur

**Tujuan:** membuat struktur yang memungkinkan semua fitur berikutnya, tanpa mengubah hasil video.

**Pekerjaan**

- **Pecah jadi modul** dalam paket `editor/`: konfigurasi, proyek, narasi, footage, analisis, pemilihan, overlay, audio, render, CLI. `edit.py` menjadi pembungkus tipis yang tetap bisa dipanggil dengan `python edit.py projek1`.
- **`proyek.json` per folder** (semua field opsional): `nama_produk`, `kategori_produk`, `daftar_bukti`, `hook_text`, `cta_text`, `bahasa`, dan override pengaturan. File `produk.txt` tetap didukung.
- **`rencana.json`** sebagai daftar keputusan edit (EDL). Isi per slot: rentang waktu narasi, teks asli dan terjemahan, video sumber, titik mulai dan durasi sumber, faktor slow-mo, skor per komponen, level pemakaian ulang, dan kolom cadangan untuk peran alur, kandidat alternatif, dan overlay. Proses render membaca berkas ini, sehingga video bisa dirender ulang tanpa analisis ulang.
- **Cache `_cache/`:** transkrip per audio, serta frame, fitur dasar, dan embedding CLIP per video. Kunci cache memakai path, ukuran, waktu modifikasi, versi model, dan interval sampling. Frame tidak lagi dihapus otomatis (ada opsi `--bersih`).
- **CLI:** argumen seperti `--folder`, `--audio`, `--tanpa-cache`, `--hanya-rencana`, dan `--render-dari-rencana`. Tidak ada `input()` yang wajib. Modul melempar exception, bukan `SystemExit`, dan melaporkan progres lewat callback.
- **Log** yang rapi di `_log/`.
- **Whisper:** ukur alternatif yang lebih cepat di Mac (misalnya mlx-whisper atau faster-whisper). Pakai hanya jika akurasi bahasa Indonesia setara.

**Cara uji dan lulus jika**

- `rencana.json` dari kode baru memilih klip yang sama dengan versi lama pada Proyek A dan B.
- Menjalankan ulang dengan cache jauh lebih cepat (catat angka sebelum dan sesudah).
- Render dari `rencana.json` menghasilkan video dengan durasi dan jumlah potongan yang sama dengan baseline.

## Tahap 2: Pemahaman narasi dan durasi dinamis

**Tujuan:** membuat struktur potongan mengikuti isi voice over, bukan interval kaku.

**Pekerjaan**

- **Transkripsi dua jalur:** teks Indonesia asli (untuk subtitle, overlay, dan hitungan kepadatan) dan terjemahan Inggris (untuk CLIP). Simpan timestamp per kata.
- **Segmentasi berdasarkan isi:** pecah di batas klausa dan jeda bicara. Durasi slot ditentukan oleh isi: bagian padat lebih cepat, bagian bukti boleh lebih lama agar terbaca. Rentang kasar 1,2–5 detik. `DURASI_NORMAL` dan sejenisnya hanya menjadi batas dan fallback, bukan target kaku.
- **Slot hook maksimal 3 detik** (target 1–3 detik), dipisah dari kalimat pertama bila perlu.
- **Klasifikasi peran alur** untuk tiap slot: Hook, Masalah, Solusi, Bukti, Keinginan, CTA. Metode bawaan berbasis aturan (posisi dalam narasi dan kata kunci bahasa Indonesia dari `kata_kunci.json` yang bisa diedit). Penggunaan LLM bersifat opsional dan hanya aktif jika API key dikonfigurasi.
- **Kebutuhan visual per slot:** bukti apa yang disebut narasi (bahan, jahitan, ukuran, lebar pinggang, dan seterusnya) disimpan sebagai label bukti.
- Hitungan kepadatan memakai kata dari teks Indonesia asli.

**Cara uji dan lulus jika**

- Tampilkan tabel slot (waktu, teks, peran, label bukti) untuk dua narasi nyata, lalu periksa manual semua slot.
- Akurasi peran sesuai penilaian Anda minimal sekitar 80%.
- Total durasi slot sama dengan durasi audio, dan slot hook tidak lebih dari 3 detik.

## Tahap 3: Pemahaman footage

**Tujuan:** AI memahami isi tiap adegan, tidak hanya seberapa tajam gambarnya.

**Pekerjaan**

- Simpan **embedding visual** tiap frame sampel (dari model CLIP yang sama) di cache.
- **Klasifikasi jenis bidikan:** wide, medium, close-up, action. Gunakan CLIP zero-shot digabung dengan data gerak.
- **Klasifikasi isi:** produk dikenakan model, produk tanpa orang, detail bahan atau jahitan, ukuran atau pengukuran, tampak keseluruhan.
- **Kategori bukti produk:** daftar generik ditambah daftar khusus dari `daftar_bukti` di `proyek.json`. Contoh celana pria jumbo: tampilan keseluruhan, dikenakan model, detail bahan, jahitan, lebar pinggang dan ukuran.
- **Skor komponen terpisah dan tersimpan:** daya tarik visual, kejelasan objek, gerakan dan aktivitas, nilai informasi, kecocokan produk.
- **Penyaring adegan:** kosong, buram, gelap, wajah bicara tanpa produk, dan adegan yang terlalu mirip satu sama lain (deduplikasi lewat kemiripan embedding).
- **Foto produk referensi:** jika ada `produk.jpg` di folder proyek, kemiripan gambar-ke-gambar ditambahkan ke skor produk.

**Cara uji dan lulus jika**

- Hasilkan contact sheet HTML per video yang menampilkan label dan skor tiap adegan.
- Periksa sekitar 50 sampel acak: label jenis bidikan benar minimal sekitar 80%.
- Adegan kosong atau buram tersaring, dan klip yang memang kembar terdeteksi sebagai mirip.
- Semua hasil tersimpan di cache sehingga analisis tidak diulang.

## Tahap 4: Mesin pemilihan adegan baru dan storyboard uji

**Tujuan:** memilih adegan layaknya editor affiliate: kuat di awal, bervariasi di tengah, meyakinkan di bukti, jelas di akhir.

**Pekerjaan**

- **Skor tujuh kriteria:** daya tarik visual, kesesuaian dengan voice over, kejelasan objek, gerakan dan aktivitas, nilai informasi, bukti keunggulan produk, dan penalti pengulangan. Bobot ada di konfigurasi dan berbeda per peran (misalnya peran Bukti menaikkan bobot bukti, peran Hook menaikkan daya tarik dan gerak).
- **Anti pengulangan:** penalti dari kemiripan embedding dengan klip yang sudah terpilih, termasuk dua close-up berturut-turut pada bagian produk yang sama. Pengecekan tumpang tindih waktu yang lama tetap dipertahankan sebagai pengaman.
- **Variasi bidikan:** hindari lebih dari dua bidikan sejenis berturut-turut selama masih ada alternatif.
- **Cakupan bukti:** untuk slot Bukti atau slot yang menyebut label bukti, cari adegan dengan kategori itu dulu. Jika footage tidak memilikinya, laporkan sebagai peringatan, jangan diisi sembarangan.
- **Hook:** pilih adegan terkuat (daya kejut, produk jelas, gerakan menarik, demonstrasi atau keunggulan langsung terlihat) untuk 1–3 detik pertama. Hindari close-up produk yang lambat. Pertimbangkan juga kecocokan dengan kalimat pertama narasi.
- **Penutup:** pilih visual produk terbaik (jelas dan meyakinkan), bukan adegan acak.
- **Tiga kandidat alternatif** per slot disimpan di `rencana.json` beserta skornya.
- **Storyboard HTML statis:** thumbnail per slot, peran, teks narasi, skor, dan alasan pemilihan. Ini alat uji, bukan antarmuka final.
- Algoritma lama tetap tersedia lewat `--algoritma lama`.

**Cara uji dan lulus jika**

- Render versi lama dan baru pada Proyek A dan B, lalu nilai buta dengan daftar periksa: hook kuat, tidak ada pengulangan visual, bukti tampil saat disebut, akhir video tidak acak, alur terasa mengalir.
- Versi baru dinilai lebih baik pada mayoritas butir di kedua proyek.
- Alasan pemilihan terbaca di storyboard dan log.

## Tahap 5: Hook text, CTA, subtitle, dan audio

**Tujuan:** melengkapi video dengan elemen yang mendorong penonton bertahan dan membeli.

**Pekerjaan**

- **Hook text:** singkat (sekitar maksimal 8 kata), tampil di 0–3 detik, dan sesuai masalah calon pembeli. Sumber berurutan: diisi manual di `proyek.json`, dibuat otomatis dari narasi bagian Masalah, atau LLM (opsional). Kualitas teks otomatis tanpa LLM terbatas, jadi selalu bisa diedit di preview.
- **CTA:** teks singkat dan jelas di akhir, ditahan minimal sekitar 2,5 detik. Jika narasi berakhir sebelum waktu baca cukup, video boleh diperpanjang melewati akhir audio (outro dengan hold frame atau zoom pelan). Ini mengubah `-t` dan `amix duration` di perakitan audio, jadi perlu diuji khusus.
- **Subtitle kata per kata** dari teks Indonesia asli, bergaya tebal, dan berada di area aman tampilan TikTok/Reels.
- **Musik latar** dari folder `bgm/` dengan ducking saat narasi berbicara, fade, dan normalisasi loudness akhir.
- **SFX transisi bervariasi** (beberapa file bergantian) dan dikurangi pada bagian padat.
- Teknik rendering teks mengikuti hasil pengecekan di Tahap 0 (`drawtext`, ASS, atau overlay PNG).

**Cara uji dan lulus jika**

- Render nyata dan lihat di layar ponsel: teks terbaca, tidak terpotong, tidak menutupi produk penting.
- Ukur loudness dengan filter `ebur128` pada ffmpeg dan pastikan hasilnya stabil.
- Durasi video sama dengan audio ditambah outro (jika ada), dan audio tidak terpotong.

## Tahap 6: Kualitas render

**Tujuan:** menghilangkan cacat teknis yang membuat video terlihat seperti hasil otomatis.

**Pekerjaan**

- **Mode bingkai:** crop tengah (bawaan), tampil utuh dengan latar blur, dan (opsional, belakangan) crop yang mengikuti posisi produk.
- **HDR ke SDR:** deteksi lewat `ffprobe` (transfer warna dan bit depth) lalu lakukan tone-mapping agar warna tidak pucat.
- **Zoom halus:** render pada resolusi lebih besar lalu skala turun, atau pakai teknik sub-piksel, untuk mengurangi getaran.
- **Slow-mo:** turunkan batas pemakaian atau sediakan interpolasi opsional dan hold frame sebagai alternatif.
- **Render paralel** dengan jumlah worker yang bisa diatur, dan cache potongan berdasarkan parameternya.

**Cara uji dan lulus jika**

- Video HDR dari iPhone tidak pucat dibanding SDR.
- Footage landscape menghasilkan bingkai yang rapi pada kedua mode.
- Zoom diperiksa frame demi frame dan tidak terlihat bergetar.
- Waktu render dicatat dan tidak lebih lambat dari baseline untuk jumlah klip yang sama.

## Tahap 7: Preview dan kontrol (aplikasi web lokal)

**Tujuan:** pengguna bisa melihat, mengganti, menghapus, dan mengatur ulang adegan sebelum ekspor.

**Pekerjaan**

- Aplikasi web lokal (Streamlit atau FastAPI dengan tampilan sederhana) yang membaca dan menulis `rencana.json`.
- **Storyboard dan timeline:** thumbnail, peran, teks narasi, durasi, dan skor.
- **Aksi:** ganti adegan (tiga alternatif plus telusuri semua kandidat), hapus, atur ulang urutan, atur titik mulai dan durasi, edit hook text, CTA, dan subtitle, serta kunci slot agar tidak berubah saat dijalankan ulang.
- **Aturan sinkron:** tiap slot terikat pada rentang narasi. Menghapus slot membuat durasinya diserap slot tetangga atau diisi alternatif. Mengubah urutan memunculkan peringatan bila peran alur jadi tidak cocok. Total durasi selalu sama dengan audio (ditambah outro).
- **Preview cepat** beresolusi rendah, lalu render ulang hanya slot yang berubah, kemudian ekspor final.

**Cara uji dan lulus jika**

- Skenario nyata: ganti tiga klip, hapus satu, geser satu, ubah hook text, ekspor. Hasil ekspor sama dengan yang terlihat di preview.
- Tidak ada perubahan di UI yang membuat audio dan video tidak sinkron.

## Tahap 8: Varian, batch, dan finalisasi

**Tujuan:** mempermudah produksi banyak video dan pengujian mana yang paling efektif.

**Pekerjaan**

- **Varian A/B:** beberapa versi dari satu proyek dengan hook, urutan bukti, atau musik berbeda, disimpan sebagai `hasil_<proyek>_v1`, `_v2`, dan seterusnya (tidak saling menimpa).
- **Antrean batch** untuk beberapa proyek sekaligus.
- **Laporan proyek:** ringkasan pemilihan serta peringatan, misalnya footage kurang atau bukti yang disebut narasi tidak ditemukan.
- Dokumentasi pemakaian (README) dan penyederhanaan konfigurasi.

**Cara uji dan lulus jika**

- Uji end-to-end pada minimal tiga produk dari kategori berbeda.
- Semua fitur di dokumen ini berjalan pada footage nyata, tanpa bagian yang hanya simulasi.

## Keputusan dan asumsi bawaan

Asumsi berikut dipakai agar pekerjaan bisa berjalan. Ubah bila tidak sesuai.

- **LLM bersifat opsional.** Klasifikasi peran dan hook text otomatis memakai aturan dan input manual lebih dulu. LLM baru dipakai jika Anda menyediakan API key dan menerima biayanya.
- **Antarmuka:** aplikasi web lokal, bukan aplikasi desktop.
- **Platform tujuan:** TikTok, Reels, dan Shorts dalam format 9:16.
- **Kategori produk:** mulai dari fashion (contoh celana pria jumbo) dan kategori generik. Daftar bukti untuk kategori lain ditambahkan lewat `proyek.json`.
- **Model AI:** tetap memakai CLIP ViT-B/32 dulu. Upgrade ke model lebih besar hanya dilakukan jika uji di Tahap 3 menunjukkan akurasi kurang.

## Definisi selesai

Pengembangan dianggap selesai bila: video hasil mengikuti alur Hook → Masalah → Solusi → Bukti → Keinginan → CTA sesuai isi narasi dan footage; tidak ada pengulangan visual yang mengganggu; bukti produk muncul saat disebut; akhir video menampilkan visual terbaik dengan CTA yang terbaca; pengguna bisa meninjau dan mengubah hasil sebelum ekspor; dan semua fitur lama tetap bisa dijalankan.
