export type PeranAlur = "Hook" | "Masalah" | "Solusi" | "Bukti" | "Keinginan" | "CTA";

export type StrategiHook =
  | "auto"
  | "pain_callout"
  | "larangan"
  | "bukti_ekstrem"
  | "curiosity_gap"
  | "before_after"
  | "value_anchor";

export type StrategiCta =
  | "auto"
  | "urgensi_promo"
  | "manfaat_langsung"
  | "jaminan_kualitas"
  | "sosial_follow";

export type PlatformTarget = "universal" | "tiktok" | "shopee" | "reels" | "shorts";
export type CtaJenis = "produk" | "promo" | "follow" | "komentar" | "keranjang";
export type CtaGayaVisual =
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

export interface WordTiming {
  kata: string;
  mulai: number;
  akhir: number;
}

export interface RawWord {
  word: string;
  start: number;
  end: number;
}

export interface KonfigurasiData {
  lebar: number;
  tinggi: number;
  fps: number;
  durasi_normal: number;
  durasi_maks: number;
  durasi_padat: number;
  ambang_padat: number;
  durasi_min: number;
  rentang_slot_min: number;
  rentang_slot_maks: number;
  durasi_hook_min: number;
  durasi_hook_maks: number;
  jeda_klausa_min: number;
  bahasa: string;
  terjemahkan: boolean;
  gunakan_llm: boolean;
  llm_api_key_env: string;
  llm_model: string;
  volume_sfx_awal: number;
  volume_sfx_transisi: number;
  sfx_maju: number;
  zoom_maks: number;
  zoom_hook: number;
  step_sampel: number;
  margin_transisi: number;
  batas_adegan_panjang: number;
  slowmo_maks: number;
  bobot_produk: number;
  bobot_kualitas: number;
  bobot_narasi: number;
  penalti_rata: number;
  ambang_produk_rel: number;
  ambang_penalti_embedding: number;
  penalti_closeup_berturut: number;
  penalti_bidikan_berturut: number;
  penalti_hook_closeup_lambat: number;
  ambang_gerak_hook_min: number;
  penalti_hook_statis: number;
  bonus_hook_atraktif: number;
  ambang_bukti_terpenuhi: number;
  jumlah_kandidat_alternatif: number;
  hook_text_aktif: boolean;
  hook_text_durasi_maks: number;
  hook_text_kata_maks: number;
  hook_warna_tekanan: "kuning" | "merah";
  hook_ketik_durasi: number;
  hook_ketik_interval_sfx: number;
  hook_animasi_mode: "instant_pop" | "ketik_cepat" | "statis";
  hook_gaya_teks: "box_kontras" | "outline";
  hook_visual_pop: boolean;
  hook_speed_boost: number;
  strategi_hook: StrategiHook;
  cta_aktif: boolean;
  cta_durasi_min: number;
  cta_text_default: string;
  cta_ikon_y_bawah: number;
  strategi_cta: StrategiCta;
  cta_alasan_aktif: boolean;
  cta_alasan_default: string;
  cta_jenis?: CtaJenis;
  cta_gaya_visual: CtaGayaVisual;
  cta_posisi: CtaPosisi;
  cta_warna_tema: CtaWarnaTema;
  cta_ikon: CtaIkon;
  cta_animasi: CtaAnimasi;
  cta_sfx_preset: CtaSfxPreset;
  subtitle_aktif: boolean;
  subtitle_margin_bawah: number;
  subtitle_ukuran_font: number;
  subtitle_maks_kata_baris: number;
  font_overlay: string;
  bgm_aktif: boolean;
  bgm_folder: string;
  bgm_volume: number;
  bgm_fade_in: number;
  bgm_fade_out: number;
  target_lufs: number;
  sfx_padat_interval: number;
  sfx_padat_skala_volume: number;
  volume_sfx_ketik: number;
  volume_sfx_ting: number;
  mode_bingkai: "crop" | "blur";
  hdr_ke_sdr: boolean;
  zoom_halus: boolean;
  skala_supersample_zoom: number;
  mode_slowmo: "duplikat" | "interpolasi" | "hold";
  jumlah_worker_render: number;
  cache_potongan: boolean;
  ambang_adegan: number;
  algoritma: string;
  gunakan_cache: boolean;
  workspace_proyek: string | null;
  folder_output: string | null;
  path_kata_kunci: string;
  akselerasi_hardware: "auto" | "videotoolbox" | "cpu";
  whisper_lokal: boolean;
  whisper_model: string;
  trim_hening_vo: boolean;
  vo_mastering: boolean;
  loudnorm_two_pass: boolean;
  hook_micro_cuts: boolean;
  hook_animasi_ketik: boolean;
  warna_konsisten: boolean;
  beat_sync_bgm: boolean;
  bgm_auto_energy_start: boolean;
  platform_target: PlatformTarget;
  retention_micro_cuts: boolean;
  retention_progress_bar: boolean;
  retention_proof_callout: boolean;
  anti_frozen_outro: boolean;
  pacing_speed_lift: number;
  subtitle_highlight_bukti: boolean;
  ritme_editing: RitmeEditing;
  sfx_aktif: boolean;
  subtitle_posisi: SubtitlePosisi;
  font_gaya: FontGaya;
  watermark_text: string;
  watermark_posisi: WatermarkPosisi;
  watermark_opasitas: number;
  render_quality_preset: RenderQualityPreset;
  output_naming_format: OutputNamingFormat;
  gaya_edit: EditStylePreset;
  profil_warna: ColorLookPreset;
  transisi_gaya: TransisiGaya;
  efek_vignette: boolean;
  promo_badge_text: string;
  variasi_anti_duplikat: boolean;
  anti_duplikat_seed?: string;
  auto_trim_edge_blur: boolean;
  seamless_loop: boolean;
  efek_layout_bukti: EfekLayoutBukti;
  efek_spotlight_bukti: boolean;
  custom_preset_id?: string;
}

export interface InfoProyek {
  folder: string;
  nama: string;
  nama_produk: string | null;
  kategori_produk: string | null;
  daftar_bukti: string[];
  hook_text: string | null;
  cta_text: string | null;
  cta_alasan?: string | null;
  bahasa: string | null;
  pengaturan: Record<string, any>;
  sumber_config: string | null;
  preset: string | null;
  hook_varian: string[];
  strategi_hook?: StrategiHook | null;
  strategi_cta?: StrategiCta | null;
  media_roles?: Record<string, MediaRole>;
  larang_pakai_ulang_ketat?: boolean;
}

export type MediaRole = "detail" | "demo" | "umum";
export type AssetBucket = "vo" | "detail" | "demo" | "umum" | "bgm";
export type AssetStatus = "available" | "reserved" | "consumed";

export interface VideoSumber {
  id: number;
  file: string;
  path: string;
  durasi: number;
  role?: MediaRole;
}

export interface KandidatAlternatif {
  video_id: number;
  video_file: string;
  video_path: string;
  sumber_mulai: number;
  sumber_durasi: number;
  faktor_slowmo?: number;
  frame_tengah?: number;
  jenis_bidikan?: string;
  isi_utama?: string;
  kategori_bukti?: string[];
  skor?: Record<string, number>;
  alasan: string;
  asal?: string;
  focus_x?: number;
  focus_y?: number;
  kecemerlangan?: number;
  kategori_media?: MediaRole;
}

export interface SlotOverlay {
  hook_text: string | null;
  cta_text: string | null;
  subtitle: string | null;
}

export interface SlotRencana {
  indeks: number;
  mulai: number;
  akhir: number;
  durasi: number;
  teks_asli: string | null;
  teks_terjemahan: string;
  padat: boolean;
  kepadatan_kata: number | null;
  kata: WordTiming[];
  video_id: number;
  video_file: string;
  video_path: string;
  sumber_mulai: number;
  sumber_durasi: number;
  faktor_slowmo: number;
  arah_zoom: "in" | "out";
  kekuatan_zoom: number;
  level: number;
  unit: number;
  bin: number;
  frame_tengah: number | null;
  jenis_bidikan: string | null;
  isi_utama: string | null;
  kategori_bukti_klip: string[];
  skor: Record<string, number>;
  alasan: string;
  peran_alur: string | null;
  metode_peran: string | null;
  label_bukti: string[];
  kandidat_alternatif: KandidatAlternatif[];
  overlay: SlotOverlay;
  terkunci: boolean;
  pakai_ulang_slot?: boolean;
  focus_x?: number;
  focus_y?: number;
  kecemerlangan?: number;
  variasi_ulang?: "normal" | "zoom_ketat" | "speed_115" | "subklip_geser";
  kategori_media?: MediaRole;
}

export interface OverlayInfo {
  hook_aktif: boolean;
  hook_text: string;
  hook_sumber: string;
  hook_kata_penekanan: string[];
  hook_warna_tekanan: "kuning" | "merah";
  hook_mulai: number;
  hook_akhir: number;
  hook_ketik_timings: number[];
  hook_animasi_mode?: "instant_pop" | "ketik_cepat" | "statis";
  hook_gaya_teks?: "box_kontras" | "outline";
  strategi_hook?: StrategiHook;
  cta_aktif: boolean;
  cta_text: string;
  cta_sumber: string;
  cta_jenis: CtaJenis;
  cta_posisi_kiri: boolean;
  cta_posisi?: CtaPosisi;
  cta_mulai: number;
  cta_akhir: number;
  cta_alasan_aktif?: boolean;
  cta_alasan_text?: string;
  cta_instruksi_text?: string;
  strategi_cta?: StrategiCta;
  cta_gaya_visual?: CtaGayaVisual;
  cta_warna_tema?: CtaWarnaTema;
  cta_ikon?: CtaIkon;
  cta_animasi?: CtaAnimasi;
  cta_sfx_preset?: CtaSfxPreset;
  cta_tap_timing?: number;
  outro_detik: number;
  durasi_video_total: number;
  subtitle_aktif: boolean;
  bgm_file?: string | null;
  bgm_start_offset?: number;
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
}

export interface Rencana {
  versi_skema: number;
  proyek: string;
  dibuat_pada: string;
  algoritma: string;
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
    hook_varian: string[];
    strategi_hook?: StrategiHook | null;
    strategi_cta?: StrategiCta | null;
  };
  pengaturan: Record<string, any>;
  ringkasan: Record<string, any>;
  video_sumber: VideoSumber[];
  slot: SlotRencana[];
  overlay?: OverlayInfo;
}

export interface ValidasiResult {
  sinkron: boolean;
  selisih_detik: number;
  durasi_slot_total: number;
  durasi_audio: number;
  outro_detik: number;
  durasi_video_total: number;
  peringatan_alur: string[];
  hook_audit?: {
    skor: number;
    status: "kuat" | "cukup" | "lemah";
    catatan: string[];
    strategi: StrategiHook;
  };
  retensi_audit?: {
    skor: number;
    status: "sangat_tinggi" | "tinggi" | "cukup" | "rendah";
    rata_durasi_cut: number;
    maks_durasi_cut: number;
    catatan: string[];
  };
  cta_audit?: {
    skor: number;
    status: "kuat" | "cukup" | "lemah";
    alasan_terdeteksi: boolean;
    instruksi_jelas: boolean;
    selaras_platform: boolean;
    catatan: string[];
  };
  transkrip_status?: string;
  transkrip_sumber?: string;
  transkrip_peringatan?: string | null;
  transkrip_kemiripan_skrip?: number | null;
}

export interface InfoVideo {
  lebar: number;
  tinggi: number;
  color_transfer: string;
  color_primaries: string;
  color_space: string;
  color_range: string;
  pix_fmt: string;
  bit_depth: number;
  is_hdr: boolean;
}

export interface LoudnessInfo {
  integrated_lufs: number | null;
  lra_lu: number | null;
  true_peak_dbfs: number | null;
  threshold?: number | null;
  target_offset?: number | null;
}

export interface VisualUnitAnalysis {
  unit: number;
  video: number;
  a: number;
  b: number;
  durasi: number;
  gerak: number;
  kecemerlangan: number;
  kontras_ketajaman: number;
  focus_x: number;
  focus_y: number;
  jenis_bidikan: string;
  gerak_awal?: number;
  peak_motion_offset?: number;
  peak_sharpness_offset?: number;
  sharpness_center?: number;
  shake_ratio?: number;
  is_unusable?: boolean;
  tags_visual?: string[];
  visual_summary?: string;
  content_category?: string;
  visual_tags?: string[];
  fit_roles?: string[];
  vision_score?: number;
}

export interface FfmpegCapabilities {
  hasVideoToolbox: boolean;
  hasZscale: boolean;
  hasTonemap: boolean;
  hasAfftdn: boolean;
  hasSignalstats: boolean;
}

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

export interface ProjectLedger {
  campaign_id: string;
  entries: LedgerEntry[];
}

export type VideoUnitStatus =
  | "menunggu_bahan"
  | "siap_proses"
  | "draft_timeline"
  | "perlu_perhatian"
  | "siap_ekspor"
  | "selesai"
  | "perlu_ekspor_ulang";

export interface VideoUnitMeta {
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
  strategi_hook?: StrategiHook;
  strategi_cta?: StrategiCta;
  gaya_edit?: EditStylePreset;
  variant_of?: string | null;
  is_variant?: boolean;
  hook_text_override?: string | null;
  anti_duplikat_seed?: string | null;
}

export interface VideoUnitSummary extends VideoUnitMeta {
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
  mode_bingkai: "crop" | "blur";
  hook_text_default: string;
  hook_warna_tekanan: "kuning" | "merah";
  cta_text_default: string;
  cta_jenis: CtaJenis;
  cta_alasan_default?: string;
  variasi_strategi_cta?: boolean;
  cta_gaya_visual?: CtaGayaVisual;
  cta_posisi?: CtaPosisi;
  cta_warna_tema?: CtaWarnaTema;
  cta_ikon?: CtaIkon;
  cta_animasi?: CtaAnimasi;
  cta_sfx_preset?: CtaSfxPreset;
  subtitle_aktif: boolean;
  larang_pakai_ulang_ketat: boolean;
  variasi_strategi_hook?: boolean;
  hook_gaya_teks?: "box_kontras" | "outline";
  hook_animasi_mode?: "instant_pop" | "ketik_cepat" | "statis";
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
  smart_classifier_hints?: SmartClassifierHints;
  order: number;
  archived?: boolean;
  created_at: string;
  updated_at: string;
}

export interface SmartClassifierHints {
  folder_tokens?: Record<string, AssetBucket>;
  prefix_tokens?: Record<string, AssetBucket>;
  sha256_overrides?: Record<string, AssetBucket>;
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

export interface StudioSettings {
  output_naming_format: OutputNamingFormat;
  render_quality_preset: RenderQualityPreset;
  jumlah_worker_render: number;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  settings: Partial<CampaignConfig>;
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

export type QueueMode = "full_auto" | "auto_draft" | "render_only";
export type QueueJobStatus = "queued" | "running" | "completed" | "failed" | "skipped";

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

export interface CustomEditPreset {
  id: string;
  name: string;
  deskripsi?: string;
  created_at: string;
  updated_at: string;
  settings: Partial<CampaignConfig> & {
    ritme_editing?: RitmeEditing;
    profil_warna?: ColorLookPreset;
    transisi_gaya?: TransisiGaya;
    efek_vignette?: boolean;
    efek_layout_bukti?: EfekLayoutBukti;
    efek_spotlight_bukti?: boolean;
    seamless_loop?: boolean;
    auto_trim_edge_blur?: boolean;
    subtitle_highlight_bukti?: boolean;
    hook_gaya_teks?: "box_kontras" | "outline";
    hook_animasi_mode?: "instant_pop" | "ketik_cepat" | "statis";
    hook_warna_tekanan?: "kuning" | "merah";
    subtitle_ukuran?: SubtitleUkuranPreset;
    subtitle_posisi?: SubtitlePosisi;
    font_gaya?: FontGaya;
    cta_gaya_visual?: CtaGayaVisual;
    cta_warna_tema?: CtaWarnaTema;
    cta_animasi?: CtaAnimasi;
    cta_sfx_preset?: CtaSfxPreset;
    progress_bar_aktif?: boolean;
    proof_callout_aktif?: boolean;
    bgm_aktif?: boolean;
    bgm_volume?: number;
    sfx_aktif?: boolean;
    vo_mastering?: boolean;
    pacing_speed_lift?: number;
  };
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


