import { execFile, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  EKSTENSI_AUDIO,
  FOLDER_SFX_DEFAULT,
  FOLDER_UTAMA,
} from "./config.js";
import type {
  BgmMood,
  EditStylePreset,
  FfmpegCapabilities,
  InfoVideo,
  KonfigurasiData,
  LoudnessInfo,
  VisualUnitAnalysis,
} from "./types.js";

const execFileAsync = promisify(execFile);

class Semaphore {
  private active = 0;
  private maxConcurrent: number;
  private waiters: Array<() => void> = [];

  constructor(maxConcurrent: number) {
    this.maxConcurrent = Math.max(1, maxConcurrent);
  }

  setLimit(limit: number): void {
    this.maxConcurrent = Math.max(1, Math.min(8, Math.round(limit)));
    this.drain();
  }

  private drain(): void {
    while (this.active < this.maxConcurrent && this.waiters.length > 0) {
      const next = this.waiters.shift();
      if (next) next();
    }
  }

  async acquire(signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) {
      throw new Error("Proses dibatalkan.");
    }
    if (this.active < this.maxConcurrent) {
      this.active++;
      return () => {
        this.active = Math.max(0, this.active - 1);
        this.drain();
      };
    }
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        const idx = this.waiters.indexOf(grant);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error("Proses dibatalkan saat menunggu antrean FFmpeg."));
      };
      const grant = () => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.waiters.push(grant);
    });
    this.active++;
    return () => {
      this.active = Math.max(0, this.active - 1);
      this.drain();
    };
  }
}

const ffmpegSemaphore = new Semaphore(4);
const resolvedBinaryCache = new Map<string, string>();

export function resolveMediaBinary(bin: "ffmpeg" | "ffprobe"): string {
  const cached = resolvedBinaryCache.get(bin);
  if (cached) return cached;

  const envKey = bin === "ffmpeg" ? "FFMPEG_PATH" : "FFPROBE_PATH";
  const envVal = (process.env[envKey] || "").trim();
  if (envVal && fs.existsSync(envVal)) {
    resolvedBinaryCache.set(bin, envVal);
    return envVal;
  }

  const exeNames = process.platform === "win32" ? [`${bin}.exe`, bin] : [bin];
  const pathDirs = (process.env.PATH || "")
    .split(path.delimiter)
    .map((d) => d.trim())
    .filter(Boolean);
  const fallbackDirs = [
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/opt/local/bin",
  ];
  const searchDirs = [...new Set([...pathDirs, ...fallbackDirs])];

  for (const dir of searchDirs) {
    for (const name of exeNames) {
      const candidate = path.join(dir, name);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          resolvedBinaryCache.set(bin, candidate);
          return candidate;
        }
      } catch {
        // try next candidate
      }
    }
  }

  return bin;
}

export function clearMediaBinaryCache(): void {
  resolvedBinaryCache.clear();
}

export function setFfmpegMaxConcurrency(limit: number): void {
  ffmpegSemaphore.setLimit(limit);
}

export async function jalankanPerintah(
  cmd: string,
  args: string[],
  cwd?: string,
  options?: { signal?: AbortSignal; timeoutMs?: number }
): Promise<{ stdout: string; stderr: string }> {
  const usesLimiter = cmd === "ffmpeg" || cmd === "ffprobe";
  const execCmd =
    cmd === "ffmpeg" || cmd === "ffprobe" ? resolveMediaBinary(cmd) : cmd;
  const release = usesLimiter ? await ffmpegSemaphore.acquire(options?.signal) : null;
  try {
    const { stdout, stderr } = await execFileAsync(execCmd, args, {
      cwd,
      maxBuffer: 32 * 1024 * 1024,
      signal: options?.signal,
      timeout: options?.timeoutMs,
      killSignal: "SIGKILL",
    });
    return { stdout: stdout ?? "", stderr: stderr ?? "" };
  } catch (err: any) {
    if (err?.name === "AbortError" || options?.signal?.aborted) {
      throw new Error(`Proses ${cmd} dibatalkan.`, { cause: err });
    }
    const stderr = String(err?.stderr || err?.message || "");
    throw new Error(`Perintah gagal (${cmd}): ${stderr.slice(-1500)}`, { cause: err });
  } finally {
    if (release) release();
  }
}

export function jalankanPerintahSync(
  cmd: string,
  args: string[],
  cwd?: string
): { stdout: string; stderr: string } {
  const execCmd =
    cmd === "ffmpeg" || cmd === "ffprobe" ? resolveMediaBinary(cmd) : cmd;
  try {
    const stdout = execFileSync(execCmd, args, {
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
    try {
      const { stdout } = await jalankanPerintah("ffprobe", [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,color_transfer,color_primaries,color_space,color_range,pix_fmt,bits_per_raw_sample:stream_tags=rotate",
        "-of",
        "json",
        videoPath,
      ]);
      data = JSON.parse(stdout || "{}");
    } catch {
      data = {};
    }
  }

  const streams = data.streams || [];
  const st = streams[0] || {};
  let w = Number(st.width || 1080);
  let h = Number(st.height || 1920);
  const sideList: any[] = st.side_data_list || [];
  const sideTypes = sideList.map((sd) => String(sd.side_data_type || "").toLowerCase());
  let rotated90 = false;
  for (const sd of sideList) {
    if (sd.rotation != null) {
      const rot = Number(sd.rotation);
      if (Number.isFinite(rot) && Math.abs(rot) % 180 === 90) {
        rotated90 = true;
      }
    }
  }
  if (!rotated90 && st.tags?.rotate != null) {
    const rot = Number(st.tags.rotate);
    if (Number.isFinite(rot) && Math.abs(rot) % 180 === 90) {
      rotated90 = true;
    }
  }
  if (rotated90) {
    [w, h] = [h, w];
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

export function cleanupWebThumbCache(folderProyek: string, maxFiles = 250): void {
  const folderThumb = path.join(folderProyek, "_cache", "web_thumbs");
  if (!fs.existsSync(folderThumb)) return;
  try {
    const entries = fs
      .readdirSync(folderThumb)
      .filter((f) => f.endsWith(".jpg"))
      .map((f) => {
        const fp = path.join(folderThumb, f);
        return { fp, mtimeMs: fs.statSync(fp).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (let i = maxFiles; i < entries.length; i++) {
      try {
        fs.unlinkSync(entries[i].fp);
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

export async function deteksiJedaAudio(
  audioPath: string,
  durAudio: number,
  opts?: { noiseDb?: number; minDur?: number }
): Promise<Array<{ start: number; end: number }>> {
  const noiseDb = Number.isFinite(opts?.noiseDb) ? Number(opts!.noiseDb) : -38;
  const minDur = Number.isFinite(opts?.minDur) ? Math.max(0.08, Number(opts!.minDur)) : 0.16;
  const release = await ffmpegSemaphore.acquire();
  try {
    const { stderr } = await execFileAsync(
      resolveMediaBinary("ffmpeg"),
      [
        "-i",
        audioPath,
        "-af",
        `silencedetect=noise=${noiseDb}dB:d=${minDur.toFixed(2)}`,
        "-f",
        "null",
        "-",
      ],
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
  } finally {
    release();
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
        .update(`${path.resolve(videoPath)}:${st.size}:${st.mtimeMs}:${cfg.batas_adegan_panjang}:adegan_v2`)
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

  const trimStart = durasi > 3.0 ? 0.25 : 0;
  const trimEnd = durasi > 3.0 ? Math.max(trimStart + 1.2, durasi - 0.25) : durasi;

  const hardCuts: number[] = [trimStart];
  try {
    const { stderr } = await execFileAsync(
      resolveMediaBinary("ffmpeg"),
      [
        "-i",
        videoPath,
        "-vf",
        "select='gt(scene,0.20)',showinfo",
        "-f",
        "null",
        "-",
      ],
      { maxBuffer: 16 * 1024 * 1024, timeout: 25000 }
    );
    const reTime = /pts_time:([0-9.]+)/g;
    let m: RegExpExecArray | null;
    while ((m = reTime.exec(stderr || "")) !== null) {
      const t = parseFloat(m[1]);
      if (Number.isFinite(t) && t > trimStart + 0.7 && t < trimEnd - 0.7) {
        if (t - hardCuts[hardCuts.length - 1] >= 1.0) {
          hardCuts.push(t);
        }
      }
    }
  } catch {
    // Fallback cleanly to signal-based or uniform splits below
  }
  hardCuts.push(trimEnd);

  // Use 48x48 visual signal metrics to split long continuous takes on natural motion valleys
  const frameMetrics = await ekstrakFrameMetricsVideo(videoPath, cfg, folderCache).catch(() => []);
  const maxUnitSpan = Math.min(cfg.batas_adegan_panjang || 4.5, 3.6);
  const refinedSegs: Array<[number, number]> = [];

  for (let i = 0; i < hardCuts.length - 1; i++) {
    const segA = hardCuts[i];
    const segB = hardCuts[i + 1];
    const segDur = segB - segA;
    if (segDur < 0.75) continue;

    if (segDur <= maxUnitSpan) {
      refinedSegs.push([Number(segA.toFixed(3)), Number(segB.toFixed(3))]);
      continue;
    }

    let cursor = segA;
    while (segB - cursor > maxUnitSpan) {
      const target = cursor + Math.min(2.6, maxUnitSpan * 0.72);
      const minCut = cursor + 1.35;
      const maxCut = Math.min(segB - 1.25, cursor + maxUnitSpan);
      let bestCut = Math.max(minCut, Math.min(maxCut, target));

      if (frameMetrics.length && maxCut > minCut + 0.2) {
        let bestValleyScore = Infinity;
        for (const fm of frameMetrics) {
          if (fm.t < minCut || fm.t > maxCut) continue;
          // Prefer low motion (pause between actions) & clear non-blurred frames near target
          const distPenalty = Math.abs(fm.t - target) * 0.14;
          const blurPenalty = fm.sharpness < 0.2 ? -0.15 : 0; // cutting out blurry frame is okay
          const valleyScore = fm.motion + distPenalty + blurPenalty;
          if (valleyScore < bestValleyScore) {
            bestValleyScore = valleyScore;
            bestCut = fm.t;
          }
        }
      }

      if (bestCut - cursor >= 0.8 && segB - bestCut >= 0.8) {
        refinedSegs.push([Number(cursor.toFixed(3)), Number(bestCut.toFixed(3))]);
        cursor = bestCut;
      } else {
        break;
      }
    }

    if (segB - cursor >= 0.75) {
      refinedSegs.push([Number(cursor.toFixed(3)), Number(segB.toFixed(3))]);
    }
  }

  let hasil: Array<[number, number]> = refinedSegs;
  if (!hasil.length) {
    const step = Math.max(2.0, Math.min(maxUnitSpan, durasi));
    const segs: Array<[number, number]> = [];
    let t = trimStart;
    while (t < trimEnd - 0.5) {
      const nextT = Math.min(trimEnd, t + step);
      if (nextT - t >= 0.75) segs.push([Number(t.toFixed(3)), Number(nextT.toFixed(3))]);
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
      resolveMediaBinary("ffmpeg"),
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
): Promise<{
  sfxKetik: string;
  sfxTing: string;
  sfxHookPop: string;
  sfxCtaWhoosh: string;
  sfxCtaClick: string;
  sfxCtaSparkle: string;
}> {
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

  let sfxCtaWhoosh = cari("sfx_cta_whoosh.wav");
  if (!sfxCtaWhoosh) {
    sfxCtaWhoosh = path.join(targetDir, "sfx_cta_whoosh.wav");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "anoisesrc=color=pink:duration=0.22:amplitude=0.9",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=680:duration=0.16",
      "-filter_complex",
      "[0:a]bandpass=f=1100:width_type=h:width=900,afade=t=in:d=0.05,afade=t=out:st=0.08:d=0.14,volume=0.95[w];[1:a]afade=t=in:d=0.015,afade=t=out:st=0.04:d=0.12,volume=0.32[s];[w][s]amix=inputs=2:duration=longest:normalize=0,aformat=sample_rates=44100:channel_layouts=stereo,alimiter=limit=0.92",
      sfxCtaWhoosh,
    ]);
  }

  let sfxCtaClick = cari("sfx_cta_click.wav");
  if (!sfxCtaClick) {
    sfxCtaClick = path.join(targetDir, "sfx_cta_click.wav");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=960:duration=0.055",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=2250:duration=0.04",
      "-f",
      "lavfi",
      "-i",
      "anoisesrc=color=white:duration=0.025:amplitude=0.7",
      "-filter_complex",
      "[0:a]afade=t=in:d=0.002,afade=t=out:st=0.008:d=0.047,volume=0.9[b1];[1:a]afade=t=in:d=0.001,afade=t=out:st=0.005:d=0.035,volume=0.6[b2];[2:a]highpass=f=2600,afade=t=out:st=0.003:d=0.022,volume=0.5[n];[b1][b2][n]amix=inputs=3:duration=longest:normalize=0,aformat=sample_rates=44100:channel_layouts=stereo,alimiter=limit=0.92",
      sfxCtaClick,
    ]);
  }

  let sfxCtaSparkle = cari("sfx_cta_sparkle.wav");
  if (!sfxCtaSparkle) {
    sfxCtaSparkle = path.join(targetDir, "sfx_cta_sparkle.wav");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=1318.5:duration=0.22",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=1567.98:duration=0.24",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=2093.0:duration=0.30",
      "-filter_complex",
      "[0:a]afade=t=in:d=0.005,afade=t=out:st=0.03:d=0.19,volume=0.6[c1];[1:a]afade=t=in:d=0.005,afade=t=out:st=0.03:d=0.21,adelay=55|55,volume=0.65[c2];[2:a]afade=t=in:d=0.005,afade=t=out:st=0.04:d=0.26,adelay=110|110,volume=0.72[c3];[c1][c2][c3]amix=inputs=3:duration=longest:normalize=0,aformat=sample_rates=44100:channel_layouts=stereo,alimiter=limit=0.92",
      sfxCtaSparkle,
    ]);
  }

  return { sfxKetik, sfxTing, sfxHookPop, sfxCtaWhoosh, sfxCtaClick, sfxCtaSparkle };
}

export function moodBgmUntukGayaEdit(gaya?: EditStylePreset | string | null): BgmMood {
  const k = String(gaya || "").toLowerCase();
  if (k === "flash_promo" || k === "problem_solusi") return "enerjik";
  if (k === "estetik_premium") return "estetik";
  return "santai";
}

export function klasifikasiMoodBgm(
  filename: string,
  customMoods?: Record<string, BgmMood> | null
): { mood: BgmMood; manual: boolean } {
  const base = path.basename(filename);
  if (customMoods && typeof customMoods === "object") {
    const direct = customMoods[base] ?? customMoods[filename];
    if (direct === "enerjik" || direct === "santai" || direct === "estetik") {
      return { mood: direct, manual: true };
    }
    const lowerMap = Object.entries(customMoods).find(
      ([k]) => k.toLowerCase() === base.toLowerCase()
    );
    if (
      lowerMap &&
      (lowerMap[1] === "enerjik" || lowerMap[1] === "santai" || lowerMap[1] === "estetik")
    ) {
      return { mood: lowerMap[1], manual: true };
    }
  }
  const low = base.toLowerCase();
  if (/(promo|flash|upbeat|energi|enerjik|hype|beat|fast|punch|viral|power|rock|dance|electro|trap)/.test(low)) {
    return { mood: "enerjik", manual: false };
  }
  if (/(estetik|aesthetic|lofi|lo-fi|ambient|chill|luxury|soft|minimal|piano|cinema|cinematic|dream|warm)/.test(low)) {
    return { mood: "estetik", manual: false };
  }
  return { mood: "santai", manual: false };
}

function bacaCustomBgmMoodsProyek(folderProyek: string): Record<string, BgmMood> | undefined {
  const candPaths = [
    path.join(path.resolve(folderProyek, "..", ".."), "_project.json"),
    path.join(path.resolve(folderProyek), "_project.json"),
  ];
  for (const p of candPaths) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
        if (parsed?.bgm_moods && typeof parsed.bgm_moods === "object") {
          return parsed.bgm_moods as Record<string, BgmMood>;
        }
      }
    } catch {
      // ignore invalid project json
    }
  }
  return undefined;
}

export function cariBgm(
  folderProyek: string,
  cfg: KonfigurasiData,
  bgmPilihan?: string | null,
  options?: {
    customMoods?: Record<string, BgmMood> | null;
    preferredMood?: BgmMood | null;
    seed?: string | null;
  }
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

  const allBgm = daftarSemuaBgm(folderProyek, cfg);
  if (!allBgm.length) return null;

  const customMoods = options?.customMoods ?? bacaCustomBgmMoodsProyek(folderProyek);
  const targetMood: BgmMood | null =
    options?.preferredMood ??
    (cfg.gaya_edit && cfg.gaya_edit !== "custom" ? moodBgmUntukGayaEdit(cfg.gaya_edit) : null);

  let pool = allBgm;
  if (targetMood) {
    const matched = allBgm.filter(
      (p) => klasifikasiMoodBgm(path.basename(p), customMoods).mood === targetMood
    );
    if (matched.length) pool = matched;
  }

  if (cfg.variasi_anti_duplikat && pool.length > 1) {
    const seedKey = String(options?.seed || cfg.anti_duplikat_seed || path.basename(folderProyek));
    const digest = crypto.createHash("sha256").update(seedKey).digest();
    const idx = digest.readUInt32BE(0) % pool.length;
    return pool[idx];
  }
  return pool[0];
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

export function markVideoToolboxUnavailable(): void {
  if (cachedCaps) {
    cachedCaps = { ...cachedCaps, hasVideoToolbox: false };
  }
}

export async function deteksiKapabilitasFfmpeg(): Promise<FfmpegCapabilities> {
  if (cachedCaps) return cachedCaps;
  const ffmpegBin = resolveMediaBinary("ffmpeg");
  let encOut = "";
  let fltOut = "";
  let dmxOut = "";
  try {
    const [e, f, d] = await Promise.all([
      execFileAsync(ffmpegBin, ["-hide_banner", "-encoders"], { maxBuffer: 4 * 1024 * 1024 }),
      execFileAsync(ffmpegBin, ["-hide_banner", "-filters"], { maxBuffer: 4 * 1024 * 1024 }),
      execFileAsync(ffmpegBin, ["-hide_banner", "-demuxers"], { maxBuffer: 4 * 1024 * 1024 }),
    ]);
    encOut = e.stdout || "";
    fltOut = f.stdout || "";
    dmxOut = d.stdout || "";
  } catch {
    // fallback false
  }

  let hasVideoToolbox =
    process.platform === "darwin" && encOut.includes("h264_videotoolbox");
  if (hasVideoToolbox) {
    try {
      await execFileAsync(
        ffmpegBin,
        [
          "-v",
          "error",
          "-f",
          "lavfi",
          "-i",
          "color=c=black:s=64x64:d=0.04",
          "-frames:v",
          "1",
          "-c:v",
          "h264_videotoolbox",
          "-allow_sw",
          "1",
          "-f",
          "null",
          "-",
        ],
        { timeout: 5000 }
      );
    } catch {
      hasVideoToolbox = false;
    }
  }

  cachedCaps = {
    hasVideoToolbox,
    hasZscale: fltOut.includes("zscale"),
    hasTonemap: fltOut.includes("tonemap"),
    hasColorspace: /\bcolorspace\b/.test(fltOut),
    hasLibrsvg: dmxOut.includes("svg_pipe") || dmxOut.includes("librsvg"),
    hasAfftdn: fltOut.includes("afftdn"),
    hasSignalstats: fltOut.includes("signalstats"),
  };
  return cachedCaps;
}

export function buildLibx264EncoderConfig(cfg: KonfigurasiData): {
  useVideoToolbox: boolean;
  hwaccelInputArgs: string[];
  videoCodecArgs: string[];
  label: string;
} {
  const quality = cfg.render_quality_preset || "standar_1080p";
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

  return buildLibx264EncoderConfig(cfg);
}

export function jalankanPerintahBuffer(
  cmd: string,
  args: string[],
  timeoutMs = 25000
): Promise<Buffer> {
  const execCmd =
    cmd === "ffmpeg" || cmd === "ffprobe" ? resolveMediaBinary(cmd) : cmd;
  return new Promise((resolve, reject) => {
    execFile(
      execCmd,
      args,
      { encoding: "buffer", maxBuffer: 24 * 1024 * 1024, timeout: timeoutMs },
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

export async function probeAudioChannelCount(filePath: string): Promise<number | null> {
  try {
    const { stdout } = await jalankanPerintah(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "stream=channels",
        "-of",
        "default=nw=1:nk=1",
        filePath,
      ],
      undefined,
      { timeoutMs: 8000 }
    );
    const ch = parseInt(stdout.trim(), 10);
    return Number.isFinite(ch) ? ch : null;
  } catch {
    return null;
  }
}

export interface FrameVisualMetric {
  t: number;
  luma: number;
  motion: number;
  sharpness: number;
  centerSharpness: number;
  outerSharpness: number;
  shake: number;
  fx: number;
  fy: number;
}

export async function ekstrakFrameMetricsVideo(
  videoPath: string,
  cfg: KonfigurasiData,
  folderCache?: string
): Promise<FrameVisualMetric[]> {
  let cacheFile: string | null = null;
  if (folderCache && cfg.gunakan_cache) {
    try {
      const st = fs.statSync(videoPath);
      const key = crypto
        .createHash("sha256")
        .update(`${path.resolve(videoPath)}:${st.size}:${st.mtimeMs}:frames48_v1`)
        .digest("hex")
        .slice(0, 20);
      fs.mkdirSync(folderCache, { recursive: true });
      cacheFile = path.join(folderCache, `frames_${key}.json`);
      if (fs.existsSync(cacheFile)) {
        const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        if (Array.isArray(cached) && cached.length) return cached;
      }
    } catch {
      cacheFile = null;
    }
  }

  const W = 48;
  const H = 48;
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
  const frameMetrics: FrameVisualMetric[] = [];
  const cxMin = Math.floor(W * 0.2);
  const cxMax = Math.ceil(W * 0.8);
  const cyMin = Math.floor(H * 0.2);
  const cyMax = Math.ceil(H * 0.8);

  for (let f = 0; f < totalFrames; f++) {
    const off = f * frameSize;
    const prevOff = (f - 1) * frameSize;
    let sumLuma = 0;
    let sumDiff = 0;
    let sumGrad = 0;
    let sumCenterGrad = 0;
    let centerCount = 0;
    let sumOuterGrad = 0;
    let outerCount = 0;
    let globalChangedPx = 0;
    let wSum = 0;
    let wx = 0;
    let wy = 0;

    for (let y = 0; y < H; y++) {
      const inCy = y >= cyMin && y <= cyMax;
      for (let x = 0; x < W; x++) {
        const idx = off + y * W + x;
        const val = buf[idx];
        sumLuma += val;

        const gx = x + 1 < W ? Math.abs(val - buf[idx + 1]) : 0;
        const gy = y + 1 < H ? Math.abs(val - buf[idx + W]) : 0;
        const grad = (gx + gy) * 0.5;
        sumGrad += grad;

        if (inCy && x >= cxMin && x <= cxMax) {
          sumCenterGrad += grad;
          centerCount++;
        } else {
          sumOuterGrad += grad;
          outerCount++;
        }

        let diff = 0;
        if (f > 0) {
          diff = Math.abs(val - buf[prevOff + y * W + x]);
          sumDiff += diff;
          if (diff >= 12) globalChangedPx++;
        }

        const energy = grad * 0.65 + diff * 1.35;
        if (energy > 3) {
          wSum += energy;
          wx += ((x + 0.5) / W) * energy;
          wy += ((y + 0.5) / H) * energy;
        }
      }
    }

    const luma = sumLuma / frameSize / 255;
    const motion = f > 0 ? Math.min(1, sumDiff / frameSize / 28) : 0;
    const sharpness = Math.min(1, sumGrad / frameSize / 24);
    const centerSharpness = centerCount > 0 ? Math.min(1, sumCenterGrad / centerCount / 24) : sharpness;
    const outerSharpness = outerCount > 0 ? Math.min(1, sumOuterGrad / outerCount / 24) : sharpness;
    const globalChangedFrac = f > 0 ? globalChangedPx / frameSize : 0;
    // Whip-pan / camera shake: most of the frame shifts simultaneously while spatial detail drops
    const shake =
      f > 0 && motion > 0.25 && globalChangedFrac > 0.68
        ? Math.min(1, (globalChangedFrac - 0.5) * 1.6 + Math.max(0, 0.32 - sharpness) * 1.4)
        : 0;

    frameMetrics.push({
      t: Number((f / FPS).toFixed(3)),
      luma: Number(luma.toFixed(4)),
      motion: Number(motion.toFixed(4)),
      sharpness: Number(sharpness.toFixed(4)),
      centerSharpness: Number(centerSharpness.toFixed(4)),
      outerSharpness: Number(outerSharpness.toFixed(4)),
      shake: Number(shake.toFixed(4)),
      fx: Number((wSum > 0 ? wx / wSum : 0.5).toFixed(4)),
      fy: Number((wSum > 0 ? wy / wSum : 0.5).toFixed(4)),
    });
  }

  if (cacheFile && frameMetrics.length) {
    try {
      fs.writeFileSync(cacheFile, JSON.stringify(frameMetrics), "utf8");
    } catch {
      // ignore
    }
  }
  return frameMetrics;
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
      const trimFlag = cfg.auto_trim_edge_blur !== false ? 1 : 0;
      const key = crypto
        .createHash("sha256")
        .update(`${path.resolve(videoPath)}:${st.size}:${st.mtimeMs}:${unitSig}:v5:trim=${trimFlag}`)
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

  const frameMetrics = await ekstrakFrameMetricsVideo(videoPath, cfg, folderCache);

  const hasil: VisualUnitAnalysis[] = unitsVideo.map((u) => {
    const inUnitRaw = frameMetrics.filter((m) => m.t >= u.a - 0.15 && m.t <= u.b + 0.15);
    if (!inUnitRaw.length) {
      return {
        ...u,
        gerak: 0.55,
        gerak_awal: 0.55,
        peak_motion_offset: Number(u.a.toFixed(3)),
        peak_sharpness_offset: Number(u.a.toFixed(3)),
        sharpness_center: 0.65,
        shake_ratio: 0,
        is_unusable: false,
        kecemerlangan: 0.68,
        kontras_ketajaman: 0.68,
        focus_x: 0.5,
        focus_y: 0.5,
        jenis_bidikan: "medium",
        tags_visual: ["demo_jelas"],
      };
    }

    let uA = Number(u.a);
    let uB = Number(u.b);
    const isEdgeBad = (m: { shake: number; sharpness: number; luma: number }): boolean =>
      m.shake > 0.35 || m.sharpness < 0.14 || m.luma < 0.08;

    if (cfg.auto_trim_edge_blur !== false && inUnitRaw.length >= 4 && uB - uA >= 1.2) {
      const sorted = [...inUnitRaw].sort((x, y) => x.t - y.t);
      const minDur = 0.85;
      const maxEdgeTrim = 0.8;
      let trimStart = uA;
      let trimEnd = uB;

      // Trim consecutive shaky/blurry/dark frames at start edge
      for (let idx = 0; idx < sorted.length; idx++) {
        const m = sorted[idx];
        if (m.t < uA - 0.05) continue;
        if (m.t - uA > maxEdgeTrim) break;
        if (!isEdgeBad(m)) break;
        const candidateStart = Math.min(uA + maxEdgeTrim, sorted[idx + 1]?.t ?? m.t + 0.25);
        if (trimEnd - candidateStart >= minDur) {
          trimStart = Math.max(trimStart, candidateStart);
        } else {
          break;
        }
      }

      // Trim consecutive shaky/blurry/dark frames at end edge
      for (let idx = sorted.length - 1; idx >= 0; idx--) {
        const m = sorted[idx];
        if (m.t > uB + 0.05) continue;
        if (uB - m.t > maxEdgeTrim) break;
        if (!isEdgeBad(m)) break;
        const candidateEnd = Math.max(uB - maxEdgeTrim, sorted[idx - 1]?.t ?? m.t - 0.25);
        if (candidateEnd - trimStart >= minDur) {
          trimEnd = Math.min(trimEnd, candidateEnd);
        } else {
          break;
        }
      }

      if (trimEnd - trimStart >= minDur) {
        uA = Number(trimStart.toFixed(3));
        uB = Number(trimEnd.toFixed(3));
      }
    }

    const inUnitFiltered = frameMetrics.filter((m) => m.t >= uA - 0.12 && m.t <= uB + 0.12);
    const inUnit = inUnitFiltered.length ? inUnitFiltered : inUnitRaw;

    const avgMotion = inUnit.reduce((a, m) => a + m.motion, 0) / inUnit.length;
    const avgLuma = inUnit.reduce((a, m) => a + m.luma, 0) / inUnit.length;
    const avgSharp = inUnit.reduce((a, m) => a + m.sharpness, 0) / inUnit.length;
    const avgCenterSharp = inUnit.reduce((a, m) => a + m.centerSharpness, 0) / inUnit.length;
    const avgOuterSharp = inUnit.reduce((a, m) => a + m.outerSharpness, 0) / inUnit.length;
    const avgShake = inUnit.reduce((a, m) => a + m.shake, 0) / inUnit.length;
    const avgFx = inUnit.reduce((a, m) => a + m.fx, 0) / inUnit.length;
    const avgFy = inUnit.reduce((a, m) => a + m.fy, 0) / inUnit.length;

    // 1. Best dynamic & crisp action window (for Hook / Masalah / Demo)
    let bestMotionOffset = uA;
    let bestMotionScore = -1;
    let bestWinMotion = avgMotion;
    // 2. Best crisp & steady product-focus window (for Bukti / Solusi / Keinginan / CTA)
    let bestSharpOffset = uA;
    let bestSharpScore = -1;

    const maxOffset = Math.max(uA, uB - 1.0);
    for (let tCand = uA; tCand <= maxOffset + 0.01; tCand += 0.25) {
      const winFrames = inUnit.filter((m) => m.t >= tCand && m.t <= tCand + 0.65);
      if (!winFrames.length) continue;
      const wMot = winFrames.reduce((a, m) => a + m.motion, 0) / winFrames.length;
      const wShp = winFrames.reduce((a, m) => a + m.sharpness, 0) / winFrames.length;
      const wCtr = winFrames.reduce((a, m) => a + m.centerSharpness, 0) / winFrames.length;
      const wShk = winFrames.reduce((a, m) => a + m.shake, 0) / winFrames.length;

      const motScore = wMot * 0.62 + wShp * 0.38 - wShk * 0.55;
      if (motScore > bestMotionScore) {
        bestMotionScore = motScore;
        bestMotionOffset = Math.max(uA, tCand - 0.1);
        bestWinMotion = wMot;
      }

      const shpScore = wCtr * 0.55 + wShp * 0.35 - wShk * 0.65 - Math.max(0, wMot - 0.72) * 0.25;
      if (shpScore > bestSharpScore) {
        bestSharpScore = shpScore;
        bestSharpOffset = Math.max(uA, tCand - 0.05);
      }
    }

    // Penalize overly dark (<0.18) or blown-out (>0.90) exposure
    let expScore = 1 - Math.abs(avgLuma - 0.52) * 1.35;
    if (avgLuma < 0.16 || avgLuma > 0.91) expScore *= 0.6;
    const kecemerlangan = Number(Math.max(0.15, Math.min(0.98, expScore)).toFixed(3));
    const gerak = Number(Math.max(0.12, Math.min(0.98, 0.2 + avgMotion * 0.85)).toFixed(3));
    const gerakAwal = Number(Math.max(0.12, Math.min(0.98, 0.2 + bestWinMotion * 0.85)).toFixed(3));
    const kontrasKetajaman = Number(
      Math.max(0.15, Math.min(0.98, 0.22 + avgSharp * 0.82)).toFixed(3)
    );
    const sharpnessCenter = Number(
      Math.max(0.15, Math.min(0.98, 0.22 + avgCenterSharp * 0.82)).toFixed(3)
    );
    const shakeRatio = Number(Math.max(0, Math.min(1, avgShake)).toFixed(3));

    const isUnusable =
      avgLuma < 0.09 ||
      avgLuma > 0.94 ||
      avgSharp < 0.12 ||
      shakeRatio > 0.72;

    let jenisBidikan = "medium";
    const centerRatio = avgCenterSharp / Math.max(0.05, avgOuterSharp);
    if (gerak >= 0.58 && shakeRatio < 0.6) {
      jenisBidikan = "action";
    } else if (
      (centerRatio >= 1.18 && sharpnessCenter >= 0.48) ||
      (kontrasKetajaman >= 0.6 && gerak < 0.52)
    ) {
      jenisBidikan = "close-up";
    } else if (gerak < 0.35 && sharpnessCenter < 0.44) {
      jenisBidikan = "wide";
    }

    const motionVar =
      inUnit.reduce((a, m) => a + Math.pow(m.motion - avgMotion, 2), 0) / inUnit.length;
    const tagsVisual: string[] = [];
    if (gerak >= 0.56 || gerakAwal >= 0.64) tagsVisual.push("gerak_tinggi");
    if (motionVar >= 0.012 || gerakAwal >= 0.7) tagsVisual.push("aksi_cepat");
    if ((kontrasKetajaman >= 0.58 || centerRatio >= 1.18) && gerak < 0.56) {
      tagsVisual.push("close_up_tajam");
    }
    if (centerRatio >= 1.2) tagsVisual.push("fokus_tengah");
    if (avgLuma >= 0.4 && avgLuma <= 0.78) tagsVisual.push("cerah");
    if (gerak >= 0.4 && kontrasKetajaman >= 0.52 && !isUnusable) tagsVisual.push("demo_jelas");
    if (isUnusable) tagsVisual.push("kurang_layak");

    return {
      ...u,
      a: uA,
      b: uB,
      durasi: Number(Math.max(0.2, uB - uA).toFixed(3)),
      gerak,
      gerak_awal: gerakAwal,
      peak_motion_offset: Number(bestMotionOffset.toFixed(3)),
      peak_sharpness_offset: Number(bestSharpOffset.toFixed(3)),
      sharpness_center: sharpnessCenter,
      shake_ratio: shakeRatio,
      is_unusable: isUnusable,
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

export function remapTimestampAfterTrim(
  t: number,
  keepSegments: Array<[number, number]>
): number {
  if (!keepSegments.length) return Number(Math.max(0, t).toFixed(4));
  let acc = 0;
  for (const [a, b] of keepSegments) {
    if (t <= a) return Number(acc.toFixed(4));
    if (t <= b) return Number((acc + (t - a)).toFixed(4));
    acc += Math.max(0, b - a);
  }
  return Number(acc.toFixed(4));
}

export async function preprosesAudioUntukTranskrip(
  audioPath: string,
  folderCache?: string
): Promise<string> {
  if (!audioPath || !fs.existsSync(audioPath)) return audioPath;
  try {
    const st = fs.statSync(audioPath);
    if (st.size < 256) return audioPath;
    const key = crypto
      .createHash("sha256")
      .update(`${path.resolve(audioPath)}:${st.size}:${st.mtimeMs}:stt_prep_v1`)
      .digest("hex")
      .slice(0, 20);
    const cacheDir = folderCache || path.join(os.tmpdir(), "clipcut_stt_cache");
    fs.mkdirSync(cacheDir, { recursive: true });
    const outWav = path.join(cacheDir, `stt_clean_${key}.wav`);
    if (fs.existsSync(outWav) && fs.statSync(outWav).size > 2000) {
      return outWav;
    }

    const caps = await deteksiKapabilitasFfmpeg();
    const afChain = [
      "highpass=f=85",
      "lowpass=f=7500",
      caps.hasAfftdn ? "afftdn=nf=-25" : "",
      "loudnorm=I=-16:TP=-1.5:LRA=11",
    ]
      .filter(Boolean)
      .join(",");

    await jalankanPerintah("ffmpeg", [
      "-y",
      "-i",
      audioPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-af",
      afChain,
      "-c:a",
      "pcm_s16le",
      outWav,
    ]);
    if (fs.existsSync(outWav) && fs.statSync(outWav).size > 2000) {
      return outWav;
    }
  } catch {
    // Graceful fallback to raw audio (e.g. small test fixtures or unsupported codecs)
  }
  return audioPath;
}

export async function cekAudioStreamsVideo(videoPath: string): Promise<number> {
  if (!videoPath || !fs.existsSync(videoPath)) return 0;
  try {
    const { stdout } = await jalankanPerintah("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "a",
      "-show_entries",
      "stream=index",
      "-of",
      "csv=p=0",
      videoPath,
    ]);
    return stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean).length;
  } catch {
    return 0;
  }
}

export async function stripAudioFromVideoLossless(
  videoPath: string
): Promise<{ stripped: boolean; reason?: string }> {
  if (!videoPath || !fs.existsSync(videoPath)) {
    return { stripped: false, reason: "missing_file" };
  }
  let tmpPath = "";
  try {
    const st = fs.statSync(videoPath);
    if (!st.isFile() || st.size < 256) {
      return { stripped: false, reason: "file_too_small" };
    }
    const audioCount = await cekAudioStreamsVideo(videoPath);
    if (audioCount <= 0) {
      return { stripped: false, reason: "no_audio_stream" };
    }
    const dir = path.dirname(videoPath);
    const ext = path.extname(videoPath) || ".mp4";
    const base = path.basename(videoPath, ext);
    tmpPath = path.join(dir, `.${base}_noaudio_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${ext}`);

    await jalankanPerintah("ffmpeg", [
      "-y",
      "-i",
      videoPath,
      "-map",
      "0:v",
      "-c:v",
      "copy",
      "-an",
      "-movflags",
      "+faststart",
      tmpPath,
    ]);

    if (!fs.existsSync(tmpPath) || fs.statSync(tmpPath).size < 256) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
      return { stripped: false, reason: "empty_output" };
    }

    const outAudioCount = await cekAudioStreamsVideo(tmpPath);
    if (outAudioCount > 0) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
      return { stripped: false, reason: "strip_incomplete" };
    }

    fs.renameSync(tmpPath, videoPath);
    return { stripped: true };
  } catch (err: any) {
    try {
      if (tmpPath && fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    return { stripped: false, reason: err?.message || "ffmpeg_failed" };
  }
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
  keepSegments: Array<[number, number]>;
}> {
  const { fileAudio, durAudio, folderCache, cfg } = params;
  const fullKeep: Array<[number, number]> = durAudio > 0 ? [[0, Number(durAudio.toFixed(4))]] : [];
  if (!cfg.trim_hening_vo || durAudio < 2.2) {
    return {
      audioEfektif: fileAudio,
      durasiEfektif: durAudio,
      diTrim: false,
      detikDibuang: 0,
      keepSegments: fullKeep,
    };
  }

  let cacheWav: string | null;
  let cacheMeta: string | null;
  try {
    const st = fs.statSync(fileAudio);
    const key = crypto
      .createHash("sha256")
      .update(`${path.resolve(fileAudio)}:${st.size}:${st.mtimeMs}:trim_v5`)
      .digest("hex")
      .slice(0, 20);
    fs.mkdirSync(folderCache, { recursive: true });
    cacheWav = path.join(folderCache, `vo_rapi_${key}.wav`);
    cacheMeta = `${cacheWav}.meta.json`;
    if (fs.existsSync(cacheWav) && fs.statSync(cacheWav).size > 2000 && fs.existsSync(cacheMeta)) {
      const durTrim = await durasiFile(cacheWav);
      const saved = Math.max(0, Number((durAudio - durTrim).toFixed(2)));
      let cachedKeep: Array<[number, number]> = fullKeep;
      try {
        const meta = JSON.parse(fs.readFileSync(cacheMeta, "utf8"));
        if (Array.isArray(meta?.keepSegments)) cachedKeep = meta.keepSegments;
      } catch {
        // ignore
      }
      return {
        audioEfektif: cacheWav,
        durasiEfektif: Number(durTrim.toFixed(4)),
        diTrim: saved > 0.05,
        detikDibuang: saved,
        keepSegments: cachedKeep,
      };
    }
  } catch {
    cacheWav = null;
    cacheMeta = null;
  }

  // Use a strict -44dB dead-silence floor so quiet syllables, breaths, and soft endings are never cut
  const silences = await deteksiJedaAudio(fileAudio, durAudio, { noiseDb: -44, minDur: 0.22 });
  if (!silences.length) {
    return {
      audioEfektif: fileAudio,
      durasiEfektif: durAudio,
      diTrim: false,
      detikDibuang: 0,
      keepSegments: fullKeep,
    };
  }

  // Non-destructive dead-air trimming:
  // - Trim leading dead silence (>0.22s), preserving 55ms pre-roll before speech onset
  // - Only trim long trailing dead silence (>0.45s), keeping 220ms tail margin so endings never chop
  // - Only compress genuinely long internal pauses (>0.58s) down to ~0.26s, leaving natural pauses untouched
  const keep: Array<[number, number]> = [];
  let cursor = 0;
  let totalTrimmed = 0;
  let trimmedLeading = false;

  for (const sil of silences) {
    const sStart = Math.max(cursor, sil.start);
    const sEnd = Math.min(durAudio, sil.end);
    const sLen = sEnd - sStart;
    const isLeading = sStart <= 0.05;
    const isTrailing = sEnd >= durAudio - 0.04;

    if (isLeading && sLen > 0.22) {
      const newStart = Math.max(0, sEnd - 0.055);
      if (newStart > cursor + 0.08) {
        totalTrimmed += newStart - cursor;
        cursor = newStart;
        trimmedLeading = true;
      }
    } else if (isTrailing && sLen > 0.45) {
      const segEnd = Math.min(durAudio, sStart + 0.22);
      if (segEnd - cursor > 0.05) keep.push([cursor, segEnd]);
      totalTrimmed += durAudio - segEnd;
      cursor = durAudio;
    } else if (!isLeading && !isTrailing && sLen > 0.58) {
      const keepBefore = Math.min(sEnd, sStart + 0.13);
      if (keepBefore - cursor > 0.05) keep.push([cursor, keepBefore]);
      const resumeAt = Math.max(keepBefore, sEnd - 0.13);
      totalTrimmed += resumeAt - keepBefore;
      cursor = resumeAt;
    }
  }
  if (durAudio - cursor > 0.005) {
    keep.push([cursor, durAudio]);
  }

  const maxAllowedTrim = Math.max(2.0, durAudio * 0.15);
  const minTrimTotal = trimmedLeading ? 0.08 : 0.24;
  if (
    totalTrimmed < minTrimTotal ||
    totalTrimmed > maxAllowedTrim ||
    !keep.length ||
    keep.length > 36 ||
    !cacheWav
  ) {
    return {
      audioEfektif: fileAudio,
      durasiEfektif: durAudio,
      diTrim: false,
      detikDibuang: 0,
      keepSegments: fullKeep,
    };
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
    if (cacheMeta) {
      try {
        fs.writeFileSync(cacheMeta, JSON.stringify({ keepSegments: keep }), "utf8");
      } catch {
        // ignore
      }
    }
    return {
      audioEfektif: cacheWav,
      durasiEfektif: Number(durTrim.toFixed(4)),
      diTrim: saved > 0.15,
      detikDibuang: saved,
      keepSegments: keep,
    };
  } catch {
    return {
      audioEfektif: fileAudio,
      durasiEfektif: durAudio,
      diTrim: false,
      detikDibuang: 0,
      keepSegments: fullKeep,
    };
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
      resolveMediaBinary("ffmpeg"),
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
