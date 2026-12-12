import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileAudio,
  FileText,
  Film,
  Loader2,
  Pause,
  Play,
  Search,
  X,
} from "lucide-react";
import { api } from "../api";
import type {
  AssetBucket,
  LedgerEntry,
  SmartBucketTarget,
  SmartClassifiedItem,
  SmartCommitDecision,
  SmartImportJobSummary,
} from "../types";
import { fmtBytes, fmtDur, Modal } from "./UiPrimitives";

type ReviewFilter =
  | "all"
  | "review"
  | "vo_script"
  | "detail"
  | "demo"
  | "umum"
  | "bgm"
  | "duplicate";

export interface SmartUploadProgressState {
  active: boolean;
  done: number;
  total: number;
  currentName: string;
  finalizing: boolean;
}

interface SmartImportModalProps {
  open: boolean;
  campaignId: string;
  job: SmartImportJobSummary | null;
  uploadProgress: SmartUploadProgressState | null;
  skipDuplicate: boolean;
  existingLedger: LedgerEntry[];
  onJobUpdated: (next: SmartImportJobSummary) => void;
  onCommitted: (msg: string) => void;
  onCloseDiscard: () => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

function bucketLabel(bucket: SmartBucketTarget): string {
  switch (bucket) {
    case "vo":
      return "Voice Over (VO)";
    case "script":
      return "Skrip Narasi";
    case "detail":
      return "Detail Produk";
    case "demo":
      return "Demo Pemakaian";
    case "umum":
      return "Umum / B-roll";
    case "bgm":
      return "BGM Musik";
    default:
      return "Abaikan";
  }
}

function allowedTargetsForKind(kind: SmartClassifiedItem["media_kind"]): SmartBucketTarget[] {
  if (kind === "audio") return ["vo", "bgm", "ignore"];
  if (kind === "video") return ["detail", "demo", "umum", "ignore"];
  if (kind === "script") return ["script", "ignore"];
  return ["ignore"];
}

export const SmartImportModal: React.FC<SmartImportModalProps> = ({
  open,
  campaignId,
  job,
  uploadProgress,
  skipDuplicate,
  existingLedger,
  onJobUpdated,
  onCommitted,
  onCloseDiscard,
  notify,
}) => {
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [search, setSearch] = useState("");
  const [decisions, setDecisions] = useState<Record<string, SmartBucketTarget>>({});
  const [scriptPairs, setScriptPairs] = useState<
    Record<string, { voItemId: string | null; existingName: string | null }>
  >({});
  const [committing, setCommitting] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [zoomThumb, setZoomThumb] = useState<{ url: string; name: string } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Poll local_scan job until ready or failed
  useEffect(() => {
    if (!open || !job || job.status !== "scanning" || job.source_mode !== "local_scan") {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const next = await api.getSmartJob(campaignId, job.batch_id);
        onJobUpdated(next);
      } catch {
        // transient poll ignore
      }
    }, 450);
    return () => window.clearInterval(timer);
  }, [open, job, campaignId, onJobUpdated]);

  // Initialize editable decisions & script pairs when job becomes ready
  useEffect(() => {
    if (!job || job.status !== "ready") return;
    const nextDec: Record<string, SmartBucketTarget> = {};
    const nextPairs: Record<string, { voItemId: string | null; existingName: string | null }> = {};

    for (const item of job.items) {
      if (skipDuplicate && item.duplicate_of) {
        nextDec[item.item_id] = "ignore";
      } else {
        nextDec[item.item_id] = item.detected_bucket;
      }
      if (item.media_kind === "script") {
        nextPairs[item.item_id] = {
          voItemId: item.paired_vo_item_id ?? null,
          existingName: item.paired_vo_existing_filename ?? null,
        };
      }
    }
    setDecisions(nextDec);
    setScriptPairs(nextPairs);
    setFilter("all");
    setSearch("");
  }, [job, skipDuplicate]);

  // Stop audio preview when modal closes
  useEffect(() => {
    if (!open && audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
      setPlayingId(null);
      setZoomThumb(null);
    }
  }, [open]);

  const items = useMemo(() => job?.items ?? [], [job]);

  const counts = useMemo(() => {
    const out = {
      vo: 0,
      script: 0,
      detail: 0,
      demo: 0,
      umum: 0,
      bgm: 0,
      ignore: 0,
      review: 0,
      duplicate: 0,
      readyToImport: 0,
    };
    for (const item of items) {
      const target = decisions[item.item_id] ?? item.detected_bucket;
      if (target in out) {
        out[target as keyof typeof out] += 1;
      }
      if (item.duplicate_of) {
        out.duplicate += 1;
      }
      if (item.needs_review && target !== "ignore" && !item.duplicate_of) {
        out.review += 1;
      }
      if (target !== "ignore" && !(skipDuplicate && item.duplicate_of)) {
        out.readyToImport += 1;
      }
    }
    return out;
  }, [items, decisions, skipDuplicate]);

  // Active VO candidates (both from current batch & existing ledger without script)
  const batchVoOptions = useMemo(
    () =>
      items.filter(
        (it) =>
          it.media_kind === "audio" &&
          (decisions[it.item_id] ?? it.detected_bucket) === "vo" &&
          !(skipDuplicate && it.duplicate_of)
      ),
    [items, decisions, skipDuplicate]
  );

  const existingVoOptions = useMemo(
    () => existingLedger.filter((e) => e.bucket === "vo" && !e.script_file),
    [existingLedger]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const target = decisions[item.item_id] ?? item.detected_bucket;
      if (filter === "review" && (!item.needs_review || target === "ignore")) return false;
      if (filter === "vo_script" && target !== "vo" && target !== "script") return false;
      if (filter === "detail" && target !== "detail") return false;
      if (filter === "demo" && target !== "demo") return false;
      if (filter === "umum" && target !== "umum") return false;
      if (filter === "bgm" && target !== "bgm") return false;
      if (filter === "duplicate" && !item.duplicate_of) return false;
      if (
        q &&
        !item.original_name.toLowerCase().includes(q) &&
        !item.relative_path.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, decisions, filter, search]);

  const togglePlayAudio = (item: SmartClassifiedItem) => {
    if (!job) return;
    if (playingId === item.item_id && audioRef.current) {
      audioRef.current.pause();
      setPlayingId(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(api.smartPreviewUrl(campaignId, job.batch_id, item.item_id, "audio"));
    audioRef.current = audio;
    setPlayingId(item.item_id);
    audio.onended = () => setPlayingId(null);
    audio.onerror = () => {
      setPlayingId(null);
      notify(`Audio pratinjau gagal diputar untuk ${item.original_name}`, "error");
    };
    void audio.play().catch(() => setPlayingId(null));
  };

  const applyBulkVideoBucket = (target: Extract<AssetBucket, "detail" | "demo" | "umum">) => {
    setDecisions((prev) => {
      const next = { ...prev };
      for (const item of filteredItems) {
        if (item.media_kind === "video" && !(skipDuplicate && item.duplicate_of)) {
          next[item.item_id] = target;
        }
      }
      return next;
    });
  };

  const handleCommit = async () => {
    if (!job || job.status !== "ready") return;
    setCommitting(true);
    try {
      const payloadDecisions: SmartCommitDecision[] = items.map((item) => {
        const finalBucket = decisions[item.item_id] ?? item.detected_bucket;
        const pair = scriptPairs[item.item_id];
        return {
          item_id: item.item_id,
          final_bucket: finalBucket,
          paired_vo_item_id: pair?.voItemId ?? null,
          paired_vo_existing_filename: pair?.existingName ?? null,
        };
      });

      const res = await api.commitSmartImport(campaignId, {
        batch_id: job.batch_id,
        skip_duplicate: skipDuplicate,
        decisions: payloadDecisions,
      });

      const parts = [
        `${res.committed_count} bahan masuk`,
        res.scripts_linked ? `${res.scripts_linked} skrip terhubung ke VO` : "",
        res.skipped_duplicates ? `${res.skipped_duplicates} duplikat dilewati` : "",
        res.learned_hints_count ? "aturan folder diingat" : "",
      ].filter(Boolean);

      onCommitted(`Impor pintar selesai: ${parts.join(", ")}.`);
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setCommitting(false);
    }
  };

  const isUploading = Boolean(uploadProgress?.active);
  const isScanning = isUploading || job?.status === "scanning";
  const isFailed = job?.status === "failed";
  const isReady = !isUploading && job?.status === "ready";

  const scanPct = isUploading
    ? uploadProgress && uploadProgress.total > 0
      ? Math.round((uploadProgress.done / uploadProgress.total) * 100)
      : 10
    : job && job.total_files > 0
      ? Math.round((job.processed_files / job.total_files) * 100)
      : 0;

  return (
    <>
      <Modal
        open={open}
        onClose={onCloseDiscard}
        title="Impor Pintar dari 1 Folder Campuran"
        subtitle={
          job?.source_label
            ? `Sumber: ${job.source_label}`
            : "Menganalisis audio, skrip, klip produk, dan musik secara otomatis."
        }
        maxWidthClass="max-w-5xl"
        footer={
          isReady ? (
            <>
              <div className="mr-auto text-[12px] text-slate-500 dark:text-slate-400 tabular">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {counts.readyToImport}
                </span>{" "}
                berkas siap dimasukkan
                {counts.review > 0 ? ` · ${counts.review} perlu konfirmasi` : ""}
              </div>
              <button
                type="button"
                onClick={onCloseDiscard}
                disabled={committing}
                className="h-9 px-4 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.04] cursor-pointer whitespace-nowrap"
              >
                Batal &amp; Buang
              </button>
              <button
                type="button"
                disabled={committing || counts.readyToImport === 0}
                onClick={handleCommit}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[12.5px] font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {committing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Memasukkan...
                  </>
                ) : (
                  `Masukkan ${counts.readyToImport} Bahan`
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onCloseDiscard}
              className="h-9 px-4 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Tutup
            </button>
          )
        }
      >
        {isScanning ? (
          <div className="py-10 px-4 max-w-md mx-auto text-center space-y-4">
            <Loader2 className="w-8 h-8 text-indigo-500 animate-spin mx-auto" />
            <div>
              <div className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                {uploadProgress?.finalizing
                  ? "Menjalankan analisis visual & pemasangan skrip..."
                  : isUploading
                    ? `Mengunggah & memeriksa berkas (${uploadProgress?.done ?? 0}/${uploadProgress?.total ?? 0})`
                    : `Memindai folder & sinyal media (${job?.processed_files ?? 0}/${job?.total_files ?? 0})`}
              </div>
              {uploadProgress?.currentName && !uploadProgress.finalizing && (
                <div className="text-[12px] text-slate-500 dark:text-slate-400 truncate mt-1">
                  {uploadProgress.currentName}
                </div>
              )}
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all duration-200"
                style={{ width: `${Math.max(6, scanPct)}%` }}
              />
            </div>
            <div className="text-[11.5px] font-mono tabular text-slate-500">{scanPct}% selesai</div>
          </div>
        ) : isFailed ? (
          <div className="py-8 text-center space-y-2">
            <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
            <div className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
              Pemindaian Gagal
            </div>
            <p className="text-[12.5px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {job?.error || "Terjadi kendala saat memindai folder bahan."}
            </p>
          </div>
        ) : isReady ? (
          <div className="space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-3 sm:grid-cols-6 border border-[var(--cc-border)] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[var(--cc-border)] bg-[var(--cc-canvas)]">
              {[
                { label: "Voice Over", value: counts.vo },
                { label: "Skrip", value: counts.script },
                { label: "Detail Produk", value: counts.detail },
                { label: "Demo Pakai", value: counts.demo },
                { label: "Umum / BGM", value: counts.umum + counts.bgm },
                { label: "Perlu Cek", value: counts.review },
              ].map((stat) => (
                <div key={stat.label} className="px-3 py-2.5 text-center">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{stat.label}</div>
                  <div className="text-[16px] font-bold font-mono tabular text-slate-900 dark:text-slate-100 mt-0.5">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {job?.ai_warning && (
              <div className="px-3.5 py-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[12px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{job.ai_warning}</span>
              </div>
            )}

            {/* Filter & Batch Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--cc-canvas)] border border-[var(--cc-border)]">
                {(
                  [
                    ["all", `Semua (${items.length})`],
                    ["review", `Perlu Cek (${counts.review})`],
                    ["vo_script", `VO & Skrip (${counts.vo + counts.script})`],
                    ["detail", `Detail (${counts.detail})`],
                    ["demo", `Demo (${counts.demo})`],
                    ["bgm", `BGM (${counts.bgm})`],
                    ...(counts.duplicate > 0 ? [["duplicate", `Duplikat (${counts.duplicate})`]] : []),
                  ] as Array<[ReviewFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      filter === key
                        ? "bg-[var(--cc-elevated)] text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari file atau folder..."
                    className="h-8 w-48 pl-8 pr-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] text-slate-900 dark:text-slate-100"
                  />
                </div>

                {filteredItems.some((it) => it.media_kind === "video") && (
                  <select
                    aria-label="Ubah semua video terfilter"
                    defaultValue=""
                    onChange={(e) => {
                      const val = e.target.value as "detail" | "demo" | "umum" | "";
                      if (val) applyBulkVideoBucket(val);
                      e.target.value = "";
                    }}
                    className="h-8 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <option value="">Ubah video terfilter ke...</option>
                    <option value="detail">Semua ke Detail Produk</option>
                    <option value="demo">Semua ke Demo Pemakaian</option>
                    <option value="umum">Semua ke Umum / B-roll</option>
                  </select>
                )}
              </div>
            </div>

            {/* Staging Items List */}
            <div className="border border-[var(--cc-border)] rounded-lg divide-y divide-[var(--cc-border)] max-h-[48vh] overflow-y-auto">
              {!filteredItems.length ? (
                <div className="p-8 text-center text-[12.5px] text-slate-500">
                  Tidak ada berkas yang cocok dengan filter saat ini.
                </div>
              ) : (
                filteredItems.map((item) => {
                  const target = decisions[item.item_id] ?? item.detected_bucket;
                  const isDupSkipped = Boolean(item.duplicate_of && skipDuplicate);
                  const allowed = allowedTargetsForKind(item.media_kind);
                  const pair = scriptPairs[item.item_id];

                  return (
                    <div
                      key={item.item_id}
                      className={`px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        item.needs_review && target !== "ignore" && !isDupSkipped
                          ? "bg-amber-500/[0.04]"
                          : isDupSkipped || target === "ignore"
                            ? "opacity-60"
                            : "hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                      }`}
                    >
                      {/* Left: Preview + File Details */}
                      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        {item.media_kind === "video" ? (
                          item.preview_thumb_ready ? (
                            <button
                              type="button"
                              onClick={() =>
                                setZoomThumb({
                                  url: api.smartPreviewUrl(
                                    campaignId,
                                    job.batch_id,
                                    item.item_id,
                                    "thumb"
                                  ),
                                  name: item.original_name,
                                })
                              }
                              title="Klik untuk memperbesar pratinjau frame"
                              className="w-24 h-9 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0 cursor-zoom-in"
                            >
                              <img
                                src={api.smartPreviewUrl(
                                  campaignId,
                                  job.batch_id,
                                  item.item_id,
                                  "thumb"
                                )}
                                alt={`Pratinjau ${item.original_name}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <div className="w-24 h-9 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex items-center justify-center text-slate-400 shrink-0">
                              <Film className="w-4 h-4" />
                            </div>
                          )
                        ) : item.media_kind === "audio" ? (
                          <button
                            type="button"
                            onClick={() => togglePlayAudio(item)}
                            aria-label={playingId === item.item_id ? "Hentikan audio" : "Putar audio"}
                            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-indigo-500/10 hover:border-indigo-500/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            {playingId === item.item_id ? (
                              <Pause className="w-4 h-4" />
                            ) : (
                              <Play className="w-4 h-4" />
                            )}
                          </button>
                        ) : (
                          <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                            {item.media_kind === "script" ? (
                              <FileText className="w-4 h-4" />
                            ) : (
                              <FileAudio className="w-4 h-4" />
                            )}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-[12.5px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {item.original_name}
                            </span>
                            {item.duplicate_of ? (
                              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                                Duplikat dari {item.duplicate_of}
                              </span>
                            ) : item.needs_review && target !== "ignore" ? (
                              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 tabular">
                                Perlu Cek ({item.confidence}%)
                              </span>
                            ) : target !== "ignore" ? (
                              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 tabular">
                                <CheckCircle2 className="w-3 h-3" />
                                Yakin {item.confidence}%
                              </span>
                            ) : null}
                          </div>

                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 mt-0.5 tabular">
                            <span className="truncate max-w-[260px]" title={item.relative_path}>
                              {item.relative_path}
                            </span>
                            {item.durasi != null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{fmtDur(item.durasi)}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{fmtBytes(item.size_bytes)}</span>
                            {item.reasons.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-slate-600 dark:text-slate-300">
                                  {item.reasons.slice(0, 2).join(" · ")}
                                </span>
                              </>
                            )}
                          </div>

                          {item.script_excerpt && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 italic">
                              &ldquo;{item.script_excerpt}&rdquo;
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Right: Category & Script Pair Selectors */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {item.media_kind === "script" && target === "script" && (
                          <select
                            aria-label={`Pasangan VO untuk ${item.original_name}`}
                            value={
                              pair?.voItemId
                                ? `batch:${pair.voItemId}`
                                : pair?.existingName
                                  ? `existing:${pair.existingName}`
                                  : ""
                            }
                            onChange={(e) => {
                              const v = e.target.value;
                              setScriptPairs((prev) => ({
                                ...prev,
                                [item.item_id]: v.startsWith("batch:")
                                  ? { voItemId: v.slice(6), existingName: null }
                                  : v.startsWith("existing:")
                                    ? { voItemId: null, existingName: v.slice(9) }
                                    : { voItemId: null, existingName: null },
                              }));
                            }}
                            className="h-8 max-w-[200px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11.5px] text-slate-800 dark:text-slate-200"
                          >
                            <option value="">Cocokkan nama VO otomatis</option>
                            {batchVoOptions.map((vo) => (
                              <option key={vo.item_id} value={`batch:${vo.item_id}`}>
                                VO Baru: {vo.original_name}
                              </option>
                            ))}
                            {existingVoOptions.map((vo) => (
                              <option key={vo.id} value={`existing:${vo.filename}`}>
                                VO Stok: {vo.filename}
                              </option>
                            ))}
                          </select>
                        )}

                        <select
                          aria-label={`Kategori untuk ${item.original_name}`}
                          value={target}
                          disabled={isDupSkipped}
                          onChange={(e) => {
                            const val = e.target.value as SmartBucketTarget;
                            setDecisions((prev) => ({ ...prev, [item.item_id]: val }));
                          }}
                          className={`h-8 px-2.5 rounded-lg border text-[12px] font-medium cursor-pointer disabled:cursor-not-allowed ${
                            target === "ignore"
                              ? "border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-slate-500"
                              : item.needs_review
                                ? "border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200"
                                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {allowed.map((opt) => (
                            <option key={opt} value={opt}>
                              {bucketLabel(opt)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Contact sheet zoom preview */}
      {zoomThumb && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/80"
          onClick={() => setZoomThumb(null)}
        >
          <div
            className="max-w-3xl w-full rounded-xl bg-[var(--cc-panel)] border border-[var(--cc-border)] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-[var(--cc-border)] flex items-center justify-between gap-3">
              <span className="text-[12.5px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                {zoomThumb.name} (Urutan 4 Frame Awal → Akhir)
              </span>
              <button
                type="button"
                onClick={() => setZoomThumb(null)}
                className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950 flex items-center justify-center">
              <img
                src={zoomThumb.url}
                alt={zoomThumb.name}
                referrerPolicy="no-referrer"
                className="max-h-[65vh] w-auto rounded object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
