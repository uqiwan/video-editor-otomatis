import fs from "node:fs";
import path from "node:path";
import {
  BOBOT_KRITERIA_PERAN,
  buatKonfigurasiDefault,
  terapkanOverride,
} from "./config.js";
import { eksporFinal } from "./edl.js";
import {
  analisisSinyalUnitVideo,
  cariBgm,
  deteksiAdeganVideo,
  deteksiBeatBgm,
  durasiFile,
  rapikanAudioVoOtomatis,
  ukurLoudnessEbur128,
} from "./ffmpeg.js";
import { analisisNarasi } from "./narration.js";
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
import type {
  KandidatAlternatif,
  KonfigurasiData,
  LoudnessInfo,
  Rencana,
  VisualUnitAnalysis,
} from "./types.js";

function buatUnit(
  adeganVideo: Array<Array<[number, number]>>,
  durasiVideo: number[],
  cfg: KonfigurasiData
): Array<{ unit: number; video: number; a: number; b: number; durasi: number }> {
  const units: Array<{ unit: number; video: number; a: number; b: number; durasi: number }> = [];
  adeganVideo.forEach((daftar, vi) => {
    const dur = durasiVideo[vi];
    for (const [a, b] of daftar) {
      const aAman = a + (a > 0.05 ? cfg.margin_transisi : 0);
      const bAman = b - (b < dur - 0.05 ? cfg.margin_transisi : 0);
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
          a: ua,
          b: ub,
          durasi: ub - ua,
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
}): ScoredCandidate {
  const { slotIdx, slotInfo, unit, durasiVideo, cfg, videoRole } = params;
  const butuh = Math.max(0.25, Number(slotInfo.akhir) - Number(slotInfo.mulai));
  const panjang = Math.min(butuh, unit.durasi);
  const faktor = butuh / Math.max(0.1, panjang);
  const peran = String(slotInfo.peran_alur || (slotIdx === 0 ? "Hook" : "Bukti"));
  const bobot = BOBOT_KRITERIA_PERAN[peran] || BOBOT_KRITERIA_PERAN.Bukti;

  const jenisBidikan = unit.jenis_bidikan || "medium";
  const gerakan = unit.gerak;
  const kejelasan = Number(((unit.kontras_ketajaman * 0.6) + (unit.kecemerlangan * 0.4)).toFixed(3));

  // Role-specific affinity based on real visual metrics
  let dayaTarik = Number((0.45 * gerakReward(peran, gerakan) + 0.55 * kejelasan).toFixed(3));
  if (peran === "Hook") {
    dayaTarik = Number((0.6 * gerakan + 0.4 * kejelasan).toFixed(3));
  }

  let bukti = (slotInfo.label_bukti || []).length ? 0.58 : 0.62;
  if (peran === "Bukti" || peran === "Solusi" || (slotInfo.label_bukti || []).length) {
    // Crisp, well-lit close-ups/medium shots match product proof best
    const detailBonus = jenisBidikan === "close-up" ? 0.24 : jenisBidikan === "medium" ? 0.14 : 0.04;
    bukti = Number(Math.min(0.96, 0.45 + unit.kontras_ketajaman * 0.35 + detailBonus).toFixed(3));
  }

  const narasi = Number(Math.min(0.95, 0.5 + kejelasan * 0.35 + (faktor <= 1.1 ? 0.1 : 0)).toFixed(3));
  const informasi = Number(Math.min(0.95, 0.45 + unit.kontras_ketajaman * 0.45).toFixed(3));

  let dasar =
    (bobot.daya_tarik || 0.2) * dayaTarik +
    (bobot.narasi || 0.2) * narasi +
    (bobot.kejelasan || 0.2) * kejelasan +
    (bobot.gerakan || 0.1) * gerakan +
    (bobot.informasi || 0.1) * informasi +
    (bobot.bukti || 0.2) * bukti;

  // Penalize static/blurry/dark Hook clips, reward dynamic well-lit Hook clips
  if (peran === "Hook") {
    if (gerakan < cfg.ambang_gerak_hook_min) {
      dasar -= cfg.penalti_hook_statis;
    } else if (gerakan >= 0.65 && kejelasan >= 0.62) {
      dasar += cfg.bonus_hook_atraktif;
    }
    if (jenisBidikan === "close-up" && gerakan < 0.38) {
      dasar -= cfg.penalti_hook_closeup_lambat;
    }
  }

  // Role-specific affinity based on explicit field categories (Detail Produk vs Demo Pemakaian)
  if (videoRole === "demo") {
    if (peran === "Masalah" || peran === "Solusi" || peran === "Bukti") {
      dasar += 0.18;
    } else if (peran === "Hook") {
      dasar += 0.1;
    }
  } else if (videoRole === "detail") {
    if (peran === "Keinginan" || peran === "CTA") {
      dasar += 0.16;
    } else if (peran === "Hook" || peran === "Bukti") {
      dasar += 0.09;
    }
  }

  // Penalize heavy slow-motion mismatch
  if (faktor > cfg.slowmo_maks) {
    dasar -= 0.18 * (faktor - cfg.slowmo_maks);
  }

  const durV = Math.max(1, durasiVideo[unit.video] || 1);
  const numBin = Math.max(3, Math.round(durV / 6));
  const tengah = unit.a + panjang / 2;
  const bin = Math.min(numBin - 1, Math.floor((tengah / durV) * numBin));

  const roleTag = videoRole ? ` [${videoRole.toUpperCase()}]` : "";
  return {
    unit: unit.unit,
    video: unit.video,
    mulai: unit.a,
    panjang,
    faktor,
    level: 1,
    bin,
    frame_tengah: Math.round((unit.a + panjang * 0.5) / Math.max(0.1, cfg.step_sampel)),
    jenis_bidikan: jenisBidikan,
    isi_utama:
      videoRole === "detail"
        ? "detail_produk"
        : videoRole === "demo"
          ? "produk_demonstrasi"
          : jenisBidikan === "close-up"
            ? "detail_produk"
            : jenisBidikan === "action"
              ? "produk_demonstrasi"
              : "produk_dengan_kemasan",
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
    alasan: `Peran ${peran}${roleTag} (${jenisBidikan}, gerak=${gerakan.toFixed(2)}, tajam=${unit.kontras_ketajaman.toFixed(2)}): skor=${dasar.toFixed(3)}`,
  };
}

function gerakReward(peran: string, gerak: number): number {
  if (peran === "Hook" || peran === "Keinginan") return gerak;
  if (peran === "Bukti") return 1 - Math.abs(gerak - 0.45);
  return 0.7 * gerak + 0.3 * 0.65;
}

function pilihKlipGlobalOptimal(params: {
  slots: Array<Record<string, any>>;
  analyzedUnits: VisualUnitAnalysis[];
  durasiVideo: number[];
  cfg: KonfigurasiData;
  videoRoles?: Array<"detail" | "demo" | "umum" | undefined>;
  strictNoReuse?: boolean;
}): { chosenPerSlot: ScoredCandidate[]; scoredMatrix: ScoredCandidate[][] } {
  const { slots, analyzedUnits, durasiVideo, cfg, videoRoles, strictNoReuse } = params;
  const nSlots = slots.length;

  const hasDetailAndDemo =
    Boolean(videoRoles?.includes("detail")) && Boolean(videoRoles?.includes("demo"));

  const scoredMatrix: ScoredCandidate[][] = slots.map((slotInfo, slotIdx) => {
    const butuh = Number(slotInfo.akhir) - Number(slotInfo.mulai);
    const eligible = analyzedUnits.filter(
      (u) => u.durasi * cfg.slowmo_maks >= butuh - 1e-6
    );
    const pool = eligible.length ? eligible : analyzedUnits;
    const list = pool.map((u) =>
      skorUnitDasar({
        slotIdx,
        slotInfo,
        unit: u,
        durasiVideo,
        cfg,
        videoRole: videoRoles?.[u.video],
      })
    );
    list.sort((a, b) => b.skor_detail.total - a.skor_detail.total);
    return list;
  });

  // Global Beam Search so early slots do not greedily steal the best Bukti/CTA unit
  interface BeamState {
    score: number;
    indices: number[]; // chosen candidate index per slot in scoredMatrix[i]
    usedUnits: Map<number, number>;
    lastShot: string | null;
    lastVideo: number | null;
    lastRole: string | null;
  }

  let beams: BeamState[] = [
    {
      score: 0,
      indices: [],
      usedUnits: new Map(),
      lastShot: null,
      lastVideo: null,
      lastRole: null,
    },
  ];

  const BEAM_WIDTH = 10;
  const TOP_BRANCH = 8;

  for (let i = 0; i < nSlots; i++) {
    const cands = scoredMatrix[i].slice(0, Math.min(TOP_BRANCH, scoredMatrix[i].length));
    const nextBeams: BeamState[] = [];

    for (const beam of beams) {
      cands.forEach((cand, candIdx) => {
        const useCnt = beam.usedUnits.get(cand.unit) || 0;
        let adj = cand.skor_detail.total;

        if (useCnt > 0) {
          adj -= (strictNoReuse ? 0.65 : 0.28) * useCnt;
        }
        if (beam.lastShot && beam.lastShot === cand.jenis_bidikan) {
          adj -= cand.jenis_bidikan === "close-up" ? cfg.penalti_closeup_berturut : cfg.penalti_bidikan_berturut * 0.5;
        }
        if (beam.lastVideo !== null && beam.lastVideo === cand.video && durasiVideo.length > 1) {
          adj -= 0.1;
        }
        // Encourage alternating between Detail Produk & Demo Pemakaian when both exist
        if (hasDetailAndDemo && beam.lastRole && cand.kategori_media && beam.lastRole === cand.kategori_media) {
          adj -= 0.08;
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
  terapkanOverride(cfg, infoProyek.pengaturan);
  if (params.cliOverrides) terapkanOverride(cfg, params.cliOverrides);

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

  const bgmDipilih = cariBgm(folderAbs, cfg, params.bgm);
  const beatsBgm = cfg.beat_sync_bgm ? await deteksiBeatBgm(bgmDipilih, folderCache) : [];

  // 1-2. Analisis narasi, Whisper lokal (bila tersedia), pause/beat alignment & micro-cuts Hook
  report("Menyusun naskah & pembagian adegan...", 28);
  const slots = await analisisNarasi({
    fileAudio,
    durAudio,
    cfg,
    infoProyek,
    skripTeks,
    skripPath,
    beatsBgm,
    folderCache,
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

  const videoRoles = videoSah.map((v) => infoProyek.media_roles?.[path.basename(v)]);

  // 4. Global optimization pemilihan klip + kandidat alternatif
  report("Memilih klip terbaik untuk setiap adegan...", 58);
  const { chosenPerSlot, scoredMatrix } = pilihKlipGlobalOptimal({
    slots,
    analyzedUnits,
    durasiVideo,
    cfg,
    videoRoles,
    strictNoReuse: Boolean(infoProyek.larang_pakai_ulang_ketat),
  });

  let pakaiUlang = 0;
  const pilihan: any[] = chosenPerSlot.map((best, i) => {
    if (best.pakai_ulang_slot) pakaiUlang++;
    const alternatif: KandidatAlternatif[] = scoredMatrix[i]
      .filter((c) => !(c.unit === best.unit && Math.abs(c.mulai - best.mulai) < 0.05))
      .slice(0, cfg.jumlah_kandidat_alternatif)
      .map((alt) => ({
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
        alasan: `Alternatif (${alt.jenis_bidikan}): skor=${alt.skor_detail.total.toFixed(3)}`,
      }));
    return { ...best, kandidat_alternatif: alternatif };
  });

  // 5. Hitung overlay & pertahankan slot terkunci dari rencana.json sebelumnya
  const overlayInfo = hitungRencanaOverlay(infoProyek, slots, durAudio, cfg);
  overlayInfo.bgm_file = bgmDipilih;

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
