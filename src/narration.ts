import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { snapWaktu } from "./config.js";
import {
  deteksiJedaAudio,
  deteksiPuncakEnergiVo,
  jalankanPerintah,
} from "./ffmpeg.js";
import type { InfoProyek, KonfigurasiData, PeranAlur, WordTiming } from "./types.js";

const execFileAsync = promisify(execFile);

export const PERAN_URUT: PeranAlur[] = [
  "Hook",
  "Masalah",
  "Solusi",
  "Bukti",
  "Keinginan",
  "CTA",
];

const KATA_HUBUNG_PISAH = new Set([
  "tapi",
  "tetapi",
  "namun",
  "sedangkan",
  "padahal",
  "dan",
  "lalu",
  "kemudian",
  "sehingga",
  "karena",
]);

function bersihkanKata(teks: string): string {
  return teks.toLowerCase().replace(/^[^\w]+|[^\w]+$/g, "");
}

export function muatKataKunci(pathKataKunci: string): Record<string, any> {
  if (!fs.existsSync(pathKataKunci)) {
    throw new Error(`File kata_kunci.json tidak ditemukan: ${pathKataKunci}`);
  }
  const data = JSON.parse(fs.readFileSync(pathKataKunci, "utf8"));
  if (!data.peran_alur || !data.label_bukti) {
    throw new Error("Format kata_kunci.json harus memiliki 'peran_alur' dan 'label_bukti'.");
  }
  return data;
}

export function ekstrakLabelBukti(
  teksAsli: string,
  kataKunci: Record<string, any>,
  daftarBuktiProyek?: string[] | null
): string[] {
  const teksRendah = teksAsli.toLowerCase();
  const kataSet = new Set(
    teksRendah
      .split(/\s+/)
      .map(bersihkanKata)
      .filter(Boolean)
  );
  const terdeteksi: string[] = [];

  for (const [label, daftar] of Object.entries<string[]>(kataKunci.label_bukti || {})) {
    let cocok = false;
    for (const pola of daftar) {
      const p = pola.toLowerCase().trim();
      if (p.includes(" ")) {
        if (teksRendah.includes(p)) {
          cocok = true;
          break;
        }
      } else if (kataSet.has(p)) {
        cocok = true;
        break;
      }
    }
    if (cocok && !terdeteksi.includes(label)) {
      terdeteksi.push(label);
    }
  }

  for (const item of daftarBuktiProyek || []) {
    const norm = item.trim().toLowerCase();
    if (!norm) continue;
    const tokenItem = norm
      .split(/\s+/)
      .map(bersihkanKata)
      .filter((t) => t.length >= 4);
    let cocokItem = teksRendah.includes(norm);
    if (!cocokItem && tokenItem.length) {
      const butuh = Math.min(2, tokenItem.length);
      const jml = tokenItem.filter((t) => kataSet.has(t)).length;
      cocokItem = jml >= butuh;
    }
    if (cocokItem && !terdeteksi.includes(item)) {
      terdeteksi.push(item);
    }
  }
  return terdeteksi;
}

function skorPeranAturan(
  teksAsli: string,
  indeks: number,
  totalSlot: number,
  posRel: number,
  labelBukti: string[],
  kataKunci: Record<string, any>
): Record<PeranAlur, number> {
  const teksRendah = teksAsli.toLowerCase();
  const kataSet = new Set(
    teksRendah
      .split(/\s+/)
      .map(bersihkanKata)
      .filter(Boolean)
  );
  const aturanPeran = kataKunci.peran_alur || {};
  const skor: Record<string, number> = {};
  let cocokMasalah = 0;

  for (const peran of PERAN_URUT) {
    const konfig = aturanPeran[peran] || {};
    let val = 0;
    let jmlCocok = 0;

    for (const frasa of konfig.frasa_kunci || []) {
      if (teksRendah.includes(String(frasa).toLowerCase())) {
        val += 2.2;
        jmlCocok++;
      }
    }
    for (const kata of konfig.kata_kunci || []) {
      if (kataSet.has(String(kata).toLowerCase())) {
        val += 1.2;
        jmlCocok++;
      }
    }
    if (peran === "Masalah") cocokMasalah = jmlCocok;

    const posRange = konfig.posisi_ideal || [0, 1];
    const pMin = Number(posRange[0]);
    const pMax = Number(posRange[1]);
    if (posRel >= pMin && posRel <= pMax) {
      val += 1.5;
    } else {
      const jarak = posRel < pMin ? pMin - posRel : posRel - pMax;
      val += Math.max(-1.5, 0.4 - jarak * 3.5);
    }

    if (peran === "Hook") {
      if (indeks === 0) {
        val += 2.2;
        if (teksAsli.includes("?") || teksAsli.includes("!")) val += 0.85;
        if (/\d+/.test(teksAsli)) val += 0.55;
        if (/\b(jangan|stop|rugi|nyesel|ternyata|pantesan|rahasia)\b/i.test(teksRendah)) {
          val += 0.75;
        }
      } else {
        val -= 2.5;
      }
    }

    if (peran === "Bukti" && labelBukti.length && cocokMasalah === 0) {
      const buktiNonCta = labelBukti.filter((lb) => lb !== "ajakan_pembelian");
      if (buktiNonCta.length) {
        val += Math.min(1.5, 0.5 * buktiNonCta.length);
      }
    }

    if (peran === "CTA") {
      if (indeks === totalSlot - 1 && posRel >= 0.7) val += 0.8;
      if (/\b(cek|klik|tap|pencet|checkout|order|beli|follow|ikuti|simpan|keranjang|kranjang)\b/i.test(teksRendah)) {
        val += 0.55;
      }
      if (/\b(mumpung|selagi|promo|diskon|gratis|biar|supaya|stok|terbatas|hemat|garansi)\b/i.test(teksRendah)) {
        val += 0.35;
      }
    }

    skor[peran] = val;
  }

  return skor as Record<PeranAlur, number>;
}

function klasifikasiPeranAturan(
  slots: Array<{ mulai: number; akhir: number; teks_asli: string; label_bukti: string[] }>,
  durAudio: number,
  kataKunci: Record<string, any>
): PeranAlur[] {
  const n = slots.length;
  if (!n) return [];

  const tabelSkor = slots.map((s, i) => {
    const posRel = ((s.mulai + s.akhir) / 2) / Math.max(durAudio, 1e-6);
    return skorPeranAturan(s.teks_asli, i, n, posRel, s.label_bukti, kataKunci);
  });

  const idxPeran: Record<PeranAlur, number> = {
    Hook: 0,
    Masalah: 1,
    Solusi: 2,
    Bukti: 3,
    Keinginan: 4,
    CTA: 5,
  };

  const dp: Array<Record<PeranAlur, number>> = [{ ...tabelSkor[0] }];
  const back: Array<Record<string, PeranAlur>> = [{}];

  for (let i = 1; i < n; i++) {
    const dpI: Record<string, number> = {};
    const backI: Record<string, PeranAlur> = {};
    for (const pCurr of PERAN_URUT) {
      let bestVal = -1e9;
      let bestPrev: PeranAlur = PERAN_URUT[0];
      for (const pPrev of PERAN_URUT) {
        const step = idxPeran[pCurr] - idxPeran[pPrev];
        let trans: number;
        if (step === 0) trans = pCurr !== "Hook" ? 0.25 : -2.0;
        else if (step === 1) trans = 0.65;
        else if (step === 2) trans = 0.2;
        else if (step > 2) trans = 0.0;
        else trans = -1.2 * Math.abs(step);

        const kandidat = dp[i - 1][pPrev] + trans + tabelSkor[i][pCurr];
        if (kandidat > bestVal) {
          bestVal = kandidat;
          bestPrev = pPrev;
        }
      }
      dpI[pCurr] = bestVal;
      backI[pCurr] = bestPrev;
    }
    dp.push(dpI as Record<PeranAlur, number>);
    back.push(backI);
  }

  let terakhir: PeranAlur = PERAN_URUT[0];
  let maxEnd = -1e9;
  for (const p of PERAN_URUT) {
    if (dp[n - 1][p] > maxEnd) {
      maxEnd = dp[n - 1][p];
      terakhir = p;
    }
  }
  const urutan: PeranAlur[] = [terakhir];
  for (let i = n - 1; i > 0; i--) {
    urutan.push(back[i][urutan[urutan.length - 1]]);
  }
  urutan.reverse();
  return urutan;
}

async function klasifikasiPeranLlm(
  slots: Array<{ mulai: number; akhir: number; teks_asli: string }>,
  cfg: KonfigurasiData,
  infoProyek?: InfoProyek | null
): Promise<PeranAlur[] | null> {
  const apiKey = (process.env[cfg.llm_api_key_env] || "").trim();
  if (!cfg.gunakan_llm || !apiKey) return null;
  try {
    const daftarTeks = slots.map((s, i) => ({
      indeks: i,
      waktu: `${s.mulai.toFixed(2)}-${s.akhir.toFixed(2)}`,
      teks: s.teks_asli,
    }));
    const produk = infoProyek?.nama_produk || "produk affiliate";
    const prompt =
      `Klasifikasikan setiap segmen voice over untuk '${produk}' ke tepat satu peran dari: ` +
      `${PERAN_URUT.join(", ")}. Balas hanya JSON array string berurutan sepanjang ${slots.length}.\n` +
      `Segmen: ${JSON.stringify(daftarTeks)}`;

    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.llm_model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.0,
      }),
    });
    if (!res.ok) return null;
    const body: any = await res.json();
    const konten = String(body?.choices?.[0]?.message?.content || "").trim();
    const match = konten.match(/\[[\s\S]*\]/);
    const hasil = JSON.parse(match ? match[0] : konten);
    if (
      Array.isArray(hasil) &&
      hasil.length === slots.length &&
      hasil.every((x) => PERAN_URUT.includes(x))
    ) {
      return hasil as PeranAlur[];
    }
  } catch {
    return null;
  }
  return null;
}

function parseSrtBlocks(rawText: string): Array<{ start: number; end: number; text: string }> {
  const blocks = rawText.trim().split(/\r?\n\s*\r?\n/);
  const out: Array<{ start: number; end: number; text: string }> = [];
  const toSec = (ts: string): number => {
    const m = ts.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!m) return 0;
    return (
      parseInt(m[1], 10) * 3600 +
      parseInt(m[2], 10) * 60 +
      parseInt(m[3], 10) +
      parseInt(m[4], 10) / 1000
    );
  };
  for (const blk of blocks) {
    const lines = blk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const tsLineIdx = lines.findIndex((l) => l.includes("-->"));
    if (tsLineIdx === -1) continue;
    const [aStr, bStr] = lines[tsLineIdx].split("-->");
    const text = lines.slice(tsLineIdx + 1).join(" ").trim();
    if (!text) continue;
    out.push({ start: toSec(aStr), end: toSec(bStr), text });
  }
  return out;
}

function pecahKalimatSkrip(skripTeks: string): string[] {
  const cleaned = skripTeks
    .replace(/\[\d+\s+[^\]]+\]\s*/g, "")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [];

  // Split by sentence punctuation first
  const rawSentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const clauses: string[] = [];
  for (const sent of rawSentences) {
    const words = sent.split(/\s+/);
    if (words.length <= 10) {
      clauses.push(sent);
      continue;
    }
    // Split long sentences by comma or conjunction
    let buf: string[] = [];
    for (let i = 0; i < words.length; i++) {
      buf.push(words[i]);
      const isComma = /[,;:]$/.test(words[i]) && buf.length >= 3;
      const nextIsConj =
        i + 1 < words.length &&
        buf.length >= 4 &&
        KATA_HUBUNG_PISAH.has(bersihkanKata(words[i + 1]));
      if ((isComma || nextIsConj) && words.length - i > 2) {
        clauses.push(buf.join(" "));
        buf = [];
      }
    }
    if (buf.length) clauses.push(buf.join(" "));
  }
  return clauses.filter(Boolean);
}

async function cariBinaryWhisper(): Promise<{ cmd: string; jenis: "whisper-cli" | "mlx" | "python-whisper" } | null> {
  const kandidat: Array<{ cmd: string; jenis: "whisper-cli" | "mlx" | "python-whisper" }> = [
    { cmd: "whisper-cli", jenis: "whisper-cli" },
    { cmd: "/opt/homebrew/bin/whisper-cli", jenis: "whisper-cli" },
    { cmd: "/usr/local/bin/whisper-cli", jenis: "whisper-cli" },
    { cmd: "whisper-cpp", jenis: "whisper-cli" },
    { cmd: "/opt/homebrew/bin/whisper-cpp", jenis: "whisper-cli" },
    { cmd: "mlx_whisper", jenis: "mlx" },
    { cmd: "/opt/homebrew/bin/mlx_whisper", jenis: "mlx" },
    { cmd: "whisper", jenis: "python-whisper" },
  ];
  for (const item of kandidat) {
    try {
      if (item.cmd.startsWith("/")) {
        if (fs.existsSync(item.cmd)) return item;
      } else {
        await execFileAsync("which", [item.cmd], { timeout: 1500 });
        return item;
      }
    } catch {
      // try next
    }
  }
  return null;
}

interface WhisperResult {
  segments: Array<{ start: number; end: number; text: string; words?: WordTiming[] }>;
}

async function transkripWhisperLokal(
  fileAudio: string,
  cfg: KonfigurasiData,
  folderCache?: string
): Promise<WhisperResult | null> {
  if (!cfg.whisper_lokal) return null;
  const bin = await cariBinaryWhisper();
  if (!bin) return null;

  const workDir = folderCache || os.tmpdir();
  fs.mkdirSync(workDir, { recursive: true });
  const baseName = `whisper_${Date.now()}`;
  const wavTmp = path.join(workDir, `${baseName}.wav`);
  const outPrefix = path.join(workDir, `${baseName}_out`);

  try {
    // Convert to 16kHz mono wav for whisper-cli compatibility
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-i",
      fileAudio,
      "-ar",
      "16000",
      "-ac",
      "1",
      "-c:a",
      "pcm_s16le",
      wavTmp,
    ]);

    if (bin.jenis === "mlx" || bin.jenis === "python-whisper") {
      await execFileAsync(
        bin.cmd,
        [
          wavTmp,
          "--language",
          cfg.bahasa || "id",
          "--word_timestamps",
          "True",
          "--output_format",
          "json",
          "--output_dir",
          workDir,
        ],
        { timeout: 60000, maxBuffer: 16 * 1024 * 1024 }
      );
      const jsonPath = path.join(workDir, `${baseName}.json`);
      if (fs.existsSync(jsonPath)) {
        const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
        fs.rmSync(jsonPath, { force: true });
        if (Array.isArray(parsed?.segments) && parsed.segments.length) {
          return {
            segments: parsed.segments.map((s: any) => ({
              start: Number(s.start || 0),
              end: Number(s.end || 0),
              text: String(s.text || "").trim(),
              words: Array.isArray(s.words)
                ? s.words.map((w: any) => ({
                    kata: String(w.word || w.text || "").trim(),
                    mulai: Number(w.start || 0),
                    akhir: Number(w.end || 0),
                  }))
                : undefined,
            })),
          };
        }
      }
    } else {
      // whisper-cli (whisper.cpp)
      const modelCandidates = [
        cfg.whisper_model,
        path.join(os.homedir(), ".cache", "whisper", `ggml-${cfg.whisper_model || "small"}.bin`),
        `/opt/homebrew/share/whisper-cpp/ggml-${cfg.whisper_model || "small"}.bin`,
        path.join(os.homedir(), "models", `ggml-${cfg.whisper_model || "small"}.bin`),
      ].filter((p) => p && fs.existsSync(p));
      if (!modelCandidates.length) return null;

      await execFileAsync(
        bin.cmd,
        [
          "-m",
          modelCandidates[0],
          "-l",
          cfg.bahasa || "id",
          "-f",
          wavTmp,
          "-ojf",
          "-of",
          outPrefix,
        ],
        { timeout: 60000, maxBuffer: 16 * 1024 * 1024 }
      );
      const jsonPath = `${outPrefix}.json`;
      if (fs.existsSync(jsonPath)) {
        const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
        fs.rmSync(jsonPath, { force: true });
        const segs = parsed?.transcription || [];
        if (Array.isArray(segs) && segs.length) {
          return {
            segments: segs.map((s: any) => ({
              start: Number((s.offsets?.from || 0) / 1000),
              end: Number((s.offsets?.to || 0) / 1000),
              text: String(s.text || "").trim(),
            })),
          };
        }
      }
    }
  } catch {
    return null;
  } finally {
    fs.rmSync(wavTmp, { force: true });
  }
  return null;
}

function snapKeJedaTerdekat(
  target: number,
  silences: Array<{ start: number; end: number }>,
  minT: number,
  maxT: number,
  toleransi = 0.55
): number {
  let best = target;
  let bestDist = toleransi;
  for (const s of silences) {
    const mid = (s.start + s.end) / 2;
    if (mid <= minT || mid >= maxT) continue;
    const dist = Math.abs(mid - target);
    if (dist < bestDist) {
      bestDist = dist;
      best = mid;
    }
  }
  return best;
}

function selaraskanBatasKeBeat(
  t: number,
  beats: number[],
  minT: number,
  maxT: number,
  toleransi = 0.14
): number {
  if (!beats.length) return t;
  let best = t;
  let bestDist = toleransi;
  for (const b of beats) {
    if (b <= minT || b >= maxT) continue;
    const d = Math.abs(b - t);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

function bangunWordTimingsSilabel(teks: string, a: number, b: number): WordTiming[] {
  const words = teks.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const durSlot = Math.max(b - a, 1e-6);
  const weights = words.map((w) => Math.max(2, w.replace(/[^A-Za-z0-9]/g, "").length));
  const totalW = weights.reduce((acc, v) => acc + v, 0);
  let cur = a;
  return words.map((w, wi) => {
    const wd = wi === words.length - 1 ? b - cur : (weights[wi] / totalW) * durSlot;
    const mulai = Number(cur.toFixed(3));
    const akhir = Number(Math.min(b, cur + Math.max(0.05, wd)).toFixed(3));
    cur = akhir;
    return { kata: w, mulai, akhir };
  });
}

export async function analisisNarasi(params: {
  fileAudio: string;
  durAudio: number;
  cfg: KonfigurasiData;
  infoProyek?: InfoProyek | null;
  skripTeks?: string;
  skripPath?: string | null;
  beatsBgm?: number[];
  folderCache?: string;
}): Promise<Array<Record<string, any>>> {
  const {
    fileAudio,
    durAudio,
    cfg,
    infoProyek,
    skripTeks = "",
    skripPath,
    beatsBgm = [],
    folderCache,
  } = params;
  const kataKunci = muatKataKunci(cfg.path_kata_kunci);
  const daftarBuktiProyek = infoProyek?.daftar_bukti || [];

  const [silences, vocalPeaks] = await Promise.all([
    deteksiJedaAudio(fileAudio, durAudio),
    deteksiPuncakEnergiVo(fileAudio),
  ]);

  let rawSlots: Array<{
    mulai: number;
    akhir: number;
    teks_asli: string;
    words?: WordTiming[];
  }> = [];

  if (skripPath && skripPath.toLowerCase().endsWith(".srt") && skripTeks.trim()) {
    const srt = parseSrtBlocks(skripTeks);
    if (srt.length) {
      rawSlots = srt.map((b, idx) => ({
        mulai: idx === 0 ? 0 : b.start,
        akhir: idx === srt.length - 1 ? durAudio : b.end,
        teks_asli: b.text,
      }));
    }
  }

  // Optional local MacBook Whisper transcription when no SRT is provided
  let whisperRes: WhisperResult | null = null;
  if (!rawSlots.length) {
    whisperRes = await transkripWhisperLokal(fileAudio, cfg, folderCache);
  }

  if (!rawSlots.length) {
    const clauses = pecahKalimatSkrip(skripTeks);
    if (clauses.length >= 2) {
      // Distribute duration proportionally by syllable weight, then snap to real VO pauses!
      const weights = clauses.map((c) => Math.max(3, c.replace(/\s+/g, "").length));
      const totalWeight = weights.reduce((a, b) => a + b, 0);
      let t = 0;
      for (let i = 0; i < clauses.length; i++) {
        let durProp = (weights[i] / totalWeight) * durAudio;
        if (i === 0) {
          durProp = Math.max(cfg.durasi_hook_min, Math.min(cfg.durasi_hook_maks, durProp));
        }
        const sisaMin = Math.max(0.45, (clauses.length - 1 - i) * 0.7);
        const propAkhir = i === clauses.length - 1 ? durAudio : Math.min(durAudio - sisaMin, t + durProp);
        const snappedAkhir =
          i === clauses.length - 1
            ? durAudio
            : snapKeJedaTerdekat(
                propAkhir,
                silences,
                t + (i === 0 ? cfg.durasi_hook_min : 0.7),
                Math.min(
                  durAudio - sisaMin,
                  i === 0 ? t + cfg.durasi_hook_maks : propAkhir + 0.65
                ),
                0.6
              );

        rawSlots.push({
          mulai: t,
          akhir: Math.max(t + 0.45, snappedAkhir),
          teks_asli: clauses[i],
        });
        t = rawSlots[rawSlots.length - 1].akhir;
      }
      if (rawSlots.length) {
        rawSlots[rawSlots.length - 1].akhir = durAudio;
      }
    } else if (whisperRes && whisperRes.segments.length >= 2) {
      rawSlots = whisperRes.segments.map((seg, idx) => ({
        mulai: idx === 0 ? 0 : seg.start,
        akhir: idx === whisperRes!.segments.length - 1 ? durAudio : seg.end,
        teks_asli: seg.text || clauses[0] || "Segmen produk affiliate",
        words: seg.words,
      }));
    } else {
      // No script or single line without Whisper: detect speech pauses via ffmpeg silencedetect + vocal peaks
      const boundaries: number[] = [0];
      for (const sil of silences) {
        const mid = (sil.start + sil.end) / 2;
        if (mid - boundaries[boundaries.length - 1] >= cfg.rentang_slot_min && durAudio - mid >= 1.0) {
          if (boundaries.length === 1 && mid > cfg.durasi_hook_maks) {
            boundaries.push(Math.min(cfg.durasi_hook_maks, 2.5));
          }
          if (mid - boundaries[boundaries.length - 1] >= cfg.rentang_slot_min) {
            boundaries.push(mid);
          }
        }
      }
      boundaries.push(durAudio);

      const refined: Array<[number, number]> = [];
      for (let i = 0; i < boundaries.length - 1; i++) {
        let a = boundaries[i];
        const b = boundaries[i + 1];
        if (i === 0 && b - a > cfg.durasi_hook_maks) {
          const hookEnd = Math.min(cfg.durasi_hook_maks, 2.4);
          refined.push([a, hookEnd]);
          a = hookEnd;
        }
        const dur = b - a;
        const maxDur = cfg.rentang_slot_maks;
        const n = Math.max(1, Math.ceil(dur / Math.min(2.6, maxDur)));
        for (let k = 0; k < n; k++) {
          refined.push([a + (dur * k) / n, a + (dur * (k + 1)) / n]);
        }
      }

      const defaultTexts = [
        clauses[0] || "Pernah ngalamin masalah ini juga?",
        "Sering banget produk biasa cepat rusak dan kurang nyaman.",
        `Ini dia solusi terbaik${infoProyek?.nama_produk ? ` ${infoProyek.nama_produk}` : ""}.`,
        "Lihat detail bahan, jahitan, dan kualitasnya yang kuat.",
        "Dipakai seharian tetap rapi, nyaman, dan percaya diri.",
        "Cek keranjang kiri bawah sekarang mumpung masih promo!",
      ];
      rawSlots = refined.map(([a, b], idx) => ({
        mulai: a,
        akhir: b,
        teks_asli:
          clauses.length === 1 && idx === 0
            ? clauses[0]
            : defaultTexts[Math.min(idx, defaultTexts.length - 1)],
      }));
    }
  }

  // Beat-aware snapping on non-Hook/non-final boundaries
  if (cfg.beat_sync_bgm && beatsBgm.length && rawSlots.length > 2) {
    for (let i = 1; i < rawSlots.length - 1; i++) {
      const minA = rawSlots[i].mulai + 0.75;
      const maxB = rawSlots[i + 1].akhir - 0.75;
      if (maxB > minA) {
        const snapped = selaraskanBatasKeBeat(rawSlots[i].akhir, beatsBgm, minA, maxB, 0.14);
        rawSlots[i].akhir = snapped;
        rawSlots[i + 1].mulai = snapped;
      }
    }
  }

  // Snap slots to FPS frame grid cleanly
  const slots: Array<Record<string, any>> = [];
  for (let i = 0; i < rawSlots.length; i++) {
    const a = i === 0 ? 0 : slots[i - 1].akhir;
    let b = i === rawSlots.length - 1 ? snapWaktu(durAudio, cfg.fps) : snapWaktu(rawSlots[i].akhir, cfg.fps);
    if (i === 0) b = Math.min(b, snapWaktu(cfg.durasi_hook_maks, cfg.fps));
    if (b <= a) b = snapWaktu(a + 1 / cfg.fps, cfg.fps);

    const teksAsli = rawSlots[i].teks_asli.trim();
    const durSlot = Math.max(b - a, 1e-6);
    const words = teksAsli.split(/\s+/).filter(Boolean);
    const kepadatan = words.length / durSlot;
    const padat = kepadatan >= cfg.ambang_padat;
    const kata =
      rawSlots[i].words && rawSlots[i].words!.length
        ? rawSlots[i].words!
        : bangunWordTimingsSilabel(teksAsli, a, b);
    const labelBukti = ekstrakLabelBukti(teksAsli, kataKunci, daftarBuktiProyek);

    slots.push({
      mulai: a,
      akhir: b,
      teks: teksAsli,
      teks_asli: teksAsli,
      teks_terjemahan: teksAsli,
      padat,
      kepadatan_kata: Number(kepadatan.toFixed(2)),
      kata,
      peran_alur: null,
      metode_peran: null,
      label_bukti: labelBukti,
    });
  }

  const peranLlm = await klasifikasiPeranLlm(
    slots as Array<{ mulai: number; akhir: number; teks_asli: string }>,
    cfg,
    infoProyek
  );
  const metode = peranLlm ? "llm" : whisperRes ? "whisper+aturan" : "aturan";
  const peranList =
    peranLlm ||
    klasifikasiPeranAturan(
      slots as Array<{ mulai: number; akhir: number; teks_asli: string; label_bukti: string[] }>,
      durAudio,
      kataKunci
    );

  slots.forEach((s, i) => {
    s.peran_alur = peranList[i];
    s.metode_peran = metode;
  });

  // Affiliate Hook Micro-Cuts: split Hook (>= 1.55s) into 2 cuts, or (>= 2.45s) into 3 fast visual cuts
  if (cfg.hook_micro_cuts && slots.length >= 2) {
    const s0 = slots[0];
    const start0 = Number(s0.mulai);
    const akhir0 = Number(s0.akhir);
    const dur0 = akhir0 - start0;
    const words0 = String(s0.teks_asli || "").split(/\s+/).filter(Boolean);

    const snapHookSplit = (target: number, minT: number, maxT: number): number => {
      let best = target;
      for (const pk of [...vocalPeaks, ...beatsBgm]) {
        if (pk >= minT && pk <= maxT && Math.abs(pk - target) < 0.35) {
          best = pk;
          break;
        }
      }
      return snapWaktu(Math.max(minT, Math.min(maxT, best)), cfg.fps);
    };

    const buatSubSlot = (a: number, b: number, words: string[]) => {
      const teksSub = words.join(" ") || String(s0.teks_asli || "");
      return {
        ...s0,
        mulai: a,
        akhir: b,
        teks: teksSub,
        teks_asli: teksSub,
        teks_terjemahan: teksSub,
        kepadatan_kata: Number((Math.max(1, words.length) / Math.max(0.2, b - a)).toFixed(2)),
        kata: bangunWordTimingsSilabel(teksSub, a, b),
        peran_alur: "Hook",
        label_bukti: ekstrakLabelBukti(teksSub, kataKunci, daftarBuktiProyek),
      };
    };

    if (dur0 >= 2.45 && words0.length >= 5) {
      const t1 = snapHookSplit(start0 + dur0 * 0.33, start0 + 0.68, akhir0 - 1.36);
      const t2 = snapHookSplit(start0 + dur0 * 0.66, t1 + 0.68, akhir0 - 0.68);
      if (t1 - start0 >= 0.65 && t2 - t1 >= 0.65 && akhir0 - t2 >= 0.65) {
        const w1 = Math.max(1, Math.round(words0.length * ((t1 - start0) / dur0)));
        const w2 = Math.max(w1 + 1, Math.round(words0.length * ((t2 - start0) / dur0)));
        slots.splice(
          0,
          1,
          buatSubSlot(start0, t1, words0.slice(0, w1)),
          buatSubSlot(t1, t2, words0.slice(w1, Math.min(words0.length - 1, w2))),
          buatSubSlot(t2, akhir0, words0.slice(Math.min(words0.length - 1, w2)))
        );
      }
    } else if (dur0 >= 1.55 && words0.length >= 3) {
      const splitT = snapHookSplit(start0 + dur0 * 0.48, start0 + 0.65, akhir0 - 0.65);
      if (splitT - start0 >= 0.65 && akhir0 - splitT >= 0.65) {
        const wCut = Math.max(1, Math.min(words0.length - 1, Math.round(words0.length * ((splitT - start0) / dur0))));
        slots.splice(
          0,
          1,
          buatSubSlot(start0, splitT, words0.slice(0, wCut)),
          buatSubSlot(splitT, akhir0, words0.slice(wCut))
        );
      }
    }
  }

  // Full-Video Retention Micro-Cuts: split long non-Hook segments (>= 2.35s) into dynamic visual beats
  if (cfg.retention_micro_cuts && slots.length >= 2) {
    const snapMidSplit = (target: number, minT: number, maxT: number): number => {
      let best = target;
      let bestDist = 0.32;
      for (const pk of [...vocalPeaks, ...beatsBgm]) {
        if (pk >= minT && pk <= maxT) {
          const d = Math.abs(pk - target);
          if (d < bestDist) {
            bestDist = d;
            best = pk;
          }
        }
      }
      return snapWaktu(Math.max(minT, Math.min(maxT, best)), cfg.fps);
    };

    for (let idx = slots.length - 1; idx >= 0; idx--) {
      const s = slots[idx];
      if (s.peran_alur === "Hook") continue;
      const sMulai = Number(s.mulai);
      const sAkhir = Number(s.akhir);
      const dur = sAkhir - sMulai;
      const words = String(s.teks_asli || "").split(/\s+/).filter(Boolean);

      const buatMidSubSlot = (a: number, b: number, subWords: string[]) => {
        const teksSub = subWords.join(" ") || String(s.teks_asli || "");
        const extracted = ekstrakLabelBukti(teksSub, kataKunci, daftarBuktiProyek);
        return {
          ...s,
          mulai: a,
          akhir: b,
          teks: teksSub,
          teks_asli: teksSub,
          teks_terjemahan: teksSub,
          kepadatan_kata: Number((Math.max(1, subWords.length) / Math.max(0.2, b - a)).toFixed(2)),
          kata: bangunWordTimingsSilabel(teksSub, a, b),
          label_bukti: extracted.length ? extracted : s.label_bukti || [],
        };
      };

      if (s.peran_alur === "CTA") {
        // Keep CTA readable: only split into 2 shots (benefit/outcome -> hero product) when >= 2.85s
        if (dur >= 2.85 && words.length >= 5) {
          const splitT = snapMidSplit(sMulai + dur * 0.45, sMulai + 1.25, sAkhir - 1.35);
          if (splitT - sMulai >= 1.2 && sAkhir - splitT >= 1.3) {
            const wCut = Math.max(
              1,
              Math.min(words.length - 1, Math.round(words.length * ((splitT - sMulai) / dur)))
            );
            slots.splice(
              idx,
              1,
              buatMidSubSlot(sMulai, splitT, words.slice(0, wCut)),
              buatMidSubSlot(splitT, sAkhir, words.slice(wCut))
            );
          }
        }
        continue;
      }

      if (dur >= 3.7 && words.length >= 7) {
        const t1 = snapMidSplit(sMulai + dur * 0.34, sMulai + 0.95, sAkhir - 1.9);
        const t2 = snapMidSplit(sMulai + dur * 0.67, t1 + 0.95, sAkhir - 0.95);
        if (t1 - sMulai >= 0.92 && t2 - t1 >= 0.92 && sAkhir - t2 >= 0.92) {
          const w1 = Math.max(1, Math.round(words.length * ((t1 - sMulai) / dur)));
          const w2 = Math.max(w1 + 1, Math.min(words.length - 1, Math.round(words.length * ((t2 - sMulai) / dur))));
          slots.splice(
            idx,
            1,
            buatMidSubSlot(sMulai, t1, words.slice(0, w1)),
            buatMidSubSlot(t1, t2, words.slice(w1, w2)),
            buatMidSubSlot(t2, sAkhir, words.slice(w2))
          );
        }
      } else if ((dur >= 2.35 && words.length >= 4) || (dur >= 2.75 && words.length >= 2)) {
        const splitT = snapMidSplit(sMulai + dur * 0.5, sMulai + 0.95, sAkhir - 0.95);
        if (splitT - sMulai >= 0.92 && sAkhir - splitT >= 0.92) {
          const wCut = Math.max(
            1,
            Math.min(words.length - 1, Math.round(words.length * ((splitT - sMulai) / dur)))
          );
          slots.splice(
            idx,
            1,
            buatMidSubSlot(sMulai, splitT, words.slice(0, wCut)),
            buatMidSubSlot(splitT, sAkhir, words.slice(wCut))
          );
        }
      }
    }
  }

  return slots;
}
