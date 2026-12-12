import { execFile, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import {
  EKSTENSI_AUDIO,
  FOLDER_SFX_DEFAULT,
  FOLDER_UTAMA,
} from "./config.js";
import type {
  FfmpegCapabilities,
  InfoVideo,
  KonfigurasiData,
  LoudnessInfo,
  VisualUnitAnalysis,
} from "./types.js";

const execFileAsync = promisify(execFile);

export async function jalankanPerintah(
  cmd: string,
  args: string[],
  cwd?: string
): Promise<{ stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd,
      maxBuffer: 32 * 1024 * 1024,
    });
    return { stdout: stdout ?? "", stderr: stderr ?? "" };
  } catch (err: any) {
    const stderr = String(err?.stderr || err?.message || "");
    throw new Error(`Perintah gagal (${cmd}): ${stderr.slice(-1500)}`, { cause: err });
  }
}

export function jalankanPerintahSync(
  cmd: string,
  args: string[],
  cwd?: string
): { stdout: string; stderr: string } {
  try {
    const stdout = execFileSync(cmd, args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { stdout: stdout ?? "", stderr: "" };
  } catch (err: any) {
    const stderr = String(err?.stderr || err?.message || "");
    throw new Error(`Perintah gagal (${cmd}): ${stderr.slice(-1500)}`, { cause: err });
  }
}

export function durasiFileSync(filePath: string): number {
  const { stdout } = jalankanPerintahSync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=nw=1:nk=1",
    filePath,
  ]);
  const val = parseFloat(stdout.trim());
  if (!Number.isFinite(val)) {
    throw new Error(`Durasi media tidak terbaca untuk ${path.basename(filePath)}`);
  }
  return val;
}

export async function durasiFile(filePath: string): Promise<number> {
  const { stdout } = await jalankanPerintah("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=nw=1:nk=1",
    filePath,
  ]);
  const val = parseFloat(stdout.trim());
  if (!Number.isFinite(val)) {
    throw new Error(`Durasi media tidak terbaca untuk ${path.basename(filePath)}`);
  }
  return val;
}

export async function deteksiInfoVideo(videoPath: string): Promise<InfoVideo> {
  let data: any;
  try {
    const { stdout } = await jalankanPerintah("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height,color_transfer,color_primaries,color_space,color_range,pix_fmt,bits_per_raw_sample:stream_side_data=side_data_type,rotation",
      "-of",
      "json",
      videoPath,
    ]);
    data = JSON.parse(stdout || "{}");
  } catch {
    data = {};
  }

  const streams = data.streams || [];
  const st = streams[0] || {};
  let w = Number(st.width || 1080);
  let h = Number(st.height || 1920);
  const sideList: any[] = st.side_data_list || [];
  const sideTypes = sideList.map((sd) => String(sd.side_data_type || "").toLowerCase());
  for (const sd of sideList) {
    if (sd.rotation != null) {
      const rot = Number(sd.rotation);
      if (Number.isFinite(rot) && Math.abs(rot) % 180 === 90) {
        [w, h] = [h, w];
      }
    }
  }

  const trc = String(st.color_transfer || "").trim().toLowerCase();
  const prim = String(st.color_primaries || "").trim().toLowerCase();
  const space = String(st.color_space || "").trim().toLowerCase();
  const crange = String(st.color_range || "").trim().toLowerCase();
  const pixFmt = String(st.pix_fmt || "yuv420p").trim().toLowerCase();

  let bitDepth = 8;
  if (st.bits_per_raw_sample != null) {
    const parsed = Number(st.bits_per_raw_sample);
    if (Number.isFinite(parsed) && parsed > 0) bitDepth = parsed;
  } else if (/(12le|12be|p012|p12)/.test(pixFmt)) {
    bitDepth = 12;
  } else if (/(10le|10be|p010|p10)/.test(pixFmt)) {
    bitDepth = 10;
  }

  const isHdr =
    ["arib-std-b67", "smpte2084", "smpte428"].includes(trc) ||
    ((prim === "bt2020" || space.includes("2020")) && bitDepth >= 10) ||
    sideTypes.some((s) => s.includes("dolby vision") || s.includes("mastering display"));

  return {
    lebar: w,
    tinggi: h,
    color_transfer: trc,
    color_primaries: prim,
    color_space: space,
    color_range: crange,
    pix_fmt: pixFmt,
    bit_depth: bitDepth,
    is_hdr: isHdr,
  };
}

export async function ambilThumbnailSlot(
  videoPath: string,
  waktuDetik: number,
  folderProyek: string
): Promise<string> {
  const absV = path.resolve(videoPath);
  if (!fs.existsSync(absV)) {
    throw new Error(`Video tidak ditemukan untuk thumbnail: ${absV}`);
  }

  const key = crypto
    .createHash("sha256")
    .update(`${absV}:${waktuDetik.toFixed(2)}`)
    .digest("hex")
    .slice(0, 20);
  const folderThumb = path.join(folderProyek, "_cache", "web_thumbs");
  fs.mkdirSync(folderThumb, { recursive: true });
  const outJpg = path.join(folderThumb, `${key}.jpg`);

  if (fs.existsSync(outJpg) && fs.statSync(outJpg).size > 500) {
    return outJpg;
  }

  await jalankanPerintah("ffmpeg", [
    "-y",
    "-ss",
    Math.max(0, waktuDetik).toFixed(3),
    "-i",
    absV,
    "-frames:v",
    "1",
    "-vf",
    "scale=270:-2",
    "-q:v",
    "4",
    outJpg,
  ]);
  return outJpg;
}

export async function deteksiJedaAudio(
  audioPath: string,
  durAudio: number
): Promise<Array<{ start: number; end: number }>> {
  try {
    const { stderr } = await execFileAsync(
      "ffmpeg",
      ["-i", audioPath, "-af", "silencedetect=noise=-32dB:d=0.16", "-f", "null", "-"],
      { maxBuffer: 16 * 1024 * 1024 }
    );
    const silences: Array<{ start: number; end: number }> = [];
    const lines = (stderr || "").split("\n");
    let currentStart: number | null = null;
    for (const line of lines) {
      const ms = line.match(/silence_start:\s*([0-9.]+)/);
      if (ms) {
        currentStart = parseFloat(ms[1]);
      }
      const me = line.match(/silence_end:\s*([0-9.]+)/);
      if (me) {
        const endVal = parseFloat(me[1]);
        const startVal = currentStart ?? Math.max(0, endVal - 0.25);
        silences.push({ start: startVal, end: endVal });
        currentStart = null;
      }
    }
    if (currentStart !== null && currentStart < durAudio) {
      silences.push({ start: currentStart, end: durAudio });
    }
    return silences;
  } catch {
    return [];
  }
}

export async function deteksiAdeganVideo(
  videoPath: string,
  durasi: number,
  cfg: KonfigurasiData,
  folderCache?: string
): Promise<Array<[number, number]>> {
  let cacheFile: string | null = null;
  if (folderCache && cfg.gunakan_cache) {
    try {
      const st = fs.statSync(videoPath);
      const key = crypto
        .createHash("sha256")
        .update(`${path.resolve(videoPath)}:${st.size}:${st.mtimeMs}:${cfg.batas_adegan_panjang}`)
        .digest("hex")
        .slice(0, 20);
      fs.mkdirSync(folderCache, { recursive: true });
      cacheFile = path.join(folderCache, `adegan_${key}.json`);
      if (fs.existsSync(cacheFile)) {
        const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        if (Array.isArray(cached) && cached.length) return cached;
      }
    } catch {
      cacheFile = null;
    }
  }

  let hasil: Array<[number, number]> | null = null;
  try {
    const { stderr } = await execFileAsync(
      "ffmpeg",
      [
        "-i",
        videoPath,
        "-vf",
        "select='gt(scene,0.32)',showinfo",
        "-f",
        "null",
        "-",
      ],
      { maxBuffer: 16 * 1024 * 1024, timeout: 25000 }
    );
    const cuts: number[] = [0];
    const reTime = /pts_time:([0-9.]+)/g;
    let m: RegExpExecArray | null;
    while ((m = reTime.exec(stderr || "")) !== null) {
      const t = parseFloat(m[1]);
      if (Number.isFinite(t) && t > 0.6 && t < durasi - 0.6) {
        if (t - cuts[cuts.length - 1] >= 1.0) {
          cuts.push(t);
        }
      }
    }
    cuts.push(durasi);
    const segs: Array<[number, number]> = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      if (cuts[i + 1] - cuts[i] >= 0.8) {
        segs.push([cuts[i], cuts[i + 1]]);
      }
    }
    if (segs.length > 0) hasil = segs;
  } catch {
    // Fallback cleanly below
  }

  if (!hasil) {
    const step = Math.max(2.5, Math.min(cfg.batas_adegan_panjang, durasi));
    const segs: Array<[number, number]> = [];
    let t = 0;
    while (t < durasi - 0.5) {
      const nextT = Math.min(durasi, t + step);
      if (nextT - t >= 0.8) {
        segs.push([t, nextT]);
      }
      t = nextT;
    }
    hasil = segs.length ? segs : [[0, Math.max(0.5, durasi)]];
  }

  if (cacheFile) {
    try {
      fs.writeFileSync(cacheFile, JSON.stringify(hasil), "utf8");
    } catch {
      // ignore cache write failure
    }
  }
  return hasil;
}

export async function ukurLoudnessEbur128(mediaPath: string): Promise<LoudnessInfo> {
  try {
    const { stderr } = await execFileAsync(
      "ffmpeg",
      ["-nostats", "-i", mediaPath, "-af", "ebur128=peak=true", "-f", "null", "-"],
      { maxBuffer: 16 * 1024 * 1024 }
    );
    const mi = [...stderr.matchAll(/I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/g)];
    const mlra = [...stderr.matchAll(/LRA:\s*(-?\d+(?:\.\d+)?)\s*LU/g)];
    const mtp = [...stderr.matchAll(/Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/g)];
    return {
      integrated_lufs: mi.length ? parseFloat(mi[mi.length - 1][1]) : null,
      lra_lu: mlra.length ? parseFloat(mlra[mlra.length - 1][1]) : null,
      true_peak_dbfs: mtp.length ? parseFloat(mtp[mtp.length - 1][1]) : null,
    };
  } catch {
    return { integrated_lufs: null, lra_lu: null, true_peak_dbfs: null };
  }
}

export function cariSfx(nama: string, folderProyek: string, folderUtama = FOLDER_UTAMA): string | null {
  for (const lokasi of [folderProyek, FOLDER_SFX_DEFAULT, folderUtama]) {
    if (!lokasi || !fs.existsSync(lokasi)) continue;
    for (const ext of [".wav", ".mp3", ".m4a"]) {
      const p = path.join(lokasi, nama + ext);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

export async function buatSfx(
  folderProyek: string,
  folderUtama = FOLDER_UTAMA
): Promise<{ sfxAwal: string; sfxTrans: string }> {
  let sfxAwal = cariSfx("sfx_awal", folderProyek, folderUtama);
  let sfxTrans = cariSfx("sfx_transisi", folderProyek, folderUtama);
  const targetFolder = fs.existsSync(FOLDER_SFX_DEFAULT) ? FOLDER_SFX_DEFAULT : folderUtama;

  if (!sfxAwal) {
    sfxAwal = path.join(targetFolder, "sfx_awal.wav");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=60:duration=0.7",
      "-f",
      "lavfi",
      "-i",
      "anoisesrc=color=white:duration=0.5:amplitude=0.8",
      "-filter_complex",
      "[0:a]afade=t=out:st=0.05:d=0.65,volume=2.2[thump];[1:a]highpass=f=1500,afade=t=in:d=0.12,afade=t=out:st=0.12:d=0.38,volume=0.6[hiss];[thump][hiss]amix=inputs=2:duration=longest:normalize=0,aformat=sample_rates=44100:channel_layouts=stereo,alimiter=limit=0.9[o]",
      "-map",
      "[o]",
      sfxAwal,
    ]);
  }

  if (!sfxTrans) {
    sfxTrans = path.join(targetFolder, "sfx_transisi.wav");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "anoisesrc=color=pink:duration=0.35:amplitude=0.9",
      "-af",
      "highpass=f=500,lowpass=f=7000,afade=t=in:d=0.15,afade=t=out:st=0.15:d=0.20,aformat=sample_rates=44100:channel_layouts=stereo",
      sfxTrans,
    ]);
  }

  return { sfxAwal, sfxTrans };
}

export async function kumpulkanSfxTransisi(
  folderProyek: string,
  folderUtama = FOLDER_UTAMA
): Promise<string[]> {
  const { sfxTrans } = await buatSfx(folderProyek, folderUtama);
  const scan = (lokasi: string): string[] => {
    if (!lokasi || !fs.existsSync(lokasi)) return [];
    const out: string[] = [];
    for (const nama of fs.readdirSync(lokasi).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))) {
      if (nama.startsWith(".")) continue;
      const low = nama.toLowerCase();
      const ext = path.extname(low);
      if (low.startsWith("sfx_transisi") && [".wav", ".mp3", ".m4a"].includes(ext)) {
        out.push(path.join(lokasi, nama));
      }
    }
    return out;
  };

  const daftar = scan(folderProyek);
  const namaAda = new Set(daftar.map((p) => path.basename(p).toLowerCase()));
  for (const dir of [FOLDER_SFX_DEFAULT, folderUtama]) {
    for (const k of scan(dir)) {
      const bn = path.basename(k).toLowerCase();
      if (!namaAda.has(bn)) {
        daftar.push(k);
        namaAda.add(bn);
      }
    }
  }
  return daftar.length ? daftar : [sfxTrans];
}

export async function siapkanSfxOverlay(
  folderProyek: string,
  folderUtama = FOLDER_UTAMA
): Promise<{ sfxKetik: string; sfxTing: string; sfxHookPop: string }> {
  const cari = (nama: string): string | null => {
    for (const loc of [folderProyek, FOLDER_SFX_DEFAULT, folderUtama]) {
      if (!loc) continue;
      const p = path.join(loc, nama);
      if (fs.existsSync(p)) return p;
    }
    return null;
  };
  const targetDir = fs.existsSync(FOLDER_SFX_DEFAULT) ? FOLDER_SFX_DEFAULT : folderUtama;

  let sfxKetik = cari("sfx_ketik.wav");
  if (!sfxKetik) {
    sfxKetik = path.join(targetDir, "sfx_ketik.wav");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "anoisesrc=color=white:duration=0.036:amplitude=0.8",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=2400:duration=0.036",
      "-filter_complex",
      "[0:a]highpass=f=1800,lowpass=f=6500,afade=t=out:st=0.005:d=0.031,volume=0.85[n];[1:a]afade=t=out:st=0.002:d=0.030,volume=0.35[t];[n][t]amix=inputs=2:duration=longest:normalize=0,aformat=sample_rates=44100:channel_layouts=stereo",
      sfxKetik,
    ]);
  }

  let sfxTing = cari("sfx_ting.wav");
  if (!sfxTing) {
    sfxTing = path.join(targetDir, "sfx_ting.wav");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=1567.98:duration=0.45",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=3135.96:duration=0.38",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=4703.94:duration=0.25",
      "-filter_complex",
      "[0:a]afade=t=in:d=0.004,afade=t=out:st=0.02:d=0.43,volume=0.85[f1];[1:a]afade=t=in:d=0.003,afade=t=out:st=0.015:d=0.365,volume=0.38[f2];[2:a]afade=t=in:d=0.002,afade=t=out:st=0.01:d=0.24,volume=0.16[f3];[f1][f2][f3]amix=inputs=3:duration=longest:normalize=0,aformat=sample_rates=44100:channel_layouts=stereo",
      sfxTing,
    ]);
  }

  let sfxHookPop = cari("sfx_hook_pop.wav");
  if (!sfxHookPop) {
    sfxHookPop = path.join(targetDir, "sfx_hook_pop.wav");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=520:duration=0.11",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=1280:duration=0.065",
      "-f",
      "lavfi",
      "-i",
      "anoisesrc=color=white:duration=0.05:amplitude=0.6",
      "-filter_complex",
      "[0:a]afade=t=in:d=0.003,afade=t=out:st=0.015:d=0.095,volume=1.1[low];[1:a]afade=t=in:d=0.002,afade=t=out:st=0.008:d=0.057,volume=0.55[hi];[2:a]highpass=f=2200,afade=t=out:st=0.004:d=0.046,volume=0.45[snap];[low][hi][snap]amix=inputs=3:duration=longest:normalize=0,aformat=sample_rates=44100:channel_layouts=stereo,alimiter=limit=0.92",
      sfxHookPop,
    ]);
  }

  return { sfxKetik, sfxTing, sfxHookPop };
}

export function cariBgm(
  folderProyek: string,
  cfg: KonfigurasiData,
  bgmPilihan?: string | null
): string | null {
  if (!cfg.bgm_aktif) return null;
  if (bgmPilihan) {
    for (const p of [
      bgmPilihan,
      path.join(folderProyek, bgmPilihan),
      path.join(cfg.bgm_folder, bgmPilihan),
    ]) {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return path.resolve(p);
    }
    return null;
  }

  for (const loc of [path.join(folderProyek, "bgm"), cfg.bgm_folder]) {
    if (!loc || !fs.existsSync(loc)) continue;
    for (const nama of fs.readdirSync(loc).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))) {
      if (nama.startsWith(".")) continue;
      const p = path.join(loc, nama);
      if (fs.statSync(p).isFile() && EKSTENSI_AUDIO.has(path.extname(nama).toLowerCase())) {
        return path.resolve(p);
      }
    }
  }
  return null;
}

export function daftarSemuaBgm(folderProyek: string, cfg: KonfigurasiData): string[] {
  if (!cfg.bgm_aktif) return [];
  const hasil: string[] = [];
  const dilihat = new Set<string>();
  for (const loc of [path.join(folderProyek, "bgm"), cfg.bgm_folder]) {
    if (!loc || !fs.existsSync(loc)) continue;
    for (const nama of fs.readdirSync(loc).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))) {
      if (nama.startsWith(".")) continue;
      const p = path.join(loc, nama);
      if (
        fs.statSync(p).isFile() &&
        EKSTENSI_AUDIO.has(path.extname(nama).toLowerCase()) &&
        !dilihat.has(nama.toLowerCase())
      ) {
        hasil.push(path.resolve(p));
        dilihat.add(nama.toLowerCase());
      }
    }
  }
  return hasil;
}

let cachedCaps: FfmpegCapabilities | null = null;

export async function deteksiKapabilitasFfmpeg(): Promise<FfmpegCapabilities> {
  if (cachedCaps) return cachedCaps;
  let encOut = "";
  let fltOut = "";
  try {
    const [e, f] = await Promise.all([
      execFileAsync("ffmpeg", ["-hide_banner", "-encoders"], { maxBuffer: 4 * 1024 * 1024 }),
      execFileAsync("ffmpeg", ["-hide_banner", "-filters"], { maxBuffer: 4 * 1024 * 1024 }),
    ]);
    encOut = e.stdout || "";
    fltOut = f.stdout || "";
  } catch {
    // fallback false
  }
  cachedCaps = {
    hasVideoToolbox:
      process.platform === "darwin" && encOut.includes("h264_videotoolbox"),
    hasZscale: fltOut.includes("zscale"),
    hasTonemap: fltOut.includes("tonemap"),
    hasAfftdn: fltOut.includes("afftdn"),
    hasSignalstats: fltOut.includes("signalstats"),
  };
  return cachedCaps;
}

export async function pilihEncoderVideo(cfg: KonfigurasiData): Promise<{
  useVideoToolbox: boolean;
  hwaccelInputArgs: string[];
  videoCodecArgs: string[];
  label: string;
}> {
  const caps = await deteksiKapabilitasFfmpeg();
  const mode = cfg.akselerasi_hardware || "auto";
  const quality = cfg.render_quality_preset || "standar_1080p";
  const wantVt =
    mode === "videotoolbox" || (mode === "auto" && caps.hasVideoToolbox);

  if (wantVt && caps.hasVideoToolbox) {
    const bitrate =
      cfg.lebar <= 480
        ? "2200k"
        : cfg.lebar < 1080 || quality === "cepat_720p"
          ? "4500k"
          : quality === "tinggi_1080p"
            ? "12500k"
            : "8500k";
    return {
      useVideoToolbox: true,
      hwaccelInputArgs: [],
      videoCodecArgs: [
        "-c:v",
        "h264_videotoolbox",
        "-b:v",
        bitrate,
        "-allow_sw",
        "1",
        "-pix_fmt",
        "yuv420p",
      ],
      label: `h264_videotoolbox (${bitrate})`,
    };
  }

  const preset =
    quality === "cepat_720p" || cfg.lebar < 720
      ? "superfast"
      : quality === "tinggi_1080p"
        ? "medium"
        : "veryfast";
  const crf =
    quality === "cepat_720p" || cfg.lebar < 720
      ? "23"
      : quality === "tinggi_1080p"
        ? "17"
        : "20";

  return {
    useVideoToolbox: false,
    hwaccelInputArgs: [],
    videoCodecArgs: [
      "-c:v",
      "libx264",
      "-preset",
      preset,
      "-crf",
      crf,
      "-pix_fmt",
      "yuv420p",
    ],
    label: `libx264 (${preset} crf=${crf})`,
  };
}

function jalankanPerintahBuffer(cmd: string, args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { encoding: "buffer", maxBuffer: 24 * 1024 * 1024, timeout: 25000 },
      (err, stdout) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || ""));
      }
    );
  });
}

export async function analisisSinyalUnitVideo(params: {
  videoPath: string;
  videoIndex: number;
  units: Array<{ unit: number; video: number; a: number; b: number; durasi: number }>;
  folderCache?: string;
  cfg: KonfigurasiData;
}): Promise<VisualUnitAnalysis[]> {
  const { videoPath, videoIndex, units, folderCache, cfg } = params;
  const unitsVideo = units.filter((u) => u.video === videoIndex);
  if (!unitsVideo.length) return [];

  let cacheFile: string | null = null;
  if (folderCache && cfg.gunakan_cache) {
    try {
      const st = fs.statSync(videoPath);
      const unitSig = unitsVideo.map((u) => `${u.a.toFixed(2)}-${u.b.toFixed(2)}`).join(",");
      const key = crypto
        .createHash("sha256")
        .update(`${path.resolve(videoPath)}:${st.size}:${st.mtimeMs}:${unitSig}:v3`)
        .digest("hex")
        .slice(0, 20);
      fs.mkdirSync(folderCache, { recursive: true });
      cacheFile = path.join(folderCache, `sinyal_${key}.json`);
      if (fs.existsSync(cacheFile)) {
        const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        if (Array.isArray(cached) && cached.length === unitsVideo.length) {
          return cached;
        }
      }
    } catch {
      cacheFile = null;
    }
  }

  const W = 16;
  const H = 16;
  const FPS = 4;
  const frameSize = W * H;
  let buf: Buffer;

  try {
    buf = await jalankanPerintahBuffer("ffmpeg", [
      "-v",
      "error",
      "-i",
      videoPath,
      "-an",
      "-vf",
      `fps=${FPS},scale=${W}:${H}:flags=area,format=gray`,
      "-f",
      "rawvideo",
      "-",
    ]);
  } catch {
    buf = Buffer.alloc(0);
  }

  const totalFrames = Math.floor(buf.length / frameSize);
  const frameMetrics: Array<{
    t: number;
    luma: number;
    motion: number;
    sharpness: number;
    fx: number;
    fy: number;
  }> = [];

  for (let f = 0; f < totalFrames; f++) {
    const off = f * frameSize;
    const prevOff = (f - 1) * frameSize;
    let sumLuma = 0;
    let sumDiff = 0;
    let sumGrad = 0;
    let wSum = 0;
    let wx = 0;
    let wy = 0;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = off + y * W + x;
        const val = buf[idx];
        sumLuma += val;

        const gx = x + 1 < W ? Math.abs(val - buf[idx + 1]) : 0;
        const gy = y + 1 < H ? Math.abs(val - buf[idx + W]) : 0;
        const grad = (gx + gy) * 0.5;
        sumGrad += grad;

        let diff = 0;
        if (f > 0) {
          diff = Math.abs(val - buf[prevOff + y * W + x]);
          sumDiff += diff;
        }

        const energy = grad * 0.6 + diff * 1.4;
        if (energy > 2) {
          wSum += energy;
          wx += ((x + 0.5) / W) * energy;
          wy += ((y + 0.5) / H) * energy;
        }
      }
    }

    const luma = sumLuma / frameSize / 255;
    // Scale diff against FPS=4 (half step time vs FPS=2, so normalize by ~32)
    const motion = f > 0 ? Math.min(1, sumDiff / frameSize / 32) : 0;
    const sharpness = Math.min(1, sumGrad / frameSize / 34);
    frameMetrics.push({
      t: f / FPS,
      luma,
      motion,
      sharpness,
      fx: wSum > 0 ? wx / wSum : 0.5,
      fy: wSum > 0 ? wy / wSum : 0.5,
    });
  }

  const hasil: VisualUnitAnalysis[] = unitsVideo.map((u) => {
    const inUnit = frameMetrics.filter((m) => m.t >= u.a - 0.15 && m.t <= u.b + 0.15);
    if (!inUnit.length) {
      return {
        ...u,
        gerak: 0.55,
        gerak_awal: 0.55,
        peak_motion_offset: Number(u.a.toFixed(3)),
        kecemerlangan: 0.68,
        kontras_ketajaman: 0.68,
        focus_x: 0.5,
        focus_y: 0.5,
        jenis_bidikan: "medium",
        tags_visual: ["demo_jelas"],
      };
    }

    const avgMotion = inUnit.reduce((a, m) => a + m.motion, 0) / inUnit.length;
    const avgLuma = inUnit.reduce((a, m) => a + m.luma, 0) / inUnit.length;
    const avgSharp = inUnit.reduce((a, m) => a + m.sharpness, 0) / inUnit.length;
    const avgFx = inUnit.reduce((a, m) => a + m.fx, 0) / inUnit.length;
    const avgFy = inUnit.reduce((a, m) => a + m.fy, 0) / inUnit.length;

    // Find best 0.65s action window inside the unit so Hook clips start immediately on motion
    let bestOffset = u.a;
    let bestWinScore = -1;
    let bestWinMotion = avgMotion;
    const maxOffset = Math.max(u.a, u.b - 1.0);
    for (let tCand = u.a; tCand <= maxOffset + 0.01; tCand += 0.25) {
      const winFrames = inUnit.filter((m) => m.t >= tCand && m.t <= tCand + 0.65);
      if (!winFrames.length) continue;
      const wMot = winFrames.reduce((a, m) => a + m.motion, 0) / winFrames.length;
      const wShp = winFrames.reduce((a, m) => a + m.sharpness, 0) / winFrames.length;
      const winScore = wMot * 0.68 + wShp * 0.32;
      if (winScore > bestWinScore) {
        bestWinScore = winScore;
        bestOffset = Math.max(u.a, tCand - 0.1);
        bestWinMotion = wMot;
      }
    }

    // Penalize overly dark (<0.18) or blown-out (>0.90) exposure
    let expScore = 1 - Math.abs(avgLuma - 0.52) * 1.35;
    if (avgLuma < 0.18 || avgLuma > 0.9) expScore *= 0.65;
    const kecemerlangan = Number(Math.max(0.2, Math.min(0.98, expScore)).toFixed(3));
    const gerak = Number(Math.max(0.12, Math.min(0.98, 0.22 + avgMotion * 0.85)).toFixed(3));
    const gerakAwal = Number(Math.max(0.12, Math.min(0.98, 0.22 + bestWinMotion * 0.85)).toFixed(3));
    const kontrasKetajaman = Number(
      Math.max(0.2, Math.min(0.98, 0.25 + avgSharp * 0.8)).toFixed(3)
    );

    let jenisBidikan = "medium";
    if (gerak >= 0.62) {
      jenisBidikan = "action";
    } else if (kontrasKetajaman >= 0.64 && gerak < 0.52) {
      jenisBidikan = "close-up";
    } else if (gerak < 0.35 && kontrasKetajaman < 0.45) {
      jenisBidikan = "wide";
    }

    const motionVar =
      inUnit.reduce((a, m) => a + Math.pow(m.motion - avgMotion, 2), 0) / inUnit.length;
    const tagsVisual: string[] = [];
    if (gerak >= 0.58 || gerakAwal >= 0.65) tagsVisual.push("gerak_tinggi");
    if (motionVar >= 0.012 || gerakAwal >= 0.72) tagsVisual.push("aksi_cepat");
    if (kontrasKetajaman >= 0.62 && gerak < 0.54) tagsVisual.push("close_up_tajam");
    if (avgLuma >= 0.42 && avgLuma <= 0.78) tagsVisual.push("cerah");
    if (gerak >= 0.42 && kontrasKetajaman >= 0.54) tagsVisual.push("demo_jelas");

    return {
      ...u,
      gerak,
      gerak_awal: gerakAwal,
      peak_motion_offset: Number(bestOffset.toFixed(3)),
      kecemerlangan,
      kontras_ketajaman: kontrasKetajaman,
      focus_x: Number(Math.max(0.15, Math.min(0.85, avgFx)).toFixed(3)),
      focus_y: Number(Math.max(0.15, Math.min(0.85, avgFy)).toFixed(3)),
      jenis_bidikan: jenisBidikan,
      tags_visual: tagsVisual,
    };
  });

  if (cacheFile) {
    try {
      fs.writeFileSync(cacheFile, JSON.stringify(hasil), "utf8");
    } catch {
      // ignore cache write failure
    }
  }
  return hasil;
}

export async function rapikanAudioVoOtomatis(params: {
  fileAudio: string;
  durAudio: number;
  folderCache: string;
  cfg: KonfigurasiData;
}): Promise<{
  audioEfektif: string;
  durasiEfektif: number;
  diTrim: boolean;
  detikDibuang: number;
}> {
  const { fileAudio, durAudio, folderCache, cfg } = params;
  if (!cfg.trim_hening_vo || durAudio < 2.2) {
    return { audioEfektif: fileAudio, durasiEfektif: durAudio, diTrim: false, detikDibuang: 0 };
  }

  let cacheWav: string | null;
  try {
    const st = fs.statSync(fileAudio);
    const key = crypto
      .createHash("sha256")
      .update(`${path.resolve(fileAudio)}:${st.size}:${st.mtimeMs}:trim_v3`)
      .digest("hex")
      .slice(0, 20);
    fs.mkdirSync(folderCache, { recursive: true });
    cacheWav = path.join(folderCache, `vo_rapi_${key}.wav`);
    if (fs.existsSync(cacheWav) && fs.statSync(cacheWav).size > 2000) {
      const durTrim = await durasiFile(cacheWav);
      const saved = Math.max(0, Number((durAudio - durTrim).toFixed(2)));
      return {
        audioEfektif: cacheWav,
        durasiEfektif: Number(durTrim.toFixed(4)),
        diTrim: saved > 0.05,
        detikDibuang: saved,
      };
    }
  } catch {
    cacheWav = null;
  }

  const silences = await deteksiJedaAudio(fileAudio, durAudio);
  if (!silences.length) {
    return { audioEfektif: fileAudio, durasiEfektif: durAudio, diTrim: false, detikDibuang: 0 };
  }

  // Build keep segments: instant attack at t=0 (>0.035s trimmed to 0.012s),
  // trim trailing dead air >0.18s, and compress internal pauses >0.24s down to ~0.08s
  const keep: Array<[number, number]> = [];
  let cursor = 0;
  let totalTrimmed = 0;
  let trimmedLeading = false;

  for (const sil of silences) {
    const sStart = Math.max(cursor, sil.start);
    const sEnd = Math.min(durAudio, sil.end);
    const sLen = sEnd - sStart;
    const isLeading = sStart <= 0.08;
    const isTrailing = sEnd >= durAudio - 0.1;

    if (isLeading && sLen > 0.035) {
      const newStart = Math.max(0, sEnd - 0.012);
      if (newStart > cursor + 0.015) {
        totalTrimmed += newStart - cursor;
        cursor = newStart;
        trimmedLeading = true;
      }
    } else if (isTrailing && sLen > 0.18) {
      const segEnd = Math.min(durAudio, sStart + 0.08);
      if (segEnd - cursor > 0.1) keep.push([cursor, segEnd]);
      totalTrimmed += durAudio - segEnd;
      cursor = durAudio;
    } else if (sLen > 0.24) {
      const keepBefore = Math.min(sEnd, sStart + 0.045);
      if (keepBefore - cursor > 0.08) keep.push([cursor, keepBefore]);
      const resumeAt = Math.max(keepBefore, sEnd - 0.035);
      totalTrimmed += resumeAt - keepBefore;
      cursor = resumeAt;
    }
  }
  if (durAudio - cursor > 0.08) {
    keep.push([cursor, durAudio]);
  }

  const minTrimTotal = trimmedLeading ? 0.04 : 0.18;
  if (totalTrimmed < minTrimTotal || !keep.length || keep.length > 36 || !cacheWav) {
    return { audioEfektif: fileAudio, durasiEfektif: durAudio, diTrim: false, detikDibuang: 0 };
  }

  try {
    const parts: string[] = [];
    const labels: string[] = [];
    keep.forEach(([a, b], idx) => {
      parts.push(`[0:a]atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS[k${idx}]`);
      labels.push(`[k${idx}]`);
    });
    const fc = `${parts.join(";")};${labels.join("")}concat=n=${keep.length}:v=0:a=1[aout]`;
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-i",
      fileAudio,
      "-filter_complex",
      fc,
      "-map",
      "[aout]",
      "-ar",
      "44100",
      "-ac",
      "2",
      cacheWav,
    ]);
    const durTrim = await durasiFile(cacheWav);
    const saved = Math.max(0, Number((durAudio - durTrim).toFixed(2)));
    return {
      audioEfektif: cacheWav,
      durasiEfektif: Number(durTrim.toFixed(4)),
      diTrim: saved > 0.15,
      detikDibuang: saved,
    };
  } catch {
    return { audioEfektif: fileAudio, durasiEfektif: durAudio, diTrim: false, detikDibuang: 0 };
  }
}

export async function deteksiPuncakEnergiVo(audioPath: string): Promise<number[]> {
  try {
    const rate = 2000;
    const pcm = await jalankanPerintahBuffer("ffmpeg", [
      "-v",
      "error",
      "-i",
      audioPath,
      "-ac",
      "1",
      "-ar",
      String(rate),
      "-f",
      "f32le",
      "-",
    ]);
    const totalSamples = Math.floor(pcm.length / 4);
    const winSamples = Math.floor(rate * 0.1); // 100ms window
    const energies: number[] = [];
    for (let i = 0; i + winSamples <= totalSamples; i += winSamples) {
      let sq = 0;
      for (let j = 0; j < winSamples; j++) {
        const val = pcm.readFloatLE((i + j) * 4);
        sq += val * val;
      }
      energies.push(Math.sqrt(sq / winSamples));
    }
    if (!energies.length) return [];
    const sorted = [...energies].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length * 0.5)] || 0.01;
    const peaks: number[] = [];
    for (let i = 1; i < energies.length - 1; i++) {
      if (
        energies[i] > median * 1.45 &&
        energies[i] >= energies[i - 1] &&
        energies[i] >= energies[i + 1]
      ) {
        const t = Number((i * 0.1).toFixed(2));
        if (!peaks.length || t - peaks[peaks.length - 1] >= 0.6) {
          peaks.push(t);
        }
      }
    }
    return peaks;
  } catch {
    return [];
  }
}

export async function deteksiBeatBgm(
  bgmPath: string | null,
  folderCache?: string
): Promise<number[]> {
  if (!bgmPath || !fs.existsSync(bgmPath)) return [];
  let cacheFile: string | null = null;
  if (folderCache) {
    try {
      const st = fs.statSync(bgmPath);
      const key = crypto
        .createHash("sha256")
        .update(`${path.resolve(bgmPath)}:${st.size}:${st.mtimeMs}`)
        .digest("hex")
        .slice(0, 20);
      fs.mkdirSync(folderCache, { recursive: true });
      cacheFile = path.join(folderCache, `beats_${key}.json`);
      if (fs.existsSync(cacheFile)) {
        const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        if (Array.isArray(cached)) return cached;
      }
    } catch {
      cacheFile = null;
    }
  }

  try {
    const rate = 2000;
    const pcm = await jalankanPerintahBuffer("ffmpeg", [
      "-v",
      "error",
      "-t",
      "65",
      "-i",
      bgmPath,
      "-ac",
      "1",
      "-ar",
      String(rate),
      "-af",
      "lowpass=f=220",
      "-f",
      "f32le",
      "-",
    ]);
    const totalSamples = Math.floor(pcm.length / 4);
    const winSamples = Math.floor(rate * 0.05); // 50ms windows
    const env: number[] = [];
    for (let i = 0; i + winSamples <= totalSamples; i += winSamples) {
      let sq = 0;
      for (let j = 0; j < winSamples; j++) {
        const v = pcm.readFloatLE((i + j) * 4);
        sq += v * v;
      }
      env.push(Math.sqrt(sq / winSamples));
    }
    const beats: number[] = [];
    const avg = env.reduce((a, b) => a + b, 0) / Math.max(1, env.length);
    for (let i = 2; i < env.length - 2; i++) {
      const flux = env[i] - env[i - 1];
      if (
        flux > avg * 0.25 &&
        env[i] > avg * 1.15 &&
        env[i] >= env[i - 1] &&
        env[i] >= env[i + 1]
      ) {
        const t = Number((i * 0.05).toFixed(2));
        if (!beats.length || t - beats[beats.length - 1] >= 0.35) {
          beats.push(t);
        }
      }
    }
    if (cacheFile) {
      fs.writeFileSync(cacheFile, JSON.stringify(beats), "utf8");
    }
    return beats;
  } catch {
    return [];
  }
}

export async function deteksiAwalEnergiBgm(
  bgmPath: string | null,
  folderCache?: string
): Promise<number> {
  if (!bgmPath || !fs.existsSync(bgmPath)) return 0;
  let cacheFile: string | null = null;
  if (folderCache) {
    try {
      const st = fs.statSync(bgmPath);
      const key = crypto
        .createHash("sha256")
        .update(`${path.resolve(bgmPath)}:${st.size}:${st.mtimeMs}:energy_start`)
        .digest("hex")
        .slice(0, 20);
      fs.mkdirSync(folderCache, { recursive: true });
      cacheFile = path.join(folderCache, `bgm_start_${key}.json`);
      if (fs.existsSync(cacheFile)) {
        const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        if (typeof cached?.offset === "number" && Number.isFinite(cached.offset)) {
          return cached.offset;
        }
      }
    } catch {
      cacheFile = null;
    }
  }

  let offset = 0;
  try {
    const durBgm = await durasiFile(bgmPath).catch(() => 0);
    if (durBgm > 8) {
      const scanSec = Math.min(28, Math.max(8, durBgm - 5));
      const rate = 2000;
      const pcm = await jalankanPerintahBuffer("ffmpeg", [
        "-v",
        "error",
        "-t",
        scanSec.toFixed(1),
        "-i",
        bgmPath,
        "-ac",
        "1",
        "-ar",
        String(rate),
        "-f",
        "f32le",
        "-",
      ]);
      const totalSamples = Math.floor(pcm.length / 4);
      const winSamples = Math.floor(rate * 0.2); // 200ms RMS windows
      const rms: number[] = [];
      for (let i = 0; i + winSamples <= totalSamples; i += winSamples) {
        let sq = 0;
        for (let j = 0; j < winSamples; j++) {
          const v = pcm.readFloatLE((i + j) * 4);
          sq += v * v;
        }
        rms.push(Math.sqrt(sq / winSamples));
      }
      if (rms.length >= 6) {
        const sorted = [...rms].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length * 0.5)] || 0.01;
        const earlyAvg = rms.slice(0, 4).reduce((a, b) => a + b, 0) / 4;
        // Only skip intro if the first 0.8s is significantly quieter (<70% of median energy)
        if (earlyAvg < median * 0.7) {
          for (let i = 2; i < rms.length - 2; i++) {
            if (rms[i] >= median * 1.05 && rms[i + 1] >= median * 0.9) {
              offset = Number(Math.max(0, i * 0.2 - 0.1).toFixed(2));
              break;
            }
          }
        }
      }
    }
  } catch {
    offset = 0;
  }

  if (cacheFile) {
    try {
      fs.writeFileSync(cacheFile, JSON.stringify({ offset }), "utf8");
    } catch {
      // ignore
    }
  }
  return offset;
}

export async function ukurLoudnessTwoPass(
  argsFilterComplexInput: string[],
  filterAudioPass1: string,
  targetLufs: number,
  cwd?: string
): Promise<{
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  offset: string;
} | null> {
  try {
    const fc = `${filterAudioPass1},loudnorm=I=${targetLufs.toFixed(1)}:TP=-1.5:LRA=11:print_format=json[a_m]`;
    const { stderr } = await execFileAsync(
      "ffmpeg",
      [...argsFilterComplexInput, "-vn", "-filter_complex", fc, "-map", "[a_m]", "-f", "null", "-"],
      { cwd, maxBuffer: 16 * 1024 * 1024, timeout: 30000 }
    );
    const jsonMatches = [...(stderr || "").matchAll(/\{[\s\S]*?"input_i"[\s\S]*?\}/g)];
    if (!jsonMatches.length) return null;
    const raw = JSON.parse(jsonMatches[jsonMatches.length - 1][0]);
    if (
      raw.input_i &&
      raw.input_tp &&
      raw.input_lra &&
      raw.input_thresh &&
      raw.target_offset &&
      raw.input_i !== "-inf"
    ) {
      return {
        input_i: String(raw.input_i),
        input_tp: String(raw.input_tp),
        input_lra: String(raw.input_lra),
        input_thresh: String(raw.input_thresh),
        offset: String(raw.target_offset),
      };
    }
    return null;
  } catch {
    return null;
  }
}
