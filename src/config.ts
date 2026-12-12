import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  KonfigurasiData,
  RenderQualityPreset,
  RitmeEditing,
  SubtitleUkuranPreset,
} from "./types.js";

export const FOLDER_UTAMA = process.cwd();
export const FOLDER_MEDIA_DEFAULT = path.join(os.homedir(), "Documents", "AffiliateMedia");
export const FOLDER_WORKSPACE_FALLBACK = path.join(FOLDER_UTAMA, "workspace");
export const FOLDER_OUTPUT_FALLBACK = path.join(FOLDER_UTAMA, "output");
export const FOLDER_SFX_DEFAULT = path.join(FOLDER_MEDIA_DEFAULT, "media", "SFX");
export const FOLDER_BGM_DEFAULT = path.join(FOLDER_MEDIA_DEFAULT, "media", "BGM");

export const EKSTENSI_AUDIO = new Set([".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"]);
export const EKSTENSI_VIDEO = new Set([".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v"]);
export const EKSTENSI_SKRIP = new Set([".txt", ".srt", ".md", ".vtt"]);

export const VERSI_SKEMA_RENCANA = 2;

function folderDapatDitulis(dirPath: string): boolean {
  try {
    if (!dirPath || !fs.existsSync(dirPath)) return false;
    const st = fs.statSync(dirPath);
    if (!st.isDirectory()) return false;
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function resolusiWorkspaceDefault(): string {
  const envWs = (process.env.EDITOR_WORKSPACE || "").trim();
  if (envWs) return path.resolve(envWs);
  const affiliateWs = path.join(FOLDER_MEDIA_DEFAULT, "02 Workspace Proyek");
  if (folderDapatDitulis(affiliateWs)) return affiliateWs;
  fs.mkdirSync(FOLDER_WORKSPACE_FALLBACK, { recursive: true });
  return FOLDER_WORKSPACE_FALLBACK;
}

export function resolusiOutputDefault(): string {
  const envOut = (process.env.EDITOR_OUTPUT_DIR || "").trim();
  if (envOut) return path.resolve(envOut);
  const affiliateOut = path.join(FOLDER_MEDIA_DEFAULT, "03 Siap Upload");
  if (folderDapatDitulis(affiliateOut)) return affiliateOut;
  fs.mkdirSync(FOLDER_OUTPUT_FALLBACK, { recursive: true });
  return FOLDER_OUTPUT_FALLBACK;
}

export const PRESET_KATEGORI_PRODUK: Record<
  string,
  { kategori_produk: string; daftar_bukti: string[] }
> = {
  umum: {
    kategori_produk: "Umum",
    daftar_bukti: ["tampilan_keseluruhan", "detail_produk", "bahan", "ajakan_pembelian", "brand_kemasan"],
  },
  fashion: {
    kategori_produk: "Fashion & Pakaian",
    daftar_bukti: [
      "tampilan_keseluruhan",
      "dikenakan_model",
      "bahan",
      "jahitan",
      "ukuran",
      "lebar_pinggang",
      "brand_kemasan",
    ],
  },
  skincare: {
    kategori_produk: "Skincare & Kecantikan",
    daftar_bukti: [
      "brand_kemasan",
      "detail_produk",
      "bahan",
      "dikenakan_model",
      "tampilan_keseluruhan",
      "ajakan_pembelian",
    ],
  },
  elektronik: {
    kategori_produk: "Elektronik & Gadget",
    daftar_bukti: [
      "tampilan_keseluruhan",
      "detail_produk",
      "brand_kemasan",
      "dikenakan_model",
      "ajakan_pembelian",
    ],
  },
  rumah_tangga: {
    kategori_produk: "Rumah Tangga",
    daftar_bukti: [
      "tampilan_keseluruhan",
      "detail_produk",
      "bahan",
      "ukuran",
      "brand_kemasan",
      "ajakan_pembelian",
    ],
  },
};

export const BOBOT_KRITERIA_PERAN: Record<string, Record<string, number>> = {
  Hook: {
    daya_tarik: 0.34,
    gerakan: 0.28,
    kejelasan: 0.18,
    narasi: 0.1,
    bukti: 0.06,
    informasi: 0.04,
    penalti_ulang: 0.45,
  },
  Masalah: {
    narasi: 0.26,
    kejelasan: 0.2,
    daya_tarik: 0.18,
    gerakan: 0.14,
    informasi: 0.12,
    bukti: 0.1,
    penalti_ulang: 0.45,
  },
  Solusi: {
    kejelasan: 0.24,
    bukti: 0.22,
    daya_tarik: 0.18,
    narasi: 0.18,
    informasi: 0.1,
    gerakan: 0.08,
    penalti_ulang: 0.45,
  },
  Bukti: {
    bukti: 0.32,
    informasi: 0.2,
    kejelasan: 0.2,
    narasi: 0.15,
    daya_tarik: 0.08,
    gerakan: 0.05,
    penalti_ulang: 0.45,
  },
  Keinginan: {
    daya_tarik: 0.24,
    kejelasan: 0.22,
    narasi: 0.2,
    bukti: 0.16,
    gerakan: 0.1,
    informasi: 0.08,
    penalti_ulang: 0.45,
  },
  CTA: {
    kejelasan: 0.34,
    bukti: 0.26,
    daya_tarik: 0.2,
    narasi: 0.1,
    informasi: 0.06,
    gerakan: 0.04,
    penalti_ulang: 0.45,
  },
};

export function buatKonfigurasiDefault(overrides?: Record<string, any> | null): KonfigurasiData {
  const bgmFolder = fs.existsSync(FOLDER_BGM_DEFAULT)
    ? FOLDER_BGM_DEFAULT
    : path.join(FOLDER_UTAMA, "bgm");

  const cfg: KonfigurasiData = {
    lebar: 1080,
    tinggi: 1920,
    fps: 30,
    durasi_normal: 2.2,
    durasi_maks: 2.8,
    durasi_padat: 2.5,
    ambang_padat: 3.0,
    durasi_min: 1.5,
    rentang_slot_min: 1.2,
    rentang_slot_maks: 2.8,
    durasi_hook_min: 1.0,
    durasi_hook_maks: 3.0,
    jeda_klausa_min: 0.22,
    bahasa: "id",
    terjemahkan: true,
    gunakan_llm: false,
    llm_api_key_env: "OPENAI_API_KEY",
    llm_model: "gpt-4o-mini",
    volume_sfx_awal: 0.9,
    volume_sfx_transisi: 0.5,
    sfx_maju: 0.08,
    zoom_maks: 0.12,
    zoom_hook: 0.18,
    step_sampel: 0.5,
    margin_transisi: 0.5,
    batas_adegan_panjang: 4.5,
    slowmo_maks: 1.18,
    bobot_produk: 0.45,
    bobot_kualitas: 0.25,
    bobot_narasi: 0.3,
    penalti_rata: 0.15,
    ambang_produk_rel: 0.6,
    ambang_penalti_embedding: 0.85,
    penalti_closeup_berturut: 0.25,
    penalti_bidikan_berturut: 0.35,
    penalti_hook_closeup_lambat: 0.22,
    ambang_gerak_hook_min: 0.4,
    penalti_hook_statis: 0.35,
    bonus_hook_atraktif: 0.12,
    ambang_bukti_terpenuhi: 0.42,
    jumlah_kandidat_alternatif: 6,
    hook_text_aktif: true,
    hook_text_durasi_maks: 3.0,
    hook_text_kata_maks: 8,
    hook_warna_tekanan: "kuning",
    hook_ketik_durasi: 0.55,
    hook_ketik_interval_sfx: 0.055,
    hook_animasi_mode: "instant_pop",
    hook_gaya_teks: "box_kontras",
    hook_visual_pop: true,
    hook_speed_boost: 1.12,
    strategi_hook: "auto",
    cta_aktif: true,
    cta_durasi_min: 2.5,
    cta_text_default: "Cek keranjang kiri bawah sekarang!",
    cta_ikon_y_bawah: 1480,
    strategi_cta: "auto",
    cta_alasan_aktif: true,
    cta_alasan_default: "",
    cta_gaya_visual: "dual_card",
    subtitle_aktif: true,
    subtitle_margin_bawah: 430,
    subtitle_ukuran_font: 58,
    subtitle_maks_kata_baris: 4,
    font_overlay: "",
    bgm_aktif: true,
    bgm_folder: bgmFolder,
    bgm_volume: 0.22,
    bgm_fade_in: 0.15,
    bgm_fade_out: 1.2,
    target_lufs: -14.0,
    sfx_padat_interval: 2,
    sfx_padat_skala_volume: 0.55,
    volume_sfx_ketik: 0.24,
    volume_sfx_ting: 0.36,
    mode_bingkai: "crop",
    hdr_ke_sdr: true,
    zoom_halus: true,
    skala_supersample_zoom: 1.25,
    mode_slowmo: "duplikat",
    jumlah_worker_render: Math.min(4, Math.max(2, Math.floor(os.cpus().length / 2))),
    cache_potongan: true,
    ambang_adegan: 27.0,
    algoritma: "baru",
    gunakan_cache: true,
    workspace_proyek: null,
    folder_output: null,
    path_kata_kunci: path.join(FOLDER_UTAMA, "kata_kunci.json"),
    akselerasi_hardware: "auto",
    whisper_lokal: true,
    whisper_model: "small",
    trim_hening_vo: true,
    vo_mastering: true,
    loudnorm_two_pass: true,
    hook_micro_cuts: true,
    hook_animasi_ketik: true,
    warna_konsisten: true,
    beat_sync_bgm: true,
    bgm_auto_energy_start: true,
    platform_target: "tiktok",
    retention_micro_cuts: true,
    retention_progress_bar: true,
    retention_proof_callout: true,
    anti_frozen_outro: true,
    pacing_speed_lift: 1.05,
    subtitle_highlight_bukti: true,
    ritme_editing: "standar",
    sfx_aktif: true,
    subtitle_posisi: "standar",
    font_gaya: "tebal_modern",
    watermark_text: "",
    watermark_posisi: "kanan_atas",
    watermark_opasitas: 0.45,
    render_quality_preset: "standar_1080p",
    output_naming_format: "id",
  };

  if (overrides) {
    terapkanOverride(cfg, overrides);
  }
  return cfg;
}

export function ukuranFontDariPreset(preset?: SubtitleUkuranPreset | number | null): number {
  if (typeof preset === "number" && Number.isFinite(preset)) {
    return Math.max(36, Math.min(80, Math.round(preset)));
  }
  if (preset === "kecil") return 46;
  if (preset === "besar") return 68;
  return 58;
}

export function terapkanPresetRitme(cfg: KonfigurasiData, ritme?: RitmeEditing | string | null): void {
  const mode = String(ritme || cfg.ritme_editing || "standar").toLowerCase();
  if (mode === "santai") {
    cfg.ritme_editing = "santai";
    cfg.durasi_normal = 2.9;
    cfg.durasi_maks = 3.6;
    cfg.durasi_padat = 3.0;
    cfg.rentang_slot_min = 1.6;
    cfg.rentang_slot_maks = 3.8;
    cfg.batas_adegan_panjang = 5.5;
    cfg.retention_micro_cuts = false;
  } else if (mode === "cepat") {
    cfg.ritme_editing = "cepat";
    cfg.durasi_normal = 1.65;
    cfg.durasi_maks = 2.1;
    cfg.durasi_padat = 1.9;
    cfg.rentang_slot_min = 1.0;
    cfg.rentang_slot_maks = 2.1;
    cfg.batas_adegan_panjang = 3.2;
    cfg.retention_micro_cuts = true;
  } else {
    cfg.ritme_editing = "standar";
    cfg.durasi_normal = 2.2;
    cfg.durasi_maks = 2.8;
    cfg.durasi_padat = 2.5;
    cfg.rentang_slot_min = 1.2;
    cfg.rentang_slot_maks = 2.8;
    cfg.batas_adegan_panjang = 4.5;
    cfg.retention_micro_cuts = true;
  }
}

export function terapkanPresetKualitas(
  cfg: KonfigurasiData,
  quality?: RenderQualityPreset | string | null
): void {
  const q = String(quality || cfg.render_quality_preset || "standar_1080p").toLowerCase();
  if (q === "cepat_720p") {
    cfg.render_quality_preset = "cepat_720p";
    cfg.lebar = 720;
    cfg.tinggi = 1280;
    cfg.cta_ikon_y_bawah = Math.round(1280 * 0.77);
  } else if (q === "tinggi_1080p") {
    cfg.render_quality_preset = "tinggi_1080p";
    cfg.lebar = 1080;
    cfg.tinggi = 1920;
    cfg.cta_ikon_y_bawah = 1480;
  } else {
    cfg.render_quality_preset = "standar_1080p";
    cfg.lebar = 1080;
    cfg.tinggi = 1920;
    cfg.cta_ikon_y_bawah = 1480;
  }
}

export function terapkanOverride(
  cfg: KonfigurasiData,
  overrides?: Record<string, any> | null
): string[] {
  if (!overrides) return [];
  const tidakDikenal: string[] = [];
  for (const [k, v] of Object.entries(overrides)) {
    const kn = k.toLowerCase();
    if (kn in cfg && v !== undefined && v !== null) {
      (cfg as any)[kn] = v;
    } else {
      tidakDikenal.push(k);
    }
  }
  return tidakDikenal;
}

export function snapWaktu(t: number, fps: number): number {
  return Math.round(t * fps) / fps;
}

export function snapWaktuAtas(t: number, fps: number): number {
  if (t <= 0) return 0;
  return Number((Math.ceil((t - 1e-6) * fps) / fps).toFixed(6));
}

