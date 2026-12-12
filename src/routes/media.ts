import { Router, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  EKSTENSI_AUDIO,
  EKSTENSI_SKRIP,
  EKSTENSI_VIDEO,
  buatKonfigurasiDefault,
  terapkanOverride,
  terapkanPresetKualitas,
  terapkanPresetRitme,
} from "../config.js";
import {
  daftarKandidatSlot,
  eksporFinal,
  eksporPreviewCepat,
  gantiKlipSlot,
  hapusSlot,
  kunciSlot,
  perbaruiOverlayRencana,
  pindahSlot,
  rehitungTimelineSlot,
  ubahMulaiDanDurasiSlot,
  validasiSinkronDanAlur,
} from "../edl.js";
import {
  ambilThumbnailSlot,
  cleanupWebThumbCache,
  durasiFile,
  rapikanAudioVoOtomatis,
  stripAudioFromVideoLossless,
} from "../ffmpeg.js";
import { analisisNarasi, type TranskripMeta } from "../narration.js";
import { jalankanPipeline } from "../pipeline.js";
import {
  bacaSkripNarasi,
  bersihkanNamaFile,
  cariFileMedia,
  muatInfoProyek,
  muatRencana,
  pathOutputProyek,
  selesaikanAudio,
  simpanRencana,
  terapkanPresetProyek,
} from "../project.js";
import {
  getStudioSettings,
  listCampaignVideos,
  markProyekKeyConsumed,
  resolveVideoOutputPath,
  syncEditorMediaToCampaignVideo,
} from "../studio_manager.js";
import type { AssetBucket, Rencana } from "../types.js";
import {
  assertPathInside,
  atomicWriteFileSync,
  streamRequestToTempFile,
} from "../utils/fs_safe.js";
import {
  AppError,
  asyncHandler,
  getQueryString,
  kirimJson,
  parseWithSchema,
} from "../utils/http.js";
import {
  appState,
  kirimFileMedia,
  liveTaskProgress,
  lockKeyForProyek,
  muatProyekRencana,
  ringkasanMediaProyek,
  selesaikanProyek,
  setLiveProgress,
  withProjectLock,
} from "../app_state.js";

const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

const deleteMediaSchema = z.object({
  proyek: z.string().min(1),
  nama: z.string().min(1),
});

const skripSchema = z.object({
  proyek: z.string().min(1),
  teks: z.string().default(""),
});

const analisisSchema = z.object({
  proyek: z.string().min(1),
  ekspor_otomatis: z.boolean().optional(),
});

const slotGantiSchema = z.object({
  proyek: z.string().min(1),
  slot_indeks: z.coerce.number().int().min(0),
  video_id: z.coerce.number().int().min(0),
  sumber_mulai: z.coerce.number().min(0),
  sumber_durasi: z.coerce.number().positive().nullable().optional(),
  alasan: z.string().nullable().optional(),
});

const slotWaktuSchema = z.object({
  proyek: z.string().min(1),
  slot_indeks: z.coerce.number().int().min(0),
  sumber_mulai: z.coerce.number().min(0).nullable().optional(),
  durasi: z.coerce.number().positive().nullable().optional(),
  peran_alur: z.enum(["Hook", "Masalah", "Solusi", "Bukti", "Keinginan", "CTA"]).nullable().optional(),
});

const slotPindahSchema = z.object({
  proyek: z.string().min(1),
  dari_indeks: z.coerce.number().int().min(0),
  ke_indeks: z.coerce.number().int().min(0),
});

const slotHapusSchema = z.object({
  proyek: z.string().min(1),
  slot_indeks: z.coerce.number().int().min(0),
});

const slotKunciSchema = z.object({
  proyek: z.string().min(1),
  slot_indeks: z.coerce.number().int().min(0),
  terkunci: z.boolean().optional(),
});

const overlaySchema = z.object({
  proyek: z.string().min(1),
  hook_text: z.string().nullable().optional(),
  cta_text: z.string().nullable().optional(),
  cta_alasan: z.string().nullable().optional(),
  cta_alasan_aktif: z.boolean().optional(),
  strategi_cta: z.any().optional(),
  cta_gaya_visual: z.any().optional(),
  cta_jenis: z.any().optional(),
  cta_posisi: z.any().optional(),
  cta_warna_tema: z.any().optional(),
  cta_ikon: z.any().optional(),
  cta_animasi: z.any().optional(),
  cta_sfx_preset: z.any().optional(),
  platform_target: z.any().optional(),
  hook_aktif: z.boolean().optional(),
  cta_aktif: z.boolean().optional(),
  subtitle_aktif: z.boolean().optional(),
  subtitle_ukuran_font: z.coerce.number().optional(),
  subtitle_posisi: z.any().optional(),
  font_gaya: z.any().optional(),
  watermark_text: z.string().optional(),
  watermark_posisi: z.any().optional(),
  bgm_aktif: z.boolean().optional(),
  bgm_volume: z.coerce.number().optional(),
  sfx_aktif: z.boolean().optional(),
  progress_bar_aktif: z.boolean().optional(),
  proof_callout_aktif: z.boolean().optional(),
  hook_warna_tekanan: z.any().optional(),
  hook_animasi_mode: z.any().optional(),
  hook_gaya_teks: z.any().optional(),
  strategi_hook: z.any().optional(),
  mode_bingkai: z.any().optional(),
  gaya_edit: z.any().optional(),
  profil_warna: z.any().optional(),
  transisi_gaya: z.any().optional(),
  efek_vignette: z.boolean().optional(),
  vo_mastering: z.boolean().optional(),
  promo_badge_text: z.string().nullable().optional(),
  variasi_anti_duplikat: z.boolean().optional(),
  seamless_loop: z.boolean().optional(),
  subtitle_highlight_bukti: z.boolean().optional(),
  efek_layout_bukti: z.any().optional(),
  efek_spotlight_bukti: z.boolean().optional(),
  auto_trim_edge_blur: z.boolean().optional(),
});

const proyekBodySchema = z.object({
  proyek: z.string().min(1),
});

export function createRawMediaUploadRouter(): Router {
  const router = Router();

  router.post(
    "/api/media/upload",
    asyncHandler(async (req: Request, res: Response) => {
      const proyekQ = getQueryString(req.query.proyek);
      const jenis = (getQueryString(req.query.jenis) || "video").toLowerCase();
      const namaRaw = getQueryString(req.query.nama) || "upload.bin";
      let namaAman = bersihkanNamaFile(namaRaw, "upload.bin");
      const ext = path.extname(namaAman.toLowerCase());

      if (jenis === "audio" && !EKSTENSI_AUDIO.has(ext)) {
        throw new AppError(`Ekstensi audio tidak didukung: ${ext}`, 400);
      }
      if (jenis === "video" && !EKSTENSI_VIDEO.has(ext)) {
        throw new AppError(`Ekstensi video tidak didukung: ${ext}`, 400);
      }
      if (jenis === "skrip") {
        if (!EKSTENSI_SKRIP.has(ext)) {
          throw new AppError(`Ekstensi skrip tidak didukung: ${ext}`, 400);
        }
        if (ext === ".txt") {
          namaAman = "skrip.txt";
        }
      }

      const bucketHintRaw = (getQueryString(req.query.bucket) || "").toLowerCase();
      const bucketHint: AssetBucket | undefined =
        bucketHintRaw === "detail" || bucketHintRaw === "demo" || bucketHintRaw === "umum"
          ? bucketHintRaw
          : undefined;

      const { folder, proyekKey } = selesaikanProyek(proyekQ);
      const tujuan = assertPathInside(path.join(folder, namaAman), folder, "Berkas unggahan");
      const tmpDest = path.join(
        folder,
        `.upload_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.tmp`
      );

      const streamed = await streamRequestToTempFile(req, tmpDest, MAX_UPLOAD_BYTES);

      try {
        await withProjectLock(lockKeyForProyek(proyekKey), async () => {
          fs.renameSync(streamed.tempPath, tujuan);
          try {
            if (proyekKey.startsWith("c:")) {
              await syncEditorMediaToCampaignVideo({
                proyekKey,
                action: "upload",
                filename: namaAman,
                bucketHint,
                hash: streamed.sha256,
                sizeBytes: streamed.sizeBytes,
                wsRoot: appState.folderUtama,
              });
            } else if (jenis === "video") {
              await stripAudioFromVideoLossless(tujuan);
            }
          } catch (err) {
            if (fs.existsSync(tujuan)) fs.unlinkSync(tujuan);
            throw err;
          }
        });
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

      kirimJson(res, 200, { ok: true, file: namaAman, ukuran: streamed.sizeBytes });
    })
  );

  return router;
}

export function createEditorMediaRouter(): Router {
  const router = Router();

  router.get(
    "/api/rencana",
    asyncHandler(async (req: Request, res: Response) => {
      const proyekQ = getQueryString(req.query.proyek);
      const payload = await withProjectLock(lockKeyForProyek(proyekQ), async () => {
        const { nama, folder, campaignId, videoId } = selesaikanProyek(proyekQ);
        const media = await ringkasanMediaProyek(folder);
        let hasOutput: boolean;
        let outputFile: string | null;
        if (campaignId && videoId) {
          const unit = listCampaignVideos(
            campaignId,
            appState.folderUtama,
            appState.folderOutput
          ).find((v) => v.id === videoId);
          hasOutput = Boolean(unit?.has_output);
          outputFile = unit?.output_file || null;
        } else {
          const pOut = pathOutputProyek(nama, folder, appState.folderOutput, null, null);
          const pLokal = path.join(folder, `hasil_${nama}.mp4`);
          const found = fs.existsSync(pOut) ? pOut : fs.existsSync(pLokal) ? pLokal : null;
          hasOutput = Boolean(found);
          outputFile = found ? path.basename(found) : null;
        }
        const rencanaPath = path.join(folder, "rencana.json");
        if (!fs.existsSync(rencanaPath)) {
          return {
            proyek: nama,
            has_rencana: false,
            has_output: hasOutput,
            output_file: outputFile,
            media,
            rencana: null,
            validasi: null,
          };
        }
        try {
          const rencana = muatRencana(rencanaPath);
          return {
            proyek: nama,
            has_rencana: true,
            has_output: hasOutput,
            output_file: outputFile,
            media,
            rencana,
            validasi: validasiSinkronDanAlur(rencana),
          };
        } catch (err: any) {
          return {
            proyek: nama,
            has_rencana: false,
            has_output: hasOutput,
            output_file: outputFile,
            media,
            rencana: null,
            validasi: null,
            rencana_usang_error: String(err?.message || err),
          };
        }
      });
      kirimJson(res, 200, payload);
    })
  );

  router.get(
    "/api/kandidat",
    asyncHandler(async (req: Request, res: Response) => {
      const proyekQ = getQueryString(req.query.proyek);
      const slotI = parseInt(getQueryString(req.query.slot) || "0", 10);
      const payload = await withProjectLock(lockKeyForProyek(proyekQ), () => {
        const { rencana } = muatProyekRencana(proyekQ);
        return daftarKandidatSlot(rencana, slotI);
      });
      kirimJson(res, 200, payload);
    })
  );

  router.get(
    "/api/thumb",
    asyncHandler(async (req: Request, res: Response) => {
      const proyekQ = getQueryString(req.query.proyek);
      const vidId = parseInt(getQueryString(req.query.video_id) || "0", 10);
      const tDtk = parseFloat(getQueryString(req.query.t) || "0");
      const { folder, rencana } = await withProjectLock(lockKeyForProyek(proyekQ), () =>
        muatProyekRencana(proyekQ)
      );
      const sumber = (rencana.video_sumber || []).find((v) => Number(v.id) === vidId);
      if (!sumber) {
        kirimJson(res, 404, { error: "Video tidak ditemukan" });
        return;
      }
      const jpg = await ambilThumbnailSlot(sumber.path, tDtk, folder);
      cleanupWebThumbCache(folder, 250);
      kirimFileMedia(req, res, jpg);
    })
  );

  router.get(
    "/api/video",
    asyncHandler(async (req: Request, res: Response) => {
      const proyekQ = getQueryString(req.query.proyek);
      const jenis = getQueryString(req.query.jenis) || "preview";
      const resolved = selesaikanProyek(proyekQ);

      let pVid: string;
      if (jenis === "preview") {
        pVid = path.join(resolved.folder, "_laporan", "preview_cepat.mp4");
      } else if (jenis === "final") {
        const pOut = pathOutputProyek(
          resolved.nama,
          resolved.folder,
          appState.folderOutput,
          null,
          resolved.campaignSubdir
        );
        const pLokal = path.join(resolved.folder, `hasil_${resolved.nama}.mp4`);
        if (fs.existsSync(pOut)) {
          pVid = pOut;
        } else if (resolved.campaignId && resolved.videoId) {
          const unit = listCampaignVideos(
            resolved.campaignId,
            appState.folderUtama,
            appState.folderOutput
          ).find((v) => v.id === resolved.videoId);
          pVid = unit?.output_path && fs.existsSync(unit.output_path) ? unit.output_path : pLokal;
        } else {
          pVid = pLokal;
        }
      } else if (jenis === "file") {
        const namaFile = bersihkanNamaFile(getQueryString(req.query.file) || "", "");
        if (!namaFile) {
          throw new AppError("Parameter file kosong", 400);
        }
        const outDirCamp = resolved.campaignSubdir
          ? path.join(appState.folderOutput, resolved.campaignSubdir)
          : appState.folderOutput;
        const kandidatOut = outDirCamp ? path.join(outDirCamp, namaFile) : "";
        const kandidatLokal = path.join(resolved.folder, namaFile);
        pVid = kandidatOut && fs.existsSync(kandidatOut) ? kandidatOut : kandidatLokal;
      } else if (jenis === "vo") {
        const rencanaPath = path.join(resolved.folder, "rencana.json");
        let audioTarget = "";
        if (fs.existsSync(rencanaPath)) {
          try {
            const rawRencana = JSON.parse(fs.readFileSync(rencanaPath, "utf8")) as Partial<Rencana>;
            if (rawRencana.audio && fs.existsSync(rawRencana.audio)) {
              audioTarget = rawRencana.audio;
            }
          } catch {
            // fallback to raw media audio
          }
        }
        if (!audioTarget) {
          const media = cariFileMedia(resolved.folder);
          if (!media.audio.length) {
            kirimJson(res, 404, { error: "Audio VO tidak ada" });
            return;
          }
          audioTarget = media.audio[0];
        }
        pVid = audioTarget;
      } else {
        const { rencana } = await withProjectLock(lockKeyForProyek(proyekQ), () =>
          muatProyekRencana(proyekQ)
        );
        const vidId = parseInt(getQueryString(req.query.video_id) || "0", 10);
        const sumber = (rencana.video_sumber || []).find((v) => Number(v.id) === vidId);
        if (!sumber) {
          kirimJson(res, 404, { error: "Video sumber tidak ada" });
          return;
        }
        pVid = sumber.path;
      }

      const wantDownload = getQueryString(req.query.download) === "1";
      const downloadName = wantDownload
        ? getQueryString(req.query.filename) || path.basename(pVid || "video.mp4")
        : null;
      kirimFileMedia(req, res, pVid, downloadName);
    })
  );

  router.post(
    "/api/media/hapus",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(deleteMediaSchema, req.body);
      await withProjectLock(lockKeyForProyek(body.proyek), async () => {
        const { folder, proyekKey } = selesaikanProyek(body.proyek);
        const namaFile = bersihkanNamaFile(body.nama, "");
        if (namaFile) {
          const folderAbs = path.resolve(folder);
          const target = assertPathInside(path.join(folderAbs, namaFile), folderAbs, "File media");
          if (fs.existsSync(target) && fs.statSync(target).isFile()) {
            fs.unlinkSync(target);
            await syncEditorMediaToCampaignVideo({
              proyekKey,
              action: "delete",
              filename: namaFile,
              wsRoot: appState.folderUtama,
            });
            const rencanaPath = path.join(folderAbs, "rencana.json");
            if (fs.existsSync(rencanaPath)) {
              try {
                const raw = JSON.parse(fs.readFileSync(rencanaPath, "utf8")) as Partial<Rencana>;
                const ext = path.extname(namaFile.toLowerCase());
                const isAudio = EKSTENSI_AUDIO.has(ext);
                const audioStale =
                  isAudio &&
                  (!raw.audio ||
                    path.resolve(raw.audio) === target ||
                    !fs.existsSync(raw.audio) ||
                    path.resolve(raw.audio).startsWith(path.join(folderAbs, "_cache") + path.sep) ||
                    cariFileMedia(folderAbs).audio.length === 0);
                const videoUsed =
                  EKSTENSI_VIDEO.has(ext) &&
                  ((raw.video_sumber || []).some((v) => path.resolve(v.path) === target) ||
                    (raw.slot || []).some((s) => path.resolve(s.video_path) === target));
                if (audioStale || videoUsed) {
                  fs.unlinkSync(rencanaPath);
                }
              } catch {
                fs.unlinkSync(rencanaPath);
              }
            }
          }
        }
      });
      kirimJson(res, 200, { ok: true });
    })
  );

  router.post(
    "/api/skrip",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(skripSchema, req.body);
      await withProjectLock(lockKeyForProyek(body.proyek), () => {
        const { folder } = selesaikanProyek(body.proyek);
        atomicWriteFileSync(path.join(folder, "skrip.txt"), body.teks, "utf8");
      });
      kirimJson(res, 200, { ok: true });
    })
  );

  router.post(
    "/api/vo/transkrip",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(proyekBodySchema, req.body);
      const { folder, proyekKey } = selesaikanProyek(body.proyek);
      const folderCache = path.join(folder, "_cache");
      const cfg = buatKonfigurasiDefault();
      const infoProyek = muatInfoProyek(folder);
      if (infoProyek.preset) terapkanPresetProyek(infoProyek, infoProyek.preset);
      terapkanOverride(cfg, infoProyek.pengaturan);
      terapkanPresetRitme(cfg, cfg.ritme_editing);

      const { audio: daftarAudio } = cariFileMedia(folder);
      const fileAudioAsli = selesaikanAudio(daftarAudio, folder);
      const durAudioAsli = Number((await durasiFile(fileAudioAsli)).toFixed(4));
      const voTrim = await rapikanAudioVoOtomatis({
        fileAudio: fileAudioAsli,
        durAudio: durAudioAsli,
        folderCache,
        cfg,
      });

      const { path: skripPath, teks: skripTeks } = bacaSkripNarasi(folder);
      let transkripMeta: TranskripMeta | null = null;
      const slots = await analisisNarasi({
        fileAudio: voTrim.audioEfektif,
        durAudio: voTrim.durasiEfektif,
        cfg,
        infoProyek,
        skripTeks,
        skripPath,
        folderCache,
        voKeepSegments: voTrim.keepSegments,
        onTranskripInfo: (meta) => {
          transkripMeta = meta;
        },
      });

      const metaObj = transkripMeta as TranskripMeta | null;
      const teksGabung =
        metaObj?.teks_transkrip_vo ||
        slots
          .map((s) => String(s.teks_asli || "").trim())
          .filter(Boolean)
          .join(" ");

      const rencanaPath = path.join(folder, "rencana.json");
      if (fs.existsSync(rencanaPath)) {
        await withProjectLock(lockKeyForProyek(proyekKey), () => {
          try {
            const rencana = muatRencana(rencanaPath);
            if (!rencana.ringkasan) rencana.ringkasan = {};
            if (metaObj) {
              rencana.ringkasan.transkrip_status = metaObj.status;
              rencana.ringkasan.transkrip_sumber = metaObj.sumber;
              rencana.ringkasan.transkrip_peringatan = metaObj.peringatan;
              rencana.ringkasan.transkrip_kemiripan_skrip = metaObj.kemiripan_skrip;
              rencana.ringkasan.transkrip_vo_teks = teksGabung;
            }
            if (rencana.slot.length === slots.length) {
              rencana.slot = rencana.slot.map((s, idx) => ({
                ...s,
                teks_asli: slots[idx]?.teks_asli ?? s.teks_asli,
                teks_terjemahan: slots[idx]?.teks_terjemahan || s.teks_terjemahan,
                kata: slots[idx]?.kata || s.kata,
                peran_alur: slots[idx]?.peran_alur || s.peran_alur,
                metode_peran: slots[idx]?.metode_peran || s.metode_peran,
                label_bukti: slots[idx]?.label_bukti || s.label_bukti,
                overlay: {
                  ...s.overlay,
                  subtitle: rencana.overlay?.subtitle_aktif ? (slots[idx]?.teks_asli ?? null) : null,
                },
              }));
            }
            rehitungTimelineSlot(rencana, buatKonfigurasiDefault(rencana.pengaturan));
            simpanRencana(rencana, rencanaPath);
          } catch {
            // ignore if rencana does not exist or is incomplete
          }
        });
      }

      kirimJson(res, 200, {
        ok: true,
        teks_transkrip: teksGabung,
        sumber: metaObj?.sumber || "tanpa_teks",
        status: metaObj?.status || "tanpa_teks",
        kemiripan_skrip: metaObj?.kemiripan_skrip ?? null,
        peringatan: metaObj?.peringatan ?? null,
        segmen: slots.map((s) => ({
          mulai: s.mulai,
          akhir: s.akhir,
          teks: String(s.teks_asli || ""),
          peran_alur: s.peran_alur || undefined,
        })),
      });
    })
  );

  router.get("/api/analisis/progress", (req: Request, res: Response) => {
    const proyekQ = getQueryString(req.query.proyek) || "";
    const st = liveTaskProgress.get(proyekQ) || {
      active: false,
      step: "",
      pct: 0,
      updated_at: 0,
    };
    kirimJson(res, 200, st);
  });

  router.post(
    "/api/analisis",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(analisisSchema, req.body);
      const resolved = selesaikanProyek(body.proyek);
      const proyekKeyForProg = resolved.proyekKey;
      try {
        const eksporOtomatis =
          body.ekspor_otomatis !== undefined ? body.ekspor_otomatis : true;
        const studioCfg = getStudioSettings(appState.folderUtama);
        const cliOv: Record<string, any> = {
          workspace_proyek: appState.folderUtama,
          render_quality_preset: studioCfg.render_quality_preset,
          jumlah_worker_render: studioCfg.jumlah_worker_render,
          output_naming_format: studioCfg.output_naming_format,
        };
        if (appState.folderOutput) {
          cliOv.folder_output = appState.folderOutput;
        }
        const outTarget = resolved.campaignSubdir
          ? resolveVideoOutputPath(
              resolved.proyekKey,
              appState.folderUtama,
              appState.folderOutput
            )
          : undefined;

        setLiveProgress(proyekKeyForProg, true, "Memulai pemrosesan video...", 5);
        const hasil = await jalankanPipeline({
          folderProyek: resolved.folder,
          cfg: buatKonfigurasiDefault(),
          cliOverrides: cliOv,
          hanyaRencana: !eksporOtomatis,
          output: outTarget,
          onProgress: (step, pct) => {
            setLiveProgress(proyekKeyForProg, true, step, pct);
          },
        });
        const outP = hasil.output_path;
        if (eksporOtomatis && outP) {
          setLiveProgress(
            proyekKeyForProg,
            true,
            "Mengunci bahan agar tidak dipakai ulang...",
            96
          );
          await withProjectLock(lockKeyForProyek(proyekKeyForProg), () =>
            markProyekKeyConsumed(resolved.proyekKey, outP, appState.folderUtama)
          );
        }
        setLiveProgress(proyekKeyForProg, false, "Selesai", 100);
        kirimJson(res, 200, {
          ok: true,
          waktu_detik: hasil.waktu_detik || 0,
          output_path: outP,
          output_file: outP ? path.basename(outP) : null,
        });
      } catch (err) {
        setLiveProgress(proyekKeyForProg, false, "Gagal", 0);
        throw err;
      }
    })
  );

  router.post(
    "/api/slot/ganti",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(slotGantiSchema, req.body);
      const validasi = await withProjectLock(lockKeyForProyek(body.proyek), () => {
        const { rencanaPath, rencana } = muatProyekRencana(body.proyek);
        gantiKlipSlot(rencana, {
          slotIdx: body.slot_indeks,
          videoId: body.video_id,
          sumberMulai: body.sumber_mulai,
          sumberDurasi: body.sumber_durasi ?? null,
          alasan: body.alasan ?? null,
        });
        simpanRencana(rencana, rencanaPath);
        return validasiSinkronDanAlur(rencana);
      });
      kirimJson(res, 200, { ok: true, validasi });
    })
  );

  router.post(
    "/api/slot/waktu",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(slotWaktuSchema, req.body);
      const validasi = await withProjectLock(lockKeyForProyek(body.proyek), () => {
        const { rencanaPath, rencana } = muatProyekRencana(body.proyek);
        ubahMulaiDanDurasiSlot(rencana, {
          slotIdx: body.slot_indeks,
          sumberMulai: body.sumber_mulai ?? null,
          durasiSlot: body.durasi ?? null,
          peranAlur: body.peran_alur ?? null,
        });
        simpanRencana(rencana, rencanaPath);
        return validasiSinkronDanAlur(rencana);
      });
      kirimJson(res, 200, { ok: true, validasi });
    })
  );

  router.post(
    "/api/slot/pindah",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(slotPindahSchema, req.body);
      const validasi = await withProjectLock(lockKeyForProyek(body.proyek), () => {
        const { rencanaPath, rencana } = muatProyekRencana(body.proyek);
        pindahSlot(rencana, body.dari_indeks, body.ke_indeks);
        simpanRencana(rencana, rencanaPath);
        return validasiSinkronDanAlur(rencana);
      });
      kirimJson(res, 200, { ok: true, validasi });
    })
  );

  router.post(
    "/api/slot/hapus",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(slotHapusSchema, req.body);
      const validasi = await withProjectLock(lockKeyForProyek(body.proyek), () => {
        const { rencanaPath, rencana } = muatProyekRencana(body.proyek);
        hapusSlot(rencana, body.slot_indeks);
        simpanRencana(rencana, rencanaPath);
        return validasiSinkronDanAlur(rencana);
      });
      kirimJson(res, 200, { ok: true, validasi });
    })
  );

  router.post(
    "/api/slot/kunci",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(slotKunciSchema, req.body);
      await withProjectLock(lockKeyForProyek(body.proyek), () => {
        const { rencanaPath, rencana } = muatProyekRencana(body.proyek);
        kunciSlot(rencana, body.slot_indeks, body.terkunci ?? true);
        simpanRencana(rencana, rencanaPath);
      });
      kirimJson(res, 200, { ok: true });
    })
  );

  router.post(
    "/api/overlay",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(overlaySchema, req.body);
      const validasi = await withProjectLock(lockKeyForProyek(body.proyek), () => {
        const { rencanaPath, rencana } = muatProyekRencana(body.proyek);
        perbaruiOverlayRencana(rencana, {
          hookText: body.hook_text,
          ctaText: body.cta_text,
          ctaAlasan: body.cta_alasan,
          ctaAlasanAktif: body.cta_alasan_aktif,
          strategiCta: body.strategi_cta,
          ctaGayaVisual: body.cta_gaya_visual,
          ctaJenis: body.cta_jenis,
          ctaPosisi: body.cta_posisi,
          ctaWarnaTema: body.cta_warna_tema,
          ctaIkon: body.cta_ikon,
          ctaAnimasi: body.cta_animasi,
          ctaSfxPreset: body.cta_sfx_preset,
          platformTarget: body.platform_target,
          hookAktif: body.hook_aktif,
          ctaAktif: body.cta_aktif,
          subtitleAktif: body.subtitle_aktif,
          subtitleUkuranFont: body.subtitle_ukuran_font,
          subtitlePosisi: body.subtitle_posisi,
          fontGaya: body.font_gaya,
          watermarkText: body.watermark_text,
          watermarkPosisi: body.watermark_posisi,
          bgmAktif: body.bgm_aktif,
          bgmVolume: body.bgm_volume,
          sfxAktif: body.sfx_aktif,
          progressBarAktif: body.progress_bar_aktif,
          proofCalloutAktif: body.proof_callout_aktif,
          hookWarnaTekanan: body.hook_warna_tekanan,
          hookAnimasiMode: body.hook_animasi_mode,
          hookGayaTeks: body.hook_gaya_teks,
          strategiHook: body.strategi_hook,
          modeBingkai: body.mode_bingkai,
          gayaEdit: body.gaya_edit,
          profilWarna: body.profil_warna,
          transisiGaya: body.transisi_gaya,
          efekVignette: body.efek_vignette,
          voMastering: body.vo_mastering,
          promoBadgeText: body.promo_badge_text,
          variasiAntiDuplikat: body.variasi_anti_duplikat,
          seamlessLoop: body.seamless_loop,
          subtitleHighlightBukti: body.subtitle_highlight_bukti,
          efekLayoutBukti: body.efek_layout_bukti,
          efekSpotlightBukti: body.efek_spotlight_bukti,
          autoTrimEdgeBlur: body.auto_trim_edge_blur,
        });
        simpanRencana(rencana, rencanaPath);
        return validasiSinkronDanAlur(rencana);
      });
      kirimJson(res, 200, { ok: true, validasi });
    })
  );

  router.post(
    "/api/preview",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(proyekBodySchema, req.body);
      const resolved = selesaikanProyek(body.proyek);
      const proyekKeyForProg = resolved.proyekKey;
      try {
        setLiveProgress(proyekKeyForProg, true, "Menyiapkan pratinjau cepat...", 30);
        const { folder, rencana } = await withProjectLock(
          lockKeyForProyek(proyekKeyForProg),
          () => muatProyekRencana(body.proyek)
        );
        setLiveProgress(proyekKeyForProg, true, "Merender pratinjau cepat...", 65);
        const hasil = await eksporPreviewCepat(rencana, folder);
        setLiveProgress(proyekKeyForProg, false, "Pratinjau selesai", 100);
        kirimJson(res, 200, hasil);
      } catch (err) {
        setLiveProgress(proyekKeyForProg, false, "Gagal", 0);
        throw err;
      }
    })
  );

  router.post(
    "/api/ekspor",
    asyncHandler(async (req: Request, res: Response) => {
      const body = parseWithSchema(proyekBodySchema, req.body);
      const resolved = selesaikanProyek(body.proyek);
      const proyekKeyForProg = resolved.proyekKey;
      try {
        setLiveProgress(proyekKeyForProg, true, "Menyiapkan video akhir...", 25);
        const { folder, rencanaPath, rencana } = await withProjectLock(
          lockKeyForProyek(proyekKeyForProg),
          () => muatProyekRencana(body.proyek)
        );
        const studioCfg = getStudioSettings(appState.folderUtama);
        rencana.pengaturan = {
          ...(rencana.pengaturan || {}),
          render_quality_preset: studioCfg.render_quality_preset,
          jumlah_worker_render: studioCfg.jumlah_worker_render,
          output_naming_format: studioCfg.output_naming_format,
        };
        const cfgQ = buatKonfigurasiDefault(rencana.pengaturan);
        terapkanPresetKualitas(cfgQ, studioCfg.render_quality_preset);
        rencana.pengaturan.lebar = cfgQ.lebar;
        rencana.pengaturan.tinggi = cfgQ.tinggi;
        rencana.pengaturan.cta_ikon_y_bawah = cfgQ.cta_ikon_y_bawah;
        const outTarget = resolved.campaignSubdir
          ? resolveVideoOutputPath(
              resolved.proyekKey,
              appState.folderUtama,
              appState.folderOutput
            )
          : pathOutputProyek(
              resolved.nama,
              folder,
              appState.folderOutput,
              null,
              resolved.campaignSubdir
            );
        setLiveProgress(proyekKeyForProg, true, "Merender & menyimpan video akhir...", 65);
        const hasil = await eksporFinal(rencana, folder, rencanaPath, outTarget);
        setLiveProgress(
          proyekKeyForProg,
          true,
          "Mengunci bahan agar tidak dipakai ulang...",
          95
        );
        await withProjectLock(lockKeyForProyek(proyekKeyForProg), () =>
          markProyekKeyConsumed(resolved.proyekKey, hasil.output_path, appState.folderUtama)
        );
        setLiveProgress(proyekKeyForProg, false, "Selesai", 100);
        kirimJson(res, 200, hasil);
      } catch (err) {
        setLiveProgress(proyekKeyForProg, false, "Gagal", 0);
        throw err;
      }
    })
  );

  return router;
}
