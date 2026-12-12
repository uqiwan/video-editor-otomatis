import type {
  AssetBucket,
  AutoPairPreview,
  BgmMood,
  CampaignConfig,
  CampaignDetailResponse,
  CampaignSummary,
  CustomEditPreset,
  DirectoryListResponse,
  EditStylePreset,
  ExportPackageMetadata,
  KandidatItem,
  MultiPlatformExportResult,
  OutputNamingFormat,
  PlatformTarget,
  PresetRecommendation,
  ProjectTemplate,
  QueueMode,
  QueueState,
  RencanaResponse,
  RenderQualityPreset,
  SessionState,
  SmartClassifiedItem,
  SmartCommitDecision,
  SmartCommitResult,
  SmartImportJobSummary,
  StudioSettingsInfo,
  VideoUnitSummary,
} from "./types";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(text || `HTTP ${res.status}`);
  }
  if (!res.ok) {
    throw new Error(data?.error || `Permintaan gagal (${res.status})`);
  }
  return data as T;
}

function postJson<T>(url: string, body?: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
}

function patchJson<T>(url: string, body?: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
}

/**
 * Stream raw file upload via XMLHttpRequest to expose real per-file upload progress.
 */
export function uploadRawFileWithProgress<T>(
  url: string,
  file: File,
  onProgress?: (pct: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      let data: any;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        reject(new Error(`Respon server tidak valid (${xhr.status})`));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (onProgress) onProgress(100);
        resolve(data as T);
      } else {
        reject(new Error(data?.error || `Unggah gagal (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Koneksi terputus saat mengunggah berkas."));
    xhr.onabort = () => reject(new Error("Unggahan dibatalkan."));
    xhr.send(file);
  });
}

export const api = {
  // Campaigns & Hub
  listCampaigns: () =>
    requestJson<{
      campaigns: CampaignSummary[];
      session: SessionState;
      templates: ProjectTemplate[];
      studio_settings: StudioSettingsInfo["studio_settings"];
      workspace: string;
      output_dir: string;
    }>("/api/campaigns"),

  getCampaignDetail: (id: string) =>
    requestJson<CampaignDetailResponse>(`/api/campaigns/${encodeURIComponent(id)}`),

  createCampaign: (payload: Partial<CampaignConfig> & { title: string }) =>
    postJson<CampaignSummary>("/api/campaigns", payload),

  updateCampaign: (id: string, payload: Partial<CampaignConfig>) =>
    patchJson<CampaignSummary>(`/api/campaigns/${encodeURIComponent(id)}`, payload),

  deleteCampaign: (id: string, mode: "archive" | "delete" = "archive") =>
    requestJson<{ ok: boolean }>(
      `/api/campaigns/${encodeURIComponent(id)}?mode=${encodeURIComponent(mode)}`,
      { method: "DELETE" }
    ),

  // Templates & Session
  saveTemplate: (name: string, payload: { campaign_id?: string; settings?: Partial<CampaignConfig> }) =>
    postJson<ProjectTemplate>("/api/templates", { name, ...payload }),

  deleteTemplate: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/templates/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // Custom Edit Presets & Recommendations
  listCustomPresets: () =>
    requestJson<{ presets: CustomEditPreset[] }>("/api/presets/custom"),

  saveCustomPreset: (payload: {
    id?: string;
    name: string;
    deskripsi?: string;
    settings: Partial<CampaignConfig>;
  }) => postJson<CustomEditPreset>("/api/presets/custom", payload),

  deleteCustomPreset: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/presets/custom/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  recommendPreset: (params: {
    preset?: string | null;
    nama_produk?: string | null;
    vo_durasi?: number | null;
  }) => {
    const q = new URLSearchParams();
    if (params.preset) q.set("preset", params.preset);
    if (params.nama_produk) q.set("nama_produk", params.nama_produk);
    if (typeof params.vo_durasi === "number" && params.vo_durasi > 0) {
      q.set("vo_durasi", String(params.vo_durasi));
    }
    return requestJson<PresetRecommendation>(`/api/presets/recommend?${q.toString()}`);
  },

  saveSession: (payload: {
    last_campaign_id?: string | null;
    last_video_id?: string | null;
    last_proyek_key?: string | null;
  }) => postJson<SessionState>("/api/session", payload),

  // Bank Bahan
  uploadBankAsset: (
    campaignId: string,
    bucket: AssetBucket,
    file: File,
    skipDuplicate: boolean,
    onProgress?: (pct: number) => void
  ) => {
    const q = new URLSearchParams({
      bucket,
      nama: file.name,
      ...(skipDuplicate ? { skip_duplicate: "1" } : {}),
    });
    return uploadRawFileWithProgress<{
      ok: boolean;
      filename: string;
      skipped_duplicate?: boolean;
      duplicate_of?: string;
      script_attached_to?: string | null;
    }>(`/api/campaigns/${encodeURIComponent(campaignId)}/bank/upload?${q.toString()}`, file, onProgress);
  },

  deleteBankAsset: (campaignId: string, entryId: string, bucket?: AssetBucket) =>
    requestJson<{ ok: boolean }>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/bank/${encodeURIComponent(entryId)}${
        bucket ? `?bucket=${encodeURIComponent(bucket)}` : ""
      }`,
      { method: "DELETE" }
    ),

  moveBankAssetBucket: (
    campaignId: string,
    entryId: string,
    bucket: Extract<AssetBucket, "detail" | "demo" | "umum">
  ) =>
    patchJson<{ ok: boolean }>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/bank/${encodeURIComponent(entryId)}/bucket`,
      { bucket }
    ),

  setBgmMood: (campaignId: string, filename: string, mood: BgmMood) =>
    patchJson<{ ok: boolean; bgm_moods: Record<string, BgmMood> }>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/bgm/mood`,
      { filename, mood }
    ),

  // Smart Auto-Intake (1-Folder Mixed Import)
  getSmartCapabilities: (campaignId: string) =>
    requestJson<{ ai_vision_available: boolean }>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/bank/smart-capabilities`
    ),

  startSmartLocalScan: (
    campaignId: string,
    payload: { folder_path: string; skip_duplicate: boolean; use_ai_vision: boolean }
  ) =>
    postJson<SmartImportJobSummary>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/bank/smart-scan`,
      payload
    ),

  uploadSmartFile: (
    campaignId: string,
    batchId: string,
    file: File,
    relPath: string,
    skipDuplicate: boolean,
    useAiVision: boolean,
    onProgress?: (pct: number) => void
  ) => {
    const q = new URLSearchParams({
      batch_id: batchId,
      nama: file.name,
      rel_path: relPath || file.name,
      skip_duplicate: skipDuplicate ? "1" : "0",
      use_ai_vision: useAiVision ? "1" : "0",
    });
    return uploadRawFileWithProgress<{ ok: boolean; batch_id: string; item: SmartClassifiedItem }>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/bank/smart-upload?${q.toString()}`,
      file,
      onProgress
    );
  },

  finalizeSmartUpload: (campaignId: string, batchId: string, useAiVision: boolean) =>
    postJson<SmartImportJobSummary>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/bank/smart-upload/finalize`,
      { batch_id: batchId, use_ai_vision: useAiVision }
    ),

  getSmartJob: (campaignId: string, batchId: string) =>
    requestJson<SmartImportJobSummary>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/bank/smart-jobs/${encodeURIComponent(batchId)}`
    ),

  discardSmartJob: (campaignId: string, batchId: string) =>
    requestJson<{ ok: boolean }>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/bank/smart-jobs/${encodeURIComponent(batchId)}`,
      { method: "DELETE" }
    ),

  commitSmartImport: (
    campaignId: string,
    payload: { batch_id: string; skip_duplicate: boolean; decisions: SmartCommitDecision[] }
  ) =>
    postJson<SmartCommitResult>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/bank/smart-commit`,
      payload
    ),

  smartPreviewUrl: (
    campaignId: string,
    batchId: string,
    itemId: string,
    kind: "thumb" | "audio"
  ) =>
    `/api/campaigns/${encodeURIComponent(campaignId)}/bank/staging/preview?batch_id=${encodeURIComponent(
      batchId
    )}&item_id=${encodeURIComponent(itemId)}&kind=${kind}`,

  // Videos & Auto-Pair
  previewAutoPair: (
    campaignId: string,
    params: {
      min_detail?: number;
      min_demo?: number;
      rasio_durasi_min?: number;
      wajib_detail_dan_demo?: boolean;
      maks_video?: number | null;
    }
  ) =>
    postJson<AutoPairPreview>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/videos/auto-pair/preview`,
      params
    ),

  runAutoPair: (
    campaignId: string,
    params: {
      min_detail?: number;
      min_demo?: number;
      rasio_durasi_min?: number;
      wajib_detail_dan_demo?: boolean;
      maks_video?: number | null;
    }
  ) =>
    postJson<{ created: VideoUnitSummary[]; preview: AutoPairPreview }>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/videos/auto-pair`,
      params
    ),

  createManualVideo: (
    campaignId: string,
    payload: {
      title?: string | null;
      vo_entry_id?: string | null;
      detail_entry_ids: string[];
      demo_entry_ids: string[];
      umum_entry_ids: string[];
      notes?: string;
    }
  ) => postJson<VideoUnitSummary>(`/api/campaigns/${encodeURIComponent(campaignId)}/videos`, payload),

  updateVideoMeta: (
    campaignId: string,
    videoId: string,
    patch: {
      title?: string;
      marked_ready?: boolean;
      strategi_hook?: string;
      strategi_cta?: string;
      gaya_edit?: EditStylePreset;
      hook_text_override?: string | null;
    }
  ) =>
    patchJson<VideoUnitSummary>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/videos/${encodeURIComponent(videoId)}`,
      patch
    ),

  createHookVariants: (
    campaignId: string,
    videoId: string,
    payload: {
      count?: number;
      variants?: Array<{
        title?: string;
        hook_text_override?: string | null;
        strategi_hook?: string;
        gaya_edit?: EditStylePreset;
      }>;
    }
  ) =>
    postJson<{ ok: boolean; created: VideoUnitSummary[] }>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/videos/${encodeURIComponent(videoId)}/hook-variants`,
      payload
    ),

  reorderVideos: (campaignId: string, videoIds: string[]) =>
    postJson<{ videos: VideoUnitSummary[] }>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/videos/reorder`,
      { video_ids: videoIds }
    ),

  deleteOrReleaseVideo: (campaignId: string, videoId: string) =>
    requestJson<{ ok: boolean; released_to_bank: number; permanently_consumed: boolean }>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/videos/${encodeURIComponent(videoId)}`,
      { method: "DELETE" }
    ),

  getVideoNeighbors: (campaignId: string, videoId: string) =>
    requestJson<{
      current: VideoUnitSummary;
      prev: VideoUnitSummary | null;
      next: VideoUnitSummary | null;
      next_unready: VideoUnitSummary | null;
      index: number;
      total: number;
    }>(`/api/campaigns/${encodeURIComponent(campaignId)}/videos/${encodeURIComponent(videoId)}/neighbors`),

  // Manual Editor & Timeline
  getRencana: (proyekKey: string) =>
    requestJson<RencanaResponse>(`/api/rencana?proyek=${encodeURIComponent(proyekKey)}`),

  uploadEditorMedia: (
    proyekKey: string,
    jenis: "audio" | "video" | "skrip",
    file: File,
    bucket?: "detail" | "demo" | "umum",
    onProgress?: (pct: number) => void
  ) => {
    const q = new URLSearchParams({ proyek: proyekKey, jenis, nama: file.name });
    if (bucket) q.set("bucket", bucket);
    return uploadRawFileWithProgress<{ ok: boolean; file: string; ukuran: number }>(
      `/api/media/upload?${q.toString()}`,
      file,
      onProgress
    );
  },

  deleteEditorMedia: (proyekKey: string, nama: string) =>
    postJson<{ ok: boolean }>("/api/media/hapus", { proyek: proyekKey, nama }),

  saveSkrip: (proyekKey: string, teks: string) =>
    postJson<{ ok: boolean }>("/api/skrip", { proyek: proyekKey, teks }),

  transkripVo: (proyekKey: string) =>
    postJson<{
      ok: boolean;
      teks_transkrip: string;
      sumber: string;
      status: string;
      kemiripan_skrip: number | null;
      peringatan: string | null;
      segmen: Array<{ mulai: number; akhir: number; teks: string; peran_alur?: string }>;
    }>("/api/vo/transkrip", { proyek: proyekKey }),

  runAnalisis: (proyekKey: string, eksporOtomatis: boolean) =>
    postJson<{ ok: boolean; waktu_detik: number; output_file: string | null }>("/api/analisis", {
      proyek: proyekKey,
      ekspor_otomatis: eksporOtomatis,
    }),

  getAnalisisProgress: (proyekKey: string) =>
    requestJson<{ active: boolean; step: string; pct: number }>(
      `/api/analisis/progress?proyek=${encodeURIComponent(proyekKey)}`
    ),

  getKandidat: async (
    proyekKey: string,
    slotIdx: number
  ): Promise<{ alternatif: KandidatItem[]; semua_kandidat: KandidatItem[] }> => {
    const raw = await requestJson<
      | KandidatItem[]
      | { alternatif?: KandidatItem[]; semua_kandidat?: KandidatItem[] }
    >(`/api/kandidat?proyek=${encodeURIComponent(proyekKey)}&slot=${slotIdx}`);
    if (Array.isArray(raw)) {
      return { alternatif: raw, semua_kandidat: raw };
    }
    const alternatif = Array.isArray(raw?.alternatif) ? raw.alternatif : [];
    const semua = Array.isArray(raw?.semua_kandidat) ? raw.semua_kandidat : alternatif;
    return { alternatif, semua_kandidat: semua };
  },

  gantiKlipSlot: (payload: {
    proyek: string;
    slot_indeks: number;
    video_id: number;
    sumber_mulai: number;
    sumber_durasi?: number | null;
    alasan?: string | null;
  }) => postJson<{ ok: boolean }>("/api/slot/ganti", payload),

  ubahWaktuSlot: (payload: {
    proyek: string;
    slot_indeks: number;
    sumber_mulai?: number | null;
    durasi?: number | null;
    peran_alur?: string | null;
  }) => postJson<{ ok: boolean }>("/api/slot/waktu", payload),

  pindahSlot: (proyek: string, dariIndeks: number, keIndeks: number) =>
    postJson<{ ok: boolean }>("/api/slot/pindah", {
      proyek,
      dari_indeks: dariIndeks,
      ke_indeks: keIndeks,
    }),

  hapusSlot: (proyek: string, slotIndeks: number) =>
    postJson<{ ok: boolean }>("/api/slot/hapus", { proyek, slot_indeks: slotIndeks }),

  kunciSlot: (proyek: string, slotIndeks: number, terkunci: boolean) =>
    postJson<{ ok: boolean }>("/api/slot/kunci", { proyek, slot_indeks: slotIndeks, terkunci }),

  simpanOverlay: (payload: Record<string, any>) =>
    postJson<{ ok: boolean }>("/api/overlay", payload),

  renderPreview: (proyekKey: string) =>
    postJson<{ ok: boolean; output_path: string }>("/api/preview", { proyek: proyekKey }),

  renderFinal: (proyekKey: string) =>
    postJson<{ ok: boolean; output_path: string }>("/api/ekspor", { proyek: proyekKey }),

  // Export Upload Package & Multi-Platform Export
  exportPackage: (
    campaignId: string,
    videoId: string,
    platformTarget?: PlatformTarget
  ) =>
    postJson<ExportPackageMetadata>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/videos/${encodeURIComponent(
        videoId
      )}/export-package`,
      platformTarget ? { platform_target: platformTarget } : {}
    ),

  exportPackageDownloadUrl: (
    campaignId: string,
    videoId: string,
    platformTarget: PlatformTarget = "universal"
  ) =>
    `/api/campaigns/${encodeURIComponent(campaignId)}/videos/${encodeURIComponent(
      videoId
    )}/export-package/download?platform=${encodeURIComponent(platformTarget)}`,

  exportMultiPlatform: (
    campaignId: string,
    videoId: string,
    platforms: Array<Exclude<PlatformTarget, "universal">>
  ) =>
    postJson<MultiPlatformExportResult>(
      `/api/campaigns/${encodeURIComponent(campaignId)}/videos/${encodeURIComponent(
        videoId
      )}/export-multi-platform`,
      { platforms }
    ),

  exportMultiPlatformDownloadUrl: (campaignId: string, videoId: string) =>
    `/api/campaigns/${encodeURIComponent(campaignId)}/videos/${encodeURIComponent(
      videoId
    )}/export-multi-platform/download`,

  // Queue
  getQueue: () => requestJson<QueueState>("/api/queue"),
  enqueueCampaign: (
    campaignId: string,
    mode: QueueMode,
    videoIds?: string[] | null,
    autoStart = true
  ) =>
    postJson<{ added: any[]; skipped_duplicates: string[]; state: QueueState }>(
      "/api/queue/enqueue",
      { campaign_id: campaignId, mode, video_ids: videoIds ?? null, auto_start: autoStart }
    ),
  enqueueSingle: (proyekKey: string, mode: QueueMode, meta?: Partial<{ campaign_id: string; campaign_title: string; video_id: string; video_title: string }>) =>
    postJson<{ added: any[]; skipped_duplicates: string[]; state: QueueState }>(
      "/api/queue/enqueue",
      { mode, auto_start: true, items: [{ proyek_key: proyekKey, ...meta, mode }] }
    ),
  startQueue: () => postJson<QueueState>("/api/queue/start"),
  pauseQueue: () => postJson<QueueState>("/api/queue/pause"),
  retryQueue: () => postJson<QueueState>("/api/queue/retry"),
  clearQueue: () => postJson<QueueState>("/api/queue/clear"),
  setAntiSleep: (enabled: boolean) => postJson<QueueState>("/api/queue/anti-sleep", { enabled }),
  moveQueueJob: (jobId: string, direction: "up" | "down" | "top") =>
    postJson<QueueState>(`/api/queue/jobs/${encodeURIComponent(jobId)}/move`, { direction }),
  deleteQueueJob: (jobId: string) =>
    requestJson<QueueState>(`/api/queue/jobs/${encodeURIComponent(jobId)}`, { method: "DELETE" }),

  // Studio Settings & Directory Browser
  getStudioSettings: () => requestJson<StudioSettingsInfo>("/api/settings/studio"),
  saveStudioSettings: (payload: {
    output_dir?: string;
    reset_dir?: boolean;
    output_naming_format?: OutputNamingFormat;
    render_quality_preset?: RenderQualityPreset;
    jumlah_worker_render?: number;
  }) => postJson<{ ok: boolean; output_dir: string; is_custom: boolean }>("/api/settings/studio", payload),
  listDirectories: (dirPath?: string) =>
    requestJson<DirectoryListResponse>(
      `/api/settings/directories${dirPath ? `?path=${encodeURIComponent(dirPath)}` : ""}`
    ),
  browseNativeDir: () =>
    postJson<{ cancelled: boolean; unsupported_native?: boolean; path: string | null }>(
      "/api/settings/output-dir/browse"
    ),
  openOutputDir: (outputDir?: string) =>
    postJson<{ ok: boolean; headless?: boolean; path: string; message?: string }>(
      "/api/settings/output-dir/open",
      { output_dir: outputDir }
    ),
};
