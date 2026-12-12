import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  buatKonfigurasiDefault,
  resolusiOutputDefault,
  resolusiWorkspaceDefault,
  terapkanPresetKualitas,
} from "./config.js";
import { eksporFinal } from "./edl.js";
import { jalankanPipeline } from "./pipeline.js";
import { muatRencana } from "./project.js";
import {
  getStudioSettings,
  listCampaignVideos,
  loadCampaignConfig,
  markProyekKeyConsumed,
  parseProyekKey,
  resolveProyekFolder,
  resolveVideoOutputPath,
} from "./studio_manager.js";
import { atomicWriteJsonSync } from "./utils/fs_safe.js";
import type { QueueJob, QueueMode, QueueState } from "./types.js";

type QueueListener = (state: QueueState) => void;

let wsRootGlobal = path.resolve(resolusiWorkspaceDefault());
let outDirGlobal = path.resolve(resolusiOutputDefault());
let stateCache: QueueState | null = null;
let workerActive = false;
let caffeinateProc: ChildProcess | null = null;
const listeners = new Set<QueueListener>();
let lastDiskFlushMs = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const DISK_FLUSH_INTERVAL_MS = 1500;

function queueFilePath(): string {
  return path.join(wsRootGlobal, "_queue.json");
}

function nowIso(): string {
  return new Date().toISOString();
}

function writeQueueFileNow(): void {
  if (!stateCache) return;
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  fs.mkdirSync(wsRootGlobal, { recursive: true });
  atomicWriteJsonSync(queueFilePath(), stateCache);
  lastDiskFlushMs = Date.now();
}

function notifyListeners(): void {
  if (!stateCache) return;
  for (const fn of listeners) {
    try {
      fn(stateCache);
    } catch {
      // ignore listener error
    }
  }
}

function persistQueueState(immediate = true): void {
  if (!stateCache) return;
  stateCache.updated_at = nowIso();
  const elapsed = Date.now() - lastDiskFlushMs;
  if (immediate || elapsed >= DISK_FLUSH_INTERVAL_MS) {
    writeQueueFileNow();
  } else if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      writeQueueFileNow();
    }, Math.max(200, DISK_FLUSH_INTERVAL_MS - elapsed));
  }
  notifyListeners();
}

function startAntiSleepIfNeeded(): void {
  if (process.platform !== "darwin") return;
  if (!stateCache?.anti_sleep || stateCache.status !== "running") return;
  if (caffeinateProc && !caffeinateProc.killed) return;
  try {
    caffeinateProc = spawn("caffeinate", ["-i", "-w", String(process.pid)], {
      stdio: "ignore",
      detached: false,
    });
    caffeinateProc.on("error", () => {
      caffeinateProc = null;
    });
    caffeinateProc.on("exit", () => {
      caffeinateProc = null;
    });
  } catch {
    caffeinateProc = null;
  }
}

function stopAntiSleep(): void {
  if (caffeinateProc && !caffeinateProc.killed) {
    try {
      caffeinateProc.kill();
    } catch {
      // ignore
    }
  }
  caffeinateProc = null;
}

export function setQueueOutputDir(outputDir?: string | null): string {
  outDirGlobal = path.resolve(outputDir || resolusiOutputDefault());
  return outDirGlobal;
}

export function initQueueWorker(wsRoot?: string | null, outputDir?: string | null): QueueState {
  if (wsRoot) wsRootGlobal = path.resolve(wsRoot);
  if (outputDir !== undefined && outputDir !== null) outDirGlobal = path.resolve(outputDir);

  const fp = queueFilePath();
  if (fs.existsSync(fp)) {
    try {
      const raw = JSON.parse(fs.readFileSync(fp, "utf8")) as QueueState;
      const jobs: QueueJob[] = Array.isArray(raw.jobs) ? raw.jobs : [];
      let hadInterrupted = false;
      for (const j of jobs) {
        if (j.status === "running") {
          j.status = "queued";
          j.step = "Siap dilanjutkan setelah restart";
          j.progress_pct = 0;
          hadInterrupted = true;
        }
      }
      const hasQueued = jobs.some((j) => j.status === "queued");
      stateCache = {
        status: hadInterrupted || hasQueued ? "paused" : "idle",
        pause_after_current: false,
        anti_sleep: raw.anti_sleep !== false,
        active_job_id: null,
        jobs,
        updated_at: nowIso(),
      };
      persistQueueState();
      return stateCache;
    } catch {
      // recreate clean queue below
    }
  }

  stateCache = {
    status: "idle",
    pause_after_current: false,
    anti_sleep: true,
    active_job_id: null,
    jobs: [],
    updated_at: nowIso(),
  };
  persistQueueState();
  return stateCache;
}

export function getQueueState(): QueueState {
  if (!stateCache) return initQueueWorker();
  return stateCache;
}

export function subscribeQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function enqueueQueueJobs(
  items: Array<{
    proyek_key: string;
    campaign_id?: string;
    campaign_title?: string;
    video_id?: string;
    video_title?: string;
    mode?: QueueMode;
  }>,
  autoStart = true
): { added: QueueJob[]; skipped_duplicates: string[]; state: QueueState } {
  const st = getQueueState();
  const added: QueueJob[] = [];
  const skippedDuplicates: string[] = [];
  let maxOrder = st.jobs.reduce((m, j) => Math.max(m, j.order || 0), 0);

  for (const item of items) {
    const key = String(item.proyek_key || "").trim();
    if (!key) continue;
    const alreadyActive = st.jobs.find(
      (j) => j.proyek_key === key && (j.status === "queued" || j.status === "running")
    );
    if (alreadyActive) {
      skippedDuplicates.push(key);
      continue;
    }

    const parsed = parseProyekKey(key);
    const campId = item.campaign_id || (parsed.isCampaign ? parsed.campaignId : "__legacy__");
    let campTitle = item.campaign_title || campId;
    const vidId = item.video_id || (parsed.isCampaign ? parsed.videoId : parsed.legacyName);
    const vidTitle = item.video_title || vidId;

    if (parsed.isCampaign && !item.campaign_title) {
      try {
        campTitle = loadCampaignConfig(parsed.campaignId, wsRootGlobal).title;
      } catch {
        // fallback
      }
    }

    maxOrder++;
    const job: QueueJob = {
      id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      campaign_id: campId,
      campaign_title: campTitle,
      video_id: vidId,
      video_title: vidTitle,
      proyek_key: key,
      mode: item.mode || "full_auto",
      status: "queued",
      step: "Menunggu giliran",
      progress_pct: 0,
      order: maxOrder,
      output_file: null,
      error: null,
      created_at: nowIso(),
      started_at: null,
      finished_at: null,
      duration_sec: null,
    };
    st.jobs.push(job);
    added.push(job);
  }

  persistQueueState();
  if (autoStart && st.jobs.some((j) => j.status === "queued")) {
    startOrResumeQueue();
  }
  return { added, skipped_duplicates: skippedDuplicates, state: st };
}

export function enqueueCampaignVideos(
  campaignId: string,
  mode: QueueMode = "full_auto",
  videoIds?: string[] | null,
  autoStart = true
): { added: QueueJob[]; skipped_duplicates: string[]; state: QueueState } {
  const campCfg = loadCampaignConfig(campaignId, wsRootGlobal);
  const allVideos = listCampaignVideos(campaignId, wsRootGlobal, outDirGlobal);

  const selected = videoIds && videoIds.length
    ? allVideos.filter((v) => videoIds.includes(v.id))
    : allVideos.filter((v) => {
        if (v.status === "menunggu_bahan") return false;
        if (mode === "auto_draft") return v.status === "siap_proses";
        if (mode === "render_only") {
          return (
            v.status === "draft_timeline" ||
            v.status === "siap_ekspor" ||
            v.status === "perlu_ekspor_ulang" ||
            v.status === "perlu_perhatian"
          );
        }
        return v.status !== "selesai";
      });

  return enqueueQueueJobs(
    selected.map((v) => ({
      proyek_key: v.proyek_key,
      campaign_id: campaignId,
      campaign_title: campCfg.title,
      video_id: v.id,
      video_title: v.title,
      mode,
    })),
    autoStart
  );
}

export function startOrResumeQueue(): QueueState {
  const st = getQueueState();
  st.pause_after_current = false;
  if (st.jobs.some((j) => j.status === "queued")) {
    st.status = "running";
    persistQueueState();
    startAntiSleepIfNeeded();
    if (!workerActive) {
      void runQueueLoop();
    }
  } else {
    st.status = "idle";
    persistQueueState();
  }
  return st;
}

export function pauseQueueAfterCurrent(): QueueState {
  const st = getQueueState();
  if (st.status === "running") {
    st.pause_after_current = true;
    if (!st.active_job_id) {
      st.status = "paused";
      st.pause_after_current = false;
      stopAntiSleep();
    }
    persistQueueState();
  }
  return st;
}

export function removeOrSkipQueueJob(jobId: string): QueueState {
  const st = getQueueState();
  const idx = st.jobs.findIndex((j) => j.id === jobId);
  if (idx === -1) throw new Error("Tugas antrean tidak ditemukan.");
  const job = st.jobs[idx];
  if (job.status === "running") {
    throw new Error("Tugas sedang berjalan dan tidak dapat dihapus saat ini.");
  }
  st.jobs.splice(idx, 1);
  if (!st.jobs.some((j) => j.status === "queued") && !st.active_job_id) {
    st.status = "idle";
  }
  persistQueueState();
  return st;
}

export function moveQueueJob(jobId: string, dir: "up" | "down" | "top"): QueueState {
  const st = getQueueState();
  const queued = st.jobs.filter((j) => j.status === "queued").sort((a, b) => a.order - b.order);
  const idx = queued.findIndex((j) => j.id === jobId);
  if (idx === -1) return st;

  if (dir === "up" && idx > 0) {
    const tmp = queued[idx - 1].order;
    queued[idx - 1].order = queued[idx].order;
    queued[idx].order = tmp;
  } else if (dir === "down" && idx < queued.length - 1) {
    const tmp = queued[idx + 1].order;
    queued[idx + 1].order = queued[idx].order;
    queued[idx].order = tmp;
  } else if (dir === "top" && idx > 0) {
    const minOrd = queued[0].order;
    queued[idx].order = minOrd - 1;
  }
  st.jobs.sort((a, b) => {
    const rank = (s: string) => (s === "running" ? 0 : s === "queued" ? 1 : 2);
    const rDiff = rank(a.status) - rank(b.status);
    return rDiff !== 0 ? rDiff : a.order - b.order;
  });
  persistQueueState();
  return st;
}

export function retryFailedJobs(autoStart = true): QueueState {
  const st = getQueueState();
  let count = 0;
  for (const j of st.jobs) {
    if (j.status === "failed" || j.status === "skipped") {
      j.status = "queued";
      j.step = "Menunggu ulang";
      j.progress_pct = 0;
      j.error = null;
      j.finished_at = null;
      count++;
    }
  }
  persistQueueState();
  if (autoStart && count > 0) {
    return startOrResumeQueue();
  }
  return st;
}

export function clearFinishedJobs(): QueueState {
  const st = getQueueState();
  st.jobs = st.jobs.filter((j) => j.status === "queued" || j.status === "running");
  if (!st.jobs.length) st.status = "idle";
  persistQueueState();
  return st;
}

export function setAntiSleepEnabled(enabled: boolean): QueueState {
  const st = getQueueState();
  st.anti_sleep = Boolean(enabled);
  if (!st.anti_sleep) stopAntiSleep();
  else startAntiSleepIfNeeded();
  persistQueueState();
  return st;
}

async function runQueueLoop(): Promise<void> {
  if (workerActive) return;
  workerActive = true;
  try {
    while (true) {
      const st = getQueueState();
      if (st.pause_after_current || st.status === "paused") {
        st.status = st.jobs.some((j) => j.status === "queued") ? "paused" : "idle";
        st.pause_after_current = false;
        st.active_job_id = null;
        persistQueueState();
        break;
      }

      const nextJob = st.jobs
        .filter((j) => j.status === "queued")
        .sort((a, b) => a.order - b.order)[0];

      if (!nextJob) {
        st.status = "idle";
        st.active_job_id = null;
        persistQueueState();
        break;
      }

      st.status = "running";
      st.active_job_id = nextJob.id;
      nextJob.status = "running";
      nextJob.step = "Memulai pemrosesan...";
      nextJob.progress_pct = 3;
      nextJob.started_at = nowIso();
      nextJob.error = null;
      persistQueueState();

      const tStart = Date.now();
      try {
        const info = resolveProyekFolder(nextJob.proyek_key, wsRootGlobal);
        const studioCfg = getStudioSettings(wsRootGlobal);
        const outTarget = resolveVideoOutputPath(nextJob.proyek_key, wsRootGlobal, outDirGlobal);
        const cliOv: Record<string, any> = {
          workspace_proyek: wsRootGlobal,
          folder_output: outDirGlobal,
          render_quality_preset: studioCfg.render_quality_preset,
          jumlah_worker_render: studioCfg.jumlah_worker_render,
          output_naming_format: studioCfg.output_naming_format,
        };

        if (nextJob.mode === "render_only") {
          const rencanaPath = path.join(info.folder, "rencana.json");
          if (fs.existsSync(rencanaPath)) {
            nextJob.step = "Menyatukan video akhir dari susunan adegan...";
            nextJob.progress_pct = 55;
            persistQueueState();
            const rencana = muatRencana(rencanaPath);
            rencana.pengaturan = {
              ...(rencana.pengaturan || {}),
              render_quality_preset: studioCfg.render_quality_preset,
              jumlah_worker_render: studioCfg.jumlah_worker_render,
            };
            const cfgQ = buatKonfigurasiDefault(rencana.pengaturan);
            terapkanPresetKualitas(cfgQ, studioCfg.render_quality_preset);
            rencana.pengaturan.lebar = cfgQ.lebar;
            rencana.pengaturan.tinggi = cfgQ.tinggi;
            rencana.pengaturan.cta_ikon_y_bawah = cfgQ.cta_ikon_y_bawah;
            const exp = await eksporFinal(rencana, info.folder, rencanaPath, outTarget);
            nextJob.step = "Mengunci bahan agar tidak dipakai ulang...";
            nextJob.progress_pct = 96;
            persistQueueState();
            markProyekKeyConsumed(nextJob.proyek_key, exp.output_path, wsRootGlobal);
            nextJob.output_file = path.basename(exp.output_path);
          } else {
            const res = await jalankanPipeline({
              folderProyek: info.folder,
              cfg: buatKonfigurasiDefault(),
              cliOverrides: cliOv,
              hanyaRencana: false,
              output: outTarget,
              onProgress: (step, pct) => {
                nextJob.step = step;
                nextJob.progress_pct = pct;
                persistQueueState(false);
              },
            });
            nextJob.step = "Mengunci bahan agar tidak dipakai ulang...";
            nextJob.progress_pct = 98;
            persistQueueState(true);
            markProyekKeyConsumed(nextJob.proyek_key, res.output_path, wsRootGlobal);
            nextJob.output_file = res.output_path ? path.basename(res.output_path) : null;
          }
        } else if (nextJob.mode === "auto_draft") {
          const res = await jalankanPipeline({
            folderProyek: info.folder,
            cfg: buatKonfigurasiDefault(),
            cliOverrides: cliOv,
            hanyaRencana: true,
            output: outTarget,
            onProgress: (step, pct) => {
              nextJob.step = step;
              nextJob.progress_pct = pct;
              persistQueueState(false);
            },
          });
          nextJob.output_file = res.rencana_path ? path.basename(res.rencana_path) : null;
        } else {
          // full_auto
          const res = await jalankanPipeline({
            folderProyek: info.folder,
            cfg: buatKonfigurasiDefault(),
            cliOverrides: cliOv,
            hanyaRencana: false,
            output: outTarget,
            onProgress: (step, pct) => {
              nextJob.step = step;
              nextJob.progress_pct = pct;
              persistQueueState(false);
            },
          });
          nextJob.step = "Mengunci bahan agar tidak dipakai ulang...";
          nextJob.progress_pct = 98;
          persistQueueState();
          markProyekKeyConsumed(nextJob.proyek_key, res.output_path, wsRootGlobal);
          nextJob.output_file = res.output_path ? path.basename(res.output_path) : null;
        }

        nextJob.status = "completed";
        nextJob.step = "Selesai";
        nextJob.progress_pct = 100;
        nextJob.finished_at = nowIso();
        nextJob.duration_sec = Number(((Date.now() - tStart) / 1000).toFixed(2));
      } catch (err: any) {
        // Fail-safe: mark this job failed, do NOT consume its assets, and continue to next job!
        nextJob.status = "failed";
        nextJob.step = "Gagal";
        nextJob.error = String(err?.message || err || "Terjadi kesalahan saat memproses.");
        nextJob.finished_at = nowIso();
        nextJob.duration_sec = Number(((Date.now() - tStart) / 1000).toFixed(2));
      }

      st.active_job_id = null;
      persistQueueState();
    }
  } finally {
    workerActive = false;
    stopAntiSleep();
  }
}
