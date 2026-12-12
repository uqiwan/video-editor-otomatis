import { execFile } from "node:child_process";
import express, { type Request, type Response } from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  EKSTENSI_AUDIO,
  EKSTENSI_SKRIP,
  EKSTENSI_VIDEO,
  buatKonfigurasiDefault,
  resolusiOutputDefault,
  resolusiWorkspaceDefault,
  terapkanPresetKualitas,
} from "./src/config.js";

const execFileAsync = promisify(execFile);
import {
  eksporFinal,
  eksporPreviewCepat,
  daftarKandidatSlot,
  gantiKlipSlot,
  hapusSlot,
  kunciSlot,
  perbaruiOverlayRencana,
  pindahSlot,
  ubahMulaiDanDurasiSlot,
  validasiSinkronDanAlur,
} from "./src/edl.js";
import { ambilThumbnailSlot, durasiFile } from "./src/ffmpeg.js";
import { jalankanPipeline } from "./src/pipeline.js";
import {
  bacaSkripNarasi,
  bersihkanNamaFile,
  cariFileMedia,
  muatRencana,
  pathOutputProyek,
  simpanRencana,
} from "./src/project.js";
import {
  clearFinishedJobs,
  enqueueCampaignVideos,
  enqueueQueueJobs,
  getQueueState,
  initQueueWorker,
  moveQueueJob,
  pauseQueueAfterCurrent,
  removeOrSkipQueueJob,
  retryFailedJobs,
  setAntiSleepEnabled,
  setQueueOutputDir,
  startOrResumeQueue,
  subscribeQueue,
} from "./src/queue_worker.js";
import {
  addAvailableAssetsToVideo,
  archiveOrDeleteCampaign,
  autoPairVideos,
  campaignDir,
  commitPreparedUploadToBankBahan,
  createCampaign,
  createVideoUnitFromEntries,
  deleteBankBahanAsset,
  deleteProjectTemplate,
  expandAndValidateOutputDir,
  getSession,
  getStudioSettings,
  getVideoNeighbors,
  listCampaignVideos,
  listCampaigns,
  listProjectTemplates,
  loadCampaignConfig,
  loadLedger,
  markProyekKeyConsumed,
  prepareUploadToBankBahan,
  previewAutoPair,
  releaseOrDeleteVideoUnit,
  reorderCampaignVideos,
  resolveCampaignVideoOutputs,
  resolveInitialOutputDir,
  resolveProyekFolder,
  resolveVideoOutputPath,
  saveProjectTemplate,
  saveSession,
  saveStudioSettings,
  slugAman,
  summarizeCampaign,
  syncEditorMediaToCampaignVideo,
  updateCampaign,
  updateVideoUnitMeta,
} from "./src/studio_manager.js";
import type { AssetBucket, QueueMode, Rencana } from "./src/types.js";
import { streamZipStoreArchive } from "./src/zip_stream.js";

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";

const app = express();

interface AppState {
  folderUtama: string;
  folderOutput: string;
  durasiCache: Map<string, number | null>;
}

const initialWorkspaceDir = path.resolve(resolusiWorkspaceDefault());

const appState: AppState = {
  folderUtama: initialWorkspaceDir,
  folderOutput: resolveInitialOutputDir(initialWorkspaceDir),
  durasiCache: new Map<string, number | null>(),
};

let stateQueue: Promise<unknown> = Promise.resolve();
function withLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const run = stateQueue.then(() => fn());
  stateQueue = run.catch(() => undefined);
  return run;
}

const liveTaskProgress = new Map<
  string,
  { active: boolean; step: string; pct: number; updated_at: number }
>();

function setLiveProgress(proyekKey: string, active: boolean, step: string, pct: number): void {
  liveTaskProgress.set(proyekKey, {
    active,
    step,
    pct: Math.max(0, Math.min(100, Math.round(pct))),
    updated_at: Date.now(),
  });
}

async function durasiCached(pathFile: string): Promise<number | null> {
  try {
    const abs = path.resolve(pathFile);
    const st = fs.statSync(abs);
    const key = `${abs}:${st.size}:${st.mtimeMs}`;
    if (appState.durasiCache.has(key)) {
      return appState.durasiCache.get(key) ?? null;
    }
    let val: number | null = null;
    try {
      val = Number((await durasiFile(abs)).toFixed(2));
    } catch {
      val = null;
    }
    appState.durasiCache.set(key, val);
    return val;
  } catch {
    return null;
  }
}

function selesaikanProyek(namaAtauPath?: string | null): {
  nama: string;
  folder: string;
  proyekKey: string;
  campaignId: string | null;
  videoId: string | null;
  campaignSubdir: string | null;
} {
  const target = namaAtauPath ? String(namaAtauPath).trim() : "";
  if (!target) {
    throw new Error("Pilih video dari Project terlebih dahulu.");
  }
  const resolved = resolveProyekFolder(target, appState.folderUtama);
  return {
    ...resolved,
    proyekKey: target,
  };
}

function muatProyekRencana(namaAtauPath?: string | null): {
  nama: string;
  folder: string;
  rencanaPath: string;
  rencana: Rencana;
} {
  const { nama, folder } = selesaikanProyek(namaAtauPath);
  const rencanaPath = path.join(folder, "rencana.json");
  const rencana = muatRencana(rencanaPath);
  return { nama, folder, rencanaPath, rencana };
}

async function ringkasanMediaProyek(folder: string) {
  const { audio: audioFiles, video: videoFiles } = cariFileMedia(folder);
  const audio = await Promise.all(
    audioFiles.map(async (a) => ({
      file: path.basename(a),
      durasi: await durasiCached(a),
    }))
  );
  const video = await Promise.all(
    videoFiles.map(async (v) => ({
      file: path.basename(v),
      durasi: await durasiCached(v),
    }))
  );
  const { path: skripP, teks: skripTeks } = bacaSkripNarasi(folder);
  return {
    audio,
    video,
    skrip: {
      file: skripP ? path.basename(skripP) : null,
      teks: skripTeks,
    },
  };
}

function mimeFromPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".mp4":
    case ".m4v":
      return "video/mp4";
    case ".mov":
      return "video/quicktime";
    case ".webm":
      return "video/webm";
    case ".mkv":
      return "video/x-matroska";
    case ".avi":
      return "video/x-msvideo";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".mp3":
      return "audio/mpeg";
    case ".wav":
      return "audio/wav";
    case ".m4a":
      return "audio/mp4";
    case ".aac":
      return "audio/aac";
    case ".ogg":
      return "audio/ogg";
    case ".flac":
      return "audio/flac";
    default:
      return "application/octet-stream";
  }
}

function kirimJson(res: Response, status: number, payload: unknown): void {
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json(payload);
}

function kirimFileMedia(
  req: Request,
  res: Response,
  pathFile: string,
  downloadFilename?: string | null
): void {
  if (!pathFile || !fs.existsSync(pathFile) || !fs.statSync(pathFile).isFile()) {
    kirimJson(res, 404, { error: "File media belum tersedia." });
    return;
  }

  const stat = fs.statSync(pathFile);
  const ukuran = stat.size;
  const ctype = mimeFromPath(pathFile);
  const rng = req.headers.range;
  const dispHeader = downloadFilename
    ? { "Content-Disposition": `attachment; filename="${bersihkanNamaFile(downloadFilename, "video.mp4")}"` }
    : {};

  if (typeof rng === "string") {
    const m = rng.trim().match(/^bytes=(\d+)-(\d*)$/);
    if (m) {
      const start = parseInt(m[1], 10);
      const end = m[2] ? Math.min(parseInt(m[2], 10), ukuran - 1) : ukuran - 1;
      if (start <= end && end < ukuran) {
        const panjang = end - start + 1;
        res.writeHead(206, {
          "Content-Type": ctype,
          "Accept-Ranges": "bytes",
          "Content-Range": `bytes ${start}-${end}/${ukuran}`,
          "Content-Length": String(panjang),
          ...dispHeader,
        });
        fs.createReadStream(pathFile, { start, end }).pipe(res);
        return;
      }
    }
  }

  res.writeHead(200, {
    "Content-Type": ctype,
    "Accept-Ranges": "bytes",
    "Content-Length": String(ukuran),
    ...dispHeader,
  });
  fs.createReadStream(pathFile).pipe(res);
}

function getQueryString(val: unknown): string | null {
  if (typeof val === "string") return val;
  if (Array.isArray(val) && typeof val[0] === "string") return val[0];
  return null;
}

function bacaRawBody(req: Request, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error("Ukuran berkas melebihi batas 500MB."));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", (err) => reject(err));
  });
}

// Raw upload route must handle arbitrary or missing Content-Type headers before express.json
app.post(
  "/api/media/upload",
  async (req: Request, res: Response) => {
    try {
      const proyekQ = getQueryString(req.query.proyek);
      const jenis = (getQueryString(req.query.jenis) || "video").toLowerCase();
      const namaRaw = getQueryString(req.query.nama) || "upload.bin";
      let namaAman = bersihkanNamaFile(namaRaw, "upload.bin");
      const ext = path.extname(namaAman.toLowerCase());

      if (jenis === "audio" && !EKSTENSI_AUDIO.has(ext)) {
        throw new Error(`Ekstensi audio tidak didukung: ${ext}`);
      }
      if (jenis === "video" && !EKSTENSI_VIDEO.has(ext)) {
        throw new Error(`Ekstensi video tidak didukung: ${ext}`);
      }
      if (jenis === "skrip") {
        if (!EKSTENSI_SKRIP.has(ext)) {
          throw new Error(`Ekstensi skrip tidak didukung: ${ext}`);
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
      const data = await bacaRawBody(req, 500 * 1024 * 1024);
      if (!data.length) {
        throw new Error("Berkas unggahan kosong.");
      }

      const tujuan = path.join(folder, namaAman);
      await withLock(async () => {
        fs.writeFileSync(tujuan, data);
        try {
          await syncEditorMediaToCampaignVideo({
            proyekKey,
            action: "upload",
            filename: namaAman,
            bucketHint,
            buffer: data,
            wsRoot: appState.folderUtama,
          });
        } catch (err) {
          if (fs.existsSync(tujuan)) fs.unlinkSync(tujuan);
          throw err;
        }
      });
      kirimJson(res, 200, { ok: true, file: namaAman, ukuran: data.length });
    } catch (err: any) {
      kirimJson(res, 400, { error: String(err?.message || err) });
    }
  }
);

app.post("/api/campaigns/:id/bank/upload", async (req: Request, res: Response) => {
  try {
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
    const data = await bacaRawBody(req, 500 * 1024 * 1024);

    // Prepare (hash + ffprobe) outside the ledger lock for fast parallel uploads
    const prepared = await prepareUploadToBankBahan({
      campaignId,
      bucket,
      originalName: namaRaw,
      buffer: data,
      wsRoot: appState.folderUtama,
    });

    const result = await withLock(() =>
      commitPreparedUploadToBankBahan(prepared, {
        wsRoot: appState.folderUtama,
        skipDuplicate: skipDup,
      })
    );
    kirimJson(res, 200, { ok: true, ...result });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.use(express.json({ limit: "20mb" }));

app.get("/", (_req: Request, res: Response) => {
  res.sendFile(path.resolve("public", "index.html"));
});

app.get("/api/rencana", async (req: Request, res: Response) => {
  try {
    const proyekQ = getQueryString(req.query.proyek);
    const payload = await withLock(async () => {
      const { nama, folder, campaignId, videoId } = selesaikanProyek(proyekQ);
      const media = await ringkasanMediaProyek(folder);
      let hasOutput: boolean;
      let outputFile: string | null;
      if (campaignId && videoId) {
        const unit = listCampaignVideos(campaignId, appState.folderUtama, appState.folderOutput).find(
          (v) => v.id === videoId
        );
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
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.get("/api/kandidat", async (req: Request, res: Response) => {
  try {
    const proyekQ = getQueryString(req.query.proyek);
    const slotI = parseInt(getQueryString(req.query.slot) || "0", 10);
    const payload = await withLock(() => {
      const { rencana } = muatProyekRencana(proyekQ);
      return daftarKandidatSlot(rencana, slotI);
    });
    kirimJson(res, 200, payload);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.get("/api/thumb", async (req: Request, res: Response) => {
  try {
    const proyekQ = getQueryString(req.query.proyek);
    const vidId = parseInt(getQueryString(req.query.video_id) || "0", 10);
    const tDtk = parseFloat(getQueryString(req.query.t) || "0");
    const { folder, rencana } = await withLock(() => muatProyekRencana(proyekQ));
    const sumber = (rencana.video_sumber || []).find(
      (v) => Number(v.id) === vidId
    );
    if (!sumber) {
      kirimJson(res, 404, { error: "Video tidak ditemukan" });
      return;
    }
    const jpg = await ambilThumbnailSlot(sumber.path, tDtk, folder);
    kirimFileMedia(req, res, jpg);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.get("/api/video", async (req: Request, res: Response) => {
  try {
    const proyekQ = getQueryString(req.query.proyek);
    const jenis = getQueryString(req.query.jenis) || "preview";
    const resolved = selesaikanProyek(proyekQ);

    let pVid = "";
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
        kirimJson(res, 400, { error: "Parameter file kosong" });
        return;
      }
      const outDirCamp = resolved.campaignSubdir
        ? path.join(appState.folderOutput, resolved.campaignSubdir)
        : appState.folderOutput;
      const kandidatOut = outDirCamp ? path.join(outDirCamp, namaFile) : "";
      const kandidatLokal = path.join(resolved.folder, namaFile);
      pVid =
        kandidatOut && fs.existsSync(kandidatOut) ? kandidatOut : kandidatLokal;
    } else {
      const { rencana } = await withLock(() => muatProyekRencana(proyekQ));
      const vidId = parseInt(getQueryString(req.query.video_id) || "0", 10);
      const sumber = (rencana.video_sumber || []).find(
        (v) => Number(v.id) === vidId
      );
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
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/media/hapus", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    await withLock(async () => {
      const { folder, proyekKey } = selesaikanProyek(proyekQ);
      const namaFile = bersihkanNamaFile(String(body.nama || ""), "");
      if (namaFile) {
        const target = path.resolve(folder, namaFile);
        const folderAbs = path.resolve(folder);
        if (
          target.startsWith(folderAbs + path.sep) &&
          fs.existsSync(target) &&
          fs.statSync(target).isFile()
        ) {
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
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/skrip", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    await withLock(() => {
      const { folder } = selesaikanProyek(proyekQ);
      const teks = String(body.teks || "");
      fs.writeFileSync(path.join(folder, "skrip.txt"), teks, "utf8");
    });
    kirimJson(res, 200, { ok: true });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.get("/api/analisis/progress", (req: Request, res: Response) => {
  const proyekQ = getQueryString(req.query.proyek) || "";
  const st = liveTaskProgress.get(proyekQ) || {
    active: false,
    step: "",
    pct: 0,
    updated_at: 0,
  };
  kirimJson(res, 200, st);
});

app.post("/api/analisis", async (req: Request, res: Response) => {
  let proyekKeyForProg = "";
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    const resolved = selesaikanProyek(proyekQ);
    proyekKeyForProg = resolved.proyekKey;
    const eksporOtomatis =
      body.ekspor_otomatis !== undefined ? Boolean(body.ekspor_otomatis) : true;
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
      ? resolveVideoOutputPath(resolved.proyekKey, appState.folderUtama, appState.folderOutput)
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
      setLiveProgress(proyekKeyForProg, true, "Mengunci bahan agar tidak dipakai ulang...", 96);
      markProyekKeyConsumed(resolved.proyekKey, outP, appState.folderUtama);
    }
    setLiveProgress(proyekKeyForProg, false, "Selesai", 100);
    kirimJson(res, 200, {
      ok: true,
      waktu_detik: hasil.waktu_detik || 0,
      output_path: outP,
      output_file: outP ? path.basename(outP) : null,
    });
  } catch (err: any) {
    if (proyekKeyForProg) {
      setLiveProgress(proyekKeyForProg, false, "Gagal", 0);
    }
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/slot/ganti", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    const validasi = await withLock(() => {
      const { rencanaPath, rencana } = muatProyekRencana(proyekQ);
      gantiKlipSlot(rencana, {
        slotIdx: parseInt(String(body.slot_indeks), 10),
        videoId: parseInt(String(body.video_id), 10),
        sumberMulai: Number(body.sumber_mulai),
        sumberDurasi:
          body.sumber_durasi != null ? Number(body.sumber_durasi) : null,
        alasan: body.alasan ?? null,
      });
      simpanRencana(rencana, rencanaPath);
      return validasiSinkronDanAlur(rencana);
    });
    kirimJson(res, 200, { ok: true, validasi });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/slot/waktu", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    const validasi = await withLock(() => {
      const { rencanaPath, rencana } = muatProyekRencana(proyekQ);
      ubahMulaiDanDurasiSlot(rencana, {
        slotIdx: parseInt(String(body.slot_indeks), 10),
        sumberMulai:
          body.sumber_mulai != null ? Number(body.sumber_mulai) : null,
        durasiSlot: body.durasi != null ? Number(body.durasi) : null,
      });
      simpanRencana(rencana, rencanaPath);
      return validasiSinkronDanAlur(rencana);
    });
    kirimJson(res, 200, { ok: true, validasi });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/slot/pindah", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    const validasi = await withLock(() => {
      const { rencanaPath, rencana } = muatProyekRencana(proyekQ);
      pindahSlot(
        rencana,
        parseInt(String(body.dari_indeks), 10),
        parseInt(String(body.ke_indeks), 10)
      );
      simpanRencana(rencana, rencanaPath);
      return validasiSinkronDanAlur(rencana);
    });
    kirimJson(res, 200, { ok: true, validasi });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/slot/hapus", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    const validasi = await withLock(() => {
      const { rencanaPath, rencana } = muatProyekRencana(proyekQ);
      hapusSlot(rencana, parseInt(String(body.slot_indeks), 10));
      simpanRencana(rencana, rencanaPath);
      return validasiSinkronDanAlur(rencana);
    });
    kirimJson(res, 200, { ok: true, validasi });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/slot/kunci", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    await withLock(() => {
      const { rencanaPath, rencana } = muatProyekRencana(proyekQ);
      kunciSlot(
        rencana,
        parseInt(String(body.slot_indeks), 10),
        Boolean(body.terkunci ?? true)
      );
      simpanRencana(rencana, rencanaPath);
    });
    kirimJson(res, 200, { ok: true });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/overlay", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    const validasi = await withLock(() => {
      const { rencanaPath, rencana } = muatProyekRencana(proyekQ);
      perbaruiOverlayRencana(rencana, {
        hookText: body.hook_text,
        ctaText: body.cta_text,
        ctaAlasan: body.cta_alasan,
        ctaAlasanAktif: body.cta_alasan_aktif,
        strategiCta: body.strategi_cta,
        ctaGayaVisual: body.cta_gaya_visual,
        ctaJenis: body.cta_jenis,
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
      });
      simpanRencana(rencana, rencanaPath);
      return validasiSinkronDanAlur(rencana);
    });
    kirimJson(res, 200, { ok: true, validasi });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/preview", async (req: Request, res: Response) => {
  let proyekKeyForProg = "";
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    const resolved = selesaikanProyek(proyekQ);
    proyekKeyForProg = resolved.proyekKey;
    setLiveProgress(proyekKeyForProg, true, "Menyiapkan pratinjau cepat...", 30);
    const { folder, rencana } = await withLock(() => muatProyekRencana(proyekQ));
    setLiveProgress(proyekKeyForProg, true, "Merender pratinjau cepat...", 65);
    const hasil = await eksporPreviewCepat(rencana, folder);
    setLiveProgress(proyekKeyForProg, false, "Pratinjau selesai", 100);
    kirimJson(res, 200, hasil);
  } catch (err: any) {
    if (proyekKeyForProg) setLiveProgress(proyekKeyForProg, false, "Gagal", 0);
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/ekspor", async (req: Request, res: Response) => {
  let proyekKeyForProg = "";
  try {
    const body = (req.body || {}) as Record<string, any>;
    const proyekQ = body.proyek ?? null;
    const resolved = selesaikanProyek(proyekQ);
    proyekKeyForProg = resolved.proyekKey;
    setLiveProgress(proyekKeyForProg, true, "Menyiapkan video akhir...", 25);
    const { folder, rencanaPath, rencana } = await withLock(() =>
      muatProyekRencana(proyekQ)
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
      ? resolveVideoOutputPath(resolved.proyekKey, appState.folderUtama, appState.folderOutput)
      : pathOutputProyek(
          resolved.nama,
          folder,
          appState.folderOutput,
          null,
          resolved.campaignSubdir
        );
    setLiveProgress(proyekKeyForProg, true, "Merender & menyimpan video akhir...", 65);
    const hasil = await eksporFinal(rencana, folder, rencanaPath, outTarget);
    setLiveProgress(proyekKeyForProg, true, "Mengunci bahan agar tidak dipakai ulang...", 95);
    markProyekKeyConsumed(resolved.proyekKey, hasil.output_path, appState.folderUtama);
    setLiveProgress(proyekKeyForProg, false, "Selesai", 100);
    kirimJson(res, 200, hasil);
  } catch (err: any) {
    if (proyekKeyForProg) setLiveProgress(proyekKeyForProg, false, "Gagal", 0);
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

/* ---------------- Mass Production: Session, Campaigns, Bank Bahan & Queue ---------------- */

app.get("/api/session", (_req: Request, res: Response) => {
  kirimJson(res, 200, getSession(appState.folderUtama));
});

app.post("/api/session", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const next = saveSession(
      {
        last_campaign_id: body.last_campaign_id ?? null,
        last_video_id: body.last_video_id ?? null,
        last_proyek_key: body.last_proyek_key ?? null,
      },
      appState.folderUtama
    );
    kirimJson(res, 200, next);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.get("/api/settings/output-dir", (_req: Request, res: Response) => {
  try {
    const sess = getSession(appState.folderUtama);
    const studioCfg = getStudioSettings(appState.folderUtama);
    const defaultDir = path.resolve(resolusiOutputDefault());
    kirimJson(res, 200, {
      output_dir: appState.folderOutput,
      default_output_dir: defaultDir,
      workspace_dir: appState.folderUtama,
      is_custom: Boolean(sess.output_dir),
      is_macos: process.platform === "darwin",
      home_dir: os.homedir(),
      studio_settings: studioCfg,
      presets: [
        { label: "Folder Bawaan (03 Siap Upload)", path: defaultDir },
        {
          label: "Documents / AffiliateMedia",
          path: path.join(os.homedir(), "Documents", "AffiliateMedia", "03 Siap Upload"),
        },
        { label: "Desktop / Video_Affiliate", path: path.join(os.homedir(), "Desktop", "Video_Affiliate") },
        { label: "Downloads / Video_Affiliate", path: path.join(os.homedir(), "Downloads", "Video_Affiliate") },
      ],
    });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.get("/api/settings/studio", (_req: Request, res: Response) => {
  try {
    const sess = getSession(appState.folderUtama);
    const studioCfg = getStudioSettings(appState.folderUtama);
    const defaultDir = path.resolve(resolusiOutputDefault());
    kirimJson(res, 200, {
      output_dir: appState.folderOutput,
      default_output_dir: defaultDir,
      workspace_dir: appState.folderUtama,
      is_custom: Boolean(sess.output_dir),
      is_macos: process.platform === "darwin",
      home_dir: os.homedir(),
      studio_settings: studioCfg,
      presets: [
        { label: "Folder Bawaan (03 Siap Upload)", path: defaultDir },
        {
          label: "Documents / AffiliateMedia",
          path: path.join(os.homedir(), "Documents", "AffiliateMedia", "03 Siap Upload"),
        },
        { label: "Desktop / Video_Affiliate", path: path.join(os.homedir(), "Desktop", "Video_Affiliate") },
        { label: "Downloads / Video_Affiliate", path: path.join(os.homedir(), "Downloads", "Video_Affiliate") },
      ],
    });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/settings/studio", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const result = await withLock(() => {
      const defaultDir = path.resolve(resolusiOutputDefault());
      if (body.reset_dir) {
        fs.mkdirSync(defaultDir, { recursive: true });
        saveSession({ output_dir: null }, appState.folderUtama);
        appState.folderOutput = defaultDir;
        setQueueOutputDir(defaultDir);
      } else if (typeof body.output_dir === "string" && body.output_dir.trim()) {
        const validated = expandAndValidateOutputDir(body.output_dir.trim());
        const isSameAsDefault = validated === defaultDir;
        saveSession({ output_dir: isSameAsDefault ? null : validated }, appState.folderUtama);
        appState.folderOutput = validated;
        setQueueOutputDir(validated);
      }

      const nextStudio = saveStudioSettings(
        {
          output_naming_format: body.output_naming_format,
          render_quality_preset: body.render_quality_preset,
          jumlah_worker_render:
            body.jumlah_worker_render !== undefined ? Number(body.jumlah_worker_render) : undefined,
        },
        appState.folderUtama
      );

      const sess = getSession(appState.folderUtama);
      return {
        ok: true,
        output_dir: appState.folderOutput,
        default_output_dir: defaultDir,
        is_custom: Boolean(sess.output_dir),
        studio_settings: nextStudio,
      };
    });
    kirimJson(res, 200, result);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/settings/output-dir", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const rawDir = typeof body.output_dir === "string" ? body.output_dir.trim() : "";
    const resetToDefault = Boolean(body.reset) || !rawDir;

    const result = await withLock(() => {
      const defaultDir = path.resolve(resolusiOutputDefault());
      if (resetToDefault) {
        fs.mkdirSync(defaultDir, { recursive: true });
        saveSession({ output_dir: null }, appState.folderUtama);
        appState.folderOutput = defaultDir;
        setQueueOutputDir(defaultDir);
        return {
          ok: true,
          output_dir: defaultDir,
          default_output_dir: defaultDir,
          is_custom: false,
        };
      }

      const validated = expandAndValidateOutputDir(rawDir);
      const isSameAsDefault = validated === defaultDir;
      saveSession({ output_dir: isSameAsDefault ? null : validated }, appState.folderUtama);
      appState.folderOutput = validated;
      setQueueOutputDir(validated);
      return {
        ok: true,
        output_dir: validated,
        default_output_dir: defaultDir,
        is_custom: !isSameAsDefault,
      };
    });

    kirimJson(res, 200, result);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.get("/api/settings/directories", (req: Request, res: Response) => {
  try {
    const requested = getQueryString(req.query.path) || appState.folderOutput || os.homedir();
    const listed = listLocalDirectories(requested);
    const defaultDir = path.resolve(resolusiOutputDefault());
    const shortcuts = [
      { label: "Home", path: os.homedir() },
      { label: "Documents", path: path.join(os.homedir(), "Documents") },
      { label: "Desktop", path: path.join(os.homedir(), "Desktop") },
      { label: "Downloads", path: path.join(os.homedir(), "Downloads") },
      { label: "Folder Bawaan", path: defaultDir },
    ].filter((s) => fs.existsSync(s.path));
    kirimJson(res, 200, { ...listed, shortcuts });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/settings/output-dir/open", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const rawDir = typeof body.output_dir === "string" && body.output_dir.trim()
      ? body.output_dir.trim()
      : appState.folderOutput;
    const validated = expandAndValidateOutputDir(rawDir);

    if (process.platform === "darwin") {
      await execFileAsync("open", [validated], { timeout: 10000 });
      kirimJson(res, 200, { ok: true, path: validated });
      return;
    }
    if (process.platform === "win32") {
      await execFileAsync("explorer", [validated], { timeout: 10000 });
      kirimJson(res, 200, { ok: true, path: validated });
      return;
    }
    if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
      await execFileAsync("xdg-open", [validated], { timeout: 10000 });
      kirimJson(res, 200, { ok: true, path: validated });
      return;
    }
    kirimJson(res, 200, {
      ok: false,
      headless: true,
      path: validated,
      message: `Lokasi folder aktif di: ${validated}. Membuka jendela folder otomatis tersedia saat dijalankan di MacBook atau PC lokal.`,
    });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/settings/output-dir/browse", async (_req: Request, res: Response) => {
  if (process.platform !== "darwin") {
    kirimJson(res, 200, {
      cancelled: false,
      unsupported_native: true,
      path: null,
    });
    return;
  }
  try {
    const { stdout } = await execFileAsync(
      "osascript",
      ["-e", 'POSIX path of (choose folder with prompt "Pilih Folder Penyimpanan Video Output")'],
      { timeout: 60000 }
    );
    const rawPath = String(stdout || "").trim();
    if (!rawPath) {
      kirimJson(res, 200, { cancelled: true, path: null });
      return;
    }
    const cleanPath = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : rawPath;
    kirimJson(res, 200, { cancelled: false, path: cleanPath });
  } catch (err: any) {
    const msg = String(err?.stderr || err?.message || "");
    if (msg.includes("User canceled") || msg.includes("-128")) {
      kirimJson(res, 200, { cancelled: true, path: null });
      return;
    }
    kirimJson(res, 400, { error: "Gagal membuka jendela pemilih folder Finder." });
  }
});

app.get("/api/templates", (_req: Request, res: Response) => {
  try {
    kirimJson(res, 200, { templates: listProjectTemplates(appState.folderUtama) });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/templates", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const tpl = await withLock(() => {
      let settings = body.settings || {};
      if (body.campaign_id) {
        settings = loadCampaignConfig(String(body.campaign_id), appState.folderUtama);
      }
      return saveProjectTemplate(
        {
          name: String(body.name || ""),
          settings,
        },
        appState.folderUtama
      );
    });
    kirimJson(res, 200, tpl);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.delete("/api/templates/:id", async (req: Request, res: Response) => {
  try {
    const tid = String(req.params.id || "");
    await withLock(() => deleteProjectTemplate(tid, appState.folderUtama));
    kirimJson(res, 200, { ok: true });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.get("/api/campaigns", (_req: Request, res: Response) => {
  try {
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
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/campaigns", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const created = await withLock(() =>
      createCampaign(
        {
          title: String(body.title || ""),
          nama_produk: body.nama_produk,
          preset: body.preset,
          platform_target: body.platform_target,
          mode_bingkai: body.mode_bingkai,
          hook_text_default: body.hook_text_default,
          hook_warna_tekanan: body.hook_warna_tekanan,
          cta_text_default: body.cta_text_default,
          cta_alasan_default: body.cta_alasan_default,
          cta_jenis: body.cta_jenis,
          cta_gaya_visual: body.cta_gaya_visual,
          variasi_strategi_cta: body.variasi_strategi_cta,
          subtitle_aktif: body.subtitle_aktif,
          progress_bar_aktif: body.progress_bar_aktif,
          proof_callout_aktif: body.proof_callout_aktif,
          variasi_strategi_hook: body.variasi_strategi_hook,
          hook_gaya_teks: body.hook_gaya_teks,
          hook_animasi_mode: body.hook_animasi_mode,
          ritme_editing: body.ritme_editing,
          pacing_speed_lift: body.pacing_speed_lift,
          bgm_aktif: body.bgm_aktif,
          bgm_volume: body.bgm_volume,
          sfx_aktif: body.sfx_aktif,
          trim_hening_vo: body.trim_hening_vo,
          subtitle_ukuran: body.subtitle_ukuran,
          subtitle_posisi: body.subtitle_posisi,
          font_gaya: body.font_gaya,
          watermark_text: body.watermark_text,
          watermark_posisi: body.watermark_posisi,
          autopair_wajib_detail_demo: body.autopair_wajib_detail_demo,
          autopair_min_detail: body.autopair_min_detail,
          autopair_min_demo: body.autopair_min_demo,
          autopair_rasio_durasi: body.autopair_rasio_durasi,
        },
        appState.folderUtama
      )
    );
    saveSession({ last_campaign_id: created.id }, appState.folderUtama);
    kirimJson(res, 200, created);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.get("/api/campaigns/:id/download-all", async (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const cfg = loadCampaignConfig(cid, appState.folderUtama);
    const outputs = resolveCampaignVideoOutputs(cid, appState.folderUtama, appState.folderOutput);
    if (!outputs.length) {
      kirimJson(res, 404, { error: "Belum ada video selesai untuk diunduh di project ini." });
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
  } catch (err: any) {
    if (!res.headersSent) {
      kirimJson(res, 400, { error: String(err?.message || err) });
    } else {
      res.destroy();
    }
  }
});

app.get("/api/campaigns/:id", (req: Request, res: Response) => {
  try {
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
    const autoPairPrev = previewAutoPair({ campaignId: cid }, appState.folderUtama);
    kirimJson(res, 200, {
      campaign,
      ledger: ledger.entries,
      videos,
      bgm_files: bgmFiles,
      auto_pair_preview: autoPairPrev,
    });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.patch("/api/campaigns/:id", async (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const body = (req.body || {}) as Record<string, any>;
    const updated = await withLock(() =>
      updateCampaign(cid, body, appState.folderUtama)
    );
    kirimJson(res, 200, updated);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.delete("/api/campaigns/:id", async (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const mode = getQueryString(req.query.mode) === "delete" ? "delete" : "archive";
    await withLock(() => archiveOrDeleteCampaign(cid, mode, appState.folderUtama));
    kirimJson(res, 200, { ok: true });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.delete("/api/campaigns/:id/bank/:entryId", async (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const entryId = String(req.params.entryId || "");
    const bucketQ = getQueryString(req.query.bucket) as AssetBucket | null;
    await withLock(() =>
      deleteBankBahanAsset(cid, entryId, bucketQ, appState.folderUtama)
    );
    kirimJson(res, 200, { ok: true });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/campaigns/:id/videos", async (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const body = (req.body || {}) as Record<string, any>;
    const created = await withLock(() =>
      createVideoUnitFromEntries(
        {
          campaignId: cid,
          title: body.title,
          voEntryId: body.vo_entry_id,
          detailEntryIds: Array.isArray(body.detail_entry_ids) ? body.detail_entry_ids : [],
          demoEntryIds: Array.isArray(body.demo_entry_ids) ? body.demo_entry_ids : [],
          umumEntryIds: Array.isArray(body.umum_entry_ids) ? body.umum_entry_ids : [],
          notes: body.notes,
        },
        appState.folderUtama,
        appState.folderOutput
      )
    );
    kirimJson(res, 200, created);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/campaigns/:id/videos/auto-pair/preview", (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const body = (req.body || {}) as Record<string, any>;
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
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/campaigns/:id/videos/auto-pair", async (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const body = (req.body || {}) as Record<string, any>;
    const result = await withLock(() =>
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
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/campaigns/:id/videos/reorder", async (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const body = (req.body || {}) as Record<string, any>;
    const ids = Array.isArray(body.video_ids) ? body.video_ids.map(String) : [];
    const videos = await withLock(() =>
      reorderCampaignVideos(cid, ids, appState.folderUtama, appState.folderOutput)
    );
    kirimJson(res, 200, { videos });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.patch("/api/campaigns/:id/videos/:vid", async (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const vid = String(req.params.vid || "");
    const body = (req.body || {}) as Record<string, any>;
    const updated = await withLock(() =>
      updateVideoUnitMeta(cid, vid, body, appState.folderUtama, appState.folderOutput)
    );
    kirimJson(res, 200, updated);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/campaigns/:id/videos/:vid/assets", async (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const vid = String(req.params.vid || "");
    const body = (req.body || {}) as Record<string, any>;
    const entryIds = Array.isArray(body.entry_ids) ? body.entry_ids.map(String) : [];
    const updated = await withLock(() =>
      addAvailableAssetsToVideo(
        { campaignId: cid, videoId: vid, entryIds },
        appState.folderUtama,
        appState.folderOutput
      )
    );
    kirimJson(res, 200, updated);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.delete("/api/campaigns/:id/videos/:vid", async (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const vid = String(req.params.vid || "");
    const resDel = await withLock(() =>
      releaseOrDeleteVideoUnit(cid, vid, appState.folderUtama)
    );
    kirimJson(res, 200, { ok: true, ...resDel });
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.get("/api/campaigns/:id/videos/:vid/neighbors", (req: Request, res: Response) => {
  try {
    const cid = String(req.params.id || "");
    const vid = String(req.params.vid || "");
    kirimJson(
      res,
      200,
      getVideoNeighbors(cid, vid, appState.folderUtama, appState.folderOutput)
    );
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

/* ---------------- Background Queue Engine Routes ---------------- */

app.get("/api/queue", (_req: Request, res: Response) => {
  kirimJson(res, 200, getQueueState());
});

app.get("/api/queue/stream", (req: Request, res: Response) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  const send = (payload: unknown) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  send(getQueueState());
  const unsub = subscribeQueue((st) => send(st));
  const hb = setInterval(() => {
    res.write(": ping\n\n");
  }, 15000);
  req.on("close", () => {
    clearInterval(hb);
    unsub();
  });
});

app.post("/api/queue/enqueue", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as Record<string, any>;
    const mode: QueueMode =
      body.mode === "auto_draft" || body.mode === "render_only" ? body.mode : "full_auto";
    const autoStart = body.auto_start !== false;

    if (body.campaign_id) {
      const videoIds = Array.isArray(body.video_ids) ? body.video_ids.map(String) : null;
      const r = enqueueCampaignVideos(String(body.campaign_id), mode, videoIds, autoStart);
      kirimJson(res, 202, r);
      return;
    }

    const items = Array.isArray(body.items) ? body.items : [];
    const r = enqueueQueueJobs(
      items.map((x: any) => ({
        proyek_key: String(x.proyek_key || ""),
        campaign_id: x.campaign_id,
        campaign_title: x.campaign_title,
        video_id: x.video_id,
        video_title: x.video_title,
        mode: x.mode || mode,
      })),
      autoStart
    );
    kirimJson(res, 202, r);
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.post("/api/queue/start", (_req: Request, res: Response) => {
  kirimJson(res, 200, startOrResumeQueue());
});

app.post("/api/queue/pause", (_req: Request, res: Response) => {
  kirimJson(res, 200, pauseQueueAfterCurrent());
});

app.post("/api/queue/retry", (_req: Request, res: Response) => {
  kirimJson(res, 200, retryFailedJobs(true));
});

app.post("/api/queue/clear", (_req: Request, res: Response) => {
  kirimJson(res, 200, clearFinishedJobs());
});

app.post("/api/queue/anti-sleep", (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, any>;
  kirimJson(res, 200, setAntiSleepEnabled(Boolean(body.enabled)));
});

app.post("/api/queue/jobs/:jobId/move", (req: Request, res: Response) => {
  try {
    const jobId = String(req.params.jobId || "");
    const body = (req.body || {}) as Record<string, any>;
    const dir = body.direction === "up" || body.direction === "top" ? body.direction : "down";
    kirimJson(res, 200, moveQueueJob(jobId, dir));
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.delete("/api/queue/jobs/:jobId", (req: Request, res: Response) => {
  try {
    const jobId = String(req.params.jobId || "");
    kirimJson(res, 200, removeOrSkipQueueJob(jobId));
  } catch (err: any) {
    kirimJson(res, 400, { error: String(err?.message || err) });
  }
});

app.use((req: Request, res: Response) => {
  if (req.path.startsWith("/api/")) {
    kirimJson(res, 404, { error: "Endpoint tidak ditemukan" });
    return;
  }
  res.status(404).send("Not Found");
});

initQueueWorker(appState.folderUtama, appState.folderOutput);

app.listen(PORT, HOST, () => {
  console.log(`AI Affiliate Studio server running on http://${HOST}:${PORT}`);
  console.log(`Workspace Proyek : ${appState.folderUtama}`);
  console.log(`Folder Output    : ${appState.folderOutput}`);
});
