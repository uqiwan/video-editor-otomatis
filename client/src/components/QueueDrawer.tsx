import React from "react";
import {
  AlertCircle,
  ArrowUp,
  CheckCircle2,
  ChevronsUp,
  Clock,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api";
import type { QueueJob, QueueState } from "../types";
import { ToggleSwitch } from "./UiPrimitives";

interface QueueDrawerProps {
  open: boolean;
  onClose: () => void;
  queue: QueueState;
  onOpenVideoEditor: (campaignId: string, videoId: string) => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({
  open,
  onClose,
  queue,
  onOpenVideoEditor,
  notify,
}) => {
  if (!open) return null;

  const activeJob = queue.jobs.find((j) => j.id === queue.active_job_id) || null;
  const queuedCount = queue.jobs.filter((j) => j.status === "queued").length;
  const failedCount = queue.jobs.filter((j) => j.status === "failed").length;
  const doneCount = queue.jobs.filter((j) => j.status === "completed").length;
  const totalCount = queue.jobs.length;
  const overallPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const execAction = async (fn: () => Promise<unknown>, okMsg?: string) => {
    try {
      await fn();
      if (okMsg) notify(okMsg, "info");
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg h-full bg-[var(--cc-panel)] border-l border-[var(--cc-border)] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--cc-border)] flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
              Antrean Pembuatan Video
            </h3>
            <p className="text-[12px] text-slate-500 dark:text-slate-400 font-mono tabular mt-0.5">
              {queue.status === "running"
                ? "Berjalan"
                : queue.status === "paused"
                  ? "Dijeda"
                  : "Siap"}{" "}
              · {doneCount}/{totalCount} selesai · {queuedCount} menunggu
            </p>
            {totalCount > 0 && (
              <div className="h-1 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden mt-2">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${overallPct}%` }}
                />
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-[var(--cc-elevated)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Controls */}
        <div className="px-5 py-3 border-b border-[var(--cc-border)] bg-[var(--cc-elevated)]/60 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {queue.status === "running" ? (
              <button
                type="button"
                onClick={() => execAction(() => api.pauseQueue(), "Antrean dijeda setelah tugas aktif.")}
                className="h-8 px-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                {queue.pause_after_current ? "Menunggu Jeda..." : "Jeda Antrean"}
              </button>
            ) : (
              <button
                type="button"
                disabled={queuedCount === 0}
                onClick={() => execAction(() => api.startQueue(), "Antrean dimulai.")}
                className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Mulai / Lanjutkan
              </button>
            )}

            {failedCount > 0 && (
              <button
                type="button"
                onClick={() => execAction(() => api.retryQueue(), "Tugas gagal dimasukkan ulang.")}
                className="h-8 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--cc-elevated)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Ulangi Gagal ({failedCount})
              </button>
            )}

            {(doneCount > 0 || failedCount > 0) && (
              <button
                type="button"
                onClick={() => execAction(() => api.clearQueue(), "Riwayat selesai dibersihkan.")}
                className="h-8 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-[12px] font-medium hover:bg-[var(--cc-elevated)] cursor-pointer"
              >
                Bersihkan Selesai
              </button>
            )}
          </div>

          <ToggleSwitch
            checked={queue.anti_sleep}
            onChange={(next) => execAction(() => api.setAntiSleep(next))}
            label="Cegah Sleep"
          />
        </div>

        {/* Active Job Highlight */}
        {activeJob && (
          <div className="px-5 py-3.5 border-b border-[var(--cc-border)] bg-indigo-500/8">
            <div className="flex items-center justify-between gap-2 text-[12.5px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 truncate">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                {activeJob.campaign_title} · {activeJob.video_title}
              </span>
              <span className="font-mono tabular text-indigo-600 dark:text-indigo-400">
                {activeJob.progress_pct}%
              </span>
            </div>
            <div className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-1 truncate">
              {activeJob.step}
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden mt-2">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${activeJob.progress_pct}%` }}
              />
            </div>
          </div>
        )}

        {/* Job List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--cc-border)]">
          {!queue.jobs.length ? (
            <div className="p-10 text-center text-[12.5px] text-slate-500 dark:text-slate-400">
              Belum ada video di antrean pembuatan. Pilih video dari tab Daftar Video untuk memproses secara batch.
            </div>
          ) : (
            queue.jobs.map((job: QueueJob) => (
              <div key={job.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[var(--cc-elevated)]/40">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {job.status === "completed" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : job.status === "failed" ? (
                      <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    ) : job.status === "running" ? (
                      <Loader2 className="w-4 h-4 text-indigo-500 animate-spin shrink-0" />
                    ) : (
                      <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onOpenVideoEditor(job.campaign_id, job.video_id);
                        onClose();
                      }}
                      className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-500 truncate text-left cursor-pointer"
                    >
                      {job.video_title}
                    </button>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {job.mode}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5 pl-6">
                    {job.campaign_title} · {job.error || job.step}
                    {job.duration_sec != null ? ` (${job.duration_sec}s)` : ""}
                  </div>
                </div>

                {job.status === "queued" && (
                  <div className="flex items-center gap-1 shrink-0">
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
                      title="Naikkan"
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
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
