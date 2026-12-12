import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { jalankanPerintah } from "../ffmpeg.js";
import type { AssetBucket, SmartClassifierHints } from "../types.js";
import { tokenizeRelativePath } from "./audio_classifier.js";

const DETAIL_KEYWORDS = [
  "detail",
  "closeup",
  "close_up",
  "cu",
  "macro",
  "tekstur",
  "texture",
  "kemasan",
  "box",
  "packaging",
  "unbox",
  "unboxing",
  "botol",
  "label",
  "bahan",
  "kain",
  "jahitan",
  "stitch",
  "produk",
  "product",
  "pack",
];

const DEMO_KEYWORDS = [
  "demo",
  "pakai",
  "pemakaian",
  "use",
  "usage",
  "apply",
  "oles",
  "semprot",
  "tryon",
  "try_on",
  "tutorial",
  "cara",
  "before",
  "after",
  "hasil",
  "review",
  "wajah",
  "tangan",
  "model",
  "dikenakan",
  "test",
  "uji",
  "action",
];

const UMUM_KEYWORDS = [
  "umum",
  "broll",
  "b_roll",
  "transisi",
  "aesthetic",
  "latar",
  "background",
  "filler",
];

export interface VideoClassificationResult {
  bucket: Extract<AssetBucket, "detail" | "demo" | "umum">;
  confidence: number;
  needs_review: boolean;
  reasons: string[];
  thumb_ready: boolean;
  motion_score: number | null;
}

export function scoreVideoFromPath(params: {
  relativePath: string;
  hints?: SmartClassifierHints;
}): {
  detailScore: number;
  demoScore: number;
  umumScore: number;
  reasons: string[];
  hasDecisivePathHint: boolean;
} {
  let detailScore = 0;
  let demoScore = 0;
  let umumScore = 0;
  const reasons: string[] = [];

  const { folderSlugs, folderTokens, fileTokens, prefixToken } = tokenizeRelativePath(
    params.relativePath
  );
  const stemLower = path
    .basename(params.relativePath, path.extname(params.relativePath))
    .toLowerCase();

  // Phase 3 learned hints per project
  if (params.hints?.folder_tokens) {
    const folderKeys = Array.from(new Set([...folderSlugs, ...folderTokens]));
    for (const ft of folderKeys) {
      const learned = params.hints.folder_tokens[ft];
      if (learned === "detail") {
        detailScore += 40;
        reasons.push(`Folder '${ft}' diingat sebagai Detail Produk`);
      } else if (learned === "demo") {
        demoScore += 40;
        reasons.push(`Folder '${ft}' diingat sebagai Demo Pemakaian`);
      } else if (learned === "umum") {
        umumScore += 38;
        reasons.push(`Folder '${ft}' diingat sebagai Klip Umum`);
      }
    }
  }
  if (prefixToken && params.hints?.prefix_tokens?.[prefixToken]) {
    const learned = params.hints.prefix_tokens[prefixToken];
    if (learned === "detail") {
      detailScore += 34;
      reasons.push(`Prefix '${prefixToken}' diingat sebagai Detail`);
    } else if (learned === "demo") {
      demoScore += 34;
      reasons.push(`Prefix '${prefixToken}' diingat sebagai Demo`);
    } else if (learned === "umum") {
      umumScore += 32;
      reasons.push(`Prefix '${prefixToken}' diingat sebagai Umum`);
    }
  }

  const allTokens = new Set([...folderTokens, ...fileTokens]);
  const hitDetail = DETAIL_KEYWORDS.some((kw) => allTokens.has(kw) || stemLower.includes(kw));
  const hitDemo = DEMO_KEYWORDS.some((kw) => allTokens.has(kw) || stemLower.includes(kw));
  const hitUmum = UMUM_KEYWORDS.some((kw) => allTokens.has(kw) || stemLower.includes(kw));

  if (hitDetail && !hitDemo) {
    detailScore += 36;
    reasons.push("Nama/folder mengarah ke Detail Produk");
  } else if (hitDemo && !hitDetail) {
    demoScore += 36;
    reasons.push("Nama/folder mengarah ke Demo Pemakaian");
  } else if (hitUmum && !hitDetail && !hitDemo) {
    umumScore += 32;
    reasons.push("Nama/folder mengarah ke Klip Umum / B-roll");
  }

  const hasDecisivePathHint = Math.max(detailScore, demoScore, umumScore) >= 30;
  return { detailScore, demoScore, umumScore, reasons, hasDecisivePathHint };
}

export async function generateVideoContactSheet(
  videoPath: string,
  durasi: number | null,
  outThumbPath: string
): Promise<boolean> {
  fs.mkdirSync(path.dirname(outThumbPath), { recursive: true });
  const dur = durasi && durasi > 0 ? durasi : 3;

  // Try 3-frame horizontal contact sheet for rich preview + AI Vision context
  if (dur >= 1.5) {
    const t1 = (dur * 0.18).toFixed(2);
    const t2 = (dur * 0.5).toFixed(2);
    const t3 = (dur * 0.82).toFixed(2);
    try {
      await jalankanPerintah(
        "ffmpeg",
        [
          "-y",
          "-ss",
          t1,
          "-i",
          videoPath,
          "-ss",
          t2,
          "-i",
          videoPath,
          "-ss",
          t3,
          "-i",
          videoPath,
          "-filter_complex",
          "[0:v]scale=320:-2[a];[1:v]scale=320:-2[b];[2:v]scale=320:-2[c];[a][b][c]hstack=inputs=3[out]",
          "-map",
          "[out]",
          "-frames:v",
          "1",
          "-q:v",
          "4",
          outThumbPath,
        ],
        undefined,
        { timeoutMs: 18000 }
      );
      if (fs.existsSync(outThumbPath) && fs.statSync(outThumbPath).size > 400) {
        return true;
      }
    } catch {
      // Fall back to single frame below
    }
  }

  try {
    await jalankanPerintah(
      "ffmpeg",
      [
        "-y",
        "-ss",
        Math.min(Math.max(0, dur * 0.25), 2.5).toFixed(2),
        "-i",
        videoPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=320:-2",
        "-q:v",
        "4",
        outThumbPath,
      ],
      undefined,
      { timeoutMs: 12000 }
    );
    return fs.existsSync(outThumbPath) && fs.statSync(outThumbPath).size > 300;
  } catch {
    return false;
  }
}

function measureQuickVideoMotion(videoPath: string): Promise<number | null> {
  return new Promise((resolve) => {
    execFile(
      "ffmpeg",
      [
        "-v",
        "error",
        "-t",
        "8",
        "-i",
        videoPath,
        "-an",
        "-vf",
        "fps=2,scale=16:16:flags=area,format=gray",
        "-f",
        "rawvideo",
        "-",
      ],
      { encoding: "buffer", maxBuffer: 4 * 1024 * 1024, timeout: 12000 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
        const frameSize = 256;
        const frames = Math.floor(buf.length / frameSize);
        if (frames < 2) {
          resolve(null);
          return;
        }
        let sumDiff = 0;
        for (let f = 1; f < frames; f++) {
          const cur = f * frameSize;
          const prev = (f - 1) * frameSize;
          let frameDiff = 0;
          for (let p = 0; p < frameSize; p++) {
            frameDiff += Math.abs(buf[cur + p] - buf[prev + p]);
          }
          sumDiff += frameDiff / (frameSize * 255);
        }
        resolve(Number((sumDiff / (frames - 1)).toFixed(4)));
      }
    );
  });
}

export async function classifyVideoFile(params: {
  filePath: string;
  relativePath: string;
  durasi: number | null;
  outThumbPath: string;
  hints?: SmartClassifierHints;
}): Promise<VideoClassificationResult> {
  const pathScore = scoreVideoFromPath({
    relativePath: params.relativePath,
    hints: params.hints,
  });

  let detailScore = pathScore.detailScore;
  let demoScore = pathScore.demoScore;
  const umumScore = pathScore.umumScore;
  const reasons = [...pathScore.reasons];

  const [thumbReady, motion] = await Promise.all([
    generateVideoContactSheet(params.filePath, params.durasi, params.outThumbPath),
    measureQuickVideoMotion(params.filePath),
  ]);

  if (motion !== null) {
    if (motion <= 0.035) {
      detailScore += 12;
      reasons.push("Gerakan kamera rendah / stabil");
    } else if (motion >= 0.085) {
      demoScore += 12;
      reasons.push("Aktivitas gerak klip tinggi");
    }
  }

  let bucket: Extract<AssetBucket, "detail" | "demo" | "umum">;
  if (umumScore > detailScore && umumScore > demoScore) {
    bucket = "umum";
  } else if (demoScore > detailScore) {
    bucket = "demo";
  } else {
    bucket = "detail";
  }

  const maxScore = Math.max(detailScore, demoScore, umumScore);
  const sorted = [detailScore, demoScore, umumScore].sort((a, b) => b - a);
  const margin = sorted[0] - sorted[1];

  // Without path hint or AI vision, mark ambiguous so user or Vision AI verifies it
  let confidence = pathScore.hasDecisivePathHint
    ? Math.max(76, Math.min(95, Math.round(62 + margin * 0.85)))
    : Math.max(48, Math.min(68, Math.round(50 + maxScore * 0.9)));

  if (!pathScore.hasDecisivePathHint && motion === null) {
    confidence = 50;
  }

  if (!reasons.length) {
    reasons.push("Nama generik — perlu cek visual");
  }

  return {
    bucket,
    confidence,
    needs_review: confidence < 74,
    reasons: reasons.slice(0, 3),
    thumb_ready: thumbReady,
    motion_score: motion,
  };
}
