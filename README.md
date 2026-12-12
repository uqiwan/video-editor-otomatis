# ClipCut — Video Studio Affiliate 9:16 (v2.0.0)

ClipCut Studio adalah aplikasi web produksi video affiliate vertikal (9:16) otomatis berbasis **Node.js / TypeScript + Express + React (Vite) + FFmpeg**. Dirancang untuk alur kerja cepat: kelola Bank Bahan anti-duplikasi SHA-256, pasangkan VO & klip ke timeline cerdas, sunting manual di editor NLE visual, lalu render massal melalui antrean batch atau ekspor multi-platform.

---

## Fitur Utama

- **Project & Bank Bahan Anti-Duplikasi (SHA-256)**: Pisahkan aset **Voice Over (VO)**, **Detail Produk**, **Demo Pemakaian**, **Klip Umum**, **BGM**, dan **Skrip**, dengan pemindaian folder cerdas (*Smart Auto-Intake*) serta penguncian aset agar bahan terpakai tidak terulang antar-video.
- **Klasifikasi & Transkripsi Berbasis AI + Analisis Lokal**:
  - Dengan `GEMINI_API_KEY`: transkripsi VO verbatim (`gemini-3.5-transcribe`), segmentasi alur & *word timings*, analisis *storyboard* klip, serta klasifikasi visual berbasis *contact sheet* (`gemini-4-hydrogen`).
  - Tanpa API key (offline lokal): fallback otomatis ke deteksi jeda audio FFmpeg (`silencedetect`), Whisper lokal (`whisper-cli` / `mlx_whisper` / `whisper`), analisis sinyal gerak 48×48/64×64, dan klasifikasi aturan Viterbi DP.
- **Editor Timeline Visual & Render FFmpeg Cerdas**:
  - Editor NLE interaktif (*swap* klip alternatif, pangkas *trim*, ubah peran alur *Hook → Masalah → Solusi → Bukti → Keinginan → CTA*, atur subtitle, *proof callout*, BGM/SFX, dan CTA multi-gaya/posisi).
  - *Auto HDR-to-SDR tone mapping* (`zscale`/`tonemap` dengan fallback `colorspace` untuk video iPhone/HDR), *loudnorm* 2-pass, *sidechain BGM ducking*, serta ekspor **Paket Siap Upload (ZIP)** & **Multi-Platform**.
- **Optimasi MacBook M1 (Apple Silicon / `darwin` `arm64`)**:
  - Resolusi otomatis biner `ffmpeg` & `ffprobe` dari Homebrew (`/opt/homebrew/bin` atau `/usr/local/bin`), maupun override `FFMPEG_PATH` / `FFPROBE_PATH`.
  - Akselerasi hardware **`h264_videotoolbox`** otomatis terverifikasi saat runtime dengan fallback mulus ke `libx264` bila dibutuhkan.
  - Pemilihan folder output native macOS via Finder (`osascript`) serta dukungan akses drive eksternal `/Volumes` pada peramban direktori lokal.

---

## Prasyarat & Instalasi di MacBook M1 (Lokal)

1. **Instal Node.js (v20+) dan FFmpeg via Homebrew**:
   ```bash
   brew install node ffmpeg
   ```
   *(Opsional untuk STT lokal offline: `brew install whisper-cpp` atau `mlx-whisper`, atau gunakan `GEMINI_API_KEY`.)*

2. **Instal dependensi proyek**:
   ```bash
   npm install
   ```

3. **Salin dan sesuaikan environment (opsional)**:
   ```bash
   cp .env.example .env
   ```
   Variabel `.env` yang didukung:
   - `GEMINI_API_KEY`: API key Gemini untuk transkripsi VO, analisis storyboard, dan klasifikasi visual cerdas (opsional).
   - `EDITOR_WORKSPACE`: path folder workspace proyek kustom (default: `~/Documents/AffiliateMedia/02 Workspace Proyek` bila ada & dapat ditulis, atau `./workspace`).
   - `EDITOR_OUTPUT_DIR`: path folder output video default (default: `~/Documents/AffiliateMedia/03 Siap Upload` bila ada & dapat ditulis, atau `./output`).
   - `FFMPEG_PATH` / `FFPROBE_PATH`: path eksplisit ke biner `ffmpeg` / `ffprobe` bila tidak berada di `PATH` atau `/opt/homebrew/bin`.

---

## Menjalankan Aplikasi

- **Mode Development (Server Express + Vite SPA di port `3000`)**:
  ```bash
  npm run dev
  ```
  Lalu buka `http://localhost:3000` di Chrome / Safari / Arc pada MacBook M1 Anda.

- **Build Produksi & Jalankan**:
  ```bash
  npm run build
  npm start
  ```

- **Pengujian & Pemeriksaan Kode**:
  ```bash
  npm test
  npm run typecheck:client
  npm run lint
  ```
