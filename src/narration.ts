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
  preprosesAudioUntukTranskrip,
  remapTimestampAfterTrim,
} from "./ffmpeg.js";
import { isGeminiConfigured, transcribeVoSegmentsWithGemini } from "./services/gemini_client.js";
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

const NEGATED_SPAN_RE =
  /\b(?:nggak|ngga|gak|ga|tidak|tak|anti|bebas|tanpa|bukan|hilang(?:kan)?|hindari|atasi|mengatasi|solusi|biar\s+(?:gak|nggak|ga)|udah\s+(?:gak|nggak|ga)|sudah\s+(?:gak|nggak|ga)|(?:gak|nggak)\s+lagi|(?:gak|nggak)\s+bikin|(?:gak|nggak)\s+usah)\s+(?:\w+\s+){0,2}([a-z]+)/gi;

const SOLUSI_PIVOT_RE =
  /\b(makanya|untungnya|tenang|sekarang ada|nah|cukup pakai|tinggal pakai|ganti pakai|ganti ke|cobain|kenalin|kenalkan|pakai aja|solusinya|jawabannya|hadir dengan|dilengkapi)\b/i;

function isPhraseNegated(teksRendah: string, phrase: string): boolean {
  const idx = teksRendah.indexOf(phrase);
  if (idx < 0) return false;
  const before = teksRendah.slice(Math.max(0, idx - 26), idx);
  return /\b(nggak|ngga|gak|ga|tidak|tak|anti|bebas|tanpa|bukan|hilang(?:kan)?|hindari|atasi|mengatasi|biar|udah|sudah)\s*(?:\w+\s*){0,2}$/.test(
    before
  );
}

export function skorPeranAturan(
  teksAsli: string,
  indeks: number,
  totalSlot: number,
  posRel: number,
  labelBukti: string[],
  kataKunci: Record<string, any>,
  namaProduk = ""
): Record<PeranAlur, number> {
  const teksRendah = teksAsli.toLowerCase();
  const hasText = Boolean(teksRendah.trim());
  const kataSet = new Set(
    teksRendah
      .split(/\s+/)
      .map(bersihkanKata)
      .filter(Boolean)
  );

  // Collect negated problem words (e.g. "anti bocor", "nggak bikin sesak", "bebas kusut")
  const negatedWords = new Set<string>();
  let negCount = 0;
  if (hasText) {
    for (const m of teksRendah.matchAll(NEGATED_SPAN_RE)) {
      negCount++;
      const targetW = bersihkanKata(m[1] || "");
      if (targetW) negatedWords.add(targetW);
    }
  }

  const productTokens = String(namaProduk || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map(bersihkanKata)
    .filter((w) => w.length >= 3 && !["produk", "umum", "promo", "original"].includes(w));
  const mentionsProduct =
    hasText && productTokens.some((tok) => teksRendah.includes(tok) || kataSet.has(tok));

  const aturanPeran = kataKunci.peran_alur || {};
  const masalahWordsSet = new Set<string>(
    ((aturanPeran.Masalah?.kata_kunci || []) as string[]).map((k) => String(k).toLowerCase())
  );
  let negatedMasalahHits = 0;
  for (const nw of negatedWords) {
    if (masalahWordsSet.has(nw)) negatedMasalahHits++;
  }

  const skor: Record<string, number> = {};
  let cocokMasalah = 0;

  for (const peran of PERAN_URUT) {
    const konfig = aturanPeran[peran] || {};
    let val = 0;
    let jmlCocok = 0;

    for (const frasa of konfig.frasa_kunci || []) {
      const frLow = String(frasa).toLowerCase();
      if (teksRendah.includes(frLow)) {
        if (peran === "Masalah" && isPhraseNegated(teksRendah, frLow)) {
          negatedMasalahHits++;
          continue;
        }
        val += 2.2;
        jmlCocok++;
      }
    }
    for (const kata of konfig.kata_kunci || []) {
      const kLow = String(kata).toLowerCase();
      if (kataSet.has(kLow)) {
        if (peran === "Masalah" && negatedWords.has(kLow)) {
          continue;
        }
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
      val += Math.max(-1.8, 0.35 - jarak * 4.0);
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

    if (peran === "Masalah") {
      if (negatedMasalahHits > 0) {
        val -= Math.min(1.4, 0.7 * negatedMasalahHits);
      }
      if ((!hasText || cocokMasalah === 0) && posRel > 0.28) {
        // Without explicit un-negated problem cues, Masalah should never stretch past ~30%
        val -= (posRel - 0.28) * 3.8;
      }
    }

    if (peran === "Solusi") {
      if (negatedMasalahHits > 0) {
        val += Math.min(2.6, 1.8 + 0.4 * (negatedMasalahHits - 1));
      } else if (negCount > 0 && indeks > 0 && posRel >= 0.16 && posRel <= 0.65) {
        val += 0.85;
      }
      if (indeks > 0 && posRel >= 0.14 && posRel <= 0.65 && SOLUSI_PIVOT_RE.test(teksRendah)) {
        val += 1.4;
      }
      if (mentionsProduct && indeks > 0 && posRel >= 0.15 && posRel <= 0.72) {
        val += 1.55;
      }
      if (!hasText && posRel >= 0.27 && posRel <= 0.54) {
        val += 0.45;
      }
    }

    if (peran === "Bukti" && labelBukti.length && cocokMasalah === 0) {
      const buktiNonCta = labelBukti.filter((lb) => lb !== "ajakan_pembelian");
      if (buktiNonCta.length) {
        val += Math.min(1.5, 0.5 * buktiNonCta.length);
      }
      if (negatedMasalahHits > 0) {
        val += 0.45;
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

export function klasifikasiPeranAturan(
  slots: Array<{ mulai: number; akhir: number; teks_asli: string; label_bukti: string[] }>,
  durAudio: number,
  kataKunci: Record<string, any>,
  namaProduk = ""
): PeranAlur[] {
  const n = slots.length;
  if (!n) return [];

  const tabelSkor = slots.map((s, i) => {
    const posRel = ((s.mulai + s.akhir) / 2) / Math.max(durAudio, 1e-6);
    return skorPeranAturan(
      s.teks_asli,
      i,
      n,
      posRel,
      s.label_bukti,
      kataKunci,
      namaProduk
    );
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
    const posRel = ((slots[i].mulai + slots[i].akhir) / 2) / Math.max(durAudio, 1e-6);
    const dpI: Record<string, number> = {};
    const backI: Record<string, PeranAlur> = {};
    for (const pCurr of PERAN_URUT) {
      let bestVal = -1e9;
      let bestPrev: PeranAlur = PERAN_URUT[0];
      for (const pPrev of PERAN_URUT) {
        const step = idxPeran[pCurr] - idxPeran[pPrev];
        let trans: number;
        if (step === 0) {
          trans = pCurr === "Hook" ? -2.0 : pCurr === "Masalah" && posRel >= 0.3 ? 0.05 : 0.25;
        } else if (step === 1) {
          trans = pPrev === "Masalah" && pCurr === "Solusi" && posRel >= 0.24 ? 0.85 : 0.65;
        } else if (step === 2) trans = 0.2;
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

const STOPWORDS_VISUAL = new Set([
  "yang", "dan", "atau", "tapi", "tetapi", "namun", "karena", "kalau", "kalo",
  "untuk", "buat", "dari", "dengan", "pada", "dalam", "ini", "itu", "nya",
  "kamu", "aku", "kita", "kalian", "mereka", "sudah", "udah", "masih", "belum",
  "bisa", "dapat", "akan", "mau", "harus", "wajib", "banget", "sekali", "sangat",
  "lebih", "paling", "juga", "aja", "saja", "kok", "sih", "nih", "tuh", "deh", "dong",
  "yuk", "jadi", "nah", "oke", "pernah", "sering", "nggak", "ngga", "gak", "tidak",
  "jangan", "stop", "produk", "barang", "satu", "dua", "tiga", "semua", "setiap",
  "sekarang", "langsung", "mumpung", "selagi", "biar", "supaya", "agar", "saat", "pas",
]);

export function ekstrakKataVisualNarasi(teks: string, visualCue = ""): string[] {
  const gabungan = `${teks} ${visualCue}`.toLowerCase();
  const rawTokens = gabungan
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOPWORDS_VISUAL.has(w));
  const out: string[] = [];
  for (const tok of rawTokens) {
    if (!out.includes(tok)) out.push(tok);
    // Normalize common Indonesian affixes/aliases so VO words match storyboard/filename tokens
    const stripped = tok.replace(/(nya|ku|mu)$/, "");
    if (stripped.length >= 4 && !STOPWORDS_VISUAL.has(stripped) && !out.includes(stripped)) {
      out.push(stripped);
    }
  }
  return out.slice(0, 14);
}

export function selaraskanKlausaKeJeda(params: {
  clauses: string[];
  durAudio: number;
  silences: Array<{ start: number; end: number }>;
  hookMin: number;
  hookMax: number;
}): Array<{ mulai: number; akhir: number; teks_asli: string }> {
  const { clauses, durAudio, silences, hookMin, hookMax } = params;
  const K = clauses.length;
  if (K === 0) return [];
  if (K === 1) return [{ mulai: 0, akhir: durAudio, teks_asli: clauses[0] }];

  const weights = clauses.map((c) => Math.max(3, c.replace(/\s+/g, "").length));
  const totalW = weights.reduce((a, b) => a + b, 0);
  const expDur = weights.map((w, idx) => {
    const raw = (w / totalW) * durAudio;
    return idx === 0 ? Math.max(hookMin, Math.min(hookMax, raw)) : Math.max(0.55, raw);
  });
  const expSum = expDur.reduce((a, b) => a + b, 0);
  const scale = durAudio / Math.max(expSum, 0.1);
  const normExpDur = expDur.map((d, i) => (i === 0 ? Math.max(hookMin, Math.min(hookMax, d * scale)) : Math.max(0.55, d * scale)));

  const expBounds: number[] = [0];
  let acc = 0;
  for (let i = 0; i < K - 1; i++) {
    acc += normExpDur[i];
    const sisaMin = (K - 1 - i) * 0.55;
    expBounds.push(Math.min(durAudio - sisaMin, Math.max(expBounds[expBounds.length - 1] + 0.55, acc)));
  }
  expBounds.push(durAudio);

  // Build candidate boundary timestamps from real speech silence midpoints + expected fallback points
  const silMids = silences
    .map((s) => Number(((s.start + s.end) / 2).toFixed(3)))
    .filter((m) => m >= 0.65 && m <= durAudio - 0.55)
    .sort((a, b) => a - b);

  // For each internal boundary i in [1..K-1], gather nearby candidate points
  const candPerBoundary: Array<Array<{ t: number; isSilence: boolean }>> = [[{ t: 0, isSilence: true }]];
  for (let i = 1; i < K; i++) {
    const target = expBounds[i];
    const cands: Array<{ t: number; isSilence: boolean }> = [{ t: Number(target.toFixed(3)), isSilence: false }];
    for (const mid of silMids) {
      if (Math.abs(mid - target) <= 1.8) {
        cands.push({ t: mid, isSilence: true });
      }
    }
    candPerBoundary.push(cands);
  }
  candPerBoundary.push([{ t: Number(durAudio.toFixed(3)), isSilence: true }]);

  // DP to choose monotonic boundaries b_0=0 < b_1 < ... < b_K=durAudio minimizing duration error & preferring pauses
  const dpCost: number[][] = candPerBoundary.map((c) => c.map(() => Infinity));
  const dpPrev: number[][] = candPerBoundary.map((c) => c.map(() => -1));
  dpCost[0][0] = 0;

  for (let i = 1; i <= K; i++) {
    const prevCands = candPerBoundary[i - 1];
    const curCands = candPerBoundary[i];
    const minSeg = i === 1 ? Math.min(hookMin, durAudio / K) : 0.55;
    const maxSeg = i === 1 ? hookMax : 5.5;
    const targetDur = normExpDur[i - 1];

    for (let ci = 0; ci < curCands.length; ci++) {
      const cur = curCands[ci];
      for (let pi = 0; pi < prevCands.length; pi++) {
        if (!Number.isFinite(dpCost[i - 1][pi])) continue;
        const prev = prevCands[pi];
        const segDur = cur.t - prev.t;
        if (segDur < minSeg || segDur > maxSeg) continue;
        const durErr = Math.pow(segDur - targetDur, 2) * 0.45;
        const shiftErr = i < K ? Math.pow(cur.t - expBounds[i], 2) * 0.2 : 0;
        const pauseBonus = cur.isSilence && i < K ? -1.15 : 0;
        const total = dpCost[i - 1][pi] + durErr + shiftErr + pauseBonus;
        if (total < dpCost[i][ci]) {
          dpCost[i][ci] = total;
          dpPrev[i][ci] = pi;
        }
      }
    }
  }

  // Reconstruct if DP found valid path, else fall back to normalized expBounds
  if (!Number.isFinite(dpCost[K][0])) {
    return clauses.map((teks, i) => ({
      mulai: Number(expBounds[i].toFixed(3)),
      akhir: Number(expBounds[i + 1].toFixed(3)),
      teks_asli: teks,
    }));
  }

  const chosenBounds = new Array<number>(K + 1);
  let curIdx = 0;
  for (let i = K; i >= 0; i--) {
    chosenBounds[i] = candPerBoundary[i][curIdx].t;
    curIdx = dpPrev[i][curIdx];
    if (i > 0 && curIdx < 0) {
      return clauses.map((teks, idx) => ({
        mulai: Number(expBounds[idx].toFixed(3)),
        akhir: Number(expBounds[idx + 1].toFixed(3)),
        teks_asli: teks,
      }));
    }
  }

  return clauses.map((teks, i) => ({
    mulai: chosenBounds[i],
    akhir: chosenBounds[i + 1],
    teks_asli: teks,
  }));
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

export interface TranskripMeta {
  status:
    | "srt_timecode"
    | "selaras_skrip_dan_vo"
    | "stt_vo_otomatis"
    | "skrip_berbeda_pakai_vo"
    | "skrip_manual_tanpa_stt"
    | "whisper_lokal"
    | "gagal_stt";
  sumber: string;
  peringatan: string | null;
  kemiripan_skrip: number | null;
  teks_transkrip_vo?: string;
}

export function kesamaanTeksNarasi(teksA: string, teksB: string): number {
  const tokenize = (s: string) =>
    new Set(
      String(s || "")
        .toLowerCase()
        .split(/[^a-z0-9\u00c0-\u024f]+/i)
        .filter((w) => w.length >= 2)
    );
  const a = tokenize(teksA);
  const b = tokenize(teksB);
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const tok of a) {
    if (b.has(tok)) inter++;
  }
  const union = a.size + b.size - inter;
  const minSize = Math.min(a.size, b.size);
  const overlap = minSize > 0 ? inter / minSize : 0;
  const jaccard = union > 0 ? inter / union : 0;
  return Number((0.65 * overlap + 0.35 * jaccard).toFixed(3));
}

export function bagiKataBerdasarkanWaktu(
  kataTimings: WordTiming[] | undefined,
  words: string[],
  splitT: number,
  fallbackRatio: number,
  minIdx = 1,
  maxIdx = Math.max(1, words.length - 1)
): number {
  const clamp = (idx: number) => Math.max(minIdx, Math.min(maxIdx, idx));
  if (!kataTimings || kataTimings.length !== words.length || words.length < 2) {
    return clamp(Math.round(words.length * fallbackRatio));
  }
  let bestCut = minIdx;
  let bestDist = Infinity;
  for (let i = minIdx; i <= maxIdx; i++) {
    // Boundary i splits before kataTimings[i] (after kataTimings[i - 1])
    const prevEnd = Number(kataTimings[i - 1]?.akhir ?? 0);
    const nextStart = Number(kataTimings[i]?.mulai ?? prevEnd);
    const boundaryT = (prevEnd + nextStart) / 2;
    const dist = Math.abs(boundaryT - splitT);
    if (dist < bestDist) {
      bestDist = dist;
      bestCut = i;
    }
  }
  return clamp(bestCut);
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
  voKeepSegments?: Array<[number, number]>;
  onTranskripInfo?: (meta: TranskripMeta) => void;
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
    voKeepSegments,
    onTranskripInfo,
  } = params;
  const kataKunci = muatKataKunci(cfg.path_kata_kunci);
  const daftarBuktiProyek = infoProyek?.daftar_bukti || [];
  const audioBersih = await preprosesAudioUntukTranskrip(fileAudio, folderCache);

  const [silences, vocalPeaks] = await Promise.all([
    deteksiJedaAudio(audioBersih, durAudio, { noiseDb: -38, minDur: 0.16 }),
    deteksiPuncakEnergiVo(audioBersih),
  ]);

  let rawSlots: Array<{
    mulai: number;
    akhir: number;
    teks_asli: string;
    words?: WordTiming[];
    peran_preset?: PeranAlur;
    visual_cue?: string;
  }> = [];

  let transkripMeta: TranskripMeta = {
    status: "gagal_stt",
    sumber: "tidak_ada",
    peringatan: null,
    kemiripan_skrip: null,
  };

  if (skripPath && skripPath.toLowerCase().endsWith(".srt") && skripTeks.trim()) {
    const srt = parseSrtBlocks(skripTeks);
    if (srt.length) {
      const hasTrimMap = Boolean(voKeepSegments && voKeepSegments.length > 0);
      const remapped = srt.map((b) => ({
        start: hasTrimMap ? remapTimestampAfterTrim(b.start, voKeepSegments!) : b.start,
        end: hasTrimMap ? remapTimestampAfterTrim(b.end, voKeepSegments!) : b.end,
        text: b.text,
      }));
      let prevEnd = 0;
      rawSlots = remapped.map((b, idx) => {
        const s = idx === 0 ? 0 : Math.max(prevEnd, b.start);
        const e =
          idx === remapped.length - 1
            ? durAudio
            : Math.min(durAudio - 0.15, Math.max(s + 0.35, b.end));
        prevEnd = e;
        return {
          mulai: s,
          akhir: e,
          teks_asli: b.text,
        };
      });
      transkripMeta = {
        status: "srt_timecode",
        sumber: hasTrimMap ? "file_srt_selaras_trim" : "file_srt",
        peringatan: null,
        kemiripan_skrip: 1,
        teks_transkrip_vo: remapped.map((b) => b.text).join(" "),
      };
    }
  }

  let usedGeminiVo = false;
  let whisperRes: WhisperResult | null = null;

  if (!rawSlots.length) {
    const hints = [
      infoProyek?.nama_produk || "",
      ...daftarBuktiProyek,
    ]
      .map((s) => String(s || "").trim())
      .filter(Boolean);

    let gemWarning: string | null = null;
    let gemSegments: Array<{
      mulai: number;
      akhir: number;
      teks_asli: string;
      words?: WordTiming[];
      peran_preset?: PeranAlur;
      visual_cue?: string;
    }> = [];
    let verbatimText: string | null = null;

    if (isGeminiConfigured()) {
      const gemVo = await transcribeVoSegmentsWithGemini({
        audioPath: audioBersih,
        durAudio,
        existingScriptText: skripTeks,
        productName: infoProyek?.nama_produk,
        hints,
        silences,
        folderCache,
      });
      gemWarning = gemVo.warning;
      verbatimText = gemVo.verbatimTranscript;
      if (gemVo.segments.length >= 2) {
        usedGeminiVo = true;
        gemSegments = gemVo.segments.map((seg) => ({
          mulai: seg.start,
          akhir: seg.end,
          teks_asli: seg.text,
          ...(seg.words?.length
            ? {
                words: seg.words.map((w) => ({
                  kata: w.word,
                  mulai: w.start,
                  akhir: w.end,
                })),
              }
            : {}),
          ...(seg.peran_alur ? { peran_preset: seg.peran_alur } : {}),
          ...(seg.visual_cue ? { visual_cue: seg.visual_cue } : {}),
        }));
      }
    }

    if (!gemSegments.length) {
      whisperRes = await transkripWhisperLokal(audioBersih, cfg, folderCache);
    }

    const sttSegments = gemSegments.length
      ? gemSegments
      : whisperRes && whisperRes.segments.length >= 2
        ? whisperRes.segments.map((seg, idx) => ({
            mulai: idx === 0 ? 0 : seg.start,
            akhir: idx === whisperRes!.segments.length - 1 ? durAudio : seg.end,
            teks_asli: seg.text || "",
            words: seg.words,
          }))
        : [];

    const clauses = pecahKalimatSkrip(skripTeks);

    if (sttSegments.length >= 2) {
      const joinedStt = (verbatimText && verbatimText !== "[MUSIK_SAJA]"
        ? verbatimText
        : sttSegments.map((s) => s.teks_asli).join(" ")
      ).trim();

      if (skripTeks.trim()) {
        const sim = kesamaanTeksNarasi(joinedStt, skripTeks);
        if (sim < 0.42) {
          rawSlots = sttSegments;
          transkripMeta = {
            status: "skrip_berbeda_pakai_vo",
            sumber: usedGeminiVo ? "gemini_vo" : "whisper_lokal",
            kemiripan_skrip: sim,
            teks_transkrip_vo: joinedStt,
            peringatan:
              `Teks skrip berbeda jauh (kemiripan ${Math.round(sim * 100)}%) dengan ucapan aktual di Voice Over. ` +
              `Subtitle menggunakan hasil transkrip langsung dari suara VO.`,
          };
        } else {
          if (clauses.length === sttSegments.length) {
            rawSlots = sttSegments.map((seg, i) => ({
              ...seg,
              teks_asli: clauses[i],
              words: undefined,
            }));
          } else {
            rawSlots = sttSegments;
          }
          transkripMeta = {
            status: "selaras_skrip_dan_vo",
            sumber: usedGeminiVo ? "gemini_vo+skrip" : "whisper+skrip",
            kemiripan_skrip: sim,
            teks_transkrip_vo: joinedStt,
            peringatan: null,
          };
        }
      } else {
        rawSlots = sttSegments;
        transkripMeta = {
          status: usedGeminiVo ? "stt_vo_otomatis" : "whisper_lokal",
          sumber: usedGeminiVo ? "gemini_vo" : "whisper_lokal",
          kemiripan_skrip: null,
          teks_transkrip_vo: joinedStt,
          peringatan: null,
        };
      }
    } else if (clauses.length >= 2) {
      rawSlots = selaraskanKlausaKeJeda({
        clauses,
        durAudio,
        silences,
        hookMin: cfg.durasi_hook_min,
        hookMax: cfg.durasi_hook_maks,
      });
      transkripMeta = {
        status: "skrip_manual_tanpa_stt",
        sumber: "skrip_txt",
        kemiripan_skrip: null,
        teks_transkrip_vo: clauses.join(" "),
        peringatan: isGeminiConfigured()
          ? gemWarning ||
            "Transkripsi AI VO belum mengembalikan segmen; subtitle diselaraskan dari skrip teks ke jeda audio."
          : "Menggunakan skrip teks manual karena GEMINI_API_KEY / Whisper lokal belum aktif.",
      };
    } else {
      // No STT and no multi-clause script: split clean pause boundaries without fabricating placeholder copy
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

      rawSlots = refined.map(([a, b], idx) => ({
        mulai: a,
        akhir: b,
        teks_asli: clauses.length === 1 && idx === 0 ? clauses[0] : "",
      }));
      transkripMeta = {
        status: "gagal_stt",
        sumber: "deteksi_jeda",
        kemiripan_skrip: null,
        peringatan:
          gemWarning ||
          "Transkrip VO belum tersedia (GEMINI_API_KEY / Whisper lokal belum aktif dan skrip tidak ditemukan). Subtitle dikosongkan agar tidak menampilkan teks palsu.",
      };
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

  // Snap internal boundaries to FPS grid, and keep final slot end exact >= durAudio (never round down)
  const slots: Array<Record<string, any>> = [];
  for (let i = 0; i < rawSlots.length; i++) {
    const a = i === 0 ? 0 : slots[i - 1].akhir;
    let b =
      i === rawSlots.length - 1
        ? Number(Math.max(a + 1 / cfg.fps, durAudio).toFixed(6))
        : snapWaktu(rawSlots[i].akhir, cfg.fps);
    if (i === 0 && rawSlots.length > 1) {
      b = Math.min(b, snapWaktu(cfg.durasi_hook_maks, cfg.fps));
    }
    if (b <= a) b = snapWaktu(a + 1 / cfg.fps, cfg.fps);

    const teksAsli = rawSlots[i].teks_asli.trim();
    const durSlot = Math.max(b - a, 1e-6);
    const words = teksAsli.split(/\s+/).filter(Boolean);
    const kepadatan = words.length / durSlot;
    const padat = kepadatan >= cfg.ambang_padat;
    const kata =
      rawSlots[i].words && rawSlots[i].words!.length === words.length
        ? rawSlots[i].words!
        : bangunWordTimingsSilabel(teksAsli, a, b);
    const labelBukti = ekstrakLabelBukti(teksAsli, kataKunci, daftarBuktiProyek);
    const kataVisual = ekstrakKataVisualNarasi(teksAsli, rawSlots[i].visual_cue || "");

    slots.push({
      mulai: a,
      akhir: b,
      teks: teksAsli,
      teks_asli: teksAsli,
      teks_terjemahan: teksAsli,
      padat,
      kepadatan_kata: Number(kepadatan.toFixed(2)),
      kata,
      peran_alur: rawSlots[i].peran_preset || null,
      metode_peran: rawSlots[i].peran_preset ? "gemini_vo" : null,
      label_bukti: labelBukti,
      kata_visual: kataVisual,
      visual_cue: rawSlots[i].visual_cue || "",
    });
  }

  const namaProdukAktif = infoProyek?.nama_produk || "";
  const allHavePreset = slots.length > 0 && slots.every((s) => Boolean(s.peran_alur));
  if (!allHavePreset) {
    const peranLlm = await klasifikasiPeranLlm(
      slots as Array<{ mulai: number; akhir: number; teks_asli: string }>,
      cfg,
      infoProyek
    );
    const metode = usedGeminiVo
      ? "gemini_vo+aturan"
      : peranLlm
        ? "llm"
        : whisperRes
          ? "whisper+aturan"
          : "aturan";
    const peranList =
      peranLlm ||
      klasifikasiPeranAturan(
        slots as Array<{ mulai: number; akhir: number; teks_asli: string; label_bukti: string[] }>,
        durAudio,
        kataKunci,
        namaProdukAktif
      );

    slots.forEach((s, i) => {
      if (!s.peran_alur) s.peran_alur = peranList[i];
      if (!s.metode_peran) s.metode_peran = metode;
    });
  }

  // Post-validation guard: if any non-Hook slot is labeled Masalah despite clear Solusi/negation signals
  // (or sits past 40% without genuine problem phrasing), upgrade it cleanly to Solusi while preserving flow.
  const roleRankMap: Record<PeranAlur, number> = {
    Hook: 0,
    Masalah: 1,
    Solusi: 2,
    Bukti: 3,
    Keinginan: 4,
    CTA: 5,
  };
  let seenSolusiOrLater = false;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    const peran = s.peran_alur as PeranAlur;
    if (i > 0 && peran === "Masalah") {
      const posRel = ((Number(s.mulai) + Number(s.akhir)) / 2) / Math.max(durAudio, 1e-6);
      const skor = skorPeranAturan(
        String(s.teks_asli || ""),
        i,
        slots.length,
        posRel,
        s.label_bukti || [],
        kataKunci,
        namaProdukAktif
      );
      if (
        seenSolusiOrLater ||
        (skor.Solusi > skor.Masalah + 0.65 && posRel >= 0.16) ||
        (posRel >= 0.36 && skor.Solusi >= skor.Masalah - 0.1)
      ) {
        s.peran_alur = "Solusi";
        s.metode_peran = `${s.metode_peran || "aturan"}+koreksi`;
      }
    }
    const r = roleRankMap[s.peran_alur as PeranAlur] ?? 0;
    if (r >= 2) seenSolusiOrLater = true;
  }

  // Affiliate Hook Micro-Cuts: split Hook (>= 1.55s) into 2 cuts, or (>= 2.45s) into 3 fast visual cuts
  if (cfg.hook_micro_cuts && slots.length >= 2) {
    const s0 = slots[0];
    const start0 = Number(s0.mulai);
    const akhir0 = Number(s0.akhir);
    const dur0 = akhir0 - start0;
    const words0 = String(s0.teks_asli || "").split(/\s+/).filter(Boolean);
    const kata0: WordTiming[] | undefined = Array.isArray(s0.kata) ? s0.kata : undefined;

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

    const buatSubSlot = (a: number, b: number, words: string[], subKata?: WordTiming[]) => {
      const teksSub = words.join(" ") || String(s0.teks_asli || "");
      const subVis = ekstrakKataVisualNarasi(teksSub, String(s0.visual_cue || ""));
      return {
        ...s0,
        mulai: a,
        akhir: b,
        teks: teksSub,
        teks_asli: teksSub,
        teks_terjemahan: teksSub,
        kepadatan_kata: Number((Math.max(1, words.length) / Math.max(0.2, b - a)).toFixed(2)),
        kata:
          subKata && subKata.length === words.length
            ? subKata
            : bangunWordTimingsSilabel(teksSub, a, b),
        peran_alur: "Hook",
        label_bukti: ekstrakLabelBukti(teksSub, kataKunci, daftarBuktiProyek),
        kata_visual: subVis.length ? subVis : s0.kata_visual || [],
      };
    };

    if (dur0 >= 2.45 && words0.length >= 5) {
      const t1 = snapHookSplit(start0 + dur0 * 0.33, start0 + 0.68, akhir0 - 1.36);
      const t2 = snapHookSplit(start0 + dur0 * 0.66, t1 + 0.68, akhir0 - 0.68);
      if (t1 - start0 >= 0.65 && t2 - t1 >= 0.65 && akhir0 - t2 >= 0.65) {
        const w1 = bagiKataBerdasarkanWaktu(
          kata0,
          words0,
          t1,
          (t1 - start0) / dur0,
          1,
          words0.length - 2
        );
        const w2 = bagiKataBerdasarkanWaktu(
          kata0,
          words0,
          t2,
          (t2 - start0) / dur0,
          w1 + 1,
          words0.length - 1
        );
        slots.splice(
          0,
          1,
          buatSubSlot(start0, t1, words0.slice(0, w1), kata0?.slice(0, w1)),
          buatSubSlot(t1, t2, words0.slice(w1, w2), kata0?.slice(w1, w2)),
          buatSubSlot(t2, akhir0, words0.slice(w2), kata0?.slice(w2))
        );
      }
    } else if (dur0 >= 1.55 && words0.length >= 3) {
      const splitT = snapHookSplit(start0 + dur0 * 0.48, start0 + 0.65, akhir0 - 0.65);
      if (splitT - start0 >= 0.65 && akhir0 - splitT >= 0.65) {
        const wCut = bagiKataBerdasarkanWaktu(
          kata0,
          words0,
          splitT,
          (splitT - start0) / dur0,
          1,
          words0.length - 1
        );
        slots.splice(
          0,
          1,
          buatSubSlot(start0, splitT, words0.slice(0, wCut), kata0?.slice(0, wCut)),
          buatSubSlot(splitT, akhir0, words0.slice(wCut), kata0?.slice(wCut))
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
      const sKata: WordTiming[] | undefined = Array.isArray(s.kata) ? s.kata : undefined;

      const buatMidSubSlot = (
        a: number,
        b: number,
        subWords: string[],
        subKata: WordTiming[] | undefined,
        subIdxInSplit: number,
        prevRole?: PeranAlur
      ) => {
        const teksSub = subWords.join(" ") || String(s.teks_asli || "");
        const extracted = ekstrakLabelBukti(teksSub, kataKunci, daftarBuktiProyek);
        const extractedVisual = ekstrakKataVisualNarasi(teksSub, String(s.visual_cue || ""));
        let subPeran = (prevRole || s.peran_alur || "Bukti") as PeranAlur;
        if (teksSub.trim() && subPeran !== "CTA" && subPeran !== "Keinginan") {
          const posSub = ((a + b) / 2) / Math.max(durAudio, 1e-6);
          const skorSub = skorPeranAturan(
            teksSub,
            idx + subIdxInSplit,
            Math.max(slots.length + 1, 5),
            posSub,
            extracted.length ? extracted : s.label_bukti || [],
            kataKunci,
            namaProdukAktif
          );
          if (subPeran === "Masalah" && (skorSub.Solusi > skorSub.Masalah + 0.55 || posSub >= 0.36)) {
            subPeran = "Solusi";
          } else if (subPeran === "Solusi" && subIdxInSplit > 0 && posSub >= 0.45 && skorSub.Bukti > skorSub.Solusi + 0.85) {
            subPeran = "Bukti";
          }
        }
        return {
          ...s,
          mulai: a,
          akhir: b,
          teks: teksSub,
          teks_asli: teksSub,
          teks_terjemahan: teksSub,
          peran_alur: subPeran,
          kepadatan_kata: Number((Math.max(1, subWords.length) / Math.max(0.2, b - a)).toFixed(2)),
          kata:
            subKata && subKata.length === subWords.length
              ? subKata
              : bangunWordTimingsSilabel(teksSub, a, b),
          label_bukti: extracted.length ? extracted : s.label_bukti || [],
          kata_visual: extractedVisual.length ? extractedVisual : s.kata_visual || [],
        };
      };

      if (s.peran_alur === "CTA") {
        // Keep CTA readable: only split into 2 shots (benefit/outcome -> hero product) when >= 2.85s
        if (dur >= 2.85 && words.length >= 5) {
          const splitT = snapMidSplit(sMulai + dur * 0.45, sMulai + 1.25, sAkhir - 1.35);
          if (splitT - sMulai >= 1.2 && sAkhir - splitT >= 1.3) {
            const wCut = bagiKataBerdasarkanWaktu(
              sKata,
              words,
              splitT,
              (splitT - sMulai) / dur,
              1,
              words.length - 1
            );
            const sA = buatMidSubSlot(sMulai, splitT, words.slice(0, wCut), sKata?.slice(0, wCut), 0);
            const sB = buatMidSubSlot(splitT, sAkhir, words.slice(wCut), sKata?.slice(wCut), 1, sA.peran_alur as PeranAlur);
            slots.splice(idx, 1, sA, sB);
          }
        }
        continue;
      }

      if (dur >= 3.7 && words.length >= 7) {
        const t1 = snapMidSplit(sMulai + dur * 0.34, sMulai + 0.95, sAkhir - 1.9);
        const t2 = snapMidSplit(sMulai + dur * 0.67, t1 + 0.95, sAkhir - 0.95);
        if (t1 - sMulai >= 0.92 && t2 - t1 >= 0.92 && sAkhir - t2 >= 0.92) {
          const w1 = bagiKataBerdasarkanWaktu(
            sKata,
            words,
            t1,
            (t1 - sMulai) / dur,
            1,
            words.length - 2
          );
          const w2 = bagiKataBerdasarkanWaktu(
            sKata,
            words,
            t2,
            (t2 - sMulai) / dur,
            w1 + 1,
            words.length - 1
          );
          const s1 = buatMidSubSlot(sMulai, t1, words.slice(0, w1), sKata?.slice(0, w1), 0);
          const s2 = buatMidSubSlot(t1, t2, words.slice(w1, w2), sKata?.slice(w1, w2), 1, s1.peran_alur as PeranAlur);
          const s3 = buatMidSubSlot(t2, sAkhir, words.slice(w2), sKata?.slice(w2), 2, s2.peran_alur as PeranAlur);
          slots.splice(idx, 1, s1, s2, s3);
        }
      } else if ((dur >= 2.35 && words.length >= 4) || (dur >= 2.75 && words.length >= 2)) {
        const splitT = snapMidSplit(sMulai + dur * 0.5, sMulai + 0.95, sAkhir - 0.95);
        if (splitT - sMulai >= 0.92 && sAkhir - splitT >= 0.92) {
          const wCut = bagiKataBerdasarkanWaktu(
            sKata,
            words,
            splitT,
            (splitT - sMulai) / dur,
            1,
            words.length - 1
          );
          const s1 = buatMidSubSlot(sMulai, splitT, words.slice(0, wCut), sKata?.slice(0, wCut), 0);
          const s2 = buatMidSubSlot(splitT, sAkhir, words.slice(wCut), sKata?.slice(wCut), 1, s1.peran_alur as PeranAlur);
          slots.splice(idx, 1, s1, s2);
        }
      }
    }
  }

  try {
    onTranskripInfo?.(transkripMeta);
  } catch {
    // ignore callback errors
  }

  return slots;
}
