import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  BOBOT_KRITERIA_PERAN,
  buatKonfigurasiDefault,
  terapkanOverride,
  terapkanPresetGayaEdit,
  terapkanPresetKualitas,
  terapkanPresetRitme,
} from "./config.js";
import { eksporFinal } from "./edl.js";
import {
  analisisSinyalUnitVideo,
  cariBgm,
  deteksiAdeganVideo,
  deteksiAwalEnergiBgm,
  deteksiBeatBgm,
  durasiFile,
  jalankanPerintah,
  rapikanAudioVoOtomatis,
  ukurLoudnessEbur128,
} from "./ffmpeg.js";
import { analisisNarasi, type TranskripMeta } from "./narration.js";
import { hitungRencanaOverlay } from "./overlay.js";
import {
  bacaSkripNarasi,
  cariFileMedia,
  muatInfoProyek,
  selesaikanAudio,
  simpanRencana,
  susunRencana,
  terapkanPresetProyek,
  validasiVideo,
} from "./project.js";
import { analyzeVideoStoryboardWithGemini, isGeminiConfigured } from "./services/gemini_client.js";
import type {
  KandidatAlternatif,
  KonfigurasiData,
  LoudnessInfo,
  Rencana,
  StrategiHook,
  VisualUnitAnalysis,
} from "./types.js";

function extractFilenameTokens(filePath: string): string[] {
  const base = path.basename(filePath, path.extname(filePath)).toLowerCase();
  return base
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w));
}

function buatUnit(
  adeganVideo: Array<Array<[number, number]>>,
  durasiVideo: number[],
  cfg: KonfigurasiData
): Array<{ unit: number; video: number; a: number; b: number; durasi: number }> {
  const units: Array<{ unit: number; video: number; a: number; b: number; durasi: number }> = [];
  adeganVideo.forEach((daftar, vi) => {
    const dur = durasiVideo[vi];
    for (const [a, b] of daftar) {
      const panjangSeg = b - a;
      // Preserve soft/signal-split segments cleanly while trimming hard-cut flash frames
      const margin =
        panjangSeg <= 3.8
          ? Math.min(cfg.margin_transisi, 0.12)
          : Math.min(cfg.margin_transisi, 0.25);
      const aAman = a + (a > 0.05 ? margin : 0);
      const bAman = b - (b < dur - 0.05 ? margin : 0);
      const panjang = bAman - aAman;
      if (panjang < 0.7) continue;
      const n = Math.max(1, Math.ceil(panjang / cfg.batas_adegan_panjang));
      const lebar = panjang / n;
      for (let k = 0; k < n; k++) {
        const ua = aAman + k * lebar;
        const ub = aAman + (k + 1) * lebar;
        units.push({
          unit: units.length,
          video: vi,
          a: Number(ua.toFixed(3)),
          b: Number(ub.toFixed(3)),
          durasi: Number((ub - ua).toFixed(3)),
        });
      }
    }
  });

  if (!units.length) {
    durasiVideo.forEach((dur, vi) => {
      units.push({ unit: units.length, video: vi, a: 0, b: dur, durasi: dur });
    });
  }
  return units;
}

interface ScoredCandidate {
  unit: number;
  video: number;
  mulai: number;
  panjang: number;
  faktor: number;
  level: number;
  bin: number;
  frame_tengah: number;
  jenis_bidikan: string;
  isi_utama: string;
  kategori_bukti: string[];
  pakai_ulang_slot: boolean;
  focus_x: number;
  focus_y: number;
  kecemerlangan: number;
  variasi_ulang: "normal" | "zoom_ketat" | "speed_115" | "subklip_geser";
  kategori_media?: "detail" | "demo" | "umum";
  skor_detail: Record<string, number>;
  alasan: string;
}

function skorUnitDasar(params: {
  slotIdx: number;
  slotInfo: Record<string, any>;
  unit: VisualUnitAnalysis;
  durasiVideo: number[];
  cfg: KonfigurasiData;
  videoRole?: "detail" | "demo" | "umum";
  filenameTokens?: string[];
  strategiHook?: StrategiHook;
}): ScoredCandidate {
  const {
    slotIdx,
    slotInfo,
    unit,
    durasiVideo,
    cfg,
    videoRole,
    filenameTokens = [],
    strategiHook = "auto",
  } = params;
  const butuh = Math.max(0.25, Number(slotInfo.akhir) - Number(slotInfo.mulai));
  const peran = String(slotInfo.peran_alur || (slotIdx === 0 ? "Hook" : "Bukti"));

  // Smart clip entry offset: dynamic motion start for Hook/Masalah/Action, crisp product showcase for Bukti/Solusi/CTA
  let startOffset = unit.a;
  const maxSafeStart = Math.max(
    unit.a,
    unit.b - Math.max(0.7, Math.min(butuh, unit.durasi * 0.78))
  );
  if (peran === "Hook" || peran === "Masalah" || videoRole === "demo") {
    if (unit.peak_motion_offset != null && unit.peak_motion_offset > unit.a) {
      startOffset = Math.min(unit.peak_motion_offset, maxSafeStart);
    }
  } else if (unit.peak_sharpness_offset != null && unit.peak_sharpness_offset > unit.a) {
    startOffset = Math.min(unit.peak_sharpness_offset, maxSafeStart);
  }
  const availFromOffset = Math.max(0.25, unit.b - startOffset);
  const panjang = Math.min(butuh, availFromOffset);
  const faktor = butuh / Math.max(0.1, panjang);
  const bobot = BOBOT_KRITERIA_PERAN[peran] || BOBOT_KRITERIA_PERAN.Bukti;

  const jenisBidikan = unit.jenis_bidikan || "medium";
  const gerakan = unit.gerak;
  const gerakAwal = unit.gerak_awal ?? gerakan;
  const kejelasanBase = (unit.kontras_ketajaman * 0.55) + ((unit.sharpness_center ?? unit.kontras_ketajaman) * 0.15) + (unit.kecemerlangan * 0.3);
  const kejelasan = Number(Math.min(0.98, unit.vision_score != null ? kejelasanBase * 0.65 + (unit.vision_score / 100) * 0.35 : kejelasanBase).toFixed(3));

  // Role-specific affinity based on real visual metrics (Hook prioritizes immediate initial motion)
  let dayaTarik = Number((0.45 * gerakReward(peran, gerakan) + 0.55 * kejelasan).toFixed(3));
  if (peran === "Hook") {
    dayaTarik = Number((0.42 * gerakAwal + 0.23 * gerakan + 0.35 * kejelasan).toFixed(3));
  }

  let bukti = (slotInfo.label_bukti || []).length ? 0.58 : 0.62;
  if (peran === "Bukti" || peran === "Solusi" || (slotInfo.label_bukti || []).length) {
    const detailBonus = jenisBidikan === "close-up" ? 0.24 : jenisBidikan === "medium" ? 0.14 : 0.04;
    bukti = Number(Math.min(0.96, 0.45 + unit.kontras_ketajaman * 0.35 + detailBonus).toFixed(3));
  }

  const narasi = Number(Math.min(0.95, 0.5 + kejelasan * 0.35 + (faktor <= 1.1 ? 0.1 : 0)).toFixed(3));
  const informasi = Number(Math.min(0.95, 0.45 + unit.kontras_ketajaman * 0.45).toFixed(3));

  let dasar =
    (bobot.daya_tarik || 0.2) * dayaTarik +
    (bobot.narasi || 0.2) * narasi +
    (bobot.kejelasan || 0.2) * kejelasan +
    (bobot.gerakan || 0.1) * (peran === "Hook" ? gerakAwal : gerakan) +
    (bobot.informasi || 0.1) * informasi +
    (bobot.bukti || 0.2) * bukti;

  // Strongly penalize unusable frames (black, blown-out, blurry whip-pans, lens occlusion)
  if (unit.is_unusable) {
    dasar -= 0.55;
  } else if ((unit.shake_ratio ?? 0) > 0.45) {
    dasar -= 0.18 * (unit.shake_ratio ?? 0);
  }

  // Penalize static/blurry/dark Hook clips, reward high-energy dynamic Hook openings
  if (peran === "Hook") {
    if (gerakAwal < cfg.ambang_gerak_hook_min) {
      dasar -= cfg.penalti_hook_statis;
    } else if (gerakAwal >= 0.62 && kejelasan >= 0.6) {
      dasar += cfg.bonus_hook_atraktif;
    }
    if (jenisBidikan === "close-up" && gerakAwal < 0.38) {
      dasar -= cfg.penalti_hook_closeup_lambat;
    }
    if ((strategiHook === "bukti_ekstrem" || strategiHook === "value_anchor") && slotIdx === 0) {
      if (videoRole === "detail" || jenisBidikan === "close-up") dasar += 0.13;
    } else if (
      (strategiHook === "pain_callout" || strategiHook === "larangan" || strategiHook === "before_after") &&
      slotIdx === 0
    ) {
      if (videoRole === "demo" || jenisBidikan === "action") dasar += 0.13;
    }
  }

  // Role-specific affinity based on explicit asset buckets (Detail Produk vs Demo Pemakaian)
  if (videoRole === "demo") {
    if (peran === "Solusi" || peran === "Bukti") {
      dasar += 0.2;
    } else if (peran === "Masalah") {
      dasar += 0.16;
    } else if (peran === "Hook") {
      dasar += 0.1;
    }
  } else if (videoRole === "detail") {
    if (peran === "Keinginan" || peran === "CTA") {
      dasar += 0.16;
    } else if (peran === "Solusi") {
      dasar += 0.14;
    } else if (peran === "Hook" || peran === "Bukti") {
      dasar += 0.09;
    }
  }

  // Semantic VO-to-Visual matching (Gemini Storyboard tags + Filename tokens + Label Bukti)
  const slotVisualTokens: string[] = [
    ...(Array.isArray(slotInfo.kata_visual) ? slotInfo.kata_visual : []),
    ...(Array.isArray(slotInfo.label_bukti)
      ? slotInfo.label_bukti.flatMap((lb: string) => String(lb).toLowerCase().split(/[_\s]+/))
      : []),
  ].filter((t) => t.length >= 3);

  const summaryTokens = unit.visual_summary
    ? unit.visual_summary.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t.length >= 3)
    : [];
  const unitSemanticSet = new Set<string>([
    ...filenameTokens,
    ...(unit.visual_tags || []),
    ...summaryTokens,
    ...(unit.content_category ? unit.content_category.split("_") : []),
  ]);

  const matchedCues: string[] = [];
  for (const tok of slotVisualTokens) {
    if (unitSemanticSet.has(tok) && !matchedCues.includes(tok)) {
      matchedCues.push(tok);
    }
  }
  if (matchedCues.length > 0) {
    const overlapRatio = Math.min(1, matchedCues.length / Math.max(2, Math.min(5, slotVisualTokens.length)));
    dasar += Number((0.32 * overlapRatio).toFixed(3));
  }

  if (Array.isArray(unit.fit_roles) && unit.fit_roles.includes(peran)) {
    dasar += 0.22;
  }

  if (unit.content_category) {
    if (unit.content_category === "masalah") {
      if (peran === "Masalah" || peran === "Hook") {
        dasar += 0.2;
      } else if (peran === "Solusi" || peran === "Keinginan" || peran === "CTA") {
        dasar -= 0.12;
      }
    } else if (unit.content_category === "detail_produk" || unit.content_category === "kemasan") {
      if (peran === "Solusi" || peran === "Bukti" || peran === "CTA") {
        dasar += 0.18;
      } else if (peran === "Masalah") {
        dasar -= 0.06;
      }
    } else if (unit.content_category === "demo_pemakaian") {
      if (peran === "Solusi" || peran === "Bukti") {
        dasar += 0.2;
      } else if (peran === "Hook" || peran === "Masalah") {
        dasar += 0.12;
      }
    } else if (
      unit.content_category === "hasil" &&
      (peran === "Keinginan" || peran === "Bukti" || peran === "CTA")
    ) {
      dasar += 0.18;
    }
  }

  // Visual-tag & proof alignment boost
  const tagsVis = unit.tags_visual || [];
  const labelBuktiList: string[] = slotInfo.label_bukti || [];
  const needDetail = labelBuktiList.some((lb) =>
    [
      "bahan",
      "jahitan",
      "detail_produk",
      "brand_kemasan",
      "ukuran",
      "lebar_pinggang",
      "tekstur_formula",
      "kemasan_varian",
      "fitur_teknis",
    ].includes(lb)
  );
  const needDemo = labelBuktiList.some((lb) =>
    ["dikenakan_model", "tampilan_keseluruhan", "ajakan_pembelian", "pemakaian_aplikasi", "hasil_efek"].includes(lb)
  );
  if (needDetail && tagsVis.includes("close_up_tajam")) dasar += 0.1;
  if (needDemo && (tagsVis.includes("gerak_tinggi") || tagsVis.includes("demo_jelas"))) dasar += 0.1;
  if (peran === "Keinginan" && tagsVis.includes("cerah")) dasar += 0.08;
  if ((peran === "Masalah" || peran === "Solusi") && tagsVis.includes("aksi_cepat")) dasar += 0.07;

  if (peran === "CTA") {
    if (unit.kontras_ketajaman >= 0.52 && unit.kecemerlangan >= 0.36 && unit.kecemerlangan <= 0.8) {
      dasar += 0.14;
    }
    if (unit.focus_y >= 0.24 && unit.focus_y <= 0.62) {
      dasar += 0.12;
    } else if (unit.focus_y > 0.74) {
      dasar -= 0.1;
    }
    if (gerakan > 0.82) {
      dasar -= 0.1;
    }
    if (tagsVis.includes("close_up_tajam") || tagsVis.includes("demo_jelas")) {
      dasar += 0.08;
    }
  }

  // Penalize heavy slow-motion mismatch
  if (faktor > cfg.slowmo_maks) {
    dasar -= 0.18 * (faktor - cfg.slowmo_maks);
  }

  const durV = Math.max(1, durasiVideo[unit.video] || 1);
  const numBin = Math.max(3, Math.round(durV / 6));
  const tengah = startOffset + panjang / 2;
  const bin = Math.min(numBin - 1, Math.floor((tengah / durV) * numBin));

  const roleTag = videoRole ? ` [${videoRole.toUpperCase()}]` : "";
  const cueNote = matchedCues.length ? ` · cocok "${matchedCues.slice(0, 2).join(", ")}"` : "";
  const summaryNote = unit.visual_summary ? ` — ${unit.visual_summary}` : "";
  return {
    unit: unit.unit,
    video: unit.video,
    mulai: startOffset,
    panjang,
    faktor,
    level: 1,
    bin,
    frame_tengah: Math.round((startOffset + panjang * 0.5) / Math.max(0.1, cfg.step_sampel)),
    jenis_bidikan: jenisBidikan,
    isi_utama:
      unit.content_category ||
      (videoRole === "detail"
        ? "detail_produk"
        : videoRole === "demo"
          ? "produk_demonstrasi"
          : jenisBidikan === "close-up"
            ? "detail_produk"
            : jenisBidikan === "action"
              ? "produk_demonstrasi"
              : "produk_dengan_kemasan"),
    kategori_bukti: [...(slotInfo.label_bukti || [])],
    pakai_ulang_slot: false,
    focus_x: unit.focus_x,
    focus_y: unit.focus_y,
    kecemerlangan: unit.kecemerlangan,
    variasi_ulang: "normal",
    ...(videoRole ? { kategori_media: videoRole } : {}),
    skor_detail: {
      total: Number(dasar.toFixed(4)),
      dasar: Number(dasar.toFixed(4)),
      daya_tarik: dayaTarik,
      narasi,
      kejelasan,
      gerakan,
      informasi,
      bukti,
      produk: Number(Math.min(0.95, (bukti + kejelasan) / 2).toFixed(3)),
    },
    alasan: `Peran ${peran}${roleTag} (${jenisBidikan}, gerak=${gerakan.toFixed(2)}, tajam=${unit.kontras_ketajaman.toFixed(2)}${cueNote})${summaryNote}: skor=${dasar.toFixed(3)}`,
  };
}

function gerakReward(peran: string, gerak: number): number {
  if (peran === "Hook") return gerak;
  if (peran === "Masalah" || peran === "Keinginan") return 0.85 * gerak + 0.15 * 0.7;
  if (peran === "Bukti" || peran === "Solusi") {
    return 0.55 * gerak + 0.45 * (1 - Math.abs(gerak - 0.52));
  }
  return 0.7 * gerak + 0.3 * 0.65;
}

function pilihKlipGlobalOptimal(params: {
  slots: Array<Record<string, any>>;
  analyzedUnits: VisualUnitAnalysis[];
  durasiVideo: number[];
  cfg: KonfigurasiData;
  videoRoles?: Array<"detail" | "demo" | "umum" | undefined>;
  videoFilenameTokens?: string[][];
  strictNoReuse?: boolean;
  strategiHook?: StrategiHook;
}): { chosenPerSlot: ScoredCandidate[]; scoredMatrix: ScoredCandidate[][] } {
  const {
    slots,
    analyzedUnits,
    durasiVideo,
    cfg,
    videoRoles,
    videoFilenameTokens = [],
    strictNoReuse,
    strategiHook = "auto",
  } = params;
  const nSlots = slots.length;

  const hasDetailAndDemo =
    Boolean(videoRoles?.includes("detail")) && Boolean(videoRoles?.includes("demo"));

  const seedAntiDup = cfg.variasi_anti_duplikat
    ? String(cfg.anti_duplikat_seed || "default")
    : "";

  const scoredMatrix: ScoredCandidate[][] = slots.map((slotInfo, slotIdx) => {
    const butuh = Number(slotInfo.akhir) - Number(slotInfo.mulai);
    const eligible = analyzedUnits.filter(
      (u) => u.durasi * cfg.slowmo_maks >= butuh - 1e-6
    );
    const pool = eligible.length ? eligible : analyzedUnits;
    const list = pool.map((u) => {
      const scored = skorUnitDasar({
        slotIdx,
        slotInfo,
        unit: u,
        durasiVideo,
        cfg,
        videoRole: videoRoles?.[u.video],
        filenameTokens: videoFilenameTokens[u.video] || [],
        strategiHook,
      });
      if (seedAntiDup) {
        const h = crypto
          .createHash("sha256")
          .update(`${seedAntiDup}:${slotIdx}:${scored.video}:${scored.bin}`)
          .digest();
        const amp = slotIdx === 0 ? 0.012 : 0.006;
        const jit = ((h[0] % 11) - 5) * amp;
        scored.skor_detail.total = Number(
          Math.max(0.05, scored.skor_detail.total + jit).toFixed(4)
        );
      }
      return scored;
    });
    list.sort((a, b) => b.skor_detail.total - a.skor_detail.total);
    return list;
  });

  // Global Beam Search with 3-slot sliding-window anti-repetition
  interface BeamState {
    score: number;
    indices: number[]; // chosen candidate index per slot in scoredMatrix[i]
    usedUnits: Map<number, number>;
    lastShot: string | null;
    lastVideo: number | null;
    lastRole: string | null;
    recentVideos: number[];
    recentShots: string[];
    recentBins: string[];
  }

  let beams: BeamState[] = [
    {
      score: 0,
      indices: [],
      usedUnits: new Map(),
      lastShot: null,
      lastVideo: null,
      lastRole: null,
      recentVideos: [],
      recentShots: [],
      recentBins: [],
    },
  ];

  const BEAM_WIDTH = 10;
  const TOP_BRANCH = 8;

  for (let i = 0; i < nSlots; i++) {
    const cands = scoredMatrix[i].slice(0, Math.min(TOP_BRANCH, scoredMatrix[i].length));
    const nextBeams: BeamState[] = [];
    const isHookMicroCut = i > 0 && slots[i].peran_alur === "Hook";

    for (const beam of beams) {
      cands.forEach((cand, candIdx) => {
        const useCnt = beam.usedUnits.get(cand.unit) || 0;
        let adj = cand.skor_detail.total;
        const binKey = `${cand.video}:${cand.bin}`;

        if (useCnt > 0) {
          adj -= (strictNoReuse ? 0.65 : 0.32) * useCnt;
        }
        if (beam.lastShot && beam.lastShot === cand.jenis_bidikan) {
          adj -= cand.jenis_bidikan === "close-up" ? cfg.penalti_closeup_berturut : cfg.penalti_bidikan_berturut * 0.55;
        } else if (beam.lastShot && beam.lastShot !== cand.jenis_bidikan) {
          // Reward visual framing contrast across cuts (stronger in Hook micro-cuts, steady across mid-video)
          adj += isHookMicroCut ? 0.22 : 0.08;
        }
        if (beam.lastVideo !== null && beam.lastVideo === cand.video && durasiVideo.length > 1) {
          adj -= isHookMicroCut ? 0.65 : 0.32;
        } else if (
          durasiVideo.length > 2 &&
          beam.recentVideos.slice(-2).includes(cand.video)
        ) {
          adj -= 0.18;
        }
        if (beam.recentBins.slice(-3).includes(binKey)) {
          adj -= 0.25;
        }
        // Encourage alternating between Detail Produk & Demo Pemakaian
        if (hasDetailAndDemo && beam.lastRole && cand.kategori_media && beam.lastRole === cand.kategori_media) {
          adj -= isHookMicroCut ? 0.5 : 0.14;
        }
        // Desire -> CTA Hero Shot contrast: fresh video/shot signals transition to final offer
        if (
          i > 0 &&
          slots[i].peran_alur === "CTA" &&
          slots[i - 1].peran_alur === "Keinginan" &&
          beam.lastVideo !== null &&
          beam.lastVideo !== cand.video
        ) {
          adj += 0.1;
        }

        const nextUsed = new Map(beam.usedUnits);
        nextUsed.set(cand.unit, useCnt + 1);
        nextBeams.push({
          score: beam.score + adj,
          indices: [...beam.indices, candIdx],
          usedUnits: nextUsed,
          lastShot: cand.jenis_bidikan,
          lastVideo: cand.video,
          lastRole: cand.kategori_media || null,
          recentVideos: [...beam.recentVideos, cand.video].slice(-3),
          recentShots: [...beam.recentShots, cand.jenis_bidikan].slice(-3),
          recentBins: [...beam.recentBins, binKey].slice(-3),
        });
      });
    }

    nextBeams.sort((a, b) => b.score - a.score);
    beams = nextBeams.slice(0, BEAM_WIDTH);
  }

  const bestBeam = beams[0];
  const seenCount = new Map<number, number>();
  const variasiPool: Array<"zoom_ketat" | "speed_115" | "subklip_geser"> = [
    "zoom_ketat",
    "speed_115",
    "subklip_geser",
  ];

  const chosenPerSlot: ScoredCandidate[] = slots.map((_, i) => {
    const candIdx = bestBeam?.indices[i] ?? 0;
    const base = { ...scoredMatrix[i][candIdx], skor_detail: { ...scoredMatrix[i][candIdx].skor_detail } };
    const prevUse = seenCount.get(base.unit) || 0;
    seenCount.set(base.unit, prevUse + 1);

    if (prevUse > 0) {
      base.pakai_ulang_slot = true;
      base.level = 2;
      base.variasi_ulang = variasiPool[(prevUse - 1) % variasiPool.length];
      // Offset subclip start slightly if unit is long enough so repeated unit shows a fresh moment
      const unitObj = analyzedUnits.find((u) => u.unit === base.unit);
      if (unitObj && unitObj.durasi > base.panjang + 0.5) {
        const shift = Math.min(unitObj.durasi - base.panjang, 0.55 * prevUse);
        base.mulai = Number((unitObj.a + shift).toFixed(4));
      }
      base.skor_detail.total = Number(Math.max(0.05, base.skor_detail.total - 0.25 * prevUse).toFixed(4));
    } else if (seedAntiDup && slots[i].peran_alur !== "Hook") {
      const unitObj = analyzedUnits.find((u) => u.unit === base.unit);
      if (unitObj && unitObj.durasi > base.panjang + 0.65) {
        const h = crypto
          .createHash("sha256")
          .update(`${seedAntiDup}:shift:${i}:${base.video}`)
          .digest();
        const extraShift = Math.min(unitObj.durasi - base.panjang - 0.1, 0.15 * ((h[0] % 3) + 1));
        if (extraShift > 0.05) {
          base.mulai = Number((base.mulai + extraShift).toFixed(4));
        }
      }
    }
    return base;
  });

  return { chosenPerSlot, scoredMatrix };
}

export async function jalankanPipeline(params: {
  folderProyek: string;
  audio?: string | null;
  cfg?: KonfigurasiData | null;
  cliOverrides?: Record<string, any> | null;
  hanyaRencana?: boolean;
  bgm?: string | null;
  output?: string | null;
  preset?: string | null;
  onProgress?: (step: string, pct: number) => void;
}): Promise<{
  rencana_path: string;
  output_path: string | null;
  loudness: LoudnessInfo | null;
  waktu_detik: number;
  rencana: Rencana;
}> {
  const report = (step: string, pct: number) => {
    try {
      params.onProgress?.(step, pct);
    } catch {
      // ignore callback error
    }
  };

  const mulaiTotal = Date.now();
  const folderAbs = path.resolve(params.folderProyek);
  const folderCache = path.join(folderAbs, "_cache");
  const cfg = params.cfg ? { ...params.cfg } : buatKonfigurasiDefault();

  const infoProyek = muatInfoProyek(folderAbs);
  if (params.preset) terapkanPresetProyek(infoProyek, params.preset);
  const gayaEditAktif =
    params.cliOverrides?.gaya_edit ?? infoProyek.pengaturan?.gaya_edit ?? cfg.gaya_edit;
  if (gayaEditAktif && gayaEditAktif !== "custom") {
    terapkanPresetGayaEdit(cfg, gayaEditAktif);
  }
  terapkanOverride(cfg, infoProyek.pengaturan);
  if (params.cliOverrides) terapkanOverride(cfg, params.cliOverrides);
  terapkanPresetRitme(cfg, cfg.ritme_editing);
  terapkanPresetKualitas(cfg, cfg.render_quality_preset);
  if (!cfg.anti_duplikat_seed) {
    cfg.anti_duplikat_seed =
      infoProyek.pengaturan?.anti_duplikat_seed || path.basename(folderAbs);
  }
  if (params.cliOverrides?.jumlah_worker_render != null) {
    const w = Number(params.cliOverrides.jumlah_worker_render);
    if (Number.isFinite(w)) cfg.jumlah_worker_render = Math.max(1, Math.min(4, Math.round(w)));
  }

  report("Memeriksa suara narasi & video bahan...", 8);
  const { audio: daftarAudio, video: daftarVideo } = cariFileMedia(folderAbs);
  const fileAudioAsli = selesaikanAudio(daftarAudio, folderAbs, params.audio);
  const { videoSah, durasiVideo } = await validasiVideo(daftarVideo);
  const { path: skripPath, teks: skripTeks } = bacaSkripNarasi(folderAbs);

  const durAudioAsli = Number((await durasiFile(fileAudioAsli)).toFixed(4));

  // 0. Smart VO dead-air trimming (optional, cached)
  report("Merapikan jeda suara narasi...", 16);
  const voTrim = await rapikanAudioVoOtomatis({
    fileAudio: fileAudioAsli,
    durAudio: durAudioAsli,
    folderCache,
    cfg,
  });
  const fileAudio = voTrim.audioEfektif;
  const durAudio = voTrim.durasiEfektif;

  const bgmDipilih = cariBgm(folderAbs, cfg, params.bgm, {
    seed: cfg.anti_duplikat_seed || path.basename(folderAbs),
  });
  const [beatsBgm, bgmStartOffset] = await Promise.all([
    cfg.beat_sync_bgm ? deteksiBeatBgm(bgmDipilih, folderCache) : Promise.resolve([]),
    bgmDipilih && cfg.bgm_auto_energy_start
      ? deteksiAwalEnergiBgm(bgmDipilih, folderCache)
      : Promise.resolve(0),
  ]);

  // 1-2. Analisis narasi, STT AI / Whisper lokal, pause/beat alignment & micro-cuts Hook
  report("Menyusun naskah & pembagian adegan...", 28);
  const transkripHolder: { meta: TranskripMeta | null } = { meta: null };
  const slots = await analisisNarasi({
    fileAudio,
    durAudio,
    cfg,
    infoProyek,
    skripTeks,
    skripPath,
    beatsBgm,
    folderCache,
    voKeepSegments: voTrim.keepSegments,
    onTranskripInfo: (meta) => {
      transkripHolder.meta = meta;
    },
  });

  // 3. Deteksi adegan (cached) + analisis sinyal visual nyata (gerak, ketajaman, focal point)
  report("Menganalisis adegan & kualitas gambar video...", 44);
  const adeganVideo: Array<Array<[number, number]>> = [];
  for (let vi = 0; vi < videoSah.length; vi++) {
    adeganVideo.push(await deteksiAdeganVideo(videoSah[vi], durasiVideo[vi], cfg, folderCache));
  }
  const rawUnits = buatUnit(adeganVideo, durasiVideo, cfg);
  const analyzedUnits: VisualUnitAnalysis[] = [];
  for (let vi = 0; vi < videoSah.length; vi++) {
    const res = await analisisSinyalUnitVideo({
      videoPath: videoSah[vi],
      videoIndex: vi,
      units: rawUnits,
      folderCache,
      cfg,
    });
    analyzedUnits.push(...res);
  }
  analyzedUnits.sort((a, b) => a.unit - b.unit);

  if (isGeminiConfigured() && analyzedUnits.length > 0) {
    report("Mengenali isi adegan video dengan AI Vision...", 50);
    await Promise.all(
      videoSah.map(async (vp, vi) => {
        const unitsForVideo = analyzedUnits.filter((u) => u.video === vi);
        if (!unitsForVideo.length) return;
        const { verdicts } = await analyzeVideoStoryboardWithGemini({
          videoPath: vp,
          videoFile: path.basename(vp),
          units: unitsForVideo,
          productName: infoProyek.nama_produk,
          productCategory: infoProyek.kategori_produk || infoProyek.preset,
          folderCache,
          extractFrameFn: async (tSec, outJpg) => {
            await jalankanPerintah("ffmpeg", [
              "-y",
              "-ss",
              Math.max(0, tSec).toFixed(3),
              "-i",
              vp,
              "-frames:v",
              "1",
              "-vf",
              "scale=320:-2",
              "-q:v",
              "6",
              outJpg,
            ]);
          },
        });
        for (const u of unitsForVideo) {
          const v = verdicts.get(u.unit);
          if (!v) continue;
          u.visual_summary = v.visual_summary;
          u.content_category = v.content_category;
          u.visual_tags = v.visual_tags;
          u.fit_roles = v.fit_roles;
          u.vision_score = v.quality_score;
          if (!v.usable) u.is_unusable = true;
          if (v.shot_type) u.jenis_bidikan = v.shot_type;
        }
      })
    );
  }

  const videoRoles = videoSah.map((v) => infoProyek.media_roles?.[path.basename(v)]);
  const videoFilenameTokens = videoSah.map((v) => extractFilenameTokens(v));
  const strategiHookAktif: StrategiHook = infoProyek.strategi_hook || cfg.strategi_hook || "auto";

  // 4. Global optimization pemilihan klip + kandidat alternatif beragam
  report("Memilih klip terbaik untuk setiap adegan...", 58);
  const { chosenPerSlot, scoredMatrix } = pilihKlipGlobalOptimal({
    slots,
    analyzedUnits,
    durasiVideo,
    cfg,
    videoRoles,
    videoFilenameTokens,
    strictNoReuse: Boolean(infoProyek.larang_pakai_ulang_ketat),
    strategiHook: strategiHookAktif,
  });

  let pakaiUlang = 0;
  const pilihan: any[] = chosenPerSlot.map((best, i) => {
    if (best.pakai_ulang_slot) pakaiUlang++;
    const rawCands = scoredMatrix[i].filter(
      (c) => !(c.video === best.video && Math.abs(c.mulai - best.mulai) < 0.5)
    );
    const chosenAlt: ScoredCandidate[] = [];
    const seenVideoIds = new Set<number>();
    const targetAlt = Math.max(3, cfg.jumlah_kandidat_alternatif || 6);

    // Pass 1: pick top candidate from each distinct source video for genuine variety
    for (const c of rawCands) {
      if (chosenAlt.length >= targetAlt) break;
      if (!seenVideoIds.has(c.video)) {
        chosenAlt.push(c);
        seenVideoIds.add(c.video);
      }
    }
    // Pass 2: fill remaining slots with best non-overlapping timestamps
    for (const c of rawCands) {
      if (chosenAlt.length >= targetAlt) break;
      const dup = chosenAlt.some(
        (x) => x.video === c.video && Math.abs(x.mulai - c.mulai) < 0.65
      );
      if (!dup) chosenAlt.push(c);
    }

    const alternatif: KandidatAlternatif[] = chosenAlt.map((alt) => ({
      video_id: alt.video,
      video_file: path.basename(videoSah[alt.video]),
      video_path: videoSah[alt.video],
      sumber_mulai: Number(alt.mulai.toFixed(6)),
      sumber_durasi: Number(alt.panjang.toFixed(6)),
      faktor_slowmo: Number(alt.faktor.toFixed(6)),
      frame_tengah: alt.frame_tengah,
      jenis_bidikan: alt.jenis_bidikan,
      isi_utama: alt.isi_utama,
      kategori_bukti: alt.kategori_bukti,
      skor: alt.skor_detail,
      focus_x: alt.focus_x,
      focus_y: alt.focus_y,
      kecemerlangan: alt.kecemerlangan,
      ...(alt.kategori_media ? { kategori_media: alt.kategori_media } : {}),
      alasan: alt.alasan.replace(/^Peran [^(:]+/, `Alternatif (${alt.jenis_bidikan})`),
    }));
    return { ...best, kandidat_alternatif: alternatif };
  });

  // 5. Hitung overlay & pertahankan slot terkunci dari rencana.json sebelumnya
  const overlayInfo = hitungRencanaOverlay(infoProyek, slots, durAudio, cfg);
  overlayInfo.bgm_file = bgmDipilih;
  overlayInfo.bgm_start_offset = bgmStartOffset;

  const rencanaPath = path.join(folderAbs, "rencana.json");
  let terkunciLama: any[] = [];
  if (fs.existsSync(rencanaPath)) {
    try {
      const oldData = JSON.parse(fs.readFileSync(rencanaPath, "utf8"));
      terkunciLama = (oldData.slot || []).filter((x: any) => x && x.terkunci === true);
    } catch {
      terkunciLama = [];
    }
  }

  const rencana = susunRencana({
    infoProyek,
    cfg,
    fileAudio,
    durAudio,
    videoSah,
    durasiVideo,
    slots,
    pilihan,
    pakaiUlang,
    catatanTambahan: {
      vo_di_trim: voTrim.diTrim,
      vo_detik_dibuang: voTrim.detikDibuang,
      beat_sync_aktif: beatsBgm.length > 0,
      platform_target: cfg.platform_target,
      transkrip_status: transkripHolder.meta?.status || null,
      transkrip_sumber: transkripHolder.meta?.sumber || null,
      transkrip_peringatan: transkripHolder.meta?.peringatan || null,
      transkrip_kemiripan_skrip: transkripHolder.meta?.kemiripan_skrip ?? null,
      teks_transkrip_vo: transkripHolder.meta?.teks_transkrip_vo || null,
      audio_footage_dibisukan: true,
      mix_channels: [
        "VO",
        ...(cfg.sfx_aktif !== false ? ["SFX"] : []),
        ...(bgmDipilih ? ["BGM"] : []),
      ],
    },
    overlayInfo,
  });

  if (terkunciLama.length) {
    const videoAbsMap = new Map(videoSah.map((vp, vi) => [path.resolve(vp), vi]));
    const dipakaiBaru = new Set<number>();
    for (const oldS of terkunciLama) {
      const vpOld = path.resolve(String(oldS.video_path || ""));
      if (!videoAbsMap.has(vpOld)) continue;
      const oa = Number(oldS.mulai || 0);
      const ob = Number(oldS.akhir || 0);
      let kandidatIdx: number | null = null;
      let overlapMaks = -1;
      rencana.slot.forEach((ns, j) => {
        if (dipakaiBaru.has(j)) return;
        const ovLen = Math.min(ob, ns.akhir) - Math.max(oa, ns.mulai);
        if (ovLen > overlapMaks) {
          overlapMaks = ovLen;
          kandidatIdx = j;
        }
      });
      if (kandidatIdx === null || overlapMaks <= 0.1) continue;
      dipakaiBaru.add(kandidatIdx);
      const targetS = rencana.slot[kandidatIdx];
      const srcDur = Number(oldS.sumber_durasi || targetS.durasi);
      targetS.video_id = videoAbsMap.get(vpOld)!;
      targetS.video_file = path.basename(vpOld);
      targetS.video_path = vpOld;
      targetS.sumber_mulai = Number(Number(oldS.sumber_mulai || 0).toFixed(6));
      targetS.sumber_durasi = Number(srcDur.toFixed(6));
      targetS.faktor_slowmo = Number(
        Math.min(cfg.slowmo_maks, Math.max(1.0, targetS.durasi / Math.max(0.1, srcDur))).toFixed(6)
      );
      if (oldS.arah_zoom === "in" || oldS.arah_zoom === "out") targetS.arah_zoom = oldS.arah_zoom;
      if (oldS.kekuatan_zoom != null) targetS.kekuatan_zoom = Number(oldS.kekuatan_zoom);
      targetS.terkunci = true;
    }
  }

  simpanRencana(rencana, rencanaPath);

  let outputPath: string | null = null;
  let loudness: LoudnessInfo | null = null;
  if (!params.hanyaRencana) {
    report("Menyatukan video akhir & menyelaraskan suara...", 72);
    const exp = await eksporFinal(rencana, folderAbs, rencanaPath, params.output);
    outputPath = exp.output_path;
    loudness = exp.loudness;
    if (outputPath && !loudness) {
      loudness = await ukurLoudnessEbur128(outputPath);
    }
  }

  const waktuDetik = Number(((Date.now() - mulaiTotal) / 1000).toFixed(2));

  return {
    rencana_path: rencanaPath,
    output_path: outputPath,
    loudness,
    waktu_detik: waktuDetik,
    rencana,
  };
}
