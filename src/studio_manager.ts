import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  EKSTENSI_AUDIO,
  EKSTENSI_SKRIP,
  EKSTENSI_VIDEO,
  PRESET_GAYA_EDIT,
  PRESET_KATEGORI_PRODUK,
  resolusiOutputDefault,
  resolusiWorkspaceDefault,
  ukuranFontDariPreset,
} from "./config.js";
import { perbaruiOverlayRencana, eksporFinal, validasiSinkronDanAlur } from "./edl.js";
import {
  adaptCtaForPlatform,
  buatDanSimpanPaketUpload,
  labelPlatform,
} from "./export_package.js";
import { durasiFile, stripAudioFromVideoLossless } from "./ffmpeg.js";
import {
  bersihkanNamaFile,
  muatRencana,
  pathOutputProyek,
  simpanRencana,
} from "./project.js";
import type { ZipEntryInput } from "./zip_stream.js";
import { atomicWriteJsonSync, hashFileStream } from "./utils/fs_safe.js";
import type {
  AssetBucket,
  BgmMood,
  CampaignConfig,
  CampaignSummary,
  ColorLookPreset,
  CtaAnimasi,
  CtaGayaVisual,
  CtaIkon,
  CtaJenis,
  CtaPosisi,
  CtaSfxPreset,
  CtaWarnaTema,
  CustomEditPreset,
  EditStylePreset,
  EfekLayoutBukti,
  ExportPackageMetadata,
  FontGaya,
  LedgerEntry,
  MediaRole,
  MultiPlatformExportItem,
  MultiPlatformExportResult,
  OutputNamingFormat,
  PlatformTarget,
  ProjectLedger,
  ProjectTemplate,
  Rencana,
  RenderQualityPreset,
  RitmeEditing,
  StrategiCta,
  StrategiHook,
  StudioSettings,
  SubtitlePosisi,
  SubtitleUkuranPreset,
  TransisiGaya,
  VideoUnitMeta,
  VideoUnitStatus,
  VideoUnitSummary,
  WatermarkPosisi,
} from "./types.js";

const CAMPAIGNS_DIR = "_campaigns";
const ARCHIVE_DIR = "_arsip";
const STRATEGI_HOOK_ROTASI: StrategiHook[] = [
  "pain_callout",
  "larangan",
  "bukti_ekstrem",
  "curiosity_gap",
  "before_after",
  "value_anchor",
];
const STRATEGI_CTA_ROTASI: StrategiCta[] = [
  "manfaat_langsung",
  "urgensi_promo",
  "jaminan_kualitas",
];

export interface SessionState {
  last_campaign_id: string | null;
  last_video_id: string | null;
  last_proyek_key: string | null;
  output_dir?: string | null;
  studio_settings?: StudioSettings;
  updated_at: string;
}

export function defaultStudioSettings(): StudioSettings {
  return {
    output_naming_format: "id",
    render_quality_preset: "standar_1080p",
    jumlah_worker_render: Math.min(4, Math.max(2, Math.floor(os.cpus().length / 2))),
  };
}

export function sanitizeWatermarkText(raw: unknown): string {
  return String(raw || "")
    .replace(/[\r\n\t\0<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 32);
}

export function normalizeStudioSettings(raw?: Partial<StudioSettings> | null): StudioSettings {
  const def = defaultStudioSettings();
  const fmtRaw = String(raw?.output_naming_format || def.output_naming_format);
  const output_naming_format: OutputNamingFormat =
    fmtRaw === "order_title" || fmtRaw === "product_title" || fmtRaw === "date_product"
      ? fmtRaw
      : "id";
  const qualRaw = String(raw?.render_quality_preset || def.render_quality_preset);
  const render_quality_preset: RenderQualityPreset =
    qualRaw === "cepat_720p" || qualRaw === "tinggi_1080p" ? qualRaw : "standar_1080p";
  const workerNum = Number(raw?.jumlah_worker_render ?? def.jumlah_worker_render);
  const jumlah_worker_render = Number.isFinite(workerNum)
    ? Math.max(1, Math.min(4, Math.round(workerNum)))
    : def.jumlah_worker_render;
  return {
    output_naming_format,
    render_quality_preset,
    jumlah_worker_render,
  };
}

export interface AutoPairPlanItem {
  vo: LedgerEntry;
  skrip_file: string | null;
  detail: LedgerEntry[];
  demo: LedgerEntry[];
  umum: LedgerEntry[];
  total_durasi_footage: number;
  target_durasi: number;
}

export interface AutoPairPreview {
  siap_dibuat: AutoPairPlanItem[];
  sisa_vo_kurang: Array<{
    vo: LedgerEntry;
    alasan: string;
    kurang_detail: number;
    kurang_demo: number;
    kurang_footage: number;
    kurang_durasi_detik: number;
  }>;
  ringkasan: {
    vo_tersedia: number;
    footage_tersedia: number;
    akan_dibuat: number;
    vo_menunggu_bahan: number;
    butuh_detail_tambahan: number;
    butuh_demo_tambahan: number;
    butuh_footage_tambahan: number;
    butuh_durasi_tambahan: number;
  };
}

export function slugAman(teks: string, fallback: string): string {
  const cleaned = String(teks || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "_")
    .replace(/^[_.-]+|[_.-]+$/g, "");
  return cleaned || fallback;
}

export function nowIso(): string {
  return new Date().toISOString();
}

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function sha256File(filePath: string): string {
  const fd = fs.openSync(filePath, "r");
  const hash = crypto.createHash("sha256");
  const chunk = Buffer.allocUnsafe(64 * 1024);
  try {
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0) {
      hash.update(bytesRead === chunk.length ? chunk : chunk.subarray(0, bytesRead));
    }
    return hash.digest("hex");
  } finally {
    fs.closeSync(fd);
  }
}

export function moveFileSafely(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
    fs.unlinkSync(src);
  }
}

export function copyOrHardlinkSafely(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest)) return;
  try {
    fs.linkSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
  }
}

export function uniqueDestPath(dir: string, filename: string): { path: string; filename: string } {
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(filename);
  const stem = path.basename(filename, ext);
  let candidate = filename;
  let counter = 2;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${stem}_${counter}${ext}`;
    counter++;
  }
  return { path: path.join(dir, candidate), filename: candidate };
}

export function campaignsRoot(wsRoot?: string | null): string {
  const base = path.resolve(wsRoot || resolusiWorkspaceDefault());
  const dir = path.join(base, CAMPAIGNS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function campaignDir(campaignId: string, wsRoot?: string | null): string {
  const safeId = slugAman(campaignId, "");
  if (!safeId || safeId.includes("/") || safeId.includes("..")) {
    throw new Error(`ID Project tidak valid: '${campaignId}'`);
  }
  return path.join(campaignsRoot(wsRoot), safeId);
}

export function makeProyekKey(campaignId: string, videoId: string): string {
  return `c:${campaignId}:${videoId}`;
}

export function parseProyekKey(
  proyekKey?: string | null
): { isCampaign: true; campaignId: string; videoId: string } | { isCampaign: false; legacyName: string } {
  const raw = String(proyekKey || "").trim();
  if (raw.startsWith("c:")) {
    const parts = raw.slice(2).split(":");
    if (parts.length >= 2 && parts[0] && parts[1]) {
      return { isCampaign: true, campaignId: parts[0], videoId: parts[1] };
    }
  }
  return { isCampaign: false, legacyName: raw };
}

export function resolveProyekFolder(
  proyekKey: string,
  wsRoot?: string | null
): {
  folder: string;
  nama: string;
  campaignId: string | null;
  videoId: string | null;
  campaignSubdir: string | null;
} {
  const parsed = parseProyekKey(proyekKey);
  if (parsed.isCampaign) {
    const cDir = campaignDir(parsed.campaignId, wsRoot);
    const vSafe = slugAman(parsed.videoId, "");
    if (!vSafe) throw new Error(`ID Video tidak valid: '${parsed.videoId}'`);
    const vDir = path.join(cDir, "videos", vSafe);
    if (!fs.existsSync(vDir) || !fs.statSync(vDir).isDirectory()) {
      throw new Error(`Video '${vSafe}' pada Project '${parsed.campaignId}' tidak ditemukan.`);
    }
    return {
      folder: path.resolve(vDir),
      nama: vSafe,
      campaignId: parsed.campaignId,
      videoId: vSafe,
      campaignSubdir: parsed.campaignId,
    };
  }
  const base = path.resolve(wsRoot || resolusiWorkspaceDefault());
  const folder = path.resolve(base, parsed.legacyName);
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    throw new Error(`Folder proyek '${proyekKey}' tidak ditemukan.`);
  }
  return {
    folder,
    nama: path.basename(folder),
    campaignId: null,
    videoId: null,
    campaignSubdir: null,
  };
}

export function resolveVideoOutputPath(
  proyekKey: string,
  wsRoot?: string | null,
  outputDir?: string | null
): string {
  const info = resolveProyekFolder(proyekKey, wsRoot);
  const outRoot = outputDir !== undefined ? outputDir : resolusiOutputDefault();
  const settings = getStudioSettings(wsRoot);
  const fmt = settings.output_naming_format;

  if (info.campaignId && info.videoId && fmt !== "id") {
    try {
      const cDir = campaignDir(info.campaignId, wsRoot);
      const vDir = path.join(cDir, "videos", info.videoId);
      const campCfg = loadCampaignConfig(info.campaignId, wsRoot);
      const meta = loadVideoMeta(vDir);
      const orderStr = String(Math.max(1, Number(meta.order || 1))).padStart(2, "0");
      const vidSlug = slugAman(meta.title || info.videoId, info.videoId).slice(0, 48);
      const prodSlug = slugAman(campCfg.nama_produk || campCfg.title || info.campaignId, "produk").slice(0, 36);
      const dateStr = new Date().toISOString().slice(0, 10);

      let customStem = info.videoId;
      if (fmt === "order_title") {
        customStem = `${orderStr}_${vidSlug}`;
      } else if (fmt === "product_title") {
        customStem = `${prodSlug}_${orderStr}_${vidSlug}`;
      } else if (fmt === "date_product") {
        customStem = `${dateStr}_${prodSlug}_${orderStr}_${vidSlug}`;
      }
      return pathOutputProyek(
        info.nama,
        info.folder,
        outRoot,
        `${customStem}.mp4`,
        info.campaignSubdir
      );
    } catch {
      // fall through to default ID naming
    }
  }

  return pathOutputProyek(
    info.nama,
    info.folder,
    outRoot,
    null,
    info.campaignSubdir
  );
}

/* ---------------- Session & Studio Settings Persistence ---------------- */

export function getSession(wsRoot?: string | null): SessionState {
  const base = path.resolve(wsRoot || resolusiWorkspaceDefault());
  const p = path.join(base, "_session.json");
  if (fs.existsSync(p)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      return {
        last_campaign_id: parsed.last_campaign_id || null,
        last_video_id: parsed.last_video_id || null,
        last_proyek_key: parsed.last_proyek_key || null,
        output_dir:
          typeof parsed.output_dir === "string" && parsed.output_dir.trim()
            ? parsed.output_dir.trim()
            : null,
        studio_settings: normalizeStudioSettings(parsed.studio_settings),
        updated_at: parsed.updated_at || nowIso(),
      };
    } catch {
      // ignore corrupt session
    }
  }
  return {
    last_campaign_id: null,
    last_video_id: null,
    last_proyek_key: null,
    output_dir: null,
    studio_settings: defaultStudioSettings(),
    updated_at: nowIso(),
  };
}

export function saveSession(
  patch: Partial<SessionState>,
  wsRoot?: string | null
): SessionState {
  const base = path.resolve(wsRoot || resolusiWorkspaceDefault());
  fs.mkdirSync(base, { recursive: true });
  const prev = getSession(base);
  const next: SessionState = {
    ...prev,
    ...patch,
    studio_settings: patch.studio_settings
      ? normalizeStudioSettings({ ...prev.studio_settings, ...patch.studio_settings })
      : normalizeStudioSettings(prev.studio_settings),
    updated_at: nowIso(),
  };
  atomicWriteJsonSync(path.join(base, "_session.json"), next);
  return next;
}

export function getStudioSettings(wsRoot?: string | null): StudioSettings {
  return normalizeStudioSettings(getSession(wsRoot).studio_settings);
}

export function saveStudioSettings(
  patch: Partial<StudioSettings>,
  wsRoot?: string | null
): StudioSettings {
  const prev = getStudioSettings(wsRoot);
  const merged = normalizeStudioSettings({ ...prev, ...patch });
  saveSession({ studio_settings: merged }, wsRoot);
  return merged;
}

const FORBIDDEN_OUTPUT_ROOTS = [
  "/",
  "/bin",
  "/sbin",
  "/usr",
  "/etc",
  "/var",
  "/dev",
  "/proc",
  "/sys",
  "/System",
  "/Library",
];

export function expandAndValidateOutputDir(rawInput: string): string {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed || trimmed.includes("\0")) {
    throw new Error("Alamat folder output tidak valid.");
  }
  const expanded =
    trimmed === "~"
      ? os.homedir()
      : trimmed.startsWith("~/") || trimmed.startsWith("~\\")
        ? path.join(os.homedir(), trimmed.slice(2))
        : trimmed;
  const resolved = path.resolve(expanded);

  for (const root of FORBIDDEN_OUTPUT_ROOTS) {
    if (
      resolved === root ||
      (root !== "/" &&
        resolved.startsWith(root + path.sep) &&
        !resolved.startsWith("/var/folders/") &&
        !resolved.startsWith("/private/var/folders/"))
    ) {
      throw new Error(`Folder sistem '${resolved}' tidak boleh digunakan sebagai folder output.`);
    }
  }

  fs.mkdirSync(resolved, { recursive: true });
  const st = fs.statSync(resolved);
  if (!st.isDirectory()) {
    throw new Error(`Path '${resolved}' bukan sebuah folder.`);
  }
  fs.accessSync(resolved, fs.constants.R_OK | fs.constants.W_OK);
  return resolved;
}

export function isForbiddenBrowsePath(resolved: string): boolean {
  for (const root of FORBIDDEN_OUTPUT_ROOTS) {
    if (
      resolved === root ||
      (root !== "/" &&
        resolved.startsWith(root + path.sep) &&
        !resolved.startsWith("/var/folders/") &&
        !resolved.startsWith("/private/var/folders/"))
    ) {
      return true;
    }
  }
  return false;
}

export function listLocalDirectories(rawInput?: string | null): {
  current_path: string;
  parent_path: string | null;
  can_go_up: boolean;
  directories: Array<{ name: string; path: string }>;
} {
  const home = os.homedir();
  const candidates: string[] = [];
  if (rawInput && String(rawInput).trim()) {
    const trimmed = String(rawInput).trim();
    const expanded =
      trimmed === "~"
        ? home
        : trimmed.startsWith("~/") || trimmed.startsWith("~\\")
          ? path.join(home, trimmed.slice(2))
          : trimmed;
    candidates.push(path.resolve(expanded));
    candidates.push(path.dirname(path.resolve(expanded)));
  }
  candidates.push(home);

  let current = home;
  for (const cand of candidates) {
    try {
      if (!isForbiddenBrowsePath(cand) && fs.existsSync(cand) && fs.statSync(cand).isDirectory()) {
        current = cand;
        break;
      }
    } catch {
      // try next candidate
    }
  }

  const parent = path.dirname(current);
  const canGoUp = parent !== current && !isForbiddenBrowsePath(parent);
  const directories: Array<{ name: string; path: string }> = [];
  try {
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.name.startsWith(".")) continue;
      if (ent.isDirectory()) {
        directories.push({
          name: ent.name,
          path: path.join(current, ent.name),
        });
      }
    }
    directories.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  } catch {
    // unreadable directory returns empty list cleanly
  }

  return {
    current_path: current,
    parent_path: canGoUp ? parent : null,
    can_go_up: canGoUp,
    directories,
  };
}

export function resolveInitialOutputDir(wsRoot?: string | null): string {
  const sess = getSession(wsRoot);
  if (sess.output_dir) {
    try {
      return expandAndValidateOutputDir(sess.output_dir);
    } catch {
      // Fall back safely to default if saved custom folder became unavailable
    }
  }
  const def = path.resolve(resolusiOutputDefault());
  try {
    fs.mkdirSync(def, { recursive: true });
  } catch {
    // ignore
  }
  return def;
}

/* ---------------- Campaign Structure & Ledger Helpers ---------------- */

export function ensureCampaignDirs(cDir: string): void {
  for (const sub of [
    "_bank_bahan/vo",
    "_bank_bahan/detail",
    "_bank_bahan/demo",
    "_bank_bahan/umum",
    "_bank_bahan/bgm",
    "_terpakai",
    "videos",
  ]) {
    fs.mkdirSync(path.join(cDir, sub), { recursive: true });
  }
}

export function loadCampaignConfig(campaignId: string, wsRoot?: string | null): CampaignConfig {
  const cDir = campaignDir(campaignId, wsRoot);
  const cfgPath = path.join(cDir, "_project.json");
  if (!fs.existsSync(cfgPath)) {
    throw new Error(`Project '${campaignId}' tidak ditemukan.`);
  }
  return JSON.parse(fs.readFileSync(cfgPath, "utf8")) as CampaignConfig;
}

export function saveCampaignConfig(cfg: CampaignConfig, wsRoot?: string | null): CampaignConfig {
  const cDir = campaignDir(cfg.id, wsRoot);
  ensureCampaignDirs(cDir);
  cfg.updated_at = nowIso();
  atomicWriteJsonSync(path.join(cDir, "_project.json"), cfg);
  return cfg;
}

export function loadLedger(campaignId: string, wsRoot?: string | null): ProjectLedger {
  const cDir = campaignDir(campaignId, wsRoot);
  const lp = path.join(cDir, "_ledger.json");
  if (!fs.existsSync(lp)) {
    const empty: ProjectLedger = { campaign_id: campaignId, entries: [] };
    atomicWriteJsonSync(lp, empty);
    return empty;
  }
  const raw = JSON.parse(fs.readFileSync(lp, "utf8")) as ProjectLedger;
  if (!Array.isArray(raw.entries)) raw.entries = [];
  return raw;
}

export function saveLedger(ledger: ProjectLedger, wsRoot?: string | null): void {
  const cDir = campaignDir(ledger.campaign_id, wsRoot);
  atomicWriteJsonSync(path.join(cDir, "_ledger.json"), ledger);
}

function loadVideoMeta(vDir: string, fallbackOrder = 1): VideoUnitMeta {
  const mp = path.join(vDir, "_video_meta.json");
  const vid = path.basename(vDir);
  if (fs.existsSync(mp)) {
    try {
      const m = JSON.parse(fs.readFileSync(mp, "utf8")) as VideoUnitMeta;
      return {
        id: m.id || vid,
        title: m.title || vid,
        order: Number(m.order ?? fallbackOrder),
        vo_file: m.vo_file ?? null,
        skrip_file: m.skrip_file ?? null,
        detail_files: Array.isArray(m.detail_files) ? m.detail_files : [],
        demo_files: Array.isArray(m.demo_files) ? m.demo_files : [],
        umum_files: Array.isArray(m.umum_files) ? m.umum_files : [],
        marked_ready: Boolean(m.marked_ready),
        created_at: m.created_at || nowIso(),
        updated_at: m.updated_at || nowIso(),
        rendered_at: m.rendered_at ?? null,
        output_file: m.output_file ?? null,
        output_path: m.output_path ?? null,
        notes: m.notes || "",
        ...(m.strategi_hook ? { strategi_hook: m.strategi_hook } : {}),
        ...(m.strategi_cta ? { strategi_cta: m.strategi_cta } : {}),
        ...(m.gaya_edit ? { gaya_edit: m.gaya_edit } : {}),
        ...(m.variant_of !== undefined ? { variant_of: m.variant_of } : {}),
        ...(m.is_variant !== undefined ? { is_variant: Boolean(m.is_variant) } : {}),
        ...(m.hook_text_override !== undefined ? { hook_text_override: m.hook_text_override } : {}),
        ...(m.anti_duplikat_seed !== undefined ? { anti_duplikat_seed: m.anti_duplikat_seed } : {}),
      };
    } catch {
      // fallback below
    }
  }
  return {
    id: vid,
    title: vid,
    order: fallbackOrder,
    vo_file: null,
    skrip_file: null,
    detail_files: [],
    demo_files: [],
    umum_files: [],
    marked_ready: false,
    created_at: nowIso(),
    updated_at: nowIso(),
    rendered_at: null,
    output_file: null,
    notes: "",
  };
}

function saveVideoMeta(vDir: string, meta: VideoUnitMeta): VideoUnitMeta {
  meta.updated_at = nowIso();
  atomicWriteJsonSync(path.join(vDir, "_video_meta.json"), meta);
  return meta;
}

function writeVideoProyekJson(
  vDir: string,
  campCfg: CampaignConfig,
  meta: VideoUnitMeta
): void {
  const cDir = path.dirname(path.dirname(vDir));
  const bgmPoolDir = path.join(cDir, "_bank_bahan", "bgm");
  const mediaRoles: Record<string, MediaRole> = {};
  for (const f of meta.detail_files) mediaRoles[f] = "detail";
  for (const f of meta.demo_files) mediaRoles[f] = "demo";
  for (const f of meta.umum_files) mediaRoles[f] = "umum";

  const presetDef = PRESET_KATEGORI_PRODUK[campCfg.preset] || PRESET_KATEGORI_PRODUK.umum;
  const hasCampaignBgm =
    fs.existsSync(bgmPoolDir) &&
    fs.readdirSync(bgmPoolDir).some((n) => EKSTENSI_AUDIO.has(path.extname(n).toLowerCase()));

  const strategiVideo: StrategiHook =
    meta.strategi_hook ||
    (campCfg.variasi_strategi_hook !== false
      ? STRATEGI_HOOK_ROTASI[(Math.max(1, Number(meta.order || 1)) - 1) % STRATEGI_HOOK_ROTASI.length]
      : "auto");

  const isFollowDefault =
    campCfg.cta_jenis === "follow" ||
    (!campCfg.cta_jenis &&
      (campCfg.platform_target === "reels" || campCfg.platform_target === "shorts"));
  const strategiCtaVideo: StrategiCta =
    meta.strategi_cta ||
    (isFollowDefault
      ? "sosial_follow"
      : campCfg.variasi_strategi_cta !== false
        ? STRATEGI_CTA_ROTASI[(Math.max(1, Number(meta.order || 1)) - 1) % STRATEGI_CTA_ROTASI.length]
        : "auto");

  const bgmVolRaw = Number(campCfg.bgm_volume ?? 0.22);
  const bgmVolume = Number.isFinite(bgmVolRaw) ? Math.max(0.05, Math.min(0.6, bgmVolRaw)) : 0.22;
  const speedLiftRaw = Number(campCfg.pacing_speed_lift ?? 1.05);
  const pacingSpeedLift = Number.isFinite(speedLiftRaw) ? Math.max(1.0, Math.min(1.25, speedLiftRaw)) : 1.05;
  const ritmeEditing: RitmeEditing =
    campCfg.ritme_editing === "santai" || campCfg.ritme_editing === "cepat"
      ? campCfg.ritme_editing
      : "standar";
  const subtitleUkuranFont = ukuranFontDariPreset(campCfg.subtitle_ukuran || "sedang");
  const subtitlePosisi: SubtitlePosisi =
    campCfg.subtitle_posisi === "bawah" || campCfg.subtitle_posisi === "agak_atas"
      ? campCfg.subtitle_posisi
      : "standar";
  const watermarkText = sanitizeWatermarkText(campCfg.watermark_text || "");
  const watermarkPosisi: WatermarkPosisi =
    campCfg.watermark_posisi === "kiri_atas" || campCfg.watermark_posisi === "bawah_kanan"
      ? campCfg.watermark_posisi
      : "kanan_atas";

  const gayaEdit: EditStylePreset = meta.gaya_edit || campCfg.gaya_edit || "custom";
  const gayaDef = gayaEdit !== "custom" ? PRESET_GAYA_EDIT[gayaEdit] : undefined;
  const overrideVideoPreset = Boolean(meta.gaya_edit && meta.gaya_edit !== campCfg.gaya_edit && gayaDef);

  const effHookWarna = overrideVideoPreset ? gayaDef!.hook_warna_tekanan : campCfg.hook_warna_tekanan || "kuning";
  const effHookGaya = overrideVideoPreset ? gayaDef!.hook_gaya_teks : campCfg.hook_gaya_teks || "box_kontras";
  const effHookAnim = overrideVideoPreset ? gayaDef!.hook_animasi_mode : campCfg.hook_animasi_mode || "instant_pop";
  const effCtaGaya = overrideVideoPreset ? gayaDef!.cta_gaya_visual : campCfg.cta_gaya_visual || "floating_pill";
  const effCtaTema = overrideVideoPreset ? gayaDef!.cta_warna_tema : campCfg.cta_warna_tema || "neutral_contrast";
  const effCtaAnim = overrideVideoPreset ? gayaDef!.cta_animasi : campCfg.cta_animasi || "shimmer_pop";
  const effCtaSfx = overrideVideoPreset ? gayaDef!.cta_sfx_preset : campCfg.cta_sfx_preset || "whoosh_click";
  const effFontGaya: FontGaya = overrideVideoPreset
    ? gayaDef!.font_gaya
    : campCfg.font_gaya === "rounded" || campCfg.font_gaya === "minimalis"
      ? campCfg.font_gaya
      : "tebal_modern";
  const effSubFont = overrideVideoPreset
    ? ukuranFontDariPreset(gayaDef!.subtitle_ukuran)
    : subtitleUkuranFont;
  const effRitme: RitmeEditing = overrideVideoPreset ? gayaDef!.ritme_editing : ritmeEditing;
  const effSpeedLift = overrideVideoPreset ? gayaDef!.pacing_speed_lift : pacingSpeedLift;
  const effBgmVol = overrideVideoPreset ? gayaDef!.bgm_volume : bgmVolume;
  const effBgmAktif = overrideVideoPreset ? gayaDef!.bgm_aktif : campCfg.bgm_aktif !== false;
  const effProfilWarna: ColorLookPreset = overrideVideoPreset
    ? gayaDef!.profil_warna
    : campCfg.profil_warna || "natural_crisp";
  const effTransisiGaya: TransisiGaya = overrideVideoPreset
    ? gayaDef!.transisi_gaya
    : campCfg.transisi_gaya || "none";
  const effVignette = overrideVideoPreset ? gayaDef!.efek_vignette : Boolean(campCfg.efek_vignette);
  const effVoMaster = overrideVideoPreset ? gayaDef!.vo_mastering : campCfg.vo_mastering !== false;

  const hookOverride =
    typeof meta.hook_text_override === "string" && meta.hook_text_override.trim()
      ? meta.hook_text_override.trim()
      : null;

  const proyekJson = {
    nama_produk: campCfg.nama_produk || campCfg.title,
    kategori_produk: presetDef.kategori_produk,
    preset: campCfg.preset || "umum",
    daftar_bukti: presetDef.daftar_bukti,
    hook_text: hookOverride || campCfg.hook_text_default || null,
    ...(hookOverride ? { hook_text_override: hookOverride } : {}),
    cta_text: campCfg.cta_text_default || null,
    cta_alasan: campCfg.cta_alasan_default || null,
    strategi_hook: strategiVideo,
    strategi_cta: strategiCtaVideo,
    bahasa: "id",
    larang_pakai_ulang_ketat: campCfg.larang_pakai_ulang_ketat !== false,
    media_roles: mediaRoles,
    pengaturan: {
      platform_target: campCfg.platform_target || "universal",
      mode_bingkai: campCfg.mode_bingkai || "crop",
      gaya_edit: gayaEdit,
      profil_warna: effProfilWarna,
      transisi_gaya: effTransisiGaya,
      efek_vignette: effVignette,
      vo_mastering: effVoMaster,
      promo_badge_text: String(campCfg.promo_badge_text || "").trim().slice(0, 28),
      variasi_anti_duplikat: Boolean(campCfg.variasi_anti_duplikat),
      anti_duplikat_seed: meta.anti_duplikat_seed || meta.id,
      ...(gayaDef ? { zoom_maks: gayaDef.zoom_maks, zoom_hook: gayaDef.zoom_hook } : {}),
      hook_warna_tekanan: effHookWarna,
      hook_gaya_teks: effHookGaya,
      hook_animasi_mode: effHookAnim,
      strategi_hook: strategiVideo,
      strategi_cta: strategiCtaVideo,
      cta_jenis: campCfg.cta_jenis || "produk",
      cta_alasan_default: campCfg.cta_alasan_default || "",
      cta_gaya_visual: effCtaGaya,
      cta_posisi: campCfg.cta_posisi || "auto",
      cta_warna_tema: effCtaTema,
      cta_ikon: campCfg.cta_ikon || "auto",
      cta_animasi: effCtaAnim,
      cta_sfx_preset: effCtaSfx,
      subtitle_aktif: campCfg.subtitle_aktif !== false,
      subtitle_ukuran_font: effSubFont,
      subtitle_posisi: subtitlePosisi,
      font_gaya: effFontGaya,
      watermark_text: watermarkText,
      watermark_posisi: watermarkPosisi,
      retention_progress_bar: campCfg.progress_bar_aktif !== false,
      retention_proof_callout: campCfg.proof_callout_aktif !== false,
      ritme_editing: effRitme,
      pacing_speed_lift: effSpeedLift,
      bgm_aktif: effBgmAktif,
      bgm_volume: effBgmVol,
      sfx_aktif: campCfg.sfx_aktif !== false,
      trim_hening_vo: campCfg.trim_hening_vo !== false,
      auto_trim_edge_blur: campCfg.auto_trim_edge_blur !== false,
      subtitle_highlight_bukti: campCfg.subtitle_highlight_bukti !== false,
      seamless_loop: Boolean(campCfg.seamless_loop),
      efek_layout_bukti: campCfg.efek_layout_bukti || "normal",
      efek_spotlight_bukti: Boolean(campCfg.efek_spotlight_bukti),
      ...(campCfg.custom_preset_id ? { custom_preset_id: campCfg.custom_preset_id } : {}),
      ...(hasCampaignBgm ? { bgm_folder: bgmPoolDir } : {}),
    },
  };
  atomicWriteJsonSync(path.join(vDir, "proyek.json"), proyekJson);
}

/* ---------------- Campaign CRUD ---------------- */

export function createCampaign(
  params: {
    title: string;
    nama_produk?: string;
    preset?: string;
    platform_target?: PlatformTarget;
    mode_bingkai?: "crop" | "blur";
    hook_text_default?: string;
    hook_warna_tekanan?: "kuning" | "merah";
    cta_text_default?: string;
    cta_alasan_default?: string;
    cta_jenis?: CtaJenis;
    cta_gaya_visual?: CtaGayaVisual;
    cta_posisi?: CtaPosisi;
    cta_warna_tema?: CtaWarnaTema;
    cta_ikon?: CtaIkon;
    cta_animasi?: CtaAnimasi;
    cta_sfx_preset?: CtaSfxPreset;
    variasi_strategi_cta?: boolean;
    subtitle_aktif?: boolean;
    progress_bar_aktif?: boolean;
    proof_callout_aktif?: boolean;
    variasi_strategi_hook?: boolean;
    hook_gaya_teks?: "box_kontras" | "outline";
    hook_animasi_mode?: "instant_pop" | "ketik_cepat" | "statis";
    ritme_editing?: RitmeEditing;
    pacing_speed_lift?: number;
    bgm_aktif?: boolean;
    bgm_volume?: number;
    sfx_aktif?: boolean;
    trim_hening_vo?: boolean;
    bisukan_audio_footage?: boolean;
    subtitle_ukuran?: SubtitleUkuranPreset;
    subtitle_posisi?: SubtitlePosisi;
    font_gaya?: FontGaya;
    watermark_text?: string;
    watermark_posisi?: WatermarkPosisi;
    autopair_wajib_detail_demo?: boolean;
    autopair_min_detail?: number;
    autopair_min_demo?: number;
    autopair_rasio_durasi?: number;
    gaya_edit?: EditStylePreset;
    profil_warna?: ColorLookPreset;
    transisi_gaya?: TransisiGaya;
    efek_vignette?: boolean;
    vo_mastering?: boolean;
    promo_badge_text?: string;
    variasi_anti_duplikat?: boolean;
    auto_trim_edge_blur?: boolean;
    subtitle_highlight_bukti?: boolean;
    seamless_loop?: boolean;
    efek_layout_bukti?: EfekLayoutBukti;
    efek_spotlight_bukti?: boolean;
    custom_preset_id?: string;
  },
  wsRoot?: string | null
): CampaignSummary {
  const title = String(params.title || "").trim();
  if (!title) throw new Error("Nama Project tidak boleh kosong.");
  const root = campaignsRoot(wsRoot);
  const baseSlug = slugAman(title, "project");
  let id = baseSlug;
  let n = 2;
  while (fs.existsSync(path.join(root, id))) {
    id = `${baseSlug}_${n}`;
    n++;
  }
  const existing = listCampaigns(wsRoot, true);
  const maxOrder = existing.reduce((m, x) => Math.max(m, x.order || 0), 0);

  const gayaEdit: EditStylePreset = params.gaya_edit || "custom";
  const gayaDef = gayaEdit !== "custom" ? PRESET_GAYA_EDIT[gayaEdit] : undefined;

  const cfg: CampaignConfig = {
    id,
    title,
    nama_produk: String(params.nama_produk || title).trim(),
    preset: String(params.preset || "umum").toLowerCase(),
    platform_target: params.platform_target || "universal",
    mode_bingkai: params.mode_bingkai || "crop",
    hook_text_default: String(params.hook_text_default || "").trim(),
    hook_warna_tekanan: params.hook_warna_tekanan || gayaDef?.hook_warna_tekanan || "kuning",
    cta_text_default: String(params.cta_text_default || "Cek produknya di tautan sekarang!").trim(),
    cta_alasan_default: String(params.cta_alasan_default || "").trim(),
    cta_jenis: params.cta_jenis || "produk",
    cta_gaya_visual: params.cta_gaya_visual || gayaDef?.cta_gaya_visual || "floating_pill",
    cta_posisi: params.cta_posisi || "auto",
    cta_warna_tema: params.cta_warna_tema || gayaDef?.cta_warna_tema || "neutral_contrast",
    cta_ikon: params.cta_ikon || "auto",
    cta_animasi: params.cta_animasi || gayaDef?.cta_animasi || "shimmer_pop",
    cta_sfx_preset: params.cta_sfx_preset || gayaDef?.cta_sfx_preset || "whoosh_click",
    variasi_strategi_cta: params.variasi_strategi_cta !== false,
    subtitle_aktif: params.subtitle_aktif !== false,
    progress_bar_aktif: params.progress_bar_aktif !== false,
    proof_callout_aktif: params.proof_callout_aktif !== false,
    larang_pakai_ulang_ketat: true,
    variasi_strategi_hook: params.variasi_strategi_hook !== false,
    hook_gaya_teks: params.hook_gaya_teks || gayaDef?.hook_gaya_teks || "box_kontras",
    hook_animasi_mode: params.hook_animasi_mode || gayaDef?.hook_animasi_mode || "instant_pop",
    ritme_editing: params.ritme_editing || gayaDef?.ritme_editing || "standar",
    pacing_speed_lift: Number.isFinite(Number(params.pacing_speed_lift))
      ? Math.max(1.0, Math.min(1.25, Number(params.pacing_speed_lift)))
      : (gayaDef?.pacing_speed_lift ?? 1.05),
    bgm_aktif: params.bgm_aktif !== undefined ? params.bgm_aktif : (gayaDef?.bgm_aktif ?? true),
    bgm_volume: Number.isFinite(Number(params.bgm_volume))
      ? Math.max(0.05, Math.min(0.6, Number(params.bgm_volume)))
      : (gayaDef?.bgm_volume ?? 0.22),
    sfx_aktif: params.sfx_aktif !== false,
    trim_hening_vo: params.trim_hening_vo !== false,
    bisukan_audio_footage: params.bisukan_audio_footage !== false,
    subtitle_ukuran: params.subtitle_ukuran || "sedang",
    subtitle_posisi: params.subtitle_posisi || "standar",
    font_gaya: params.font_gaya || gayaDef?.font_gaya || "tebal_modern",
    watermark_text: sanitizeWatermarkText(params.watermark_text || ""),
    watermark_posisi: params.watermark_posisi || "kanan_atas",
    autopair_wajib_detail_demo: Boolean(params.autopair_wajib_detail_demo),
    autopair_min_detail: Math.max(0, Math.min(5, Number(params.autopair_min_detail ?? 0))),
    autopair_min_demo: Math.max(0, Math.min(5, Number(params.autopair_min_demo ?? 0))),
    autopair_rasio_durasi: Math.max(0.8, Math.min(2.5, Number(params.autopair_rasio_durasi ?? 1.2))),
    gaya_edit: gayaEdit,
    profil_warna: params.profil_warna || gayaDef?.profil_warna || "natural_crisp",
    transisi_gaya: params.transisi_gaya || gayaDef?.transisi_gaya || "none",
    efek_vignette: params.efek_vignette !== undefined ? Boolean(params.efek_vignette) : Boolean(gayaDef?.efek_vignette),
    vo_mastering: params.vo_mastering !== undefined ? Boolean(params.vo_mastering) : (gayaDef?.vo_mastering ?? true),
    promo_badge_text: String(params.promo_badge_text || "").replace(/[\r\n\t\0<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28),
    variasi_anti_duplikat: Boolean(params.variasi_anti_duplikat),
    auto_trim_edge_blur: params.auto_trim_edge_blur !== false,
    subtitle_highlight_bukti: params.subtitle_highlight_bukti !== false,
    seamless_loop: Boolean(params.seamless_loop),
    efek_layout_bukti: params.efek_layout_bukti || "normal",
    efek_spotlight_bukti: Boolean(params.efek_spotlight_bukti),
    ...(params.custom_preset_id ? { custom_preset_id: String(params.custom_preset_id) } : {}),
    bgm_moods: {},
    order: maxOrder + 1,
    archived: false,
    created_at: nowIso(),
    updated_at: nowIso(),
  };

  const cDir = campaignDir(id, wsRoot);
  ensureCampaignDirs(cDir);
  saveCampaignConfig(cfg, wsRoot);
  saveLedger({ campaign_id: id, entries: [] }, wsRoot);

  return summarizeCampaign(id, wsRoot);
}

export function updateCampaign(
  campaignId: string,
  patch: Partial<CampaignConfig>,
  wsRoot?: string | null
): CampaignSummary {
  const cfg = loadCampaignConfig(campaignId, wsRoot);
  const cleanPatch: Partial<CampaignConfig> = { ...patch };
  if (cleanPatch.watermark_text !== undefined) {
    cleanPatch.watermark_text = sanitizeWatermarkText(cleanPatch.watermark_text);
  }
  if (cleanPatch.promo_badge_text !== undefined) {
    cleanPatch.promo_badge_text = String(cleanPatch.promo_badge_text || "")
      .replace(/[\r\n\t\0<>]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 28);
  }
  if (cleanPatch.bgm_volume !== undefined) {
    const v = Number(cleanPatch.bgm_volume);
    cleanPatch.bgm_volume = Number.isFinite(v) ? Math.max(0.05, Math.min(0.6, v)) : cfg.bgm_volume;
  }
  if (cleanPatch.pacing_speed_lift !== undefined) {
    const p = Number(cleanPatch.pacing_speed_lift);
    cleanPatch.pacing_speed_lift = Number.isFinite(p) ? Math.max(1.0, Math.min(1.25, p)) : cfg.pacing_speed_lift;
  }
  const updated: CampaignConfig = {
    ...cfg,
    ...cleanPatch,
    id: cfg.id,
    created_at: cfg.created_at,
  };
  saveCampaignConfig(updated, wsRoot);

  // Sync defaults into existing un-rendered video proyek.json where applicable
  const cDir = campaignDir(campaignId, wsRoot);
  const vRoot = path.join(cDir, "videos");
  if (fs.existsSync(vRoot)) {
    for (const vid of fs.readdirSync(vRoot)) {
      const vDir = path.join(vRoot, vid);
      if (!fs.statSync(vDir).isDirectory()) continue;
      const meta = loadVideoMeta(vDir);
      writeVideoProyekJson(vDir, updated, meta);
    }
  }
  return summarizeCampaign(campaignId, wsRoot);
}

export function setCampaignBgmMood(
  campaignId: string,
  filename: string,
  mood: BgmMood,
  wsRoot?: string | null
): Record<string, BgmMood> {
  const cfg = loadCampaignConfig(campaignId, wsRoot);
  const base = path.basename(String(filename || "").trim());
  if (!base) throw new Error("Nama file BGM tidak valid.");
  cfg.bgm_moods = { ...(cfg.bgm_moods || {}), [base]: mood };
  saveCampaignConfig(cfg, wsRoot);
  return cfg.bgm_moods;
}

export function archiveOrDeleteCampaign(
  campaignId: string,
  mode: "archive" | "delete" = "archive",
  wsRoot?: string | null
): void {
  const cDir = campaignDir(campaignId, wsRoot);
  if (!fs.existsSync(cDir)) throw new Error(`Project '${campaignId}' tidak ditemukan.`);
  if (mode === "delete") {
    fs.rmSync(cDir, { recursive: true, force: true });
    return;
  }
  const base = path.resolve(wsRoot || resolusiWorkspaceDefault());
  const archDir = path.join(base, ARCHIVE_DIR);
  fs.mkdirSync(archDir, { recursive: true });
  const target = uniqueDestPath(archDir, campaignId).path;
  moveFileSafely(cDir, target);
}

/* ---------------- Video Status & Summary ---------------- */

export function summarizeVideoUnit(
  campaignId: string,
  videoId: string,
  ledger: ProjectLedger,
  wsRoot?: string | null,
  outputDir?: string | null
): VideoUnitSummary {
  const cDir = campaignDir(campaignId, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  if (!fs.existsSync(vDir)) {
    throw new Error(`Video '${videoId}' tidak ditemukan di '${campaignId}'.`);
  }
  const meta = loadVideoMeta(vDir);
  const directEntries = ledger.entries.filter((e) => e.assigned_video_id === videoId);
  const sourceEntries =
    directEntries.length > 0
      ? directEntries
      : meta.variant_of
        ? ledger.entries.filter((e) => e.assigned_video_id === meta.variant_of)
        : [];
  const isConsumed =
    directEntries.some((e) => e.status === "consumed") ||
    Boolean(meta.is_variant && (meta.output_file || meta.rendered_at));

  const voEntry = sourceEntries.find((e) => e.bucket === "vo");
  const detailEntries = sourceEntries.filter((e) => e.bucket === "detail");
  const demoEntries = sourceEntries.filter((e) => e.bucket === "demo");
  const umumEntries = sourceEntries.filter((e) => e.bucket === "umum");

  const hasVo = Boolean(meta.vo_file && fs.existsSync(path.join(vDir, meta.vo_file)));
  const hasDetail = meta.detail_files.some((f) => fs.existsSync(path.join(vDir, f)));
  const hasDemo = meta.demo_files.some((f) => fs.existsSync(path.join(vDir, f)));
  const hasUmum = meta.umum_files.some((f) => fs.existsSync(path.join(vDir, f)));

  const rencanaPath = path.join(vDir, "rencana.json");
  const hasRencana = fs.existsSync(rencanaPath);

  const outPathPrimary = pathOutputProyek(
    videoId,
    vDir,
    outputDir !== undefined ? outputDir : resolusiOutputDefault(),
    null,
    campaignId
  );
  let outPathNamed: string;
  try {
    outPathNamed = resolveVideoOutputPath(makeProyekKey(campaignId, videoId), wsRoot, outputDir);
  } catch {
    outPathNamed = outPathPrimary;
  }
  const fallbackSaved =
    meta.output_path &&
    path.extname(meta.output_path).toLowerCase() === ".mp4" &&
    fs.existsSync(meta.output_path) &&
    fs.statSync(meta.output_path).isFile()
      ? meta.output_path
      : null;
  const outPath = fs.existsSync(outPathNamed)
    ? outPathNamed
    : fs.existsSync(outPathPrimary)
      ? outPathPrimary
      : fallbackSaved || outPathNamed;
  const hasOutput = fs.existsSync(outPath);

  const voDurasi = voEntry?.durasi ?? null;
  const footageDurasiTotal = Number(
    [...detailEntries, ...demoEntries, ...umumEntries]
      .reduce((acc, e) => acc + Number(e.durasi || 0), 0)
      .toFixed(2)
  );

  const peringatan: string[] = [];
  let slotCount = 0;
  let rencanaMtime = 0;
  let outMtime = 0;
  let rencanaKorup = false;
  let timelineTidakSinkron = false;

  if (hasRencana) {
    try {
      rencanaMtime = fs.statSync(rencanaPath).mtimeMs;
      const rencana = JSON.parse(fs.readFileSync(rencanaPath, "utf8")) as Rencana;
      slotCount = (rencana.slot || []).length;
      const val = validasiSinkronDanAlur(rencana);
      if (!val.sinkron) {
        timelineTidakSinkron = true;
        peringatan.push("Durasi adegan belum sinkron dengan suara narasi.");
      }
      for (const p of val.peringatan_alur || []) peringatan.push(p);
    } catch {
      rencanaKorup = true;
      peringatan.push("Susunan adegan perlu dibuat ulang.");
    }
  }
  if (hasOutput) {
    outMtime = fs.statSync(outPath).mtimeMs;
  }

  if (!hasVo) peringatan.unshift("Suara narasi belum terpasang.");
  if (!hasDetail && !hasDemo && !hasUmum) {
    peringatan.push("Belum ada video bahan terpasang (minimal 1 video bahan).");
  }

  let status: VideoUnitStatus;
  if (!hasVo || (!hasDetail && !hasDemo && !hasUmum)) {
    status = "menunggu_bahan";
  } else if (hasOutput) {
    if (hasRencana && rencanaMtime > outMtime + 1500) {
      status = "perlu_ekspor_ulang";
    } else {
      status = "selesai";
    }
  } else if (hasRencana) {
    if ((rencanaKorup || timelineTidakSinkron) && !meta.marked_ready) {
      status = "perlu_perhatian";
    } else if (meta.marked_ready) {
      status = "siap_ekspor";
    } else {
      status = "draft_timeline";
    }
  } else {
    status = "siap_proses";
  }

  return {
    ...meta,
    campaign_id: campaignId,
    proyek_key: makeProyekKey(campaignId, videoId),
    status,
    has_vo: hasVo,
    has_detail: hasDetail,
    has_demo: hasDemo,
    has_rencana: hasRencana,
    has_output: hasOutput,
    output_file: hasOutput ? path.basename(outPath) : meta.output_file ?? null,
    output_path: hasOutput ? outPath : meta.output_path ?? null,
    is_consumed: isConsumed,
    vo_durasi: voDurasi,
    footage_durasi_total: footageDurasiTotal,
    peringatan,
    slot_count: slotCount,
  };
}

export function listCampaignVideos(
  campaignId: string,
  wsRoot?: string | null,
  outputDir?: string | null
): VideoUnitSummary[] {
  const cDir = campaignDir(campaignId, wsRoot);
  const vRoot = path.join(cDir, "videos");
  if (!fs.existsSync(vRoot)) return [];
  const ledger = loadLedger(campaignId, wsRoot);

  const items: VideoUnitSummary[] = [];
  for (const dirName of fs.readdirSync(vRoot)) {
    const full = path.join(vRoot, dirName);
    if (dirName.startsWith(".") || !fs.statSync(full).isDirectory()) continue;
    items.push(summarizeVideoUnit(campaignId, dirName, ledger, wsRoot, outputDir));
  }
  items.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return items;
}

export function summarizeCampaign(
  campaignId: string,
  wsRoot?: string | null,
  outputDir?: string | null
): CampaignSummary {
  const cfg = loadCampaignConfig(campaignId, wsRoot);
  const ledger = loadLedger(campaignId, wsRoot);
  const videos = listCampaignVideos(campaignId, wsRoot, outputDir);
  const cDir = campaignDir(campaignId, wsRoot);

  const avail = ledger.entries.filter((e) => e.status === "available");
  const bgmDir = path.join(cDir, "_bank_bahan", "bgm");
  const bgmCount = fs.existsSync(bgmDir)
    ? fs.readdirSync(bgmDir).filter((n) => EKSTENSI_AUDIO.has(path.extname(n).toLowerCase())).length
    : 0;

  const detailAvail = avail.filter((e) => e.bucket === "detail");
  const demoAvail = avail.filter((e) => e.bucket === "demo");

  return {
    ...cfg,
    stok: {
      vo_tersedia: avail.filter((e) => e.bucket === "vo").length,
      detail_tersedia: detailAvail.length,
      demo_tersedia: demoAvail.length,
      umum_tersedia: avail.filter((e) => e.bucket === "umum").length,
      bgm_tersedia: bgmCount,
      total_terpakai: ledger.entries.filter((e) => e.status === "consumed").length,
      durasi_detail_tersedia: Number(
        detailAvail.reduce((s, e) => s + Number(e.durasi || 0), 0).toFixed(1)
      ),
      durasi_demo_tersedia: Number(
        demoAvail.reduce((s, e) => s + Number(e.durasi || 0), 0).toFixed(1)
      ),
    },
    progres: {
      total_video: videos.length,
      selesai: videos.filter((v) => v.status === "selesai").length,
      siap_ekspor: videos.filter((v) => v.status === "siap_ekspor" || v.status === "perlu_ekspor_ulang").length,
      draft: videos.filter((v) => v.status === "draft_timeline").length,
      siap_proses: videos.filter((v) => v.status === "siap_proses").length,
      menunggu_bahan: videos.filter((v) => v.status === "menunggu_bahan").length,
      perlu_perhatian: videos.filter((v) => v.status === "perlu_perhatian").length,
    },
  };
}

export function listCampaigns(
  wsRoot?: string | null,
  includeArchived = false,
  outputDir?: string | null
): CampaignSummary[] {
  const root = campaignsRoot(wsRoot);
  const out: CampaignSummary[] = [];
  for (const name of fs.readdirSync(root)) {
    const full = path.join(root, name);
    if (name.startsWith(".") || !fs.statSync(full).isDirectory()) continue;
    if (!fs.existsSync(path.join(full, "_project.json"))) continue;
    const sum = summarizeCampaign(name, wsRoot, outputDir);
    if (!includeArchived && sum.archived) continue;
    out.push(sum);
  }
  out.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  return out;
}

/* ---------------- Bank Bahan Upload & Strict Per-Project Zero-Reuse Ledger ---------------- */

export interface PreparedBankUpload {
  campaignId: string;
  bucket: AssetBucket;
  namaAman: string;
  ext: string;
  isScript: boolean;
  isBgm: boolean;
  hash: string;
  durasi: number | null;
  sizeBytes: number;
  tempPath: string;
  buffer?: Buffer;
}

export function validateBankUploadMeta(params: {
  campaignId: string;
  bucket: AssetBucket;
  originalName: string;
  wsRoot?: string | null;
}): {
  cDir: string;
  namaAman: string;
  ext: string;
  isScript: boolean;
  isBgm: boolean;
} {
  const { campaignId, bucket, originalName, wsRoot } = params;
  const baseRaw = path.basename(String(originalName || "").trim());
  if (!baseRaw || baseRaw.startsWith(".") || baseRaw.startsWith("._")) {
    throw new Error(`Berkas sistem '${baseRaw || originalName}' dilewati.`);
  }
  const cDir = campaignDir(campaignId, wsRoot);
  ensureCampaignDirs(cDir);

  const namaAman = bersihkanNamaFile(originalName, "media.bin");
  const ext = path.extname(namaAman.toLowerCase());
  const isScript = bucket === "vo" && EKSTENSI_SKRIP.has(ext);
  const isBgm = bucket === "bgm";

  if (!isScript) {
    if (bucket === "vo" || bucket === "bgm") {
      if (!EKSTENSI_AUDIO.has(ext)) {
        throw new Error(`Format suara tidak didukung: ${ext}`);
      }
    } else if (!EKSTENSI_VIDEO.has(ext)) {
      throw new Error(`Format video tidak didukung: ${ext}`);
    }
  }

  return { cDir, namaAman, ext, isScript, isBgm };
}

export async function prepareStreamedUploadToBankBahan(params: {
  campaignId: string;
  bucket: AssetBucket;
  originalName: string;
  tempPath: string;
  sizeBytes: number;
  sha256: string;
  wsRoot?: string | null;
}): Promise<PreparedBankUpload> {
  const { campaignId, bucket, originalName, tempPath, sizeBytes, sha256, wsRoot } = params;
  if (!sizeBytes) throw new Error("Berkas unggahan kosong.");
  const meta = validateBankUploadMeta({ campaignId, bucket, originalName, wsRoot });

  if (meta.isScript || meta.isBgm) {
    return {
      campaignId,
      bucket,
      namaAman: meta.namaAman,
      ext: meta.ext,
      isScript: meta.isScript,
      isBgm: meta.isBgm,
      hash: sha256,
      durasi: null,
      sizeBytes,
      tempPath,
    };
  }

  let effectiveSize = sizeBytes;
  if (bucket === "detail" || bucket === "demo" || bucket === "umum") {
    const campCfg = loadCampaignConfig(campaignId, wsRoot);
    if (campCfg.bisukan_audio_footage !== false) {
      await stripAudioFromVideoLossless(tempPath);
      try {
        effectiveSize = fs.statSync(tempPath).size;
      } catch {
        // keep original sizeBytes
      }
    }
  }

  let dur: number | null;
  try {
    dur = Number((await durasiFile(tempPath)).toFixed(2));
  } catch {
    dur = null;
  }

  return {
    campaignId,
    bucket,
    namaAman: meta.namaAman,
    ext: meta.ext,
    isScript: false,
    isBgm: false,
    hash: sha256,
    durasi: dur,
    sizeBytes: effectiveSize,
    tempPath,
  };
}

export async function prepareUploadToBankBahan(params: {
  campaignId: string;
  bucket: AssetBucket;
  originalName: string;
  buffer: Buffer;
  wsRoot?: string | null;
}): Promise<PreparedBankUpload> {
  const { campaignId, bucket, originalName, buffer, wsRoot } = params;
  if (!buffer.length) throw new Error("Berkas unggahan kosong.");

  const meta = validateBankUploadMeta({ campaignId, bucket, originalName, wsRoot });

  if (meta.isScript || meta.isBgm) {
    return {
      campaignId,
      bucket,
      namaAman: meta.namaAman,
      ext: meta.ext,
      isScript: meta.isScript,
      isBgm: meta.isBgm,
      hash: "",
      durasi: null,
      sizeBytes: buffer.length,
      tempPath: "",
      buffer,
    };
  }

  // Probe duration & compute hash outside the ledger lock for fast concurrent uploads
  const hash = sha256Buffer(buffer);
  const tmpDir = path.join(meta.cDir, "_bank_bahan", "_tmp");
  fs.mkdirSync(tmpDir, { recursive: true });
  const tmpName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${meta.namaAman}`;
  const tempPath = path.resolve(tmpDir, tmpName);
  if (!tempPath.startsWith(path.resolve(tmpDir) + path.sep)) {
    throw new Error("Nama berkas tidak valid.");
  }
  fs.writeFileSync(tempPath, buffer);

  let effectiveSize = buffer.length;
  if (bucket === "detail" || bucket === "demo" || bucket === "umum") {
    const campCfg = loadCampaignConfig(campaignId, wsRoot);
    if (campCfg.bisukan_audio_footage !== false) {
      await stripAudioFromVideoLossless(tempPath);
      try {
        effectiveSize = fs.statSync(tempPath).size;
      } catch {
        // keep original buffer size
      }
    }
  }

  let dur: number | null;
  try {
    dur = Number((await durasiFile(tempPath)).toFixed(2));
  } catch {
    dur = null;
  }

  return {
    campaignId,
    bucket,
    namaAman: meta.namaAman,
    ext: meta.ext,
    isScript: false,
    isBgm: false,
    hash,
    durasi: dur,
    sizeBytes: effectiveSize,
    tempPath,
  };
}

export function commitPreparedUploadToBankBahan(
  prep: PreparedBankUpload,
  opts?: { wsRoot?: string | null; skipDuplicate?: boolean }
): {
  entry?: LedgerEntry;
  script_attached_to?: string | null;
  filename: string;
  skipped_duplicate?: boolean;
  duplicate_of?: string;
} {
  const wsRoot = opts?.wsRoot;
  const cDir = campaignDir(prep.campaignId, wsRoot);

  try {
    if (prep.isScript && (prep.buffer || prep.tempPath)) {
      const voDir = path.join(cDir, "_bank_bahan", "vo");
      const targetScript = path.join(voDir, prep.namaAman);
      if (prep.buffer) {
        fs.writeFileSync(targetScript, prep.buffer);
      } else if (prep.tempPath) {
        moveFileSafely(prep.tempPath, targetScript);
      }
      const stem = path.basename(prep.namaAman, prep.ext).toLowerCase();
      const ledger = loadLedger(prep.campaignId, wsRoot);
      let matchedVo: string | null = null;
      for (const e of ledger.entries) {
        if (
          e.bucket === "vo" &&
          path.basename(e.filename, path.extname(e.filename)).toLowerCase() === stem
        ) {
          e.script_file = prep.namaAman;
          matchedVo = e.filename;
        }
      }
      saveLedger(ledger, wsRoot);
      return { filename: prep.namaAman, script_attached_to: matchedVo };
    }

    if (prep.isBgm && (prep.buffer || prep.tempPath)) {
      const bgmDir = path.join(cDir, "_bank_bahan", "bgm");
      const dest = uniqueDestPath(bgmDir, prep.namaAman);
      if (prep.buffer) {
        fs.writeFileSync(dest.path, prep.buffer);
      } else if (prep.tempPath) {
        moveFileSafely(prep.tempPath, dest.path);
      }
      return { filename: dest.filename };
    }

    const ledger = loadLedger(prep.campaignId, wsRoot);
    const dup = ledger.entries.find((e) => e.sha256 === prep.hash);
    if (dup) {
      if (opts?.skipDuplicate) {
        return {
          filename: dup.filename,
          skipped_duplicate: true,
          duplicate_of: dup.filename,
        };
      }
      const statusLabel =
        dup.status === "consumed"
          ? `sudah terpakai permanen pada video '${dup.assigned_video_id}'`
          : dup.status === "reserved"
            ? `sedang dikunci pada video '${dup.assigned_video_id}'`
            : `sudah tersedia di stok bahan`;
      throw new Error(
        `Duplikasi ditolak: '${prep.namaAman}' identik dengan '${dup.filename}' yang ${statusLabel} di Project ini.`
      );
    }

    const targetDir = path.join(cDir, "_bank_bahan", prep.bucket);
    const dest = uniqueDestPath(targetDir, prep.namaAman);
    const finalName = dest.filename;
    moveFileSafely(prep.tempPath, dest.path);

    let matchedScript: string | null = null;
    if (prep.bucket === "vo") {
      const voDir = path.join(cDir, "_bank_bahan", "vo");
      const stem = path.basename(finalName, path.extname(finalName)).toLowerCase();
      for (const f of fs.readdirSync(voDir)) {
        const fExt = path.extname(f).toLowerCase();
        if (EKSTENSI_SKRIP.has(fExt) && path.basename(f, fExt).toLowerCase() === stem) {
          matchedScript = f;
          break;
        }
      }
    }

    const entry: LedgerEntry = {
      id: `${prep.bucket}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sha256: prep.hash,
      filename: finalName,
      bucket: prep.bucket,
      status: "available",
      durasi: prep.durasi,
      size_bytes: prep.sizeBytes,
      script_file: matchedScript,
      assigned_video_id: null,
      added_at: nowIso(),
      reserved_at: null,
      consumed_at: null,
    };
    ledger.entries.push(entry);
    saveLedger(ledger, wsRoot);

    return { entry, filename: finalName, script_attached_to: matchedScript };
  } finally {
    if (prep.tempPath && fs.existsSync(prep.tempPath)) {
      try {
        fs.unlinkSync(prep.tempPath);
      } catch {
        // ignore cleanup failure
      }
    }
  }
}

export async function uploadToBankBahan(params: {
  campaignId: string;
  bucket: AssetBucket;
  originalName: string;
  buffer: Buffer;
  wsRoot?: string | null;
  skipDuplicate?: boolean;
}): Promise<{
  entry?: LedgerEntry;
  script_attached_to?: string | null;
  filename: string;
  skipped_duplicate?: boolean;
  duplicate_of?: string;
}> {
  const prep = await prepareUploadToBankBahan(params);
  return commitPreparedUploadToBankBahan(prep, {
    wsRoot: params.wsRoot,
    skipDuplicate: params.skipDuplicate,
  });
}

export function deleteBankBahanAsset(
  campaignId: string,
  entryIdOrFilename: string,
  bucket?: AssetBucket | null,
  wsRoot?: string | null
): void {
  const cDir = campaignDir(campaignId, wsRoot);
  if (bucket === "bgm") {
    const safe = bersihkanNamaFile(entryIdOrFilename, "");
    const p = path.join(cDir, "_bank_bahan", "bgm", safe);
    if (safe && fs.existsSync(p)) fs.unlinkSync(p);
    return;
  }

  const ledger = loadLedger(campaignId, wsRoot);
  const idx = ledger.entries.findIndex(
    (e) => e.id === entryIdOrFilename || (bucket ? e.bucket === bucket && e.filename === entryIdOrFilename : false)
  );
  if (idx === -1) throw new Error("Bahan tidak ditemukan di Stok Bahan.");
  const entry = ledger.entries[idx];
  if (entry.status !== "available") {
    throw new Error(
      `Bahan '${entry.filename}' berstatus '${entry.status}' dan tidak dapat dihapus dari Stok Bahan.`
    );
  }
  const p = path.join(cDir, "_bank_bahan", entry.bucket, entry.filename);
  if (fs.existsSync(p)) fs.unlinkSync(p);
  ledger.entries.splice(idx, 1);
  saveLedger(ledger, wsRoot);
}

export function moveBankBahanAssetBucket(params: {
  campaignId: string;
  entryId: string;
  targetBucket: Extract<AssetBucket, "detail" | "demo" | "umum">;
  wsRoot?: string | null;
}): LedgerEntry {
  const { campaignId, entryId, targetBucket, wsRoot } = params;
  const cDir = campaignDir(campaignId, wsRoot);
  ensureCampaignDirs(cDir);
  const ledger = loadLedger(campaignId, wsRoot);
  const entry = ledger.entries.find((e) => e.id === entryId);
  if (!entry) throw new Error("Bahan tidak ditemukan di Stok Bahan.");
  if (entry.status !== "available") {
    throw new Error(
      `Bahan '${entry.filename}' berstatus '${entry.status}' dan tidak dapat dipindahkan kategorinya.`
    );
  }
  if (entry.bucket !== "detail" && entry.bucket !== "demo" && entry.bucket !== "umum") {
    throw new Error("Hanya klip video (Detail / Demo / Umum) yang dapat dipindahkan kategorinya.");
  }
  if (entry.bucket === targetBucket) {
    return entry;
  }

  const srcPath = path.join(cDir, "_bank_bahan", entry.bucket, entry.filename);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Berkas fisik '${entry.filename}' tidak ditemukan di _bank_bahan/${entry.bucket}.`);
  }
  const destDir = path.join(cDir, "_bank_bahan", targetBucket);
  const dest = uniqueDestPath(destDir, entry.filename);
  moveFileSafely(srcPath, dest.path);

  entry.bucket = targetBucket;
  entry.filename = dest.filename;
  saveLedger(ledger, wsRoot);

  // Persist user's explicit correction for future imports of the same clip
  if (entry.sha256) {
    const cfg = loadCampaignConfig(campaignId, wsRoot);
    cfg.smart_classifier_hints = {
      ...(cfg.smart_classifier_hints || {}),
      sha256_overrides: {
        ...(cfg.smart_classifier_hints?.sha256_overrides || {}),
        [entry.sha256]: targetBucket,
      },
    };
    saveCampaignConfig(cfg, wsRoot);
  }

  return entry;
}

/* ---------------- Video Unit Creation, Auto-Pair, & Lifecycle ---------------- */

function nextVideoId(campaignId: string, labelHint?: string | null, wsRoot?: string | null): string {
  const cDir = campaignDir(campaignId, wsRoot);
  const vRoot = path.join(cDir, "videos");
  fs.mkdirSync(vRoot, { recursive: true });
  const existing = fs.readdirSync(vRoot);
  let maxNum = 0;
  for (const name of existing) {
    const m = name.match(/^v(\d+)/i);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  }
  const numStr = String(maxNum + 1).padStart(3, "0");
  const hint = labelHint ? slugAman(path.basename(labelHint, path.extname(labelHint)), "").slice(0, 22) : "";
  let candidate = hint ? `v${numStr}_${hint}` : `v${numStr}`;
  let k = 2;
  while (fs.existsSync(path.join(vRoot, candidate))) {
    candidate = `${hint ? `v${numStr}_${hint}` : `v${numStr}`}_${k}`;
    k++;
  }
  return candidate;
}

export function createVideoUnitFromEntries(
  params: {
    campaignId: string;
    title?: string | null;
    voEntryId?: string | null;
    detailEntryIds?: string[];
    demoEntryIds?: string[];
    umumEntryIds?: string[];
    notes?: string;
    strategi_hook?: StrategiHook;
  },
  wsRoot?: string | null,
  outputDir?: string | null
): VideoUnitSummary {
  const { campaignId } = params;
  const campCfg = loadCampaignConfig(campaignId, wsRoot);
  const ledger = loadLedger(campaignId, wsRoot);
  const cDir = campaignDir(campaignId, wsRoot);

  const requestedIds = [
    ...(params.voEntryId ? [params.voEntryId] : []),
    ...(params.detailEntryIds || []),
    ...(params.demoEntryIds || []),
    ...(params.umumEntryIds || []),
  ];
  const uniqueRequested = [...new Set(requestedIds)];
  const entriesToReserve: LedgerEntry[] = [];

  for (const id of uniqueRequested) {
    const entry = ledger.entries.find((e) => e.id === id);
    if (!entry) throw new Error(`Aset '${id}' tidak ditemukan di Project.`);
    if (entry.status !== "available") {
      throw new Error(
        `Aset '${entry.filename}' sudah tidak tersedia (status: ${entry.status}${entry.assigned_video_id ? ` di ${entry.assigned_video_id}` : ""}).`
      );
    }
    const srcPath = path.join(cDir, "_bank_bahan", entry.bucket, entry.filename);
    if (!fs.existsSync(srcPath)) {
      throw new Error(`Berkas fisik '${entry.filename}' hilang dari _bank_bahan/${entry.bucket}.`);
    }
    entriesToReserve.push(entry);
  }

  const existingVideos = listCampaignVideos(campaignId, wsRoot, outputDir);
  const maxOrder = existingVideos.reduce((m, x) => Math.max(m, x.order || 0), 0);

  const voEntry = entriesToReserve.find((e) => e.bucket === "vo") || null;
  const videoId = nextVideoId(campaignId, params.title || voEntry?.filename, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  fs.mkdirSync(vDir, { recursive: true });

  const detailFiles: string[] = [];
  const demoFiles: string[] = [];
  const umumFiles: string[] = [];
  let voFile: string | null = null;
  let skripFile: string | null = null;

  const tsNow = nowIso();
  for (const entry of entriesToReserve) {
    const src = path.join(cDir, "_bank_bahan", entry.bucket, entry.filename);
    const dest = uniqueDestPath(vDir, entry.filename);
    moveFileSafely(src, dest.path);
    entry.filename = dest.filename;
    entry.status = "reserved";
    entry.assigned_video_id = videoId;
    entry.reserved_at = tsNow;

    if (entry.bucket === "vo") {
      voFile = dest.filename;
      // Move or copy matching script if present
      if (entry.script_file) {
        const scrSrc = path.join(cDir, "_bank_bahan", "vo", entry.script_file);
        if (fs.existsSync(scrSrc)) {
          moveFileSafely(scrSrc, path.join(vDir, "skrip.txt"));
          skripFile = "skrip.txt";
        }
      }
    } else if (entry.bucket === "detail") {
      detailFiles.push(dest.filename);
    } else if (entry.bucket === "demo") {
      demoFiles.push(dest.filename);
    } else if (entry.bucket === "umum") {
      umumFiles.push(dest.filename);
    }
  }

  const cleanTitle =
    String(params.title || "").trim() ||
    (voFile ? path.basename(voFile, path.extname(voFile)).replace(/[_-]+/g, " ") : videoId);

  const orderNum = maxOrder + 1;
  const strategiAuto: StrategiHook =
    campCfg.variasi_strategi_hook !== false
      ? STRATEGI_HOOK_ROTASI[(orderNum - 1) % STRATEGI_HOOK_ROTASI.length]
      : "auto";

  const meta: VideoUnitMeta = {
    id: videoId,
    title: cleanTitle,
    order: orderNum,
    vo_file: voFile,
    skrip_file: skripFile,
    detail_files: detailFiles,
    demo_files: demoFiles,
    umum_files: umumFiles,
    marked_ready: false,
    created_at: tsNow,
    updated_at: tsNow,
    rendered_at: null,
    output_file: null,
    notes: params.notes || "",
    strategi_hook: params.strategi_hook || strategiAuto,
  };

  saveLedger(ledger, wsRoot);
  saveVideoMeta(vDir, meta);
  writeVideoProyekJson(vDir, campCfg, meta);

  return summarizeVideoUnit(campaignId, videoId, ledger, wsRoot, outputDir);
}

export function previewAutoPair(
  params: {
    campaignId: string;
    minDetail?: number;
    minDemo?: number;
    rasioDurasiMin?: number;
    wajibDetailDanDemo?: boolean;
    maksVideo?: number | null;
  },
  wsRoot?: string | null
): AutoPairPreview {
  const { campaignId } = params;
  let campDefaults: CampaignConfig | null;
  try {
    campDefaults = loadCampaignConfig(campaignId, wsRoot);
  } catch {
    campDefaults = null;
  }
  const wajibKeduanya = Boolean(
    params.wajibDetailDanDemo !== undefined
      ? params.wajibDetailDanDemo
      : campDefaults?.autopair_wajib_detail_demo ?? false
  );
  const minDetail = Math.max(
    0,
    Number(params.minDetail ?? campDefaults?.autopair_min_detail ?? (wajibKeduanya ? 1 : 0))
  );
  const minDemo = Math.max(
    0,
    Number(params.minDemo ?? campDefaults?.autopair_min_demo ?? (wajibKeduanya ? 1 : 0))
  );
  const rasio = Math.max(
    0.8,
    Number(params.rasioDurasiMin ?? campDefaults?.autopair_rasio_durasi ?? 1.2)
  );

  const ledger = loadLedger(campaignId, wsRoot);
  const avail = ledger.entries.filter((e) => e.status === "available");

  const voPool = avail
    .filter((e) => e.bucket === "vo")
    .sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true }));
  const detailPool = avail
    .filter((e) => e.bucket === "detail")
    .sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true }));
  const demoPool = avail
    .filter((e) => e.bucket === "demo")
    .sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true }));
  const umumPool = avail
    .filter((e) => e.bucket === "umum")
    .sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true }));

  const totalFootageAvail = detailPool.length + demoPool.length + umumPool.length;
  const limit = params.maksVideo && params.maksVideo > 0 ? params.maksVideo : voPool.length;
  const siapDibuat: AutoPairPlanItem[] = [];
  const sisaKurang: AutoPairPreview["sisa_vo_kurang"] = [];

  let needDetailTotal = 0;
  let needDemoTotal = 0;
  let needFootageTotal = 0;
  let needDurTotal = 0;

  if (wajibKeduanya) {
    for (let i = 0; i < voPool.length; i++) {
      const vo = voPool[i];
      if (siapDibuat.length >= limit) break;

      const voDur = Math.max(3, Number(vo.durasi || 15));
      const targetDur = Number((voDur * rasio).toFixed(1));
      const reqDet = Math.max(1, minDetail);
      const reqDem = Math.max(1, minDemo);

      if (detailPool.length < reqDet || demoPool.length < reqDem) {
        const kDet = Math.max(0, reqDet - detailPool.length);
        const kDem = Math.max(0, reqDem - demoPool.length);
        needDetailTotal += kDet;
        needDemoTotal += kDem;
        needFootageTotal += kDet + kDem;
        needDurTotal += targetDur;
        const alasanParts: string[] = [];
        if (kDet > 0) alasanParts.push(`kurang ${kDet} video rincian produk`);
        if (kDem > 0) alasanParts.push(`kurang ${kDem} video pemakaian`);
        sisaKurang.push({
          vo,
          alasan: alasanParts.join(" & "),
          kurang_detail: kDet,
          kurang_demo: kDem,
          kurang_footage: kDet + kDem,
          kurang_durasi_detik: targetDur,
        });
        continue;
      }

      const pickedDetail: LedgerEntry[] = detailPool.slice(0, reqDet);
      const pickedDemo: LedgerEntry[] = demoPool.slice(0, reqDem);
      const pickedUmum: LedgerEntry[] = [];

      let detIdx = reqDet;
      let demIdx = reqDem;
      let umIdx = 0;

      const sumDur = () =>
        [...pickedDetail, ...pickedDemo, ...pickedUmum].reduce(
          (s, x) => s + Number(x.durasi || 4),
          0
        );

      let turnDemo = true;
      while (sumDur() < targetDur) {
        let added = false;
        if (turnDemo && demIdx < demoPool.length) {
          pickedDemo.push(demoPool[demIdx++]);
          added = true;
        } else if (!turnDemo && detIdx < detailPool.length) {
          pickedDetail.push(detailPool[detIdx++]);
          added = true;
        } else if (demIdx < demoPool.length) {
          pickedDemo.push(demoPool[demIdx++]);
          added = true;
        } else if (detIdx < detailPool.length) {
          pickedDetail.push(detailPool[detIdx++]);
          added = true;
        } else if (umIdx < umumPool.length) {
          pickedUmum.push(umumPool[umIdx++]);
          added = true;
        }
        turnDemo = !turnDemo;
        if (!added) break;
      }

      const totalDur = Number(sumDur().toFixed(1));
      detailPool.splice(0, pickedDetail.length);
      demoPool.splice(0, pickedDemo.length);
      umumPool.splice(0, pickedUmum.length);

      siapDibuat.push({
        vo,
        skrip_file: vo.script_file || null,
        detail: pickedDetail,
        demo: pickedDemo,
        umum: pickedUmum,
        total_durasi_footage: totalDur,
        target_durasi: targetDur,
      });
    }
  } else {
    // Simplified natural rule:
    // Minimal 1 Voice Over + minimal 1 Video Footage (Detail / Demo / Umum).
    // Stage 1: Guarantee 1 unique footage for each VO up to Math.min(voPool.length, totalFootageAvail, limit)
    // so e.g. 30 VOs + 60 footages ALWAYS produces 30 complete videos.
    const unifiedPool: LedgerEntry[] = [];
    const maxLen = Math.max(umumPool.length, detailPool.length, demoPool.length);
    for (let k = 0; k < maxLen; k++) {
      if (k < umumPool.length) unifiedPool.push(umumPool[k]);
      if (k < detailPool.length) unifiedPool.push(detailPool[k]);
      if (k < demoPool.length) unifiedPool.push(demoPool[k]);
    }

    const pairableCount = Math.min(voPool.length, unifiedPool.length, limit);
    for (let i = 0; i < pairableCount; i++) {
      const vo = voPool[i];
      const voDur = Math.max(3, Number(vo.durasi || 15));
      const targetDur = Number((voDur * rasio).toFixed(1));
      const firstClip = unifiedPool.shift()!;
      const item: AutoPairPlanItem = {
        vo,
        skrip_file: vo.script_file || null,
        detail: firstClip.bucket === "detail" ? [firstClip] : [],
        demo: firstClip.bucket === "demo" ? [firstClip] : [],
        umum: firstClip.bucket === "umum" ? [firstClip] : [],
        total_durasi_footage: Number(Number(firstClip.durasi || 4).toFixed(1)),
        target_durasi: targetDur,
      };
      siapDibuat.push(item);
    }

    // Stage 2: Fairly distribute surplus footages across paired videos (prioritizing shorter coverage)
    if (siapDibuat.length > 0 && unifiedPool.length > 0) {
      let progressMade = true;
      while (unifiedPool.length > 0 && progressMade) {
        progressMade = false;
        // Sort indices so videos below target duration get priority first, while keeping even spread
        const orderIdx = siapDibuat
          .map((_, idx) => idx)
          .sort((a, b) => {
            const needA = siapDibuat[a].total_durasi_footage < siapDibuat[a].target_durasi ? 0 : 1;
            const needB = siapDibuat[b].total_durasi_footage < siapDibuat[b].target_durasi ? 0 : 1;
            if (needA !== needB) return needA - needB;
            const countA =
              siapDibuat[a].detail.length + siapDibuat[a].demo.length + siapDibuat[a].umum.length;
            const countB =
              siapDibuat[b].detail.length + siapDibuat[b].demo.length + siapDibuat[b].umum.length;
            if (countA !== countB) return countA - countB;
            return siapDibuat[a].total_durasi_footage - siapDibuat[b].total_durasi_footage;
          });

        for (const idx of orderIdx) {
          if (!unifiedPool.length) break;
          const targetItem = siapDibuat[idx];
          const countClips =
            targetItem.detail.length + targetItem.demo.length + targetItem.umum.length;
          // Stop topping up an already well-covered video if others still need clips,
          // and still distribute extra footage evenly up to generous coverage
          if (targetItem.total_durasi_footage >= targetItem.target_durasi * 1.5 && countClips >= 4) {
            continue;
          }
          const extra = unifiedPool.shift()!;
          if (extra.bucket === "detail") targetItem.detail.push(extra);
          else if (extra.bucket === "demo") targetItem.demo.push(extra);
          else targetItem.umum.push(extra);
          targetItem.total_durasi_footage = Number(
            (targetItem.total_durasi_footage + Number(extra.durasi || 4)).toFixed(1)
          );
          progressMade = true;
        }
      }
    }

    for (let i = pairableCount; i < voPool.length; i++) {
      const vo = voPool[i];
      const voDur = Math.max(3, Number(vo.durasi || 15));
      const targetDur = Number((voDur * rasio).toFixed(1));
      needFootageTotal += 1;
      needDurTotal += targetDur;
      sisaKurang.push({
        vo,
        alasan: "Menunggu tambahan minimal 1 video bahan",
        kurang_detail: 0,
        kurang_demo: 0,
        kurang_footage: 1,
        kurang_durasi_detik: targetDur,
      });
    }
  }

  return {
    siap_dibuat: siapDibuat,
    sisa_vo_kurang: sisaKurang,
    ringkasan: {
      vo_tersedia: voPool.length,
      footage_tersedia: totalFootageAvail,
      akan_dibuat: siapDibuat.length,
      vo_menunggu_bahan: sisaKurang.length,
      butuh_detail_tambahan: needDetailTotal,
      butuh_demo_tambahan: needDemoTotal,
      butuh_footage_tambahan: needFootageTotal,
      butuh_durasi_tambahan: Number(needDurTotal.toFixed(1)),
    },
  };
}

export function autoPairVideos(
  params: {
    campaignId: string;
    minDetail?: number;
    minDemo?: number;
    rasioDurasiMin?: number;
    wajibDetailDanDemo?: boolean;
    maksVideo?: number | null;
  },
  wsRoot?: string | null,
  outputDir?: string | null
): { created: VideoUnitSummary[]; preview: AutoPairPreview } {
  const preview = previewAutoPair(params, wsRoot);
  const created: VideoUnitSummary[] = [];
  for (const item of preview.siap_dibuat) {
    const v = createVideoUnitFromEntries(
      {
        campaignId: params.campaignId,
        voEntryId: item.vo.id,
        detailEntryIds: item.detail.map((d) => d.id),
        demoEntryIds: item.demo.map((d) => d.id),
        umumEntryIds: item.umum.map((u) => u.id),
      },
      wsRoot,
      outputDir
    );
    created.push(v);
  }
  return { created, preview };
}

export function addAvailableAssetsToVideo(
  params: {
    campaignId: string;
    videoId: string;
    entryIds: string[];
  },
  wsRoot?: string | null,
  outputDir?: string | null
): VideoUnitSummary {
  const { campaignId, videoId, entryIds } = params;
  const campCfg = loadCampaignConfig(campaignId, wsRoot);
  const ledger = loadLedger(campaignId, wsRoot);
  const cDir = campaignDir(campaignId, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  if (!fs.existsSync(vDir)) throw new Error(`Video '${videoId}' tidak ditemukan.`);
  const meta = loadVideoMeta(vDir);

  for (const id of entryIds) {
    const entry = ledger.entries.find((e) => e.id === id);
    if (!entry) throw new Error(`Aset '${id}' tidak ditemukan.`);
    if (entry.status !== "available") {
      throw new Error(`Aset '${entry.filename}' sudah tidak tersedia (${entry.status}).`);
    }
    const src = path.join(cDir, "_bank_bahan", entry.bucket, entry.filename);
    if (!fs.existsSync(src)) throw new Error(`Berkas fisik '${entry.filename}' tidak ditemukan.`);
    const dest = uniqueDestPath(vDir, entry.filename);
    moveFileSafely(src, dest.path);
    entry.filename = dest.filename;
    entry.status = "reserved";
    entry.assigned_video_id = videoId;
    entry.reserved_at = nowIso();

    if (entry.bucket === "vo") {
      meta.vo_file = dest.filename;
    } else if (entry.bucket === "detail") {
      meta.detail_files.push(dest.filename);
    } else if (entry.bucket === "demo") {
      meta.demo_files.push(dest.filename);
    } else if (entry.bucket === "umum") {
      meta.umum_files.push(dest.filename);
    }
  }

  saveLedger(ledger, wsRoot);
  saveVideoMeta(vDir, meta);
  writeVideoProyekJson(vDir, campCfg, meta);
  return summarizeVideoUnit(campaignId, videoId, ledger, wsRoot, outputDir);
}

export function updateVideoUnitMeta(
  campaignId: string,
  videoId: string,
  patch: {
    title?: string;
    order?: number;
    marked_ready?: boolean;
    notes?: string;
    strategi_hook?: StrategiHook;
    strategi_cta?: StrategiCta;
    gaya_edit?: EditStylePreset;
    hook_text_override?: string | null;
  },
  wsRoot?: string | null,
  outputDir?: string | null
): VideoUnitSummary {
  const cDir = campaignDir(campaignId, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  if (!fs.existsSync(vDir)) throw new Error(`Video '${videoId}' tidak ditemukan.`);
  const meta = loadVideoMeta(vDir);
  if (patch.title !== undefined) meta.title = String(patch.title).trim() || meta.title;
  if (patch.order !== undefined && Number.isFinite(Number(patch.order))) {
    meta.order = Number(patch.order);
  }
  if (patch.marked_ready !== undefined) meta.marked_ready = Boolean(patch.marked_ready);
  if (patch.notes !== undefined) meta.notes = String(patch.notes);
  if (patch.strategi_hook !== undefined) {
    meta.strategi_hook = patch.strategi_hook;
  }
  if (patch.strategi_cta !== undefined) {
    meta.strategi_cta = patch.strategi_cta;
  }
  if (patch.gaya_edit !== undefined) {
    meta.gaya_edit = patch.gaya_edit;
  }
  if (patch.hook_text_override !== undefined) {
    const cleanH = patch.hook_text_override === null ? null : String(patch.hook_text_override).trim() || null;
    meta.hook_text_override = cleanH;
  }
  saveVideoMeta(vDir, meta);

  const shouldSyncConfig =
    patch.strategi_hook !== undefined ||
    patch.strategi_cta !== undefined ||
    patch.gaya_edit !== undefined ||
    patch.hook_text_override !== undefined;
  if (shouldSyncConfig) {
    const campCfg = loadCampaignConfig(campaignId, wsRoot);
    writeVideoProyekJson(vDir, campCfg, meta);
    const rencanaPath = path.join(vDir, "rencana.json");
    if (fs.existsSync(rencanaPath)) {
      try {
        const rencana = muatRencana(rencanaPath);
        perbaruiOverlayRencana(rencana, {
          ...(patch.strategi_hook ? { strategiHook: patch.strategi_hook } : {}),
          ...(patch.strategi_cta ? { strategiCta: patch.strategi_cta } : {}),
          ...(patch.gaya_edit ? { gayaEdit: patch.gaya_edit } : {}),
          ...(patch.hook_text_override !== undefined
            ? { hookText: patch.hook_text_override || campCfg.hook_text_default || "" }
            : {}),
        });
        simpanRencana(rencana, rencanaPath);
      } catch {
        // ignore invalid existing rencana
      }
    }
  }
  const ledger = loadLedger(campaignId, wsRoot);
  return summarizeVideoUnit(campaignId, videoId, ledger, wsRoot, outputDir);
}

export function createHookVariants(
  params: {
    campaignId: string;
    sourceVideoId: string;
    count?: number;
    variants?: Array<{
      title?: string;
      hook_text_override?: string | null;
      strategi_hook?: StrategiHook;
      gaya_edit?: EditStylePreset;
    }>;
  },
  wsRoot?: string | null,
  outputDir?: string | null
): VideoUnitSummary[] {
  const { campaignId, sourceVideoId } = params;
  const campCfg = loadCampaignConfig(campaignId, wsRoot);
  const cDir = campaignDir(campaignId, wsRoot);
  const srcDir = path.join(cDir, "videos", sourceVideoId);
  if (!fs.existsSync(srcDir)) {
    throw new Error(`Video sumber '${sourceVideoId}' tidak ditemukan.`);
  }
  const srcMeta = loadVideoMeta(srcDir);
  if (!srcMeta.vo_file || !fs.existsSync(path.join(srcDir, srcMeta.vo_file))) {
    throw new Error("Video sumber harus memiliki Suara Narasi (VO) terlebih dahulu.");
  }
  const hasFootage =
    srcMeta.detail_files.length + srcMeta.demo_files.length + srcMeta.umum_files.length > 0;
  if (!hasFootage) {
    throw new Error("Video sumber harus memiliki minimal 1 video bahan.");
  }

  const desiredCount = params.variants?.length
    ? Math.max(1, Math.min(3, params.variants.length))
    : Math.max(1, Math.min(3, Math.round(Number(params.count || 2))));

  const srcStrategy = srcMeta.strategi_hook || "auto";
  const candidateStrategies = STRATEGI_HOOK_ROTASI.filter((s) => s !== srcStrategy);
  const labels = ["B", "C", "D"];

  const existingVideos = listCampaignVideos(campaignId, wsRoot, outputDir);
  let nextOrder = existingVideos.reduce((m, x) => Math.max(m, x.order || 0), 0) + 1;
  const created: VideoUnitSummary[] = [];
  const ledger = loadLedger(campaignId, wsRoot);

  for (let idx = 0; idx < desiredCount; idx++) {
    const spec = params.variants?.[idx] || {};
    const strat =
      spec.strategi_hook ||
      candidateStrategies[idx % candidateStrategies.length] ||
      STRATEGI_HOOK_ROTASI[idx % STRATEGI_HOOK_ROTASI.length];
    const tag = labels[idx] || String(idx + 2);
    const title =
      String(spec.title || "").trim() || `${srcMeta.title} [Hook ${tag}]`;
    const newId = nextVideoId(campaignId, `${sourceVideoId}_hook_${tag}`, wsRoot);
    const vDir = path.join(cDir, "videos", newId);
    fs.mkdirSync(vDir, { recursive: true });

    // Share physical VO, script, and footage safely via hardlink/copy without touching source ledger ownership
    copyOrHardlinkSafely(path.join(srcDir, srcMeta.vo_file), path.join(vDir, srcMeta.vo_file));
    if (srcMeta.skrip_file && fs.existsSync(path.join(srcDir, srcMeta.skrip_file))) {
      copyOrHardlinkSafely(path.join(srcDir, srcMeta.skrip_file), path.join(vDir, srcMeta.skrip_file));
    }
    for (const f of [...srcMeta.detail_files, ...srcMeta.demo_files, ...srcMeta.umum_files]) {
      const fp = path.join(srcDir, f);
      if (fs.existsSync(fp)) {
        copyOrHardlinkSafely(fp, path.join(vDir, f));
      }
    }

    const tsNow = nowIso();
    const newMeta: VideoUnitMeta = {
      id: newId,
      title,
      order: nextOrder++,
      vo_file: srcMeta.vo_file,
      skrip_file: srcMeta.skrip_file,
      detail_files: [...srcMeta.detail_files],
      demo_files: [...srcMeta.demo_files],
      umum_files: [...srcMeta.umum_files],
      marked_ready: false,
      created_at: tsNow,
      updated_at: tsNow,
      rendered_at: null,
      output_file: null,
      notes: srcMeta.notes || "",
      strategi_hook: strat,
      ...(srcMeta.strategi_cta ? { strategi_cta: srcMeta.strategi_cta } : {}),
      ...(spec.gaya_edit
        ? { gaya_edit: spec.gaya_edit }
        : srcMeta.gaya_edit
          ? { gaya_edit: srcMeta.gaya_edit }
          : {}),
      is_variant: true,
      variant_of: sourceVideoId,
      ...(spec.hook_text_override !== undefined
        ? { hook_text_override: spec.hook_text_override ? String(spec.hook_text_override).trim() : null }
        : {}),
      anti_duplikat_seed: `${newId}_${strat}_${idx + 1}`,
    };

    saveVideoMeta(vDir, newMeta);
    writeVideoProyekJson(vDir, campCfg, newMeta);
    created.push(summarizeVideoUnit(campaignId, newId, ledger, wsRoot, outputDir));
  }

  return created;
}

export function reorderCampaignVideos(
  campaignId: string,
  orderedVideoIds: string[],
  wsRoot?: string | null,
  outputDir?: string | null
): VideoUnitSummary[] {
  const cDir = campaignDir(campaignId, wsRoot);
  orderedVideoIds.forEach((vid, idx) => {
    const vDir = path.join(cDir, "videos", vid);
    if (!fs.existsSync(vDir)) return;
    const meta = loadVideoMeta(vDir);
    meta.order = idx + 1;
    saveVideoMeta(vDir, meta);
  });
  return listCampaignVideos(campaignId, wsRoot, outputDir);
}

/**
 * Release an unconsumed video back to _bank_bahan/, OR delete video only if allowed.
 * Consumed assets are NEVER returned to _bank_bahan/ so zero-reuse holds strictly.
 */
export function releaseOrDeleteVideoUnit(
  campaignId: string,
  videoId: string,
  wsRoot?: string | null
): { released_to_bank: number; permanently_consumed: boolean } {
  const cDir = campaignDir(campaignId, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  if (!fs.existsSync(vDir)) throw new Error(`Video '${videoId}' tidak ditemukan.`);
  const meta = loadVideoMeta(vDir);

  if (meta.is_variant || meta.variant_of) {
    fs.rmSync(vDir, { recursive: true, force: true });
    return { released_to_bank: 0, permanently_consumed: false };
  }

  const ledger = loadLedger(campaignId, wsRoot);
  const assigned = ledger.entries.filter((e) => e.assigned_video_id === videoId);
  const hasConsumed = assigned.some((e) => e.status === "consumed");

  if (hasConsumed) {
    // Archive consumed files in _terpakai/<videoId>/ and keep ledger entries permanently consumed
    const terpakaiDir = path.join(cDir, "_terpakai", videoId);
    fs.mkdirSync(terpakaiDir, { recursive: true });
    for (const e of assigned) {
      const src = path.join(vDir, e.filename);
      if (fs.existsSync(src)) {
        copyOrHardlinkSafely(src, path.join(terpakaiDir, e.filename));
      }
      e.status = "consumed";
      e.consumed_at = e.consumed_at || nowIso();
    }
    saveLedger(ledger, wsRoot);
    fs.rmSync(vDir, { recursive: true, force: true });
    return { released_to_bank: 0, permanently_consumed: true };
  }

  // Unconsumed (reserved only): return physical files safely back to _bank_bahan/<bucket>/
  let released = 0;
  for (const e of assigned) {
    const src = path.join(vDir, e.filename);
    const bankDir = path.join(cDir, "_bank_bahan", e.bucket);
    if (fs.existsSync(src)) {
      const dest = uniqueDestPath(bankDir, e.filename);
      moveFileSafely(src, dest.path);
      e.filename = dest.filename;
    }
    e.status = "available";
    e.assigned_video_id = null;
    e.reserved_at = null;
    released++;
  }
  saveLedger(ledger, wsRoot);
  fs.rmSync(vDir, { recursive: true, force: true });
  return { released_to_bank: released, permanently_consumed: false };
}

/**
 * Permanently burn/consume all VO & footage assets used by a Video after final .mp4 export.
 */
export function markProyekKeyConsumed(
  proyekKey: string,
  outputPath?: string | null,
  wsRoot?: string | null
): { consumed_count: number } {
  const parsed = parseProyekKey(proyekKey);
  if (!parsed.isCampaign) return { consumed_count: 0 };

  const { campaignId, videoId } = parsed;
  const cDir = campaignDir(campaignId, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  if (!fs.existsSync(vDir)) return { consumed_count: 0 };

  const ledger = loadLedger(campaignId, wsRoot);
  const terpakaiDir = path.join(cDir, "_terpakai", videoId);
  fs.mkdirSync(terpakaiDir, { recursive: true });

  const tsNow = nowIso();
  let consumedCount = 0;
  for (const e of ledger.entries) {
    if (e.assigned_video_id === videoId) {
      e.status = "consumed";
      e.consumed_at = e.consumed_at || tsNow;
      const src = path.join(vDir, e.filename);
      if (fs.existsSync(src)) {
        copyOrHardlinkSafely(src, path.join(terpakaiDir, e.filename));
      }
      consumedCount++;
    }
  }

  // Also ensure any manually uploaded files inside vDir are hashed & locked in ledger
  const meta = loadVideoMeta(vDir);
  const allManualCandidates: Array<{ file: string; bucket: AssetBucket }> = [
    ...(meta.vo_file ? [{ file: meta.vo_file, bucket: "vo" as AssetBucket }] : []),
    ...meta.detail_files.map((file) => ({ file, bucket: "detail" as AssetBucket })),
    ...meta.demo_files.map((file) => ({ file, bucket: "demo" as AssetBucket })),
    ...meta.umum_files.map((file) => ({ file, bucket: "umum" as AssetBucket })),
  ];
  for (const cand of allManualCandidates) {
    const fp = path.join(vDir, cand.file);
    if (!fs.existsSync(fp)) continue;
    const h = sha256File(fp);
    const existing = ledger.entries.find((e) => e.sha256 === h);
    if (!existing) {
      ledger.entries.push({
        id: `${cand.bucket}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sha256: h,
        filename: cand.file,
        bucket: cand.bucket,
        status: "consumed",
        durasi: null,
        size_bytes: fs.statSync(fp).size,
        assigned_video_id: videoId,
        added_at: tsNow,
        reserved_at: tsNow,
        consumed_at: tsNow,
      });
      copyOrHardlinkSafely(fp, path.join(terpakaiDir, cand.file));
      consumedCount++;
    }
  }

  saveLedger(ledger, wsRoot);

  meta.rendered_at = tsNow;
  meta.marked_ready = true;
  if (outputPath) {
    meta.output_file = path.basename(outputPath);
    meta.output_path = path.resolve(outputPath);
  }
  saveVideoMeta(vDir, meta);

  return { consumed_count: consumedCount };
}

/**
 * Sync deletions or direct uploads performed inside Editor Studio when editing a Campaign Video.
 */
export async function syncEditorMediaToCampaignVideo(params: {
  proyekKey: string;
  action: "upload" | "delete";
  filename: string;
  bucketHint?: AssetBucket;
  buffer?: Buffer;
  hash?: string;
  sizeBytes?: number;
  wsRoot?: string | null;
}): Promise<void> {
  const parsed = parseProyekKey(params.proyekKey);
  if (!parsed.isCampaign) return;

  const { campaignId, videoId } = parsed;
  const campCfg = loadCampaignConfig(campaignId, params.wsRoot);
  const ledger = loadLedger(campaignId, params.wsRoot);
  const cDir = campaignDir(campaignId, params.wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  const meta = loadVideoMeta(vDir);

  if (params.action === "upload" && (params.buffer || params.hash)) {
    const ext = path.extname(params.filename.toLowerCase());
    if (EKSTENSI_SKRIP.has(ext)) {
      meta.skrip_file = "skrip.txt";
      saveVideoMeta(vDir, meta);
      return;
    }
    const bucket: AssetBucket = EKSTENSI_AUDIO.has(ext)
      ? "vo"
      : params.bucketHint === "detail" || params.bucketHint === "demo"
        ? params.bucketHint
        : "umum";
    const filePath = path.join(vDir, params.filename);
    const hash =
      params.hash ||
      (params.buffer ? sha256Buffer(params.buffer) : await hashFileStream(filePath));
    const sizeBytes =
      params.sizeBytes ?? (params.buffer ? params.buffer.length : fs.statSync(filePath).size);
    const dup = ledger.entries.find(
      (e) => e.sha256 === hash && e.assigned_video_id !== videoId
    );
    if (dup) {
      throw new Error(
        `Duplikasi ditolak: '${params.filename}' identik dengan '${dup.filename}' (${dup.status} pada ${dup.assigned_video_id || dup.bucket}) di Project ini.`
      );
    }
    const alreadySelf = ledger.entries.find(
      (e) => e.sha256 === hash && e.assigned_video_id === videoId
    );
    let finalSizeBytes = sizeBytes;
    if (
      !alreadySelf &&
      (bucket === "detail" || bucket === "demo" || bucket === "umum") &&
      campCfg.bisukan_audio_footage !== false
    ) {
      await stripAudioFromVideoLossless(filePath);
      try {
        finalSizeBytes = fs.statSync(filePath).size;
      } catch {
        // ignore stat error
      }
    }
    if (!alreadySelf) {
      let dur: number | null;
      try {
        dur = Number((await durasiFile(filePath)).toFixed(2));
      } catch {
        dur = null;
      }
      ledger.entries.push({
        id: `${bucket}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sha256: hash,
        filename: params.filename,
        bucket,
        status: "reserved",
        durasi: dur,
        size_bytes: finalSizeBytes,
        assigned_video_id: videoId,
        added_at: nowIso(),
        reserved_at: nowIso(),
        consumed_at: null,
      });
    }
    if (bucket === "vo") meta.vo_file = params.filename;
    else if (bucket === "detail" && !meta.detail_files.includes(params.filename)) {
      meta.detail_files.push(params.filename);
    } else if (bucket === "demo" && !meta.demo_files.includes(params.filename)) {
      meta.demo_files.push(params.filename);
    } else if (bucket === "umum" && !meta.umum_files.includes(params.filename)) {
      meta.umum_files.push(params.filename);
    }
    saveLedger(ledger, params.wsRoot);
    saveVideoMeta(vDir, meta);
    writeVideoProyekJson(vDir, campCfg, meta);
    return;
  }

  if (params.action === "delete") {
    const idx = ledger.entries.findIndex(
      (e) => e.assigned_video_id === videoId && e.filename === params.filename
    );
    if (idx !== -1) {
      if (ledger.entries[idx].status === "consumed") {
        // Consumed stays recorded in ledger forever so it cannot be reused
      } else {
        ledger.entries.splice(idx, 1);
      }
      saveLedger(ledger, params.wsRoot);
    }
    if (meta.vo_file === params.filename) meta.vo_file = null;
    meta.detail_files = meta.detail_files.filter((f) => f !== params.filename);
    meta.demo_files = meta.demo_files.filter((f) => f !== params.filename);
    meta.umum_files = meta.umum_files.filter((f) => f !== params.filename);
    saveVideoMeta(vDir, meta);
    writeVideoProyekJson(vDir, campCfg, meta);
  }
}

export function getVideoNeighbors(
  campaignId: string,
  videoId: string,
  wsRoot?: string | null,
  outputDir?: string | null
): {
  current: VideoUnitSummary;
  prev: VideoUnitSummary | null;
  next: VideoUnitSummary | null;
  next_unready: VideoUnitSummary | null;
  index: number;
  total: number;
} {
  const list = listCampaignVideos(campaignId, wsRoot, outputDir);
  const idx = list.findIndex((v) => v.id === videoId);
  if (idx === -1) throw new Error(`Video '${videoId}' tidak ditemukan.`);
  const prev = idx > 0 ? list[idx - 1] : null;
  const next = idx < list.length - 1 ? list[idx + 1] : null;
  const after = list.slice(idx + 1).find((v) => v.status !== "selesai");
  const wrap = list.slice(0, idx).find((v) => v.status !== "selesai");
  return {
    current: list[idx],
    prev,
    next,
    next_unready: after || wrap || next || null,
    index: idx,
    total: list.length,
  };
}

export interface CampaignOutputFileItem {
  video_id: string;
  title: string;
  order: number;
  archive_name: string;
  file_path: string;
  size_bytes: number;
  mtime: Date;
}

export function resolveCampaignVideoOutputs(
  campaignId: string,
  wsRoot?: string | null,
  outputDir?: string | null
): CampaignOutputFileItem[] {
  const videos = listCampaignVideos(campaignId, wsRoot, outputDir);
  const usedNames = new Set<string>();
  const items: CampaignOutputFileItem[] = [];

  for (const v of videos) {
    if (!v.has_output || !v.output_path) continue;
    if (!fs.existsSync(v.output_path)) continue;
    const st = fs.statSync(v.output_path);
    if (!st.isFile() || path.extname(v.output_path).toLowerCase() !== ".mp4") continue;

    const baseTitle = slugAman(v.title || v.id, v.id);
    const prefix = String(v.order || items.length + 1).padStart(2, "0");
    let candidate = `${prefix}_${baseTitle}.mp4`;
    let n = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${prefix}_${baseTitle}_${n}.mp4`;
      n++;
    }
    usedNames.add(candidate.toLowerCase());

    items.push({
      video_id: v.id,
      title: v.title || v.id,
      order: v.order,
      archive_name: candidate,
      file_path: v.output_path,
      size_bytes: st.size,
      mtime: st.mtime,
    });
  }

  return items;
}

/* ---------------- Project Templates (_templates.json) ---------------- */

function templatesFilePath(wsRoot?: string | null): string {
  const base = path.resolve(wsRoot || resolusiWorkspaceDefault());
  fs.mkdirSync(base, { recursive: true });
  return path.join(base, "_templates.json");
}

export function extractReusableTemplateSettings(cfg: Partial<CampaignConfig>): Partial<CampaignConfig> {
  return {
    preset: cfg.preset || "umum",
    platform_target: cfg.platform_target || "universal",
    mode_bingkai: cfg.mode_bingkai || "crop",
    hook_warna_tekanan: cfg.hook_warna_tekanan || "kuning",
    cta_text_default: cfg.cta_text_default || "Cek produknya di tautan sekarang!",
    cta_jenis: cfg.cta_jenis || "produk",
    cta_alasan_default: cfg.cta_alasan_default || "",
    variasi_strategi_cta: cfg.variasi_strategi_cta !== false,
    cta_gaya_visual: cfg.cta_gaya_visual || "floating_pill",
    cta_posisi: cfg.cta_posisi || "auto",
    cta_warna_tema: cfg.cta_warna_tema || "neutral_contrast",
    cta_ikon: cfg.cta_ikon || "auto",
    cta_animasi: cfg.cta_animasi || "shimmer_pop",
    cta_sfx_preset: cfg.cta_sfx_preset || "whoosh_click",
    subtitle_aktif: cfg.subtitle_aktif !== false,
    variasi_strategi_hook: cfg.variasi_strategi_hook !== false,
    hook_gaya_teks: cfg.hook_gaya_teks || "box_kontras",
    hook_animasi_mode: cfg.hook_animasi_mode || "instant_pop",
    progress_bar_aktif: cfg.progress_bar_aktif !== false,
    proof_callout_aktif: cfg.proof_callout_aktif !== false,
    ritme_editing: cfg.ritme_editing || "standar",
    pacing_speed_lift: Number(cfg.pacing_speed_lift ?? 1.05),
    bgm_aktif: cfg.bgm_aktif !== false,
    bgm_volume: Number(cfg.bgm_volume ?? 0.22),
    sfx_aktif: cfg.sfx_aktif !== false,
    trim_hening_vo: cfg.trim_hening_vo !== false,
    bisukan_audio_footage: cfg.bisukan_audio_footage !== false,
    subtitle_ukuran: cfg.subtitle_ukuran || "sedang",
    subtitle_posisi: cfg.subtitle_posisi || "standar",
    font_gaya: cfg.font_gaya || "tebal_modern",
    watermark_text: sanitizeWatermarkText(cfg.watermark_text || ""),
    watermark_posisi: cfg.watermark_posisi || "kanan_atas",
    autopair_wajib_detail_demo: Boolean(cfg.autopair_wajib_detail_demo),
    autopair_min_detail: Number(cfg.autopair_min_detail ?? 0),
    autopair_min_demo: Number(cfg.autopair_min_demo ?? 0),
    autopair_rasio_durasi: Number(cfg.autopair_rasio_durasi ?? 1.2),
    gaya_edit: cfg.gaya_edit || "custom",
    profil_warna: cfg.profil_warna || "natural_crisp",
    transisi_gaya: cfg.transisi_gaya || "none",
    efek_vignette: Boolean(cfg.efek_vignette),
    vo_mastering: cfg.vo_mastering !== false,
    promo_badge_text: String(cfg.promo_badge_text || "").trim(),
    variasi_anti_duplikat: Boolean(cfg.variasi_anti_duplikat),
    auto_trim_edge_blur: cfg.auto_trim_edge_blur !== false,
    subtitle_highlight_bukti: cfg.subtitle_highlight_bukti !== false,
    seamless_loop: Boolean(cfg.seamless_loop),
    efek_layout_bukti: cfg.efek_layout_bukti || "normal",
    efek_spotlight_bukti: Boolean(cfg.efek_spotlight_bukti),
    ...(cfg.custom_preset_id ? { custom_preset_id: cfg.custom_preset_id } : {}),
  };
}

export function listProjectTemplates(wsRoot?: string | null): ProjectTemplate[] {
  const fp = templatesFilePath(wsRoot);
  if (!fs.existsSync(fp)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(fp, "utf8"));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveProjectTemplate(
  params: { name: string; settings: Partial<CampaignConfig> },
  wsRoot?: string | null
): ProjectTemplate {
  const cleanName = String(params.name || "").trim().slice(0, 60);
  if (!cleanName) throw new Error("Nama template tidak boleh kosong.");
  const list = listProjectTemplates(wsRoot);
  const id = slugAman(cleanName, `tpl_${Date.now()}`);
  const now = nowIso();
  const existingIdx = list.findIndex((t) => t.id === id);
  const tpl: ProjectTemplate = {
    id,
    name: cleanName,
    created_at: existingIdx >= 0 ? list[existingIdx].created_at : now,
    updated_at: now,
    settings: extractReusableTemplateSettings(params.settings || {}),
  };
  if (existingIdx >= 0) {
    list[existingIdx] = tpl;
  } else {
    list.push(tpl);
  }
  atomicWriteJsonSync(templatesFilePath(wsRoot), list);
  return tpl;
}

export function deleteProjectTemplate(templateId: string, wsRoot?: string | null): void {
  const safeId = slugAman(templateId, "");
  if (!safeId) throw new Error("ID template tidak valid.");
  const list = listProjectTemplates(wsRoot);
  const next = list.filter((t) => t.id !== safeId);
  atomicWriteJsonSync(templatesFilePath(wsRoot), next);
}

/* ---------------- Custom User Edit Presets (_custom_presets.json) ---------------- */

function customPresetsFilePath(wsRoot?: string | null): string {
  const base = path.resolve(wsRoot || resolusiWorkspaceDefault());
  fs.mkdirSync(base, { recursive: true });
  return path.join(base, "_custom_presets.json");
}

export function listCustomEditPresets(wsRoot?: string | null): CustomEditPreset[] {
  const fp = customPresetsFilePath(wsRoot);
  if (!fs.existsSync(fp)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(fp, "utf8"));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveCustomEditPreset(
  params: {
    id?: string;
    name: string;
    deskripsi?: string;
    settings: CustomEditPreset["settings"];
  },
  wsRoot?: string | null
): CustomEditPreset {
  const cleanName = String(params.name || "").trim().slice(0, 48);
  if (!cleanName) throw new Error("Nama preset tidak boleh kosong.");
  const cleanDesc = String(params.deskripsi || "").trim().slice(0, 140);
  const list = listCustomEditPresets(wsRoot);
  const id = params.id ? slugAman(params.id, `preset_${Date.now()}`) : slugAman(cleanName, `preset_${Date.now()}`);
  const now = nowIso();
  const idx = list.findIndex((p) => p.id === id);

  const s = params.settings || {};
  const normalizedSettings: CustomEditPreset["settings"] = {
    ritme_editing: s.ritme_editing || "standar",
    profil_warna: s.profil_warna || "natural_crisp",
    transisi_gaya: s.transisi_gaya || "none",
    efek_vignette: Boolean(s.efek_vignette),
    efek_layout_bukti: s.efek_layout_bukti || "normal",
    efek_spotlight_bukti: Boolean(s.efek_spotlight_bukti),
    seamless_loop: Boolean(s.seamless_loop),
    auto_trim_edge_blur: s.auto_trim_edge_blur !== false,
    subtitle_highlight_bukti: s.subtitle_highlight_bukti !== false,
    hook_gaya_teks: s.hook_gaya_teks || "box_kontras",
    hook_animasi_mode: s.hook_animasi_mode || "instant_pop",
    hook_warna_tekanan: s.hook_warna_tekanan || "kuning",
    subtitle_ukuran: s.subtitle_ukuran || "sedang",
    subtitle_posisi: s.subtitle_posisi || "standar",
    font_gaya: s.font_gaya || "tebal_modern",
    cta_gaya_visual: s.cta_gaya_visual || "floating_pill",
    cta_warna_tema: s.cta_warna_tema || "neutral_contrast",
    cta_animasi: s.cta_animasi || "shimmer_pop",
    cta_sfx_preset: s.cta_sfx_preset || "whoosh_click",
    progress_bar_aktif: s.progress_bar_aktif !== false,
    proof_callout_aktif: s.proof_callout_aktif !== false,
    bgm_aktif: s.bgm_aktif !== false,
    bgm_volume: Number.isFinite(Number(s.bgm_volume)) ? Math.max(0.05, Math.min(0.6, Number(s.bgm_volume))) : 0.22,
    sfx_aktif: s.sfx_aktif !== false,
    vo_mastering: s.vo_mastering !== false,
    pacing_speed_lift: Number.isFinite(Number(s.pacing_speed_lift))
      ? Math.max(1.0, Math.min(1.25, Number(s.pacing_speed_lift)))
      : 1.05,
  };

  const preset: CustomEditPreset = {
    id,
    name: cleanName,
    ...(cleanDesc ? { deskripsi: cleanDesc } : {}),
    created_at: idx >= 0 ? list[idx].created_at : now,
    updated_at: now,
    settings: normalizedSettings,
  };
  if (idx >= 0) {
    list[idx] = preset;
  } else {
    list.push(preset);
  }
  atomicWriteJsonSync(customPresetsFilePath(wsRoot), list);
  return preset;
}

export function deleteCustomEditPreset(presetId: string, wsRoot?: string | null): void {
  const safeId = slugAman(presetId, "");
  if (!safeId) throw new Error("ID preset tidak valid.");
  const list = listCustomEditPresets(wsRoot);
  const next = list.filter((p) => p.id !== safeId);
  atomicWriteJsonSync(customPresetsFilePath(wsRoot), next);
}

/* ---------------- Paket Siap Upload & Ekspor Multi-Platform ---------------- */

export async function exportVideoPaketSiapUpload(params: {
  campaignId: string;
  videoId: string;
  platformOverride?: PlatformTarget | null;
  wsRoot?: string | null;
  outputDir?: string | null;
}): Promise<ExportPackageMetadata> {
  const { campaignId, videoId, platformOverride, wsRoot, outputDir } = params;
  const cDir = campaignDir(campaignId, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  const rencanaPath = path.join(vDir, "rencana.json");
  if (!fs.existsSync(rencanaPath)) {
    throw new Error("Video belum memiliki timeline (rencana.json). Proses video terlebih dahulu.");
  }
  const rencana = muatRencana(rencanaPath);
  const ledger = loadLedger(campaignId, wsRoot);
  const summary = summarizeVideoUnit(campaignId, videoId, ledger, wsRoot, outputDir);
  const videoPath = summary.has_output && summary.output_path ? summary.output_path : null;

  const pkg = await buatDanSimpanPaketUpload({
    rencana,
    videoPath,
    folderProyek: vDir,
    platformOverride,
  });

  const paketMeta: ExportPackageMetadata = {
    campaign_id: campaignId,
    video_id: videoId,
    video_title: summary.title || videoId,
    platform_target: pkg.platform_target,
    title_hook: pkg.title_hook,
    caption: pkg.caption,
    hashtags: pkg.hashtags,
    caption_txt: pkg.caption_txt,
    cta_text: pkg.cta_text,
    cover_file: pkg.cover_path ? path.basename(pkg.cover_path) : null,
    cover_url: pkg.cover_path
      ? `/api/campaigns/${encodeURIComponent(campaignId)}/videos/${encodeURIComponent(videoId)}/export-package/cover?platform=${encodeURIComponent(pkg.platform_target)}`
      : null,
    video_file: videoPath ? path.basename(videoPath) : null,
    generated_at: nowIso(),
  };

  atomicWriteJsonSync(
    path.join(vDir, "_exports_paket", pkg.platform_target, "paket.json"),
    paketMeta
  );
  return paketMeta;
}

export function getVideoPaketCoverPath(
  campaignId: string,
  videoId: string,
  platform: PlatformTarget | string,
  wsRoot?: string | null
): string | null {
  const cDir = campaignDir(campaignId, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  const safePlat = slugAman(String(platform || "universal"), "universal");
  const coverPath = path.join(vDir, "_exports_paket", safePlat, "cover.jpg");
  return fs.existsSync(coverPath) ? coverPath : null;
}

export function resolveVideoPaketZipEntries(
  campaignId: string,
  videoId: string,
  platform: PlatformTarget | string,
  wsRoot?: string | null,
  outputDir?: string | null
): ZipEntryInput[] {
  const cDir = campaignDir(campaignId, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  const safePlat = slugAman(String(platform || "universal"), "universal");
  const pkgDir = path.join(vDir, "_exports_paket", safePlat);
  const ledger = loadLedger(campaignId, wsRoot);
  const summary = summarizeVideoUnit(campaignId, videoId, ledger, wsRoot, outputDir);
  const stem = slugAman(summary.title || videoId, videoId);

  const entries: ZipEntryInput[] = [];
  if (summary.has_output && summary.output_path && fs.existsSync(summary.output_path)) {
    entries.push({
      archiveName: `${stem}_${safePlat}.mp4`,
      filePath: summary.output_path,
    });
  }
  const coverPath = path.join(pkgDir, "cover.jpg");
  if (fs.existsSync(coverPath)) {
    entries.push({ archiveName: "cover.jpg", filePath: coverPath });
  }
  const captionPath = path.join(pkgDir, "caption.txt");
  if (fs.existsSync(captionPath)) {
    entries.push({ archiveName: "caption.txt", filePath: captionPath });
  }
  return entries;
}

export async function exportVideoMultiPlatform(params: {
  campaignId: string;
  videoId: string;
  platforms: Array<Exclude<PlatformTarget, "universal">>;
  wsRoot?: string | null;
  outputDir?: string | null;
}): Promise<MultiPlatformExportResult> {
  const { campaignId, videoId, platforms, wsRoot, outputDir } = params;
  const uniquePlatforms = Array.from(
    new Set(
      platforms.filter(
        (p): p is Exclude<PlatformTarget, "universal"> =>
          p === "tiktok" || p === "shopee" || p === "reels" || p === "shorts"
      )
    )
  );
  if (!uniquePlatforms.length) {
    throw new Error("Pilih minimal 1 platform target (TikTok, Shopee, Reels, atau Shorts).");
  }

  const cDir = campaignDir(campaignId, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  const rencanaPath = path.join(vDir, "rencana.json");
  if (!fs.existsSync(rencanaPath)) {
    throw new Error("Video belum memiliki timeline (rencana.json). Proses video terlebih dahulu.");
  }

  const baseRencana = muatRencana(rencanaPath);
  const ledger = loadLedger(campaignId, wsRoot);
  const summary = summarizeVideoUnit(campaignId, videoId, ledger, wsRoot, outputDir);
  const stem = slugAman(summary.title || videoId, videoId);

  const items: MultiPlatformExportItem[] = [];
  for (const plat of uniquePlatforms) {
    const clone: Rencana = JSON.parse(JSON.stringify(baseRencana));
    const currentCta = String(clone.overlay?.cta_text || clone.produk?.cta_text || "").trim();
    const adapted = adaptCtaForPlatform({
      ctaText: currentCta,
      ctaJenis: clone.overlay?.cta_jenis,
      platform: plat,
    });

    perbaruiOverlayRencana(clone, {
      platformTarget: plat,
      ctaText: adapted.ctaText,
      ctaJenis: adapted.ctaJenis,
    });

    const platDir = path.join(vDir, "_exports_paket", plat);
    fs.mkdirSync(platDir, { recursive: true });
    const outMp4 = path.join(platDir, `${stem}_${plat}.mp4`);

    await eksporFinal(clone, vDir, null, outMp4);

    const pkg = await buatDanSimpanPaketUpload({
      rencana: clone,
      videoPath: outMp4,
      folderProyek: vDir,
      platformOverride: plat,
    });

    items.push({
      platform: plat,
      platform_label: labelPlatform(plat),
      video_file: path.basename(outMp4),
      cover_file: pkg.cover_path ? path.basename(pkg.cover_path) : null,
      caption_file: path.basename(pkg.caption_path),
      cta_text: pkg.cta_text,
      title_hook: pkg.title_hook,
      caption: pkg.caption,
      hashtags: pkg.hashtags,
      durasi_total: Number(clone.overlay?.durasi_video_total || clone.durasi_audio || 0),
    });
  }

  const result: MultiPlatformExportResult = {
    campaign_id: campaignId,
    video_id: videoId,
    video_title: summary.title || videoId,
    exported_at: nowIso(),
    items,
    zip_download_url: `/api/campaigns/${encodeURIComponent(campaignId)}/videos/${encodeURIComponent(videoId)}/export-multi-platform/download`,
  };
  atomicWriteJsonSync(path.join(vDir, "_exports_paket", "multi_platform_manifest.json"), result);
  return result;
}

export function resolveMultiPlatformZipEntries(
  campaignId: string,
  videoId: string,
  wsRoot?: string | null
): ZipEntryInput[] {
  const cDir = campaignDir(campaignId, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  const manifestPath = path.join(vDir, "_exports_paket", "multi_platform_manifest.json");
  if (!fs.existsSync(manifestPath)) return [];

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as MultiPlatformExportResult;
  const entries: ZipEntryInput[] = [];
  for (const item of manifest.items || []) {
    const platDir = path.join(vDir, "_exports_paket", item.platform);
    const mp4 = path.join(platDir, item.video_file);
    if (fs.existsSync(mp4)) {
      entries.push({ archiveName: `${item.platform}/${item.video_file}`, filePath: mp4 });
    }
    if (item.cover_file) {
      const cov = path.join(platDir, item.cover_file);
      if (fs.existsSync(cov)) {
        entries.push({ archiveName: `${item.platform}/${item.cover_file}`, filePath: cov });
      }
    }
    const cap = path.join(platDir, item.caption_file);
    if (fs.existsSync(cap)) {
      entries.push({ archiveName: `${item.platform}/${item.caption_file}`, filePath: cap });
    }
  }
  return entries;
}


