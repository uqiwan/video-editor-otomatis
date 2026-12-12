import { Router, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { EKSTENSI_AUDIO, rekomendasikanPresetGayaEdit } from "../config.js";
import { klasifikasiMoodBgm, stripAudioFromVideoLossless } from "../ffmpeg.js";
import { bersihkanNamaFile } from "../project.js";
import {
  addAvailableAssetsToVideo,
  archiveOrDeleteCampaign,
  autoPairVideos,
  campaignDir,
  commitPreparedUploadToBankBahan,
  createCampaign,
  createHookVariants,
  createVideoUnitFromEntries,
  deleteBankBahanAsset,
  deleteCustomEditPreset,
  deleteProjectTemplate,
  exportVideoMultiPlatform,
  exportVideoPaketSiapUpload,
  getSession,
  getStudioSettings,
  getVideoNeighbors,
  getVideoPaketCoverPath,
  listCampaignVideos,
  listCampaigns,
  listCustomEditPresets,
  listProjectTemplates,
  loadCampaignConfig,
  loadLedger,
  moveBankBahanAssetBucket,
  prepareStreamedUploadToBankBahan,
  previewAutoPair,
  releaseOrDeleteVideoUnit,
  reorderCampaignVideos,
  resolveCampaignVideoOutputs,
  resolveMultiPlatformZipEntries,
  resolveVideoPaketZipEntries,
  saveCustomEditPreset,
  saveProjectTemplate,
  saveSession,
  setCampaignBgmMood,
  slugAman,
  summarizeCampaign,
  updateCampaign,
  updateVideoUnitMeta,
  validateBankUploadMeta,
} from "../studio_manager.js";
import {
  addStreamedFileToSmartBatch,
  commitSmartImportBatch,
  discardSmartImportJob,
  finalizeUploadSmartBatch,
  getSmartImportCapabilities,
  getSmartImportJob,
  resolveStagingPreviewFile,
  startLocalFolderSmartScan,
} from "../services/smart_classifier.js";
import type { AssetBucket } from "../types.js";
import { streamRequestToTempFile } from "../utils/fs_safe.js";
import {
  asyncHandler,
  getQueryString,
  kirimJson,
  parseWithSchema,
} from "../utils/http.js";
import { streamZipStoreArchive } from "../zip_stream.js";
import { appState, withProjectLock } from "../app_state.js";

const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

const createCampaignSchema = z.object({
  title: z.string().trim().min(1, "Nama Project tidak boleh kosong."),
  nama_produk: z.string().optional(),
  preset: z.string().optional(),
  platform_target: z.enum(["universal", "tiktok", "shopee", "reels", "shorts"]).optional(),
  mode_bingkai: z.enum(["crop", "blur"]).optional(),
  hook_text_default: z.string().optional(),
  hook_warna_tekanan: z.enum(["kuning", "merah"]).optional(),
  cta_text_default: z.string().optional(),
  cta_alasan_default: z.string().optional(),
  cta_jenis: z.enum(["produk", "promo", "follow", "komentar", "keranjang"]).optional(),
  cta_gaya_visual: z
    .enum([
      "floating_pill",
      "dual_card",
      "center_spotlight",
      "glass_banner",
      "promo_ribbon",
      "cursor_tap",
      "pill_minimal",
    ])
    .optional(),
  cta_posisi: z.enum(["auto", "atas", "tengah", "bawah"]).optional(),
  cta_warna_tema: z
    .enum(["neutral_contrast", "dark_glass", "emerald_trust", "coral_amber", "gold_accent"])
    .optional(),
  cta_ikon: z
    .enum(["auto", "bag", "link", "tag", "tap", "follow", "comment", "cart", "none"])
    .optional(),
  cta_animasi: z
    .enum(["shimmer_pop", "tap_pulse", "slide_arrow", "halo_pulse", "statis"])
    .optional(),
  cta_sfx_preset: z.enum(["whoosh_click", "ting_pop", "promo_sparkle", "silent"]).optional(),
  variasi_strategi_cta: z.boolean().optional(),
  subtitle_aktif: z.boolean().optional(),
  progress_bar_aktif: z.boolean().optional(),
  proof_callout_aktif: z.boolean().optional(),
  variasi_strategi_hook: z.boolean().optional(),
  hook_gaya_teks: z.enum(["box_kontras", "outline"]).optional(),
  hook_animasi_mode: z.enum(["instant_pop", "ketik_cepat", "statis"]).optional(),
  ritme_editing: z.enum(["santai", "standar", "cepat"]).optional(),
  pacing_speed_lift: z.coerce.number().optional(),
  bgm_aktif: z.boolean().optional(),
  bgm_volume: z.coerce.number().optional(),
  sfx_aktif: z.boolean().optional(),
  trim_hening_vo: z.boolean().optional(),
  bisukan_audio_footage: z.boolean().optional(),
  subtitle_ukuran: z.enum(["kecil", "sedang", "besar"]).optional(),
  subtitle_posisi: z.enum(["bawah", "standar", "agak_atas"]).optional(),
  font_gaya: z.enum(["tebal_modern", "rounded", "minimalis"]).optional(),
  watermark_text: z.string().optional(),
  watermark_posisi: z.enum(["kiri_atas", "kanan_atas", "bawah_kanan"]).optional(),
  autopair_wajib_detail_demo: z.boolean().optional(),
  autopair_min_detail: z.coerce.number().optional(),
  autopair_min_demo: z.coerce.number().optional(),
  autopair_rasio_durasi: z.coerce.number().optional(),
  gaya_edit: z
    .enum(["custom", "flash_promo", "review_jujur", "problem_solusi", "ugc_natural", "estetik_premium"])
    .optional(),
  profil_warna: z.enum(["natural_crisp", "clean_bright", "warm_cozy", "vivid_promo"]).optional(),
  transisi_gaya: z.enum(["none", "key_flash", "soft_dissolve"]).optional(),
  efek_vignette: z.boolean().optional(),
  vo_mastering: z.boolean().optional(),
  promo_badge_text: z.string().optional(),
  variasi_anti_duplikat: z.boolean().optional(),
  auto_trim_edge_blur: z.boolean().optional(),
  subtitle_highlight_bukti: z.boolean().optional(),
  seamless_loop: z.boolean().optional(),
  efek_layout_bukti: z.enum(["normal", "pip_bukti", "split_before_after"]).optional(),
  efek_spotlight_bukti: z.boolean().optional(),
  custom_preset_id: z.string().optional(),
});

const bgmMoodSchema = z.object({
  filename: z.string().trim().min(1),
  mood: z.enum(["enerjik", "santai", "estetik"]),
});

const hookVariantsSchema = z.object({
  count: z.coerce.number().int().min(1).max(3).optional(),
  variants: z
    .array(
      z.object({
        title: z.string().optional(),
        hook_text_override: z.string().nullable().optional(),
        strategi_hook: z
          .enum([
            "auto",
            "pain_callout",
            "larangan",
            "bukti_ekstrem",
            "curiosity_gap",
            "before_after",
            "value_anchor",
          ])
          .optional(),
        gaya_edit: z
          .enum(["custom", "flash_promo", "review_jujur", "problem_solusi", "ugc_natural", "estetik_premium"])
          .optional(),
      })
    )
    .optional(),
});

const createVideoSchema = z.object({
  title: z.string().nullable().optional(),
  vo_entry_id: z.string().nullable().optional(),
  detail_entry_ids: z.array(z.string()).optional(),
  demo_entry_ids: z.array(z.string()).optional(),
  umum_entry_ids: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

const autoPairSchema = z.object({
  min_detail: z.coerce.number().optional(),
  min_demo: z.coerce.number().optional(),
  rasio_durasi_min: z.coerce.number().optional(),
  wajib_detail_dan_demo: z.boolean().optional(),
  maks_video: z.coerce.number().nullable().optional(),
});

const reorderSchema = z.object({
  video_ids: z.array(z.string()).default([]),
});

const addAssetsSchema = z.object({
  entry_ids: z.array(z.string()).default([]),
});

const templateSaveSchema = z.object({
  name: z.string().trim().min(1, "Nama template tidak boleh kosong."),
  campaign_id: z.string().optional(),
  settings: z.record(z.string(), z.any()).optional(),
});

const customPresetSaveSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Nama preset tidak boleh kosong."),
  deskripsi: z.string().optional(),
  settings: z.record(z.string(), z.any()).default({}),
});

const exportPackageSchema = z.object({
  platform_target: z.enum(["universal", "tiktok", "shopee", "reels", "shorts"]).optional(),
});

const multiPlatformExportSchema = z.object({
  platforms: z
    .array(z.enum(["tiktok", "shopee", "reels", "shorts"]))
    .min(1, "Pilih minimal 1 platform."),
});

const moveBucketSchema = z.object({
  bucket: z.enum(["detail", "demo", "umum"]),
});

const smartScanSchema = z.object({
  folder_path: z.string().trim().min(1, "Lokasi folder lokal harus dipilih."),
  skip_duplicate: z.boolean().optional().default(true),
  use_ai_vision: z.boolean().optional().default(true),
});

const smartFinalizeSchema = z.object({
  batch_id: z.string().trim().min(1),
  use_ai_vision: z.boolean().optional(),
});

const smartCommitSchema = z.object({
  batch_id: z.string().trim().min(1),
  skip_duplicate: z.boolean().optional().default(true),
  decisions: z
    .array(
      z.object({
        item_id: z.string().min(1),
        final_bucket: z.enum(["vo", "detail", "demo", "umum", "bgm", "script", "ignore"]),
        paired_vo_item_id: z.string().nullable().optional(),
        paired_vo_existing_filename: z.string().nullable().optional(),
      })
    )
    .default([]),
});

export function createRawBankUploadRouter(): Router {
  const router = Router();

  router.post(
    "/api/campaigns/:id/bank/upload",
    asyncHandler(async (req: Request, res: Response) => {
      const campaignId = String(req.params.id || "");
      const bucketRaw = (getQueryString(req.query.bucket) || "umum").toLowerCase();
      const bucket: AssetBucket =
        bucketRaw === "vo" ||
        bucketRaw === "detail" ||
        bucketRaw === "demo" ||
        bucketRaw === "umum" ||
        bucketRaw === "bgm"
          ? bucketRaw
          : "umum";
      const namaRaw = getQueryString(req.query.nama) || "media.bin";
      const skipDup = getQueryString(req.query.skip_duplicate) === "1";

      // Validate metadata & extension before streaming bytes to disk
      const meta = validateBankUploadMeta({
        campaignId,
        bucket,
        originalName: namaRaw,
        wsRoot: appState.folderUtama,
      });

      const tmpDir = path.join(meta.cDir, "_bank_bahan", "_tmp");
      const safeName = bersihkanNamaFile(namaRaw, "media.bin");
      const tmpDest = path.join(
        tmpDir,
        `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`
      );

      const streamed = await streamRequestToTempFile(req, tmpDest, MAX_UPLOAD_BYTES);

      let result;
      try {
        const prepared = await prepareStreamedUploadToBankBahan({
          campaignId,
          bucket,
          originalName: namaRaw,
          tempPath: streamed.tempPath,
          sizeBytes: streamed.sizeBytes,
          sha256: streamed.sha256,
          wsRoot: appState.folderUtama,
        });

        result = await withProjectLock(`camp:${campaignId}`, () =>
          commitPreparedUploadToBankBahan(prepared, {
            wsRoot: appState.folderUtama,
            skipDuplicate: skipDup,
          })
        );
      } catch (err) {
        if (fs.existsSync(streamed.tempPath)) {
          try {
            fs.unlinkSync(streamed.tempPath);
          } catch {
            // ignore
          }
        }
        throw err;
      }

      kirimJson(res, 200, { ok: true, ...result });
    })
  );

  router.post(
    "/api/campaigns/:id/bank/smart-upload",
    asyncHandler(async (req: Request, res: Response) => {
      const campaignId = String(req.params.id || "");
      const cDir = campaignDir(campaignId, appState.folderUtama);
      const batchId = getQueryString(req.query.batch_id) || undefined;
      const namaRaw = getQueryString(req.query.nama) || "media.bin";
      const relPath = getQueryString(req.query.rel_path) || namaRaw;
      const skipDup = getQueryString(req.query.skip_duplicate) !== "0";
      const useAiVision = getQueryString(req.query.use_ai_vision) !== "0";

      const tmpDir = path.join(cDir, "_bank_bahan", "_tmp");
      const safeName = bersihkanNamaFile(namaRaw, "media.bin");
      const tmpDest = path.join(
        tmpDir,
        `smart_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`
      );

      const streamed = await streamRequestToTempFile(req, tmpDest, MAX_UPLOAD_BYTES);

      try {
        const result = await addStreamedFileToSmartBatch({
          campaignId,
          batchId,
          originalName: namaRaw,
          relativePath: relPath,
          tempPath: streamed.tempPath,
          sizeBytes: streamed.sizeBytes,
          sha256: streamed.sha256,
          skipDuplicate: skipDup,
          useAiVision,
          wsRoot: appState.folderUtama,
        });
        kirimJson(res, 200, { ok: true, ...result });
      } catch (err) {
        if (fs.existsSync(streamed.tempPath)) {
          try {
            fs.unlinkSync(streamed.tempPath);
          } catch {
            // ignore
          }
        }
        throw err;
      }
    })
  );

  return router;
}

export function createCampaignsRouter(): Router {
  const router = Router();

  router.get(
    "/api/templates",
    asyncHandler((_req: Request, res: Response) => {
      kirimJson(res, 200, { templates: listProjectTemplates(appState.folderUtama) });
    })
  );

  router.post(
    "/api/templates",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(templateSaveSchema, req.body);
      const tpl = await withProjectLock("templates", () => {
        let settings = body.settings || {};
        if (body.campaign_id) {
          settings = loadCampaignConfig(body.campaign_id, appState.folderUtama);
        }
        return saveProjectTemplate(
          {
            name: body.name,
            settings,
          },
          appState.folderUtama
        );
      });
      kirimJson(res, 200, tpl);
    })
  );

  router.delete(
    "/api/templates/:id",
    asyncHandler(async (req: Request, res: Response) => {
      const tid = String(req.params.id || "");
      await withProjectLock("templates", () =>
        deleteProjectTemplate(tid, appState.folderUtama)
      );
      kirimJson(res, 200, { ok: true });
    })
  );

  router.get(
    "/api/presets/custom",
    asyncHandler((_req: Request, res: Response) => {
      kirimJson(res, 200, { presets: listCustomEditPresets(appState.folderUtama) });
    })
  );

  router.post(
    "/api/presets/custom",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(customPresetSaveSchema, req.body || {});
      const saved = await withProjectLock("custom_presets", () =>
        saveCustomEditPreset(
          {
            id: body.id,
            name: body.name,
            deskripsi: body.deskripsi,
            settings: body.settings,
          },
          appState.folderUtama
        )
      );
      kirimJson(res, 200, saved);
    })
  );

  router.delete(
    "/api/presets/custom/:id",
    asyncHandler(async (req: Request, res: Response) => {
      const pid = String(req.params.id || "");
      await withProjectLock("custom_presets", () =>
        deleteCustomEditPreset(pid, appState.folderUtama)
      );
      kirimJson(res, 200, { ok: true });
    })
  );

  router.get(
    "/api/presets/recommend",
    asyncHandler((req: Request, res: Response) => {
      const preset = getQueryString(req.query.preset) || "umum";
      const namaProduk = getQueryString(req.query.nama_produk) || "";
      const voDurRaw = Number(getQueryString(req.query.vo_durasi));
      const voDurasi = Number.isFinite(voDurRaw) && voDurRaw > 0 ? voDurRaw : null;
      kirimJson(res, 200, rekomendasikanPresetGayaEdit({ preset, voDurasi, namaProduk }));
    })
  );

  router.get(
    "/api/campaigns",
    asyncHandler((_req: Request, res: Response) => {
      const campaigns = listCampaigns(appState.folderUtama, false, appState.folderOutput);
      const session = getSession(appState.folderUtama);
      const templates = listProjectTemplates(appState.folderUtama);
      kirimJson(res, 200, {
        campaigns,
        session,
        templates,
        studio_settings: getStudioSettings(appState.folderUtama),
        workspace: appState.folderUtama,
        output_dir: appState.folderOutput,
      });
    })
  );

  router.post(
    "/api/campaigns",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(createCampaignSchema, req.body);
      const created = await withProjectLock("campaigns_index", () =>
        createCampaign(body, appState.folderUtama)
      );
      saveSession({ last_campaign_id: created.id }, appState.folderUtama);
      kirimJson(res, 200, created);
    })
  );

  router.get(
    "/api/campaigns/:id/download-all",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const cfg = loadCampaignConfig(cid, appState.folderUtama);
      const outputs = resolveCampaignVideoOutputs(
        cid,
        appState.folderUtama,
        appState.folderOutput
      );
      if (!outputs.length) {
        kirimJson(res, 404, {
          error: "Belum ada video selesai untuk diunduh di project ini.",
        });
        return;
      }

      const zipFilename = `${slugAman(cfg.title || cfg.id, cid)}_videos.zip`;
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${zipFilename}"`);
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Video-Count", String(outputs.length));

      if (req.method === "HEAD") {
        res.status(200).end();
        return;
      }

      res.status(200);
      await streamZipStoreArchive(
        outputs.map((item) => ({
          archiveName: item.archive_name,
          filePath: item.file_path,
          sizeBytes: item.size_bytes,
          mtime: item.mtime,
        })),
        res
      );
      res.end();
    })
  );

  router.get(
    "/api/campaigns/:id",
    asyncHandler((req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const campaign = summarizeCampaign(cid, appState.folderUtama, appState.folderOutput);
      const ledger = loadLedger(cid, appState.folderUtama);
      const videos = listCampaignVideos(cid, appState.folderUtama, appState.folderOutput);
      const bgmDir = path.join(campaignDir(cid, appState.folderUtama), "_bank_bahan", "bgm");
      const bgmFiles = fs.existsSync(bgmDir)
        ? fs
            .readdirSync(bgmDir)
            .filter((n) => EKSTENSI_AUDIO.has(path.extname(n).toLowerCase()))
            .sort()
        : [];
      const bgmItems = bgmFiles.map((filename) => ({
        filename,
        ...klasifikasiMoodBgm(filename, campaign.bgm_moods),
      }));
      const autoPairPrev = previewAutoPair({ campaignId: cid }, appState.folderUtama);
      kirimJson(res, 200, {
        campaign,
        ledger: ledger.entries,
        videos,
        bgm_files: bgmFiles,
        bgm_items: bgmItems,
        auto_pair_preview: autoPairPrev,
      });
    })
  );

  router.patch(
    "/api/campaigns/:id/bgm/mood",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const body = parseWithSchema(bgmMoodSchema, req.body || {});
      const bgm_moods = await withProjectLock(`camp:${cid}`, () =>
        setCampaignBgmMood(cid, body.filename, body.mood, appState.folderUtama)
      );
      kirimJson(res, 200, { ok: true, bgm_moods });
    })
  );

  router.patch(
    "/api/campaigns/:id",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const body = (req.body || {}) as Record<string, any>;
      const updated = await withProjectLock(`camp:${cid}`, () =>
        updateCampaign(cid, body, appState.folderUtama)
      );
      kirimJson(res, 200, updated);
    })
  );

  router.delete(
    "/api/campaigns/:id",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const mode = getQueryString(req.query.mode) === "delete" ? "delete" : "archive";
      await withProjectLock(`camp:${cid}`, () =>
        archiveOrDeleteCampaign(cid, mode, appState.folderUtama)
      );
      kirimJson(res, 200, { ok: true });
    })
  );

  router.patch(
    "/api/campaigns/:id/bank/:entryId/bucket",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const entryId = String(req.params.entryId || "");
      const body = parseWithSchema(moveBucketSchema, req.body || {});
      const updated = await withProjectLock(`camp:${cid}`, () =>
        moveBankBahanAssetBucket({
          campaignId: cid,
          entryId,
          targetBucket: body.bucket,
          wsRoot: appState.folderUtama,
        })
      );
      kirimJson(res, 200, { ok: true, entry: updated });
    })
  );

  router.delete(
    "/api/campaigns/:id/bank/:entryId",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const entryId = String(req.params.entryId || "");
      const bucketQ = getQueryString(req.query.bucket) as AssetBucket | null;
      await withProjectLock(`camp:${cid}`, () =>
        deleteBankBahanAsset(cid, entryId, bucketQ, appState.folderUtama)
      );
      kirimJson(res, 200, { ok: true });
    })
  );

  router.get(
    "/api/campaigns/:id/bank/smart-capabilities",
    asyncHandler((_req: Request, res: Response) => {
      kirimJson(res, 200, getSmartImportCapabilities());
    })
  );

  router.post(
    "/api/campaigns/:id/bank/smart-scan",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const body = parseWithSchema(smartScanSchema, req.body || {});
      const job = await startLocalFolderSmartScan({
        campaignId: cid,
        folderPath: body.folder_path,
        skipDuplicate: body.skip_duplicate,
        useAiVision: body.use_ai_vision,
        wsRoot: appState.folderUtama,
      });
      kirimJson(res, 200, job);
    })
  );

  router.post(
    "/api/campaigns/:id/bank/smart-upload/finalize",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const body = parseWithSchema(smartFinalizeSchema, req.body || {});
      const job = await finalizeUploadSmartBatch({
        campaignId: cid,
        batchId: body.batch_id,
        useAiVision: body.use_ai_vision,
      });
      kirimJson(res, 200, job);
    })
  );

  router.get(
    "/api/campaigns/:id/bank/smart-jobs/:batchId",
    asyncHandler((req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const batchId = String(req.params.batchId || "");
      kirimJson(res, 200, getSmartImportJob(cid, batchId));
    })
  );

  router.delete(
    "/api/campaigns/:id/bank/smart-jobs/:batchId",
    asyncHandler((req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const batchId = String(req.params.batchId || "");
      discardSmartImportJob(cid, batchId, appState.folderUtama);
      kirimJson(res, 200, { ok: true });
    })
  );

  router.get(
    "/api/campaigns/:id/bank/staging/preview",
    asyncHandler((req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const batchId = getQueryString(req.query.batch_id) || "";
      const itemId = getQueryString(req.query.item_id) || "";
      const kind = getQueryString(req.query.kind) === "audio" ? "audio" : "thumb";
      const filePath = resolveStagingPreviewFile({
        campaignId: cid,
        batchId,
        itemId,
        kind,
        wsRoot: appState.folderUtama,
      });
      res.setHeader("Cache-Control", "private, max-age=300");
      res.sendFile(filePath);
    })
  );

  router.post(
    "/api/campaigns/:id/bank/smart-commit",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const body = parseWithSchema(smartCommitSchema, req.body || {});
      const result = await withProjectLock(`camp:${cid}`, () =>
        commitSmartImportBatch({
          campaignId: cid,
          batchId: body.batch_id,
          decisions: body.decisions,
          skipDuplicate: body.skip_duplicate,
          wsRoot: appState.folderUtama,
        })
      );
      let strippedCount = 0;
      const committedVideos = result.committed_video_paths || [];
      if (committedVideos.length > 0) {
        const cfg = loadCampaignConfig(cid, appState.folderUtama);
        if (cfg.bisukan_audio_footage !== false) {
          for (const vp of committedVideos) {
            const st = await stripAudioFromVideoLossless(vp);
            if (st.stripped) strippedCount++;
          }
        }
      }
      kirimJson(res, 200, { ok: true, ...result, stripped_videos_count: strippedCount });
    })
  );

  router.post(
    "/api/campaigns/:id/videos",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const body = parseWithSchema(createVideoSchema, req.body);
      const created = await withProjectLock(`camp:${cid}`, () =>
        createVideoUnitFromEntries(
          {
            campaignId: cid,
            title: body.title,
            voEntryId: body.vo_entry_id,
            detailEntryIds: body.detail_entry_ids || [],
            demoEntryIds: body.demo_entry_ids || [],
            umumEntryIds: body.umum_entry_ids || [],
            notes: body.notes,
          },
          appState.folderUtama,
          appState.folderOutput
        )
      );
      kirimJson(res, 200, created);
    })
  );

  router.post(
    "/api/campaigns/:id/videos/auto-pair/preview",
    asyncHandler((req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const body = parseWithSchema(autoPairSchema, req.body || {});
      const preview = previewAutoPair(
        {
          campaignId: cid,
          minDetail: body.min_detail,
          minDemo: body.min_demo,
          rasioDurasiMin: body.rasio_durasi_min,
          wajibDetailDanDemo: body.wajib_detail_dan_demo,
          maksVideo: body.maks_video,
        },
        appState.folderUtama
      );
      kirimJson(res, 200, preview);
    })
  );

  router.post(
    "/api/campaigns/:id/videos/auto-pair",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const body = parseWithSchema(autoPairSchema, req.body || {});
      const result = await withProjectLock(`camp:${cid}`, () =>
        autoPairVideos(
          {
            campaignId: cid,
            minDetail: body.min_detail,
            minDemo: body.min_demo,
            rasioDurasiMin: body.rasio_durasi_min,
            wajibDetailDanDemo: body.wajib_detail_dan_demo,
            maksVideo: body.maks_video,
          },
          appState.folderUtama,
          appState.folderOutput
        )
      );
      kirimJson(res, 200, result);
    })
  );

  router.post(
    "/api/campaigns/:id/videos/reorder",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const body = parseWithSchema(reorderSchema, req.body);
      const videos = await withProjectLock(`camp:${cid}`, () =>
        reorderCampaignVideos(cid, body.video_ids, appState.folderUtama, appState.folderOutput)
      );
      kirimJson(res, 200, { videos });
    })
  );

  router.patch(
    "/api/campaigns/:id/videos/:vid",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const vid = String(req.params.vid || "");
      const body = (req.body || {}) as Record<string, any>;
      const updated = await withProjectLock(`camp:${cid}`, () =>
        updateVideoUnitMeta(cid, vid, body, appState.folderUtama, appState.folderOutput)
      );
      kirimJson(res, 200, updated);
    })
  );

  router.post(
    "/api/campaigns/:id/videos/:vid/hook-variants",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const vid = String(req.params.vid || "");
      const body = parseWithSchema(hookVariantsSchema, req.body || {});
      const created = await withProjectLock(`camp:${cid}`, () =>
        createHookVariants(
          {
            campaignId: cid,
            sourceVideoId: vid,
            count: body.count,
            variants: body.variants,
          },
          appState.folderUtama,
          appState.folderOutput
        )
      );
      kirimJson(res, 200, { ok: true, created });
    })
  );

  router.post(
    "/api/campaigns/:id/videos/:vid/assets",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const vid = String(req.params.vid || "");
      const body = parseWithSchema(addAssetsSchema, req.body);
      const updated = await withProjectLock(`camp:${cid}`, () =>
        addAvailableAssetsToVideo(
          { campaignId: cid, videoId: vid, entryIds: body.entry_ids },
          appState.folderUtama,
          appState.folderOutput
        )
      );
      kirimJson(res, 200, updated);
    })
  );

  router.delete(
    "/api/campaigns/:id/videos/:vid",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const vid = String(req.params.vid || "");
      const resDel = await withProjectLock(`camp:${cid}`, () =>
        releaseOrDeleteVideoUnit(cid, vid, appState.folderUtama)
      );
      kirimJson(res, 200, { ok: true, ...resDel });
    })
  );

  router.get(
    "/api/campaigns/:id/videos/:vid/neighbors",
    asyncHandler((req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const vid = String(req.params.vid || "");
      kirimJson(
        res,
        200,
        getVideoNeighbors(cid, vid, appState.folderUtama, appState.folderOutput)
      );
    })
  );

  router.post(
    "/api/campaigns/:id/videos/:vid/export-package",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const vid = String(req.params.vid || "");
      const body = parseWithSchema(exportPackageSchema, req.body || {});
      const pkg = await withProjectLock(`camp:${cid}`, () =>
        exportVideoPaketSiapUpload({
          campaignId: cid,
          videoId: vid,
          platformOverride: body.platform_target || null,
          wsRoot: appState.folderUtama,
          outputDir: appState.folderOutput,
        })
      );
      kirimJson(res, 200, pkg);
    })
  );

  router.get(
    "/api/campaigns/:id/videos/:vid/export-package/cover",
    asyncHandler((req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const vid = String(req.params.vid || "");
      const platform = getQueryString(req.query.platform) || "universal";
      const coverPath = getVideoPaketCoverPath(cid, vid, platform, appState.folderUtama);
      if (!coverPath) {
        kirimJson(res, 404, { error: "Cover thumbnail belum tersedia." });
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.sendFile(coverPath);
    })
  );

  router.get(
    "/api/campaigns/:id/videos/:vid/export-package/download",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const vid = String(req.params.vid || "");
      const platform = getQueryString(req.query.platform) || "universal";
      const entries = resolveVideoPaketZipEntries(
        cid,
        vid,
        platform,
        appState.folderUtama,
        appState.folderOutput
      );
      if (!entries.length) {
        kirimJson(res, 404, { error: "Paket upload belum tersedia. Buat paket terlebih dahulu." });
        return;
      }
      const zipName = `${slugAman(vid, vid)}_${slugAman(platform, "universal")}_paket.zip`;
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${zipName}"`);
      res.setHeader("Cache-Control", "no-store");
      if (req.method === "HEAD") {
        res.status(200).end();
        return;
      }
      res.status(200);
      await streamZipStoreArchive(entries, res);
      res.end();
    })
  );

  router.post(
    "/api/campaigns/:id/videos/:vid/export-multi-platform",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const vid = String(req.params.vid || "");
      const body = parseWithSchema(multiPlatformExportSchema, req.body || {});
      const result = await withProjectLock(`camp:${cid}`, () =>
        exportVideoMultiPlatform({
          campaignId: cid,
          videoId: vid,
          platforms: body.platforms,
          wsRoot: appState.folderUtama,
          outputDir: appState.folderOutput,
        })
      );
      kirimJson(res, 200, result);
    })
  );

  router.get(
    "/api/campaigns/:id/videos/:vid/export-multi-platform/download",
    asyncHandler(async (req: Request, res: Response) => {
      const cid = String(req.params.id || "");
      const vid = String(req.params.vid || "");
      const entries = resolveMultiPlatformZipEntries(cid, vid, appState.folderUtama);
      if (!entries.length) {
        kirimJson(res, 404, { error: "Hasil ekspor multi-platform belum tersedia." });
        return;
      }
      const zipName = `${slugAman(vid, vid)}_multi_platform.zip`;
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${zipName}"`);
      res.setHeader("Cache-Control", "no-store");
      if (req.method === "HEAD") {
        res.status(200).end();
        return;
      }
      res.status(200);
      await streamZipStoreArchive(entries, res);
      res.end();
    })
  );

  return router;
}
