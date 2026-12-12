import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ChevronsUp,
  Clock,
  Download,
  ExternalLink,
  Film,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { api } from "../api";
import type { QueueJob, QueueState } from "../types";
import { MiniEqualizer, Modal, ToggleSwitch } from "./UiPrimitives";

type QueueFilter = "all" | "pending" | "completed" | "failed";

interface QueuePageProps {
  queue: QueueState;
  activeCampaignTitle?: string | null;
  onBackToCampaign?: () => void;
  onBackToHub: () => void;
  onOpenVideoEditor: (campaignId: string, videoId: string) => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

export const QueuePage: React.FC<QueuePageProps> = ({
  queue,
  activeCampaignTitle,
  onBackToCampaign,
  onBackToHub,
  onOpenVideoEditor,
  notify,
}) => {
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [previewJob, setPreviewJob] = useState<QueueJob | null>(null);

  const activeJob = useMemo(
    () => queue.jobs.find((j) => j.id === queue.active_job_id) || null,
    [queue.jobs, queue.active_job_id]
  );

  const isRunning = queue.status === "running";
  const isActiveRender = Boolean(activeJob && isRunning);

  const queuedCount = queue.jobs.filter((j) => j.status === "queued").length;
  const runningCount = queue.jobs.filter((j) => j.status === "running").length;
  const failedCount = queue.jobs.filter((j) => j.status === "failed").length;
  const doneCount = queue.jobs.filter((j) => j.status === "completed").length;
  const pendingCount = queuedCount + runningCount;
  const totalCount = queue.jobs.length;
  const overallPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const filteredJobs = useMemo(() => {
    return queue.jobs.filter((job) => {
      if (filter === "pending") return job.status === "queued" || job.status === "running";
      if (filter === "completed") return job.status === "completed";
      if (filter === "failed") return job.status === "failed";
      return true;
    });
  }, [queue.jobs, filter]);

  const execAction = async (fn: () => Promise<unknown>, okMsg?: string) => {
    try {
      await fn();
      if (okMsg) notify(okMsg, "info");
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const modeLabel = (mode: QueueJob["mode"]) => {
    if (mode === "full_auto") return "Otomatis Penuh";
    if (mode === "auto_draft") return "Draft Timeline AI";
    return "Ekspor Video";
  };

  const buildVideoUrl = (job: QueueJob, download = false) => {
    const base = `/api/video?proyek=${encodeURIComponent(job.proyek_key)}&jenis=final`;
    if (download) {
      return `${base}&download=1&filename=${encodeURIComponent(`${job.video_id}.mp4`)}`;
    }
    return `${base}&t=${encodeURIComponent(job.finished_at || job.started_at || job.created_at || "1")}`;
  };

  return (
    <div className="flex-1 flex flex-col gap-4">
      {/* Page Header & Master Controls */}
      <div className="rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-[16px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Pusat Antrean & Render
            </h1>
            <span className="text-[12px] font-mono tabular text-slate-500 dark:text-slate-400">
              {isRunning ? "Sedang Memproses" : queue.status === "paused" ? "Dijeda" : "Siap"}
              {" · "}
              {doneCount}/{totalCount} selesai
            </span>
          </div>
          <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
            Pantau dan kelola proses pembuatan video batch 9:16 secara terpusat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ToggleSwitch
            checked={queue.anti_sleep}
            onChange={(next) => execAction(() => api.setAntiSleep(next))}
            label="Cegah Sleep"
          />

          {onBackToCampaign && activeCampaignTitle ? (
            <button
              type="button"
              onClick={onBackToCampaign}
              className="h-9 px-3 rounded-lg border border-indigo-500/25 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Kembali ke {activeCampaignTitle}
            </button>
          ) : (
            <button
              type="button"
              onClick={onBackToHub}
              className="h-9 px-3 rounded-lg border border-indigo-500/25 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Daftar Project
            </button>
          )}

          {/* Strictly 1 primary CTA on this page */}
          {isRunning ? (
            <button
              type="button"
              onClick={() =>
                execAction(() => api.pauseQueue(), "Antrean dijeda setelah tugas aktif.")
              }
              className="h-9 px-4 rounded-lg border border-amber-500/40 bg-amber-500/12 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Pause className="w-3.5 h-3.5" />
              {queue.pause_after_current ? "Menunggu Jeda..." : "Jeda Antrean"}
            </button>
          ) : (
            <button
              type="button"
              disabled={queuedCount === 0}
              onClick={() => execAction(() => api.startQueue(), "Antrean dimulai.")}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors shadow-xs"
            >
              <Play className="w-3.5 h-3.5" />
              Mulai / Lanjutkan
            </button>
          )}
        </div>
      </div>

      {/* 4 Symmetrical Summary Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] p-4 flex flex-col justify-between min-h-[98px]">
          <div className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
            Menunggu / Aktif
          </div>
          <div className="text-[22px] font-bold font-mono tabular text-slate-900 dark:text-slate-100 leading-tight">
            {pendingCount}
          </div>
          <div className="text-[11px] text-slate-400">
            {runningCount > 0
              ? `${runningCount} aktif · ${queuedCount} antre`
              : `${queuedCount} menunggu diproses`}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] p-4 flex flex-col justify-between min-h-[98px]">
          <div className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
            Video Selesai
          </div>
          <div className="text-[22px] font-bold font-mono tabular text-emerald-600 dark:text-emerald-400 leading-tight">
            {doneCount}
          </div>
          <div className="text-[11px] text-slate-400">Siap putar & unduh MP4</div>
        </div>

        <div className="rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] p-4 flex flex-col justify-between min-h-[98px]">
          <div className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
            Tugas Gagal
          </div>
          <div
            className={`text-[22px] font-bold font-mono tabular leading-tight ${
              failedCount > 0
                ? "text-rose-600 dark:text-rose-400"
                : "text-slate-900 dark:text-slate-100"
            }`}
          >
            {failedCount}
          </div>
          <div className="text-[11px] text-slate-400">
            {failedCount > 0 ? "Bisa diulangi sekaligus" : "Tidak ada kendala"}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] p-4 flex flex-col justify-between min-h-[98px]">
          <div className="flex items-center justify-between text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
            <span>Progres Batch</span>
            <span className="font-mono tabular font-semibold text-indigo-600 dark:text-indigo-400">
              {overallPct}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isRunning
                  ? "bg-indigo-600 cc-shimmer-bar"
                  : doneCount > 0 && doneCount === totalCount
                    ? "bg-emerald-500"
                    : "bg-indigo-600"
              }`}
              style={{
                width: `${totalCount > 0 ? Math.max(doneCount > 0 ? 6 : 0, overallPct) : 0}%`,
              }}
            />
          </div>
          <div className="text-[11px] font-mono tabular text-slate-400">
            Total {totalCount} video dalam batch
          </div>
        </div>
      </div>

      {/* Main 2-Column Symmetrical Workspace (Top & Bottom Aligned via items-stretch) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch flex-1">
        {/* Left: Render Spotlight (Static when idle, animated only while actively rendering) */}
        <div className="lg:col-span-5 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden flex flex-col">
          <div className="min-h-[48px] px-4 py-2.5 border-b border-[var(--cc-border)] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {isActiveRender ? (
                <MiniEqualizer active className="text-indigo-500" />
              ) : (
                <Film className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                Sorotan Render Aktif
              </span>
            </div>
            {activeJob && (
              <span className="text-[11px] font-mono tabular text-indigo-600 dark:text-indigo-300 shrink-0">
                {modeLabel(activeJob.mode)}
              </span>
            )}
          </div>

          {activeJob ? (
            <div className="cc-stage-grid flex-1 p-5 flex flex-col items-center justify-center min-h-[260px]">
              <div className="w-full max-w-[260px] flex flex-col items-center gap-3.5">
                <div className="relative w-[156px] aspect-[9/16] rounded-2xl border border-indigo-500/45 bg-slate-950/90 shadow-xl overflow-hidden flex flex-col items-center justify-between p-3.5 text-center">
                  {isRunning && (
                    <div className="cc-scan-sweep absolute inset-x-0 h-[2px] bg-indigo-500/75 shadow-[0_0_12px_rgba(99,102,241,0.85)]" />
                  )}
                  <div className="text-[10px] font-mono uppercase tracking-wider text-indigo-300/90 truncate max-w-full">
                    {activeJob.campaign_title}
                  </div>

                  <div className="space-y-2 my-auto">
                    <MiniEqualizer active={isRunning} className="h-5 text-indigo-400 mx-auto" />
                    <div className="text-[26px] font-bold font-mono tabular text-white leading-none">
                      {activeJob.progress_pct}%
                    </div>
                    <div className="text-[11px] text-slate-300 leading-snug px-1 line-clamp-3">
                      {activeJob.step}
                    </div>
                  </div>

                  <div className="w-full space-y-1.5">
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-indigo-500 transition-all duration-300 ${
                          isRunning ? "cc-shimmer-bar" : ""
                        }`}
                        style={{ width: `${Math.max(8, activeJob.progress_pct)}%` }}
                      />
                    </div>
                    <div className="text-[10.5px] font-semibold text-slate-200 truncate">
                      {activeJob.video_title}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenVideoEditor(activeJob.campaign_id, activeJob.video_id)}
                  className="h-8 px-3.5 rounded-lg border border-indigo-500/35 bg-indigo-500/18 hover:bg-indigo-500/28 text-indigo-100 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka di Editor
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 p-6 bg-[var(--cc-elevated)]/30 flex flex-col items-center justify-center text-center min-h-[260px]">
              <div className="w-12 h-20 rounded-xl border border-dashed border-[var(--cc-border-strong)] bg-[var(--cc-panel)] flex items-center justify-center text-slate-400 dark:text-slate-500 mb-3.5">
                {doneCount > 0 && queuedCount === 0 ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                ) : queue.status === "paused" ? (
                  <Pause className="w-5 h-5 text-amber-500" />
                ) : (
                  <Film className="w-5 h-5" />
                )}
              </div>
              <div className="text-[13.5px] font-semibold text-slate-800 dark:text-slate-100">
                {queue.status === "paused"
                  ? "Antrean Sedang Dijeda"
                  : queuedCount > 0
                    ? `${queuedCount} Video Siap Diproses`
                    : doneCount > 0
                      ? "Semua Render Batch Selesai"
                      : "Belum Ada Render Aktif"}
              </div>
              <p className="text-[12px] text-slate-500 dark:text-slate-400 max-w-xs mt-1 leading-relaxed">
                {queue.status === "paused"
                  ? "Klik Mulai / Lanjutkan di kanan atas untuk meneruskan antrean."
                  : queuedCount > 0
                    ? "Klik Mulai / Lanjutkan untuk memulai proses render video."
                    : doneCount > 0
                      ? "Pilih video di daftar kanan untuk memutar pratinjau atau mengunduh MP4."
                      : "Pilih video di tab Daftar Video lalu jalankan Proses Batch."}
              </p>
            </div>
          )}
        </div>

        {/* Right: Filterable Full Queue & History List */}
        <div className="lg:col-span-7 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden flex flex-col">
          {/* Symmetrical Toolbar Header */}
          <div className="min-h-[48px] px-4 py-2 border-b border-[var(--cc-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1 p-0.5 rounded-lg border border-indigo-500/20 bg-indigo-500/[0.05] overflow-x-auto">
              {(
                [
                  { id: "all", label: `Semua (${totalCount})` },
                  { id: "pending", label: `Menunggu (${pendingCount})` },
                  { id: "completed", label: `Selesai (${doneCount})` },
                  { id: "failed", label: `Gagal (${failedCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    filter === tab.id
                      ? "bg-indigo-500/18 text-indigo-700 dark:text-indigo-200 border-indigo-500/35 font-semibold"
                      : "border-transparent text-slate-600 dark:text-slate-300 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {failedCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    execAction(() => api.retryQueue(), "Tugas gagal dimasukkan ulang.")
                  }
                  className="h-7 px-2.5 rounded-md border border-indigo-500/25 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Ulangi Gagal
                </button>
              )}

              {(doneCount > 0 || failedCount > 0) && (
                <button
                  type="button"
                  onClick={() =>
                    execAction(() => api.clearQueue(), "Riwayat selesai dibersihkan.")
                  }
                  className="h-7 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] hover:bg-[var(--cc-panel)] text-[11.5px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap transition-colors"
                >
                  Bersihkan Selesai
                </button>
              )}

              <span className="text-[11.5px] font-mono tabular text-slate-400 pl-1">
                {filteredJobs.length} item
              </span>
            </div>
          </div>

          {/* Job List */}
          <div className="flex-1 divide-y divide-[var(--cc-border)] max-h-[500px] overflow-y-auto flex flex-col">
            {!filteredJobs.length ? (
              <div className="flex-1 p-6 flex flex-col items-center justify-center text-center min-h-[260px]">
                <Layers className="w-7 h-7 text-slate-400/70 mb-2.5" />
                <div className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">
                  {totalCount === 0
                    ? "Antrean Masih Kosong"
                    : "Tidak Ada Video Pada Filter Ini"}
                </div>
                <p className="text-[12px] text-slate-500 dark:text-slate-400 max-w-sm mt-1 leading-relaxed">
                  {totalCount === 0
                    ? "Masuk ke tab Daftar Video pada project Anda lalu klik Proses Semua Siap untuk mengisi antrean."
                    : "Pilih tab Semua untuk melihat seluruh tugas di antrean."}
                </p>
              </div>
            ) : (
              filteredJobs.map((job) => (
                <div
                  key={job.id}
                  className={`px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition-colors ${
                    job.status === "running"
                      ? "bg-indigo-500/[0.06]"
                      : "hover:bg-[var(--cc-elevated)]/45"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      {job.status === "completed" ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : job.status === "failed" ? (
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      ) : job.status === "running" ? (
                        <MiniEqualizer active={isRunning} className="text-indigo-500" />
                      ) : (
                        <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenVideoEditor(job.campaign_id, job.video_id)}
                        className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-500 truncate text-left cursor-pointer"
                      >
                        {job.video_title}
                      </button>

                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        {modeLabel(job.mode)}
                      </span>
                    </div>

                    <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5 pl-6">
                      {job.campaign_title} · {job.error || job.step}
                      {job.duration_sec != null ? ` (${job.duration_sec}s)` : ""}
                    </div>

                    {job.status === "running" && (
                      <div className="mt-2 pl-6 flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 max-w-sm rounded-full bg-indigo-500/20 overflow-hidden">
                          <div
                            className={`h-full rounded-full bg-indigo-600 transition-all duration-300 ${
                              isRunning ? "cc-shimmer-bar" : ""
                            }`}
                            style={{ width: `${Math.max(8, job.progress_pct)}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-mono tabular font-semibold text-indigo-600 dark:text-indigo-400">
                          {job.progress_pct}%
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Row Actions */}
                  <div className="flex items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                    {job.status === "queued" && (
                      <>
                        <button
                          type="button"
                          title="Pindah ke Paling Atas"
                          onClick={() => execAction(() => api.moveQueueJob(job.id, "top"))}
                          className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-[var(--cc-elevated)] cursor-pointer"
                        >
                          <ChevronsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Naikkan Urutan"
                          onClick={() => execAction(() => api.moveQueueJob(job.id, "up"))}
                          className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-[var(--cc-elevated)] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Hapus dari Antrean"
                          onClick={() => execAction(() => api.deleteQueueJob(job.id))}
                          className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}

                    {job.status === "completed" && (
                      <>
                        {job.mode !== "auto_draft" && (
                          <>
                            <button
                              type="button"
                              onClick={() => setPreviewJob(job)}
                              className="h-7 px-2.5 rounded-md border border-indigo-500/25 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Play className="w-3 h-3" />
                              Putar
                            </button>
                            <a
                              href={buildVideoUrl(job, true)}
                              className="h-7 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] hover:bg-[var(--cc-panel)] text-slate-700 dark:text-slate-200 text-[11.5px] font-medium inline-flex items-center gap-1 transition-colors"
                            >
                              <Download className="w-3 h-3" />
                              Unduh
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenVideoEditor(job.campaign_id, job.video_id)}
                          className="h-7 px-2.5 rounded-md border border-indigo-500/25 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          Editor
                        </button>
                      </>
                    )}

                    {job.status === "failed" && (
                      <button
                        type="button"
                        onClick={() => onOpenVideoEditor(job.campaign_id, job.video_id)}
                        className="h-7 px-2.5 rounded-md border border-indigo-500/25 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        Buka Editor
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Inline Completed Video Preview Modal */}
      <Modal
        open={Boolean(previewJob)}
        onClose={() => setPreviewJob(null)}
        title={previewJob ? `Pratinjau: ${previewJob.video_title}` : "Pratinjau Video"}
        subtitle={previewJob?.campaign_title}
        maxWidthClass="max-w-md"
        footer={
          previewJob && (
            <>
              <button
                type="button"
                onClick={() => setPreviewJob(null)}
                className="h-9 px-3.5 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium cursor-pointer"
              >
                Tutup
              </button>
              <a
                href={buildVideoUrl(previewJob, true)}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                Unduh MP4
              </a>
            </>
          )
        }
      >
        {previewJob && (
          <div className="flex justify-center">
            <video
              controls
              autoPlay
              playsInline
              className="w-full max-w-[270px] aspect-[9/16] rounded-xl bg-black border border-[var(--cc-border)]"
              src={buildVideoUrl(previewJob, false)}
            />
          </div>
        )}
      </Modal>
    </div>
  );
};
