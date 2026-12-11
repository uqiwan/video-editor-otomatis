import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  EKSTENSI_AUDIO,
  EKSTENSI_SKRIP,
  EKSTENSI_VIDEO,
  PRESET_KATEGORI_PRODUK,
  resolusiOutputDefault,
  resolusiWorkspaceDefault,
} from "./config.js";
import { validasiSinkronDanAlur } from "./edl.js";
import { durasiFile } from "./ffmpeg.js";
import {
  bersihkanNamaFile,
  pathOutputProyek,
} from "./project.js";
import type {
  AssetBucket,
  CampaignConfig,
  CampaignSummary,
  LedgerEntry,
  MediaRole,
  ProjectLedger,
  Rencana,
  VideoUnitMeta,
  VideoUnitStatus,
  VideoUnitSummary,
} from "./types.js";

const CAMPAIGNS_DIR = "_campaigns";
const ARCHIVE_DIR = "_arsip";

export interface SessionState {
  last_campaign_id: string | null;
  last_video_id: string | null;
  last_proyek_key: string | null;
  updated_at: string;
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

function nowIso(): string {
  return new Date().toISOString();
}

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function sha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return sha256Buffer(buf);
}

function moveFileSafely(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
    fs.unlinkSync(src);
  }
}

function copyOrHardlinkSafely(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest)) return;
  try {
    fs.linkSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
  }
}

function uniqueDestPath(dir: string, filename: string): { path: string; filename: string } {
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
  return pathOutputProyek(
    info.nama,
    info.folder,
    outputDir !== undefined ? outputDir : resolusiOutputDefault(),
    null,
    info.campaignSubdir
  );
}

/* ---------------- Session Persistence ---------------- */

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
    updated_at: nowIso(),
  };
  fs.writeFileSync(path.join(base, "_session.json"), JSON.stringify(next, null, 2), "utf8");
  return next;
}

/* ---------------- Campaign Structure & Ledger Helpers ---------------- */

function ensureCampaignDirs(cDir: string): void {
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
  fs.writeFileSync(path.join(cDir, "_project.json"), JSON.stringify(cfg, null, 2), "utf8");
  return cfg;
}

export function loadLedger(campaignId: string, wsRoot?: string | null): ProjectLedger {
  const cDir = campaignDir(campaignId, wsRoot);
  const lp = path.join(cDir, "_ledger.json");
  if (!fs.existsSync(lp)) {
    const empty: ProjectLedger = { campaign_id: campaignId, entries: [] };
    fs.writeFileSync(lp, JSON.stringify(empty, null, 2), "utf8");
    return empty;
  }
  const raw = JSON.parse(fs.readFileSync(lp, "utf8")) as ProjectLedger;
  if (!Array.isArray(raw.entries)) raw.entries = [];
  return raw;
}

export function saveLedger(ledger: ProjectLedger, wsRoot?: string | null): void {
  const cDir = campaignDir(ledger.campaign_id, wsRoot);
  fs.writeFileSync(path.join(cDir, "_ledger.json"), JSON.stringify(ledger, null, 2), "utf8");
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
        notes: m.notes || "",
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
  fs.writeFileSync(path.join(vDir, "_video_meta.json"), JSON.stringify(meta, null, 2), "utf8");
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

  const proyekJson = {
    nama_produk: campCfg.nama_produk || campCfg.title,
    kategori_produk: presetDef.kategori_produk,
    preset: campCfg.preset || "umum",
    daftar_bukti: presetDef.daftar_bukti,
    hook_text: campCfg.hook_text_default || null,
    cta_text: campCfg.cta_text_default || null,
    bahasa: "id",
    larang_pakai_ulang_ketat: campCfg.larang_pakai_ulang_ketat !== false,
    media_roles: mediaRoles,
    pengaturan: {
      platform_target: campCfg.platform_target || "tiktok",
      mode_bingkai: campCfg.mode_bingkai || "crop",
      hook_warna_tekanan: campCfg.hook_warna_tekanan || "kuning",
      cta_jenis: campCfg.cta_jenis || "keranjang",
      subtitle_aktif: Boolean(campCfg.subtitle_aktif),
      ...(hasCampaignBgm ? { bgm_folder: bgmPoolDir } : {}),
    },
  };
  fs.writeFileSync(path.join(vDir, "proyek.json"), JSON.stringify(proyekJson, null, 2), "utf8");
}

/* ---------------- Campaign CRUD ---------------- */

export function createCampaign(
  params: {
    title: string;
    nama_produk?: string;
    preset?: string;
    platform_target?: "tiktok" | "shopee" | "reels" | "shorts";
    mode_bingkai?: "crop" | "blur";
    hook_text_default?: string;
    hook_warna_tekanan?: "kuning" | "merah";
    cta_text_default?: string;
    cta_jenis?: "keranjang" | "follow";
    subtitle_aktif?: boolean;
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

  const cfg: CampaignConfig = {
    id,
    title,
    nama_produk: String(params.nama_produk || title).trim(),
    preset: String(params.preset || "umum").toLowerCase(),
    platform_target: params.platform_target || "tiktok",
    mode_bingkai: params.mode_bingkai || "crop",
    hook_text_default: String(params.hook_text_default || "").trim(),
    hook_warna_tekanan: params.hook_warna_tekanan || "kuning",
    cta_text_default: String(params.cta_text_default || "Cek keranjang kiri bawah sekarang!").trim(),
    cta_jenis: params.cta_jenis || "keranjang",
    subtitle_aktif: Boolean(params.subtitle_aktif),
    larang_pakai_ulang_ketat: true,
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
  const updated: CampaignConfig = {
    ...cfg,
    ...patch,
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
  const entries = ledger.entries.filter((e) => e.assigned_video_id === videoId);
  const isConsumed = entries.some((e) => e.status === "consumed");

  const voEntry = entries.find((e) => e.bucket === "vo");
  const detailEntries = entries.filter((e) => e.bucket === "detail");
  const demoEntries = entries.filter((e) => e.bucket === "demo");
  const umumEntries = entries.filter((e) => e.bucket === "umum");

  const hasVo = Boolean(meta.vo_file && fs.existsSync(path.join(vDir, meta.vo_file)));
  const hasDetail = meta.detail_files.some((f) => fs.existsSync(path.join(vDir, f)));
  const hasDemo = meta.demo_files.some((f) => fs.existsSync(path.join(vDir, f)));
  const hasUmum = meta.umum_files.some((f) => fs.existsSync(path.join(vDir, f)));

  const rencanaPath = path.join(vDir, "rencana.json");
  const hasRencana = fs.existsSync(rencanaPath);

  const outPath = pathOutputProyek(
    videoId,
    vDir,
    outputDir !== undefined ? outputDir : resolusiOutputDefault(),
    null,
    campaignId
  );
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

export async function prepareUploadToBankBahan(params: {
  campaignId: string;
  bucket: AssetBucket;
  originalName: string;
  buffer: Buffer;
  wsRoot?: string | null;
}): Promise<PreparedBankUpload> {
  const { campaignId, bucket, originalName, buffer, wsRoot } = params;
  if (!buffer.length) throw new Error("Berkas unggahan kosong.");

  const baseRaw = path.basename(String(originalName || "").trim());
  if (baseRaw.startsWith(".") || baseRaw.startsWith("._")) {
    throw new Error(`Berkas sistem '${baseRaw}' dilewati.`);
  }

  const cDir = campaignDir(campaignId, wsRoot);
  ensureCampaignDirs(cDir);

  const namaAman = bersihkanNamaFile(originalName, "media.bin");
  const ext = path.extname(namaAman.toLowerCase());

  if (bucket === "vo" && EKSTENSI_SKRIP.has(ext)) {
    return {
      campaignId,
      bucket,
      namaAman,
      ext,
      isScript: true,
      isBgm: false,
      hash: "",
      durasi: null,
      sizeBytes: buffer.length,
      tempPath: "",
      buffer,
    };
  }

  if (bucket === "vo" || bucket === "bgm") {
    if (!EKSTENSI_AUDIO.has(ext)) {
      throw new Error(`Format suara tidak didukung: ${ext}`);
    }
  } else {
    if (!EKSTENSI_VIDEO.has(ext)) {
      throw new Error(`Format video tidak didukung: ${ext}`);
    }
  }

  if (bucket === "bgm") {
    return {
      campaignId,
      bucket,
      namaAman,
      ext,
      isScript: false,
      isBgm: true,
      hash: "",
      durasi: null,
      sizeBytes: buffer.length,
      tempPath: "",
      buffer,
    };
  }

  // Probe duration & compute hash outside the ledger lock for fast concurrent uploads
  const hash = sha256Buffer(buffer);
  const tmpDir = path.join(cDir, "_bank_bahan", "_tmp");
  fs.mkdirSync(tmpDir, { recursive: true });
  const tmpName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${namaAman}`;
  const tempPath = path.resolve(tmpDir, tmpName);
  if (!tempPath.startsWith(path.resolve(tmpDir) + path.sep)) {
    throw new Error("Nama berkas tidak valid.");
  }
  fs.writeFileSync(tempPath, buffer);

  let dur: number | null;
  try {
    dur = Number((await durasiFile(tempPath)).toFixed(2));
  } catch {
    dur = null;
  }

  return {
    campaignId,
    bucket,
    namaAman,
    ext,
    isScript: false,
    isBgm: false,
    hash,
    durasi: dur,
    sizeBytes: buffer.length,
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
    if (prep.isScript && prep.buffer) {
      const voDir = path.join(cDir, "_bank_bahan", "vo");
      fs.writeFileSync(path.join(voDir, prep.namaAman), prep.buffer);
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

    if (prep.isBgm && prep.buffer) {
      const bgmDir = path.join(cDir, "_bank_bahan", "bgm");
      const dest = uniqueDestPath(bgmDir, prep.namaAman);
      fs.writeFileSync(dest.path, prep.buffer);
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
  if (idx === -1) throw new Error("Aset tidak ditemukan di Bank Bahan.");
  const entry = ledger.entries[idx];
  if (entry.status !== "available") {
    throw new Error(
      `Aset '${entry.filename}' berstatus '${entry.status}' dan tidak dapat dihapus dari Bank Bahan.`
    );
  }
  const p = path.join(cDir, "_bank_bahan", entry.bucket, entry.filename);
  if (fs.existsSync(p)) fs.unlinkSync(p);
  ledger.entries.splice(idx, 1);
  saveLedger(ledger, wsRoot);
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

  const voEntry = entriesToReserve.find((e) => e.bucket === "vo") || null;
  const videoId = nextVideoId(campaignId, params.title || voEntry?.filename, wsRoot);
  const vDir = path.join(cDir, "videos", videoId);
  fs.mkdirSync(vDir, { recursive: true });

  const existingVideos = listCampaignVideos(campaignId, wsRoot, outputDir);
  const maxOrder = existingVideos.reduce((m, x) => Math.max(m, x.order || 0), 0);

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

  const meta: VideoUnitMeta = {
    id: videoId,
    title: cleanTitle,
    order: maxOrder + 1,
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
  const wajibKeduanya = Boolean(params.wajibDetailDanDemo === true);
  const minDetail = Math.max(0, Number(params.minDetail ?? (wajibKeduanya ? 1 : 0)));
  const minDemo = Math.max(0, Number(params.minDemo ?? (wajibKeduanya ? 1 : 0)));
  const rasio = Math.max(0.8, Number(params.rasioDurasiMin ?? 1.2));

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
        if (kDet > 0) alasanParts.push(`kurang ${kDet} video Detail Produk`);
        if (kDem > 0) alasanParts.push(`kurang ${kDem} video Demo Pemakaian`);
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
  patch: { title?: string; order?: number; marked_ready?: boolean; notes?: string },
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
  saveVideoMeta(vDir, meta);
  const ledger = loadLedger(campaignId, wsRoot);
  return summarizeVideoUnit(campaignId, videoId, ledger, wsRoot, outputDir);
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
  if (outputPath) meta.output_file = path.basename(outputPath);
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

  if (params.action === "upload" && params.buffer) {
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
    const hash = sha256Buffer(params.buffer);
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
    if (!alreadySelf) {
      let dur: number | null;
      try {
        dur = Number((await durasiFile(path.join(vDir, params.filename))).toFixed(2));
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
        size_bytes: params.buffer.length,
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
