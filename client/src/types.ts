export type AssetBucket = "vo" | "detail" | "demo" | "umum" | "bgm";
export type MediaRole = "detail" | "demo" | "umum";
export type AssetStatus = "available" | "reserved" | "consumed";
export type PlatformTarget = "universal" | "tiktok" | "shopee" | "reels" | "shorts";
export type ModeBingkai = "crop" | "blur";
export type HookWarna = "kuning" | "merah";
export type HookGaya = "box_kontras" | "outline";
export type HookAnimasi = "instant_pop" | "ketik_cepat" | "statis";
export type CtaJenis = "produk" | "promo" | "follow" | "komentar" | "keranjang";
export type CtaGaya =
  | "floating_pill"
  | "dual_card"
  | "center_spotlight"
  | "glass_banner"
  | "promo_ribbon"
  | "cursor_tap"
  | "pill_minimal";
export type CtaPosisi = "auto" | "atas" | "tengah" | "bawah";
export type CtaWarnaTema =
  | "neutral_contrast"
  | "dark_glass"
  | "emerald_trust"
  | "coral_amber"
  | "gold_accent";
export type CtaIkon = "auto" | "bag" | "link" | "tag" | "tap" | "follow" | "comment" | "cart" | "none";
export type CtaAnimasi = "shimmer_pop" | "tap_pulse" | "slide_arrow" | "halo_pulse" | "statis";
export type CtaSfxPreset = "whoosh_click" | "ting_pop" | "promo_sparkle" | "silent";
export type RitmeEditing = "santai" | "standar" | "cepat";
export type EditStylePreset =
  | "custom"
  | "flash_promo"
  | "review_jujur"
  | "problem_solusi"
  | "ugc_natural"
  | "estetik_premium";
export type ColorLookPreset = "natural_crisp" | "clean_bright" | "warm_cozy" | "vivid_promo";
export type TransisiGaya = "none" | "key_flash" | "soft_dissolve";
export type SubtitleUkuranPreset = "kecil" | "sedang" | "besar";
export type SubtitlePosisi = "bawah" | "standar" | "agak_atas";
export type FontGaya = "tebal_modern" | "rounded" | "minimalis";
export type WatermarkPosisi = "kiri_atas" | "kanan_atas" | "bawah_kanan";
export type OutputNamingFormat = "id" | "order_title" | "product_title" | "date_product";
export type RenderQualityPreset = "cepat_720p" | "standar_1080p" | "tinggi_1080p";
export type BgmMood = "enerjik" | "santai" | "estetik";
export type EfekLayoutBukti = "normal" | "pip_bukti" | "split_before_after";
export type QueueMode = "full_auto" | "auto_draft" | "render_only";
export type QueueJobStatus = "queued" | "running" | "completed" | "failed" | "skipped";
export type ThemeMode = "dark" | "light";

export type VideoUnitStatus =
  | "menunggu_bahan"
  | "siap_proses"
  | "draft_timeline"
  | "perlu_perhatian"
  | "siap_ekspor"
  | "selesai"
  | "perlu_ekspor_ulang";

export interface LedgerEntry {
  id: string;
  sha256: string;
  filename: string;
  bucket: AssetBucket;
  status: AssetStatus;
  durasi: number | null;
  size_bytes: number;
  script_file?: string | null;
  assigned_video_id?: string | null;
  added_at: string;
  reserved_at?: string | null;
  consumed_at?: string | null;
}

export interface VideoUnitSummary {
  id: string;
  title: string;
  order: number;
  vo_file: string | null;
  skrip_file: string | null;
  detail_files: string[];
  demo_files: string[];
  umum_files: string[];
  marked_ready?: boolean;
  created_at: string;
  updated_at: string;
  rendered_at?: string | null;
  output_file?: string | null;
  output_path?: string | null;
  notes?: string;
  strategi_hook?: string;
  strategi_cta?: string;
  gaya_edit?: EditStylePreset;
  variant_of?: string | null;
  is_variant?: boolean;
  hook_text_override?: string | null;
  campaign_id: string;
  proyek_key: string;
  status: VideoUnitStatus;
  has_vo: boolean;
  has_detail: boolean;
  has_demo: boolean;
  has_rencana: boolean;
  has_output: boolean;
  is_consumed: boolean;
  vo_durasi: number | null;
  footage_durasi_total: number;
  peringatan: string[];
  slot_count: number;
}

export interface CampaignConfig {
  id: string;
  title: string;
  nama_produk: string;
  preset: string;
  platform_target: PlatformTarget;
  mode_bingkai: ModeBingkai;
  hook_text_default: string;
  hook_warna_tekanan: HookWarna;
  cta_text_default: string;
  cta_jenis: CtaJenis;
  cta_alasan_default?: string;
  variasi_strategi_cta?: boolean;
  cta_gaya_visual?: CtaGaya;
  cta_posisi?: CtaPosisi;
  cta_warna_tema?: CtaWarnaTema;
  cta_ikon?: CtaIkon;
  cta_animasi?: CtaAnimasi;
  cta_sfx_preset?: CtaSfxPreset;
  subtitle_aktif: boolean;
  larang_pakai_ulang_ketat: boolean;
  variasi_strategi_hook?: boolean;
  hook_gaya_teks?: HookGaya;
  hook_animasi_mode?: HookAnimasi;
  progress_bar_aktif?: boolean;
  proof_callout_aktif?: boolean;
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
  bgm_moods?: Record<string, BgmMood>;
  order: number;
  archived?: boolean;
  created_at: string;
  updated_at: string;
}

export interface CampaignSummary extends CampaignConfig {
  stok: {
    vo_tersedia: number;
    detail_tersedia: number;
    demo_tersedia: number;
    umum_tersedia: number;
    bgm_tersedia: number;
    total_terpakai: number;
    durasi_detail_tersedia: number;
    durasi_demo_tersedia: number;
  };
  progres: {
    total_video: number;
    selesai: number;
    siap_ekspor: number;
    draft: number;
    siap_proses: number;
    menunggu_bahan: number;
    perlu_perhatian: number;
  };
}

export interface StudioSettings {
  output_naming_format: OutputNamingFormat;
  render_quality_preset: RenderQualityPreset;
  jumlah_worker_render: number;
}

export interface StudioSettingsInfo {
  output_dir: string;
  default_output_dir: string;
  workspace_dir: string;
  is_custom: boolean;
  is_macos: boolean;
  home_dir: string;
  studio_settings: StudioSettings;
  presets: Array<{ label: string; path: string }>;
}

export interface DirectoryListResponse {
  current_path: string;
  parent_path: string | null;
  can_go_up: boolean;
  directories: Array<{ name: string; path: string }>;
  shortcuts: Array<{ label: string; path: string }>;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  settings: Partial<CampaignConfig>;
}

export interface SessionState {
  last_campaign_id: string | null;
  last_video_id: string | null;
  last_proyek_key: string | null;
  output_dir?: string | null;
  studio_settings?: StudioSettings;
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

export interface CampaignDetailResponse {
  campaign: CampaignSummary;
  ledger: LedgerEntry[];
  videos: VideoUnitSummary[];
  bgm_files: string[];
  bgm_items?: Array<{ filename: string; mood: BgmMood; manual: boolean }>;
  auto_pair_preview: AutoPairPreview;
}

export interface QueueJob {
  id: string;
  campaign_id: string;
  campaign_title: string;
  video_id: string;
  video_title: string;
  proyek_key: string;
  mode: QueueMode;
  status: QueueJobStatus;
  step: string;
  progress_pct: number;
  order: number;
  output_file: string | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  duration_sec: number | null;
}

export interface QueueState {
  status: "idle" | "running" | "paused";
  pause_after_current: boolean;
  anti_sleep: boolean;
  active_job_id: string | null;
  jobs: QueueJob[];
  updated_at: string;
}

export interface SlotRencana {
  indeks: number;
  mulai: number;
  akhir: number;
  durasi: number;
  teks_asli: string | null;
  teks_terjemahan: string;
  padat: boolean;
  video_id: number;
  video_file: string;
  video_path: string;
  sumber_mulai: number;
  sumber_durasi: number;
  faktor_slowmo: number;
  arah_zoom: "in" | "out";
  kekuatan_zoom: number;
  jenis_bidikan: string | null;
  isi_utama: string | null;
  peran_alur: string | null;
  alasan: string;
  label_bukti: string[];
  terkunci: boolean;
  kategori_media?: string;
}

export interface OverlayInfo {
  hook_aktif: boolean;
  hook_text: string;
  hook_warna_tekanan: HookWarna;
  hook_mulai: number;
  hook_akhir: number;
  hook_animasi_mode?: HookAnimasi;
  hook_gaya_teks?: HookGaya;
  strategi_hook?: string;
  cta_aktif: boolean;
  cta_text: string;
  cta_jenis: CtaJenis;
  cta_posisi?: CtaPosisi;
  cta_mulai: number;
  cta_akhir: number;
  cta_alasan_aktif?: boolean;
  cta_alasan_text?: string;
  cta_instruksi_text?: string;
  strategi_cta?: string;
  cta_gaya_visual?: CtaGaya;
  cta_warna_tema?: CtaWarnaTema;
  cta_ikon?: CtaIkon;
  cta_animasi?: CtaAnimasi;
  cta_sfx_preset?: CtaSfxPreset;
  cta_tap_timing?: number;
  outro_detik: number;
  durasi_video_total: number;
  subtitle_aktif: boolean;
  bgm_file?: string | null;
  progress_bar_aktif?: boolean;
  proof_callout_aktif?: boolean;
  proof_callouts?: Array<{ mulai: number; akhir: number; teks: string; peran: string }>;
  subtitle_ukuran_font?: number;
  subtitle_posisi?: SubtitlePosisi;
  font_gaya?: FontGaya;
  watermark_text?: string;
  watermark_posisi?: WatermarkPosisi;
  watermark_opasitas?: number;
  gaya_edit?: EditStylePreset;
  profil_warna?: ColorLookPreset;
  transisi_gaya?: TransisiGaya;
  efek_vignette?: boolean;
  vo_mastering?: boolean;
  promo_badge_text?: string;
  variasi_anti_duplikat?: boolean;
  seamless_loop?: boolean;
  subtitle_highlight_bukti?: boolean;
  efek_layout_bukti?: EfekLayoutBukti;
  efek_spotlight_bukti?: boolean;
  auto_trim_edge_blur?: boolean;
}

export interface Rencana {
  proyek: string;
  audio: string;
  durasi_audio: number;
  produk: {
    nama_produk: string | null;
    kategori_produk: string | null;
    daftar_bukti: string[];
    hook_text: string | null;
    cta_text: string | null;
    cta_alasan?: string | null;
    preset: string | null;
    strategi_hook?: string | null;
    strategi_cta?: string | null;
  };
  pengaturan: Record<string, any>;
  video_sumber: Array<{ id: number; file: string; path: string; durasi: number; role?: string }>;
  slot: SlotRencana[];
  overlay?: OverlayInfo;
  ringkasan?: Record<string, any>;
}

export interface ValidasiResult {
  sinkron: boolean;
  selisih_detik: number;
  durasi_slot_total: number;
  durasi_audio: number;
  outro_detik: number;
  durasi_video_total: number;
  peringatan_alur: string[];
  hook_audit?: { skor: number; status: string; catatan: string[]; strategi: string };
  retensi_audit?: {
    skor: number;
    status: string;
    rata_durasi_cut: number;
    maks_durasi_cut: number;
    catatan: string[];
  };
  cta_audit?: { skor: number; status: string; catatan: string[] };
  transkrip_status?: string;
  transkrip_sumber?: string;
  transkrip_peringatan?: string | null;
  transkrip_kemiripan_skrip?: number | null;
}

export interface RencanaResponse {
  proyek: string;
  has_rencana: boolean;
  has_output: boolean;
  output_file: string | null;
  media: {
    audio: Array<{ file: string; durasi: number | null }>;
    video: Array<{ file: string; durasi: number | null }>;
    skrip: { file: string | null; teks: string | null };
  };
  rencana: Rencana | null;
  validasi: ValidasiResult | null;
  rencana_usang_error?: string;
}

export interface KandidatItem {
  video_id: number;
  video_file: string;
  sumber_mulai: number;
  sumber_durasi: number;
  jenis_bidikan?: string;
  isi_utama?: string;
  kategori_media?: MediaRole;
  asal?: string;
  alasan: string;
  skor?: Record<string, number>;
}

export interface KandidatResponse {
  slot_indeks: number;
  alternatif: KandidatItem[];
  semua_kandidat: KandidatItem[];
  peta_video?: Array<{ id: number; file: string; durasi: number; role?: MediaRole }>;
}

export type SmartMediaKind = "audio" | "video" | "script" | "unsupported";
export type SmartBucketTarget = AssetBucket | "script" | "ignore";

export interface SmartClassifiedItem {
  item_id: string;
  original_name: string;
  relative_path: string;
  media_kind: SmartMediaKind;
  detected_bucket: SmartBucketTarget;
  confidence: number;
  needs_review: boolean;
  reasons: string[];
  durasi: number | null;
  size_bytes: number;
  sha256: string;
  duplicate_of: string | null;
  preview_thumb_ready: boolean;
  preview_audio_ready: boolean;
  script_excerpt?: string | null;
  paired_vo_item_id?: string | null;
  paired_vo_existing_filename?: string | null;
  ai_used?: boolean;
  ai_warning?: string | null;
}

export interface SmartImportJobSummary {
  batch_id: string;
  campaign_id: string;
  source_mode: "local_scan" | "upload";
  source_label: string;
  status: "scanning" | "ready" | "committing" | "committed" | "failed";
  total_files: number;
  processed_files: number;
  ai_vision_requested: boolean;
  ai_vision_available: boolean;
  ai_warning: string | null;
  error: string | null;
  items: SmartClassifiedItem[];
  created_at: string;
  updated_at: string;
}

export interface SmartCommitDecision {
  item_id: string;
  final_bucket: SmartBucketTarget;
  paired_vo_item_id?: string | null;
  paired_vo_existing_filename?: string | null;
}

export interface SmartCommitResult {
  ok: boolean;
  committed_count: number;
  skipped_duplicates: number;
  scripts_linked: number;
  learned_hints_count: number;
  by_bucket: Record<AssetBucket | "script", number>;
}

export interface CustomEditPreset {
  id: string;
  name: string;
  deskripsi?: string;
  created_at: string;
  updated_at: string;
  settings: Partial<CampaignConfig>;
}

export interface PresetRecommendation {
  preset_id: Exclude<EditStylePreset, "custom">;
  nama: string;
  alasan: string;
}

export interface ExportPackageMetadata {
  campaign_id: string;
  video_id: string;
  video_title: string;
  platform_target: PlatformTarget;
  title_hook: string;
  caption: string;
  hashtags: string[];
  caption_txt: string;
  cta_text: string;
  cover_file: string | null;
  cover_url: string | null;
  video_file: string | null;
  generated_at: string;
}

export interface MultiPlatformExportItem {
  platform: Exclude<PlatformTarget, "universal">;
  platform_label: string;
  video_file: string;
  cover_file: string | null;
  caption_file: string;
  cta_text: string;
  title_hook: string;
  caption: string;
  hashtags: string[];
  durasi_total: number;
}

export interface MultiPlatformExportResult {
  campaign_id: string;
  video_id: string;
  video_title: string;
  exported_at: string;
  items: MultiPlatformExportItem[];
  zip_download_url: string;
}

