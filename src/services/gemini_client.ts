import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { preprosesAudioUntukTranskrip } from "../ffmpeg.js";
import type { AssetBucket } from "../types.js";

let cachedAi: GoogleGenAI | null = null;
let cachedKey: string | null = null;

export function isGeminiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || "").trim());
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum tersedia di environment server.");
  }
  if (!cachedAi || cachedKey !== apiKey) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedKey = apiKey;
  }
  return cachedAi;
}

export interface VideoVisionCandidate {
  item_id: string;
  original_name: string;
  relative_path: string;
  contactSheetPath: string;
}

export type VisionHumanPresence =
  | "none"
  | "hands_or_fingers_only"
  | "half_body"
  | "full_body";

export type VisionCameraFraming =
  | "macro_closeup"
  | "medium_shot"
  | "wide_full_shot";

export type VisionProductAction =
  | "static_showcase"
  | "hand_touch_detail"
  | "active_movement_or_wearing"
  | "unrelated_broll";

export interface VideoVisionAttributes {
  human_presence: VisionHumanPresence;
  camera_framing: VisionCameraFraming;
  product_action: VisionProductAction;
}

export interface VideoVisionVerdict {
  item_id: string;
  bucket: Extract<AssetBucket, "detail" | "demo" | "umum">;
  confidence: number;
  reason: string;
  attributes?: VideoVisionAttributes;
}

function normalizeHumanPresence(raw: unknown): VisionHumanPresence {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "full_body" || s === "fullbody" || s.includes("full")) return "full_body";
  if (s === "half_body" || s === "halfbody" || s.includes("half") || s.includes("setengah")) {
    return "half_body";
  }
  if (s === "hands_or_fingers_only" || s.includes("hand") || s.includes("tangan") || s.includes("jari")) {
    return "hands_or_fingers_only";
  }
  return "none";
}

function normalizeCameraFraming(raw: unknown): VisionCameraFraming {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "wide_full_shot" || s.includes("wide") || s.includes("full")) return "wide_full_shot";
  if (s === "medium_shot" || s.includes("medium")) return "medium_shot";
  return "macro_closeup";
}

function normalizeProductAction(raw: unknown): VisionProductAction {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "unrelated_broll" || s.includes("unrelated") || s.includes("broll")) return "unrelated_broll";
  if (
    s === "active_movement_or_wearing" ||
    s.includes("active") ||
    s.includes("wear") ||
    s.includes("movement") ||
    s.includes("demo")
  ) {
    return "active_movement_or_wearing";
  }
  if (s === "hand_touch_detail" || s.includes("hand_touch") || s.includes("touch")) {
    return "hand_touch_detail";
  }
  return "static_showcase";
}

/**
 * Deterministic rule engine over objective Vision AI visual attributes:
 * - Any half_body or full_body person interacting/moving/holding product = DEMO PEMAKAIAN
 *   (even if pants/shirt are held/shaken in front of body and not worn on legs yet).
 * - Hands/fingers only at close-up range showcasing fabric/texture/stitch/label = DETAIL PRODUK.
 */
export function deriveBucketFromVisionAttributes(params: {
  rawBucket: string;
  rawConfidence: number;
  rawReason: string;
  human_presence?: unknown;
  camera_framing?: unknown;
  product_action?: unknown;
}): {
  bucket: Extract<AssetBucket, "detail" | "demo" | "umum">;
  confidence: number;
  reason: string;
  attributes: VideoVisionAttributes;
} {
  const bRaw = String(params.rawBucket || "").toLowerCase().trim();
  const rawBucket: Extract<AssetBucket, "detail" | "demo" | "umum"> =
    bRaw === "detail" || bRaw === "demo" || bRaw === "umum" ? bRaw : "umum";
  const human_presence = normalizeHumanPresence(params.human_presence);
  const camera_framing = normalizeCameraFraming(params.camera_framing);
  const product_action = normalizeProductAction(params.product_action);
  const attributes: VideoVisionAttributes = {
    human_presence,
    camera_framing,
    product_action,
  };

  let conf = Number.isFinite(params.rawConfidence) ? Math.round(params.rawConfidence) : 78;
  conf = Math.max(55, Math.min(98, conf));
  let reason = String(params.rawReason || "Klasifikasi visual AI").trim().slice(0, 96);

  if (human_presence === "full_body" || human_presence === "half_body") {
    if (product_action === "unrelated_broll" && rawBucket === "umum") {
      return { bucket: "umum", confidence: conf, reason, attributes };
    }
    const bodyLabel = human_presence === "full_body" ? "full badan" : "setengah badan";
    if (rawBucket !== "demo") {
      conf = Math.max(86, conf);
      reason = `Terlihat aktivitas ${bodyLabel} memperagakan produk`;
    } else if (!reason.toLowerCase().includes("badan") && !reason.toLowerCase().includes("orang")) {
      reason = `${reason} (${bodyLabel})`.slice(0, 96);
    }
    return { bucket: "demo", confidence: conf, reason, attributes };
  }

  if (product_action === "active_movement_or_wearing") {
    if (rawBucket === "detail" && camera_framing !== "macro_closeup") {
      conf = Math.max(82, conf);
      reason = `Terlihat gerakan peragaan produk secara aktif`;
    }
    return { bucket: "demo", confidence: conf, reason, attributes };
  }

  if (
    (human_presence === "none" || human_presence === "hands_or_fingers_only") &&
    (camera_framing === "macro_closeup" || product_action === "hand_touch_detail")
  ) {
    if (product_action === "unrelated_broll" && rawBucket === "umum") {
      return { bucket: "umum", confidence: conf, reason, attributes };
    }
    if (rawBucket !== "detail") {
      conf = Math.max(82, conf);
      reason =
        human_presence === "hands_or_fingers_only"
          ? "Close-up tangan menyorot detail produk"
          : "Close-up detail fisik produk jarak dekat";
    }
    return { bucket: "detail", confidence: conf, reason, attributes };
  }

  if (product_action === "static_showcase" && human_presence === "none") {
    return {
      bucket: rawBucket === "umum" ? "umum" : "detail",
      confidence: conf,
      reason,
      attributes,
    };
  }

  return { bucket: rawBucket, confidence: conf, reason, attributes };
}

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || "Gagal menghubungi Gemini API");
  if (raw.includes("PERMISSION_DENIED") || raw.includes("403") || raw.includes("API_KEY_INVALID")) {
    return "API key Gemini belum valid atau tidak memiliki izin. Periksa Settings > Secrets.";
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return "Kuota Gemini API sedang penuh (429). Sebagian klasifikasi menggunakan analisis lokal FFmpeg.";
  }
  return `Analisis Vision AI dilewati sementara: ${raw.slice(0, 160)}`;
}

export async function classifyVideoContactSheetsWithGemini(params: {
  items: VideoVisionCandidate[];
  productTitle: string;
  productName: string;
  preset: string;
}): Promise<{ verdicts: Map<string, VideoVisionVerdict>; warning: string | null }> {
  const verdicts = new Map<string, VideoVisionVerdict>();
  if (!params.items.length) return { verdicts, warning: null };
  if (!isGeminiConfigured()) {
    return { verdicts, warning: null };
  }

  const ai = getGeminiClient();
  const chunkSize = 5;
  let lastWarning: string | null = null;

  for (let i = 0; i < params.items.length; i += chunkSize) {
    const chunk = params.items.slice(i, i + chunkSize).filter((it) => fs.existsSync(it.contactSheetPath));
    if (!chunk.length) continue;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      {
        text:
          `Konteks produk affiliate: "${params.productName || params.productTitle}" (kategori: ${params.preset || "umum"}).\n` +
          `Setiap item memiliki 1 gambar contact sheet berurutan kiri-ke-kanan (3–4 frame dari awal sampai akhir klip).\n\n` +
          `LANGKAH 1 — Amati fakta visual objektif terlebih dulu:\n` +
          `1. human_presence:\n` +
          `   - "none": tidak ada orang sama sekali (hanya produk/latar).\n` +
          `   - "hands_or_fingers_only": HANYA jari atau telapak tangan jarak dekat (tanpa terlihat torso/badan/bahu/kepala/kaki).\n` +
          `   - "half_body": terlihat setengah badan seseorang (torso/bahu/lengan atas/pinggang ke atas atau ke bawah, mis. orang berdiri memegang/mengibas celana atau baju).\n` +
          `   - "full_body": terlihat tubuh penuh seseorang dari atas sampai bawah.\n` +
          `2. camera_framing: "macro_closeup" (jarak dekat/mikro pada produk atau tangan), "medium_shot" (jarak sedang), atau "wide_full_shot" (jarak jauh/full body).\n` +
          `3. product_action: "static_showcase" (produk diam/diputar statis), "hand_touch_detail" (tangan dekat menunjukkan tekstur kain/jahitan/botol/label), "active_movement_or_wearing" (orang menggerakkan/mengibas/memperagakan/memakai/mengoles/menyemprot produk), atau "unrelated_broll" (latar tanpa produk).\n\n` +
          `LANGKAH 2 — Aturan WAJIB penentuan bucket:\n` +
          `- "demo": WAJIB pilih "demo" jika terlihat aktivitas orang setengah badan (half_body) ATAU full badan (full_body) yang memegang, menggerak-gerakkan, mengibas, mencoba, atau memakai produk (termasuk saat celana/baju dipegang dan digerakkan di depan badan meski belum dipakai di kaki), ATAU saat produk diaplikasikan langsung.\n` +
          `- "detail": Pilih "detail" HANYA jika fokus close-up produk jarak dekat tanpa badan manusia, ATAU hanya telapak tangan/jari jarak dekat (hands_or_fingers_only + macro_closeup) yang memperlihatkan tekstur bahan, jahitan, kemasan, atau label.\n` +
          `- "umum": B-roll ruangan/latar netral tanpa detail produk maupun demo.\n\n` +
          `Berikan alasan singkat bahasa Indonesia (maks 10 kata) dan confidence integer 55-98.`,
      },
    ];

    for (const item of chunk) {
      try {
        const b64 = fs.readFileSync(item.contactSheetPath).toString("base64");
        parts.push({
          text: `item_id: ${item.item_id} | file: ${item.original_name} | folder: ${item.relative_path}`,
        });
        parts.push({
          inlineData: {
            mimeType: "image/jpeg",
            data: b64,
          },
        });
      } catch {
        // skip unreadable thumb
      }
    }

    try {
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                item_id: { type: Type.STRING },
                human_presence: { type: Type.STRING },
                camera_framing: { type: Type.STRING },
                product_action: { type: Type.STRING },
                bucket: { type: Type.STRING },
                confidence: { type: Type.INTEGER },
                reason: { type: Type.STRING },
              },
              required: [
                "item_id",
                "human_presence",
                "camera_framing",
                "product_action",
                "bucket",
                "confidence",
                "reason",
              ],
            },
          },
        },
      });

      const rawText = (response.text ?? "[]").trim();
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed)) {
        for (const row of parsed) {
          const id = String(row?.item_id || "").trim();
          if (!id) continue;
          const derived = deriveBucketFromVisionAttributes({
            rawBucket: String(row?.bucket || "umum"),
            rawConfidence: Number(row?.confidence ?? 78),
            rawReason: String(row?.reason || "Klasifikasi visual AI"),
            human_presence: row?.human_presence,
            camera_framing: row?.camera_framing,
            product_action: row?.product_action,
          });
          verdicts.set(id, {
            item_id: id,
            bucket: derived.bucket,
            confidence: derived.confidence,
            reason: derived.reason,
            attributes: derived.attributes,
          });
        }
      }
    } catch (err) {
      lastWarning = formatGeminiError(err);
    }
  }

  return { verdicts, warning: lastWarning };
}

function mimeTypeUntukAudio(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const mimeMap: Record<string, string> = {
    ".mp3": "audio/mp3",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
  };
  return mimeMap[ext] || "audio/mpeg";
}

export async function transcribeShortVoWithGemini(
  audioPath: string,
  opts?: { productName?: string | null; hints?: string[]; folderCache?: string }
): Promise<{ transcript: string | null; warning: string | null }> {
  if (!isGeminiConfigured() || !fs.existsSync(audioPath)) {
    return { transcript: null, warning: null };
  }
  try {
    const preppedPath = await preprosesAudioUntukTranskrip(audioPath, opts?.folderCache);
    const readPath = fs.existsSync(preppedPath) ? preppedPath : audioPath;
    const stat = fs.statSync(readPath);
    if (stat.size > 15 * 1024 * 1024) {
      return { transcript: null, warning: null };
    }
    const ai = getGeminiClient();
    const b64 = fs.readFileSync(readPath).toString("base64");
    const konteks = [
      opts?.productName ? `Produk: "${opts.productName}"` : "",
      opts?.hints?.length ? `Istilah relevan: ${opts.hints.slice(0, 12).join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(". ");

    const response = await ai.models.generateContent({
      model: "gemini-3.5-transcribe",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeTypeUntukAudio(readPath),
              data: b64,
            },
          },
          {
            text:
              `${konteks ? `Konteks: ${konteks}.\n` : ""}` +
              `Transkripsikan ucapan manusia pada audio ini secara akurat dan apa adanya (verbatim bahasa Indonesia/campuran). ` +
              `Jika hanya musik atau instrumental tanpa ucapan manusia yang jelas, balas persis dengan [MUSIK_SAJA].`,
          },
        ],
      },
    });
    const txt = (response.text ?? "").trim();
    return { transcript: txt || null, warning: null };
  } catch (err) {
    return { transcript: null, warning: formatGeminiError(err) };
  }
}

export async function transcribeVerbatimVoWithGemini(params: {
  audioPath: string;
  productName?: string | null;
  hints?: string[];
  folderCache?: string;
}): Promise<{ transcript: string | null; isMusicOnly: boolean; warning: string | null }> {
  const { audioPath, productName, hints, folderCache } = params;
  if (!isGeminiConfigured() || !fs.existsSync(audioPath)) {
    return { transcript: null, isMusicOnly: false, warning: null };
  }

  let cacheFile: string | null = null;
  try {
    const preppedPath = await preprosesAudioUntukTranskrip(audioPath, folderCache);
    const readPath = fs.existsSync(preppedPath) ? preppedPath : audioPath;
    const stat = fs.statSync(readPath);
    if (stat.size > 15 * 1024 * 1024) {
      return { transcript: null, isMusicOnly: false, warning: null };
    }

    if (folderCache) {
      const hintSig = (hints || []).slice(0, 12).join(",");
      const key = crypto
        .createHash("sha256")
        .update(`${path.resolve(readPath)}:${stat.size}:${stat.mtimeMs}:${productName || ""}:${hintSig}:verb_v1`)
        .digest("hex")
        .slice(0, 20);
      fs.mkdirSync(folderCache, { recursive: true });
      cacheFile = path.join(folderCache, `gemini_verb_${key}.json`);
      if (fs.existsSync(cacheFile)) {
        const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        if (typeof cached?.transcript === "string") {
          return {
            transcript: cached.transcript,
            isMusicOnly: Boolean(cached.isMusicOnly),
            warning: null,
          };
        }
      }
    }

    const { transcript, warning } = await transcribeShortVoWithGemini(readPath, {
      productName,
      hints,
      folderCache,
    });
    if (!transcript) {
      return { transcript: null, isMusicOnly: false, warning };
    }
    const isMusicOnly = transcript.trim().toUpperCase() === "[MUSIK_SAJA]";
    if (cacheFile) {
      try {
        fs.writeFileSync(cacheFile, JSON.stringify({ transcript, isMusicOnly }), "utf8");
      } catch {
        // ignore
      }
    }
    return { transcript, isMusicOnly, warning };
  } catch (err) {
    return { transcript: null, isMusicOnly: false, warning: formatGeminiError(err) };
  }
}

export interface GeminiVoWord {
  word: string;
  start: number;
  end: number;
}

export interface GeminiVoSegment {
  start: number;
  end: number;
  text: string;
  peran_alur?: "Hook" | "Masalah" | "Solusi" | "Bukti" | "Keinginan" | "CTA";
  visual_cue?: string;
  words?: GeminiVoWord[];
}

const VALID_ROLES = new Set(["Hook", "Masalah", "Solusi", "Bukti", "Keinginan", "CTA"]);

export async function transcribeVoSegmentsWithGemini(params: {
  audioPath: string;
  durAudio: number;
  existingScriptText?: string;
  productName?: string | null;
  hints?: string[];
  silences?: Array<{ start: number; end: number }>;
  folderCache?: string;
}): Promise<{
  segments: GeminiVoSegment[];
  verbatimTranscript: string | null;
  warning: string | null;
}> {
  const {
    audioPath,
    durAudio,
    existingScriptText = "",
    productName,
    hints = [],
    silences = [],
    folderCache,
  } = params;
  if (!isGeminiConfigured() || !fs.existsSync(audioPath)) {
    return { segments: [], verbatimTranscript: null, warning: null };
  }

  let cacheFile: string | null = null;
  try {
    const preppedPath = await preprosesAudioUntukTranskrip(audioPath, folderCache);
    const readPath = fs.existsSync(preppedPath) ? preppedPath : audioPath;
    const stat = fs.statSync(readPath);
    if (stat.size > 15 * 1024 * 1024) {
      return { segments: [], verbatimTranscript: null, warning: null };
    }
    const hintSig = hints.slice(0, 12).join(",");
    const silSig = silences
      .slice(0, 12)
      .map((s) => `${s.start.toFixed(2)}-${s.end.toFixed(2)}`)
      .join(",");

    if (folderCache) {
      const key = crypto
        .createHash("sha256")
        .update(
          `${path.resolve(readPath)}:${stat.size}:${stat.mtimeMs}:${durAudio.toFixed(2)}:${existingScriptText.trim()}:${hintSig}:${silSig}:vo_seg_v3`
        )
        .digest("hex")
        .slice(0, 20);
      fs.mkdirSync(folderCache, { recursive: true });
      cacheFile = path.join(folderCache, `gemini_vo_${key}.json`);
      if (fs.existsSync(cacheFile)) {
        const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        if (Array.isArray(cached?.segments) && cached.segments.length) {
          return {
            segments: cached.segments,
            verbatimTranscript: cached.verbatimTranscript ?? null,
            warning: null,
          };
        }
      }
    }

    // Stage 1: Dedicated verbatim speech transcription via gemini-3.5-transcribe
    const verbRes = await transcribeVerbatimVoWithGemini({
      audioPath: readPath,
      productName,
      hints,
      folderCache,
    });
    if (verbRes.isMusicOnly) {
      return {
        segments: [],
        verbatimTranscript: "[MUSIK_SAJA]",
        warning: "Audio terdeteksi hanya musik tanpa ucapan manusia yang jelas.",
      };
    }

    const ai = getGeminiClient();
    const b64 = fs.readFileSync(readPath).toString("base64");
    const mimeType = mimeTypeUntukAudio(readPath);

    const verbatimBlock = verbRes.transcript
      ? `Transkrip verbatim aktual dari audio (PRIORITAS UTAMA — pertahankan kata-kata aktual ini):\n"""\n${verbRes.transcript.trim().slice(0, 3500)}\n"""\n`
      : `Tidak ada transkrip awal — dengarkan audio kata demi kata dengan teliti.\n`;

    const refBlock = existingScriptText.trim()
      ? `Referensi ejaan/naskah pengguna (HANYA gunakan sebagai rujukan ejaan istilah jika memang diucapkan di audio; JANGAN menukar kata yang berbeda dari suara aktual):\n"""\n${existingScriptText.trim().slice(0, 2500)}\n"""\n`
      : "";

    const silHintBlock = silences.length
      ? `Jeda hening akustik terdeteksi (detik): ${silences
          .slice(0, 14)
          .map((s) => `${s.start.toFixed(2)}–${s.end.toFixed(2)}`)
          .join(", ")}. Gunakan jeda ini untuk memotong batas segmen tepat saat pembicara berhenti.\n`
      : "";

    const promptText =
      `Kamu adalah editor video affiliate profesional untuk produk "${productName || "produk affiliate"}".\n` +
      (hints.length ? `Kata kunci produk: ${hints.slice(0, 12).join(", ")}.\n` : "") +
      `Durasi total audio adalah ${durAudio.toFixed(2)} detik.\n` +
      verbatimBlock +
      refBlock +
      silHintBlock +
      `Tugas:\n` +
      `1. Pecah ucapan pada audio ini menjadi 5 sampai 12 segmen adegan visual (ideal 1.2 - 3.0 detik per segmen, Hook pembuka <= 3.0 detik) dengan timestamp [start, end] dalam detik yang presisi. WAJIB pecah di titik perpindahan topik/peran (misalnya saat berpindah dari keluhan 'Masalah' ke perkenalan produk 'Solusi').\n` +
      `2. Timestamp start/end harus urut naik dari 0 sampai ${durAudio.toFixed(2)} tanpa celah aneh.\n` +
      `3. Isi "text" dengan kalimat PERSIS seperti yang diucapkan di audio pada rentang [start, end].\n` +
      `4. Isi "words" dengan daftar kata-kata di segmen tersebut beserta perkiraan waktu [start, end] masing-masing kata.\n` +
      `5. Isi "peran_alur" dengan tepat satu dari: Hook, Masalah, Solusi, Bukti, Keinginan, CTA. Panduan ketat:\n` +
      `   - Hook: kalimat pembuka pancing perhatian (0-3s awal).\n` +
      `   - Masalah: HANYA kalimat yang menjelaskan keluhan, rasa kesal, atau kegagalan barang lama/biasa sebelum produk ini diperkenalkan.\n` +
      `   - Solusi: SEGERA pindah ke 'Solusi' begitu pembicara mulai memperkenalkan produk ini, bilang 'tenang/untungnya/makanya/sekarang ada/cukup pakai/pakai ini', atau menjelaskan bagaimana produk mengatasi masalah (meski menyebut kata masalah dalam bentuk negatif seperti 'nggak bikin sesak', 'anti bocor', 'bebas kusut' -> itu TETAP Solusi/Bukti, BUKAN Masalah!).\n` +
      `   - Bukti: detail bahan, fitur teknis, demonstrasi pemakaian, uji ketahanan, atau hasil nyata.\n` +
      `   - Keinginan: gambaran manfaat/percaya diri/gaya hidup nyaman setelah memakai produk.\n` +
      `   - CTA: ajakan beli/cek keranjang/promo di akhir.\n` +
      `6. Isi "visual_cue" dengan 3-6 kata kunci visual konkret bahasa Indonesia tentang footage video yang cocok saat kalimat itu diucapkan.`;

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: b64,
            },
          },
          { text: promptText },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              start: { type: Type.NUMBER },
              end: { type: Type.NUMBER },
              text: { type: Type.STRING },
              peran_alur: { type: Type.STRING },
              visual_cue: { type: Type.STRING },
              words: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    word: { type: Type.STRING },
                    start: { type: Type.NUMBER },
                    end: { type: Type.NUMBER },
                  },
                  required: ["word", "start", "end"],
                },
              },
            },
            required: ["start", "end", "text", "peran_alur", "visual_cue"],
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "[]").trim());
    if (!Array.isArray(parsed) || !parsed.length) {
      return {
        segments: [],
        verbatimTranscript: verbRes.transcript,
        warning: verbRes.warning,
      };
    }

    const cleaned: GeminiVoSegment[] = [];
    let cursor = 0;
    for (let i = 0; i < parsed.length; i++) {
      const row = parsed[i];
      const text = String(row?.text || "").trim();
      if (!text) continue;
      let start = i === 0 ? 0 : Math.max(cursor, Number(row?.start ?? cursor));
      let end =
        i === parsed.length - 1
          ? durAudio
          : Math.min(durAudio - 0.3, Math.max(start + 0.55, Number(row?.end ?? start + 1.5)));
      if (!Number.isFinite(start)) start = cursor;
      if (!Number.isFinite(end) || end <= start) end = Math.min(durAudio, start + 1.2);
      const peranRaw = String(row?.peran_alur || "").trim();
      const peran_alur = VALID_ROLES.has(peranRaw)
        ? (peranRaw as GeminiVoSegment["peran_alur"])
        : undefined;

      const rawWords = Array.isArray(row?.words) ? row.words : [];
      const cleanWords: GeminiVoWord[] = [];
      let wCursor = start;
      for (const rw of rawWords) {
        const wt = String(rw?.word || "").trim();
        if (!wt) continue;
        let ws = Number(rw?.start ?? wCursor);
        let we = Number(rw?.end ?? ws + 0.18);
        if (!Number.isFinite(ws)) ws = wCursor;
        ws = Math.max(start, Math.min(end - 0.04, Math.max(wCursor, ws)));
        if (!Number.isFinite(we) || we <= ws) we = ws + 0.12;
        we = Math.max(ws + 0.04, Math.min(end, we));
        cleanWords.push({
          word: wt,
          start: Number(ws.toFixed(3)),
          end: Number(we.toFixed(3)),
        });
        wCursor = we;
      }

      cleaned.push({
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        text,
        ...(peran_alur ? { peran_alur } : {}),
        visual_cue: String(row?.visual_cue || "").trim(),
        ...(cleanWords.length ? { words: cleanWords } : {}),
      });
      cursor = end;
    }
    if (cleaned.length) {
      cleaned[0].start = 0;
      cleaned[cleaned.length - 1].end = Number(durAudio.toFixed(3));
      if (cacheFile) {
        try {
          fs.writeFileSync(
            cacheFile,
            JSON.stringify({
              segments: cleaned,
              verbatimTranscript: verbRes.transcript,
            }),
            "utf8"
          );
        } catch {
          // ignore cache write failure
        }
      }
    }
    return {
      segments: cleaned,
      verbatimTranscript: verbRes.transcript,
      warning: verbRes.warning,
    };
  } catch (err) {
    return {
      segments: [],
      verbatimTranscript: null,
      warning: formatGeminiError(err),
    };
  }
}

export interface UnitStoryboardVerdict {
  unit: number;
  visual_summary: string;
  content_category: "detail_produk" | "demo_pemakaian" | "masalah" | "hasil" | "kemasan" | "broll";
  shot_type: "close-up" | "medium" | "wide" | "action";
  human_presence?: VisionHumanPresence;
  fit_roles: Array<"Hook" | "Masalah" | "Solusi" | "Bukti" | "Keinginan" | "CTA">;
  visual_tags: string[];
  usable: boolean;
  quality_score: number;
}

export async function analyzeVideoStoryboardWithGemini(params: {
  videoPath: string;
  videoFile: string;
  units: Array<{ unit: number; a: number; b: number; peak_sharpness_offset?: number }>;
  productName?: string | null;
  productCategory?: string | null;
  folderCache?: string;
  extractFrameFn: (tSec: number, outJpg: string) => Promise<void>;
}): Promise<{ verdicts: Map<number, UnitStoryboardVerdict>; warning: string | null }> {
  const verdicts = new Map<number, UnitStoryboardVerdict>();
  const { videoPath, videoFile, units, productName, productCategory, folderCache, extractFrameFn } = params;
  if (!isGeminiConfigured() || !units.length) {
    return { verdicts, warning: null };
  }

  const cryptoMod = await import("node:crypto");
  let cacheFile: string | null = null;
  try {
    const st = fs.statSync(videoPath);
    const sig = units.map((u) => `${u.unit}:${u.a.toFixed(2)}-${u.b.toFixed(2)}`).join(",");
    if (folderCache) {
      const key = cryptoMod.default
        .createHash("sha256")
        .update(`${path.resolve(videoPath)}:${st.size}:${st.mtimeMs}:${sig}:sb_v2`)
        .digest("hex")
        .slice(0, 20);
      fs.mkdirSync(folderCache, { recursive: true });
      cacheFile = path.join(folderCache, `storyboard_${key}.json`);
      if (fs.existsSync(cacheFile)) {
        const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        if (Array.isArray(cached) && cached.length) {
          for (const row of cached) {
            if (typeof row?.unit === "number") verdicts.set(row.unit, row);
          }
          return { verdicts, warning: null };
        }
      }
    }
  } catch {
    cacheFile = null;
  }

  const ai = getGeminiClient();
  const tmpDir = path.join(folderCache || "/tmp", `_sb_tmp_${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  let lastWarning: string | null = null;
  const chunkSize = 8;

  try {
    for (let i = 0; i < units.length; i += chunkSize) {
      const batch = units.slice(i, i + chunkSize);
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
        {
          text:
            `Produk affiliate: "${productName || "produk"}" (kategori: ${productCategory || "umum"}).\n` +
            `File sumber: ${videoFile}.\n` +
            `Setiap unit berikut memiliki 1–2 frame berurutan dari potongan adegan video untuk memperlihatkan gerakan.\n` +
            `Analisis setiap unit:\n` +
            `- human_presence: "none" (tanpa orang), "hands_or_fingers_only" (hanya tangan/jari close-up), "half_body" (setengah badan/torso terlihat), atau "full_body" (tubuh penuh).\n` +
            `- visual_summary: deskripsi singkat padat apa yang terlihat (4-9 kata bahasa Indonesia)\n` +
            `- content_category: pilih TEPAT SATU: detail_produk | demo_pemakaian | masalah | hasil | kemasan | broll.\n` +
            `  ATURAN PENTING: jika human_presence "half_body" atau "full_body" sedang memegang, mengibas, memperagakan, atau memakai produk -> WAJIB "demo_pemakaian" (bukan detail_produk). "detail_produk" hanya untuk close-up produk/tangan jarak dekat.\n` +
            `- shot_type: close-up | medium | wide | action\n` +
            `- fit_roles: 1-3 peran paling cocok dari [Hook, Masalah, Solusi, Bukti, Keinginan, CTA]\n` +
            `- visual_tags: 3-6 kata kunci objek/aksi konkret bahasa Indonesia\n` +
            `- usable: false jika frame sangat gelap, blur parah, lantai, atau jari menutup kamera; true jika layak tayang\n` +
            `- quality_score: nilai visual 1-100`,
        },
      ];

      let addedFrames = 0;
      for (const u of batch) {
        const span = u.b - u.a;
        const times =
          span >= 1.1
            ? [
                Math.min(u.b - 0.1, u.a + span * 0.22),
                Math.min(u.b - 0.1, u.a + span * 0.78),
              ]
            : [
                u.peak_sharpness_offset != null
                  ? Math.min(u.b - 0.15, Math.max(u.a + 0.15, u.peak_sharpness_offset + 0.25))
                  : (u.a + u.b) / 2,
              ];

        const unitImages: string[] = [];
        for (let fi = 0; fi < times.length; fi++) {
          const jpg = path.join(tmpDir, `u_${u.unit}_${fi}.jpg`);
          try {
            await extractFrameFn(times[fi], jpg);
            if (fs.existsSync(jpg) && fs.statSync(jpg).size > 250) {
              unitImages.push(fs.readFileSync(jpg).toString("base64"));
            }
          } catch {
            // skip unreadable frame
          }
        }

        if (unitImages.length > 0) {
          parts.push({
            text: `unit: ${u.unit} | rentang: ${u.a.toFixed(1)}s - ${u.b.toFixed(1)}s (${unitImages.length} frame)`,
          });
          for (const b64 of unitImages) {
            parts.push({ inlineData: { mimeType: "image/jpeg", data: b64 } });
          }
          addedFrames++;
        }
      }

      if (!addedFrames) continue;

      try {
        const response = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: { parts },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  unit: { type: Type.INTEGER },
                  human_presence: { type: Type.STRING },
                  visual_summary: { type: Type.STRING },
                  content_category: { type: Type.STRING },
                  shot_type: { type: Type.STRING },
                  fit_roles: { type: Type.ARRAY, items: { type: Type.STRING } },
                  visual_tags: { type: Type.ARRAY, items: { type: Type.STRING } },
                  usable: { type: Type.BOOLEAN },
                  quality_score: { type: Type.INTEGER },
                },
                required: [
                  "unit",
                  "human_presence",
                  "visual_summary",
                  "content_category",
                  "shot_type",
                  "fit_roles",
                  "visual_tags",
                  "usable",
                  "quality_score",
                ],
              },
            },
          },
        });

        const parsed = JSON.parse((response.text ?? "[]").trim());
        if (Array.isArray(parsed)) {
          for (const row of parsed) {
            const unitId = Number(row?.unit);
            if (!Number.isFinite(unitId)) continue;
            const validCats = new Set([
              "detail_produk",
              "demo_pemakaian",
              "masalah",
              "hasil",
              "kemasan",
              "broll",
            ]);
            const humanPresence = normalizeHumanPresence(row?.human_presence);
            const catRaw = String(row?.content_category || "broll").trim().toLowerCase();
            let content_category = (
              validCats.has(catRaw) ? catRaw : "broll"
            ) as UnitStoryboardVerdict["content_category"];
            // Enforce user's body-scale rule on storyboard scenes too
            if (
              (humanPresence === "half_body" || humanPresence === "full_body") &&
              (content_category === "detail_produk" || content_category === "broll")
            ) {
              content_category = "demo_pemakaian";
            }
            const shotRaw = String(row?.shot_type || "medium").trim().toLowerCase();
            const shot_type = (
              ["close-up", "medium", "wide", "action"].includes(shotRaw) ? shotRaw : "medium"
            ) as UnitStoryboardVerdict["shot_type"];
            const fit_roles = Array.isArray(row?.fit_roles)
              ? row.fit_roles
                  .map((r: unknown) => String(r).trim())
                  .filter((r: string) => VALID_ROLES.has(r))
              : [];
            const visual_tags = Array.isArray(row?.visual_tags)
              ? row.visual_tags.map((t: unknown) => String(t).trim().toLowerCase()).filter(Boolean)
              : [];
            verdicts.set(unitId, {
              unit: unitId,
              human_presence: humanPresence,
              visual_summary: String(row?.visual_summary || "").trim().slice(0, 120),
              content_category,
              shot_type,
              fit_roles: fit_roles as UnitStoryboardVerdict["fit_roles"],
              visual_tags: visual_tags.slice(0, 8),
              usable: row?.usable !== false,
              quality_score: Math.max(1, Math.min(100, Math.round(Number(row?.quality_score ?? 70)))),
            });
          }
        }
      } catch (err) {
        lastWarning = formatGeminiError(err);
      }
    }

    if (cacheFile && verdicts.size > 0) {
      try {
        fs.writeFileSync(cacheFile, JSON.stringify([...verdicts.values()]), "utf8");
      } catch {
        // ignore
      }
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }

  return { verdicts, warning: lastWarning };
}

