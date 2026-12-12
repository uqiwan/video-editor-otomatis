import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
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

export interface VideoVisionVerdict {
  item_id: string;
  bucket: Extract<AssetBucket, "detail" | "demo" | "umum">;
  confidence: number;
  reason: string;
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
          `Setiap item memiliki 1 gambar contact sheet (3 frame berurutan dari awal, tengah, akhir klip).\n` +
          `Tugas: klasifikasikan setiap klip ke TEPAT SATU kategori:\n` +
          `- "detail": fokus close-up pada bentuk produk, kemasan, botol, bahan, tekstur, label, unboxing statis, tanpa orang/tangan yang sedang memakainya.\n` +
          `- "demo": memperlihatkan produk sedang dipakai, dioles, disemprot, dikenakan model, diuji coba, tutorial penggunaan, atau perbandingan sebelum-sesudah.\n` +
          `- "umum": B-roll umum, transisi ruangan/latar belakang netral yang tidak menunjukkan detail fisik produk maupun aksi demo.\n` +
          `Berikan alasan singkat bahasa Indonesia (maks 8 kata) dan confidence integer 55-98.`,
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
                bucket: { type: Type.STRING },
                confidence: { type: Type.INTEGER },
                reason: { type: Type.STRING },
              },
              required: ["item_id", "bucket", "confidence", "reason"],
            },
          },
        },
      });

      const rawText = (response.text ?? "[]").trim();
      const parsed = JSON.parse(rawText);
      if (Array.isArray(parsed)) {
        for (const row of parsed) {
          const id = String(row?.item_id || "").trim();
          const bRaw = String(row?.bucket || "").toLowerCase().trim();
          const bucket: Extract<AssetBucket, "detail" | "demo" | "umum"> =
            bRaw === "detail" || bRaw === "demo" || bRaw === "umum" ? bRaw : "umum";
          const confNum = Number(row?.confidence ?? 75);
          const confidence = Math.max(55, Math.min(98, Math.round(Number.isFinite(confNum) ? confNum : 75)));
          const reason = String(row?.reason || "Klasifikasi visual AI").trim().slice(0, 80);
          if (id) {
            verdicts.set(id, { item_id: id, bucket, confidence, reason });
          }
        }
      }
    } catch (err) {
      lastWarning = formatGeminiError(err);
    }
  }

  return { verdicts, warning: lastWarning };
}

export async function transcribeShortVoWithGemini(
  audioPath: string
): Promise<{ transcript: string | null; warning: string | null }> {
  if (!isGeminiConfigured()) return { transcript: null, warning: null };
  const ext = path.extname(audioPath).toLowerCase();
  const mimeMap: Record<string, string> = {
    ".mp3": "audio/mp3",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
  };
  const mimeType = mimeMap[ext] || "audio/mpeg";
  try {
    const stat = fs.statSync(audioPath);
    if (stat.size > 12 * 1024 * 1024) {
      return { transcript: null, warning: null };
    }
    const ai = getGeminiClient();
    const b64 = fs.readFileSync(audioPath).toString("base64");
    const response = await ai.models.generateContent({
      model: "gemini-3.5-transcribe",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: b64,
            },
          },
          {
            text: "Transkripsikan ucapan pada audio ini secara ringkas apa adanya. Jika hanya musik tanpa suara manusia, balas persis dengan [MUSIK_SAJA].",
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

export interface GeminiVoSegment {
  start: number;
  end: number;
  text: string;
  peran_alur?: "Hook" | "Masalah" | "Solusi" | "Bukti" | "Keinginan" | "CTA";
  visual_cue?: string;
}

const VALID_ROLES = new Set(["Hook", "Masalah", "Solusi", "Bukti", "Keinginan", "CTA"]);

export async function transcribeVoSegmentsWithGemini(params: {
  audioPath: string;
  durAudio: number;
  existingScriptText?: string;
  productName?: string | null;
  folderCache?: string;
}): Promise<{ segments: GeminiVoSegment[]; warning: string | null }> {
  const { audioPath, durAudio, existingScriptText = "", productName, folderCache } = params;
  if (!isGeminiConfigured() || !fs.existsSync(audioPath)) {
    return { segments: [], warning: null };
  }

  const cryptoMod = await import("node:crypto");
  let cacheFile: string | null = null;
  try {
    const stat = fs.statSync(audioPath);
    if (stat.size > 15 * 1024 * 1024) {
      return { segments: [], warning: null };
    }
    if (folderCache) {
      const key = cryptoMod.default
        .createHash("sha256")
        .update(`${path.resolve(audioPath)}:${stat.size}:${stat.mtimeMs}:${existingScriptText.trim()}:vo_seg_v1`)
        .digest("hex")
        .slice(0, 20);
      fs.mkdirSync(folderCache, { recursive: true });
      cacheFile = path.join(folderCache, `gemini_vo_${key}.json`);
      if (fs.existsSync(cacheFile)) {
        const cached = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        if (Array.isArray(cached) && cached.length) {
          return { segments: cached, warning: null };
        }
      }
    }

    const ext = path.extname(audioPath).toLowerCase();
    const mimeMap: Record<string, string> = {
      ".mp3": "audio/mp3",
      ".wav": "audio/wav",
      ".m4a": "audio/mp4",
      ".aac": "audio/aac",
      ".ogg": "audio/ogg",
      ".flac": "audio/flac",
    };
    const mimeType = mimeMap[ext] || "audio/mpeg";
    const ai = getGeminiClient();
    const b64 = fs.readFileSync(audioPath).toString("base64");

    const scriptPrompt = existingScriptText.trim()
      ? `Naskah referensi (gunakan kata-kata persis seperti yang diucapkan di audio):\n"""\n${existingScriptText.trim().slice(0, 3000)}\n"""\n`
      : `Tidak ada teks skrip — transkripsikan kata demi kata apa yang diucapkan pada audio.\n`;

    const promptText =
      `Kamu adalah editor video affiliate profesional untuk produk "${productName || "produk affiliate"}".\n` +
      `Durasi total audio adalah ${durAudio.toFixed(2)} detik.\n` +
      scriptPrompt +
      `Tugas:\n` +
      `1. Pecah audio voice-over ini menjadi 4 sampai 12 segmen adegan visual (ideal 1.2 - 3.2 detik per segmen, segmen pembuka Hook <= 3.0 detik) dengan timestamp [start, end] dalam detik yang tepat sesuai waktu ucapan terdengar.\n` +
      `2. Pastikan start/end urut naik dari 0 sampai ${durAudio.toFixed(2)} tanpa celah aneh.\n` +
      `3. Isi "text" dengan kalimat yang tepat diucapkan pada rentang waktu itu.\n` +
      `4. Isi "peran_alur" dengan tepat satu dari: Hook, Masalah, Solusi, Bukti, Keinginan, CTA.\n` +
      `5. Isi "visual_cue" dengan 3-6 kata kunci visual konkret bahasa Indonesia tentang footage video apa yang harus muncul saat kalimat itu diucapkan (misal: "close up tekstur bahan halus", "tangan memakai produk langsung", "tampilan kemasan botol").`;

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
            },
            required: ["start", "end", "text", "peran_alur", "visual_cue"],
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "[]").trim());
    if (!Array.isArray(parsed) || !parsed.length) {
      return { segments: [], warning: null };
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
      cleaned.push({
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        text,
        ...(peran_alur ? { peran_alur } : {}),
        visual_cue: String(row?.visual_cue || "").trim(),
      });
      cursor = end;
    }
    if (cleaned.length) {
      cleaned[0].start = 0;
      cleaned[cleaned.length - 1].end = Number(durAudio.toFixed(3));
      if (cacheFile) {
        try {
          fs.writeFileSync(cacheFile, JSON.stringify(cleaned), "utf8");
        } catch {
          // ignore cache write failure
        }
      }
    }
    return { segments: cleaned, warning: null };
  } catch (err) {
    return { segments: [], warning: formatGeminiError(err) };
  }
}

export interface UnitStoryboardVerdict {
  unit: number;
  visual_summary: string;
  content_category: "detail_produk" | "demo_pemakaian" | "masalah" | "hasil" | "kemasan" | "broll";
  shot_type: "close-up" | "medium" | "wide" | "action";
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
        .update(`${path.resolve(videoPath)}:${st.size}:${st.mtimeMs}:${sig}:sb_v1`)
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
            `Setiap unit berikut memiliki 1 keyframe dari potongan adegan video.\n` +
            `Analisis setiap unit untuk membantu editor memilih adegan paling cocok dengan narasi Voice Over:\n` +
            `- visual_summary: deskripsi singkat padat apa yang terlihat (4-9 kata bahasa Indonesia)\n` +
            `- content_category: pilih TEPAT SATU: detail_produk | demo_pemakaian | masalah | hasil | kemasan | broll\n` +
            `- shot_type: close-up | medium | wide | action\n` +
            `- fit_roles: 1-3 peran paling cocok dari [Hook, Masalah, Solusi, Bukti, Keinginan, CTA]\n` +
            `- visual_tags: 3-6 kata kunci objek/aksi konkret bahasa Indonesia (misal: botol, tekstur, tangan, oles, kemasan, jahitan, model)\n` +
            `- usable: false jika frame sangat gelap, blur parah, lantai, atau jari menutup kamera; true jika layak tayang\n` +
            `- quality_score: nilai visual 1-100`,
        },
      ];

      let addedFrames = 0;
      for (const u of batch) {
        const tMid =
          u.peak_sharpness_offset != null
            ? Math.min(u.b - 0.15, Math.max(u.a + 0.15, u.peak_sharpness_offset + 0.25))
            : (u.a + u.b) / 2;
        const jpg = path.join(tmpDir, `u_${u.unit}.jpg`);
        try {
          await extractFrameFn(tMid, jpg);
          if (fs.existsSync(jpg) && fs.statSync(jpg).size > 250) {
            const b64 = fs.readFileSync(jpg).toString("base64");
            parts.push({
              text: `unit: ${u.unit} | rentang: ${u.a.toFixed(1)}s - ${u.b.toFixed(1)}s`,
            });
            parts.push({ inlineData: { mimeType: "image/jpeg", data: b64 } });
            addedFrames++;
          }
        } catch {
          // skip unreadable frame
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
            const catRaw = String(row?.content_category || "broll").trim().toLowerCase();
            const content_category = (
              validCats.has(catRaw) ? catRaw : "broll"
            ) as UnitStoryboardVerdict["content_category"];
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

