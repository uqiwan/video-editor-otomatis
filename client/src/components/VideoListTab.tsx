import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Download,
  Edit3,
  Film,
  FolderArchive,
  GitBranch,
  PackageCheck,
  Play,
  Search,
  Share2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api } from "../api";
import { EDIT_STYLE_PRESETS } from "../presets";
import type {
  CampaignDetailResponse,
  QueueMode,
  QueueState,
  VideoUnitSummary,
} from "../types";
import { ExportPackageModal, MultiPlatformExportModal } from "./ExportModals";
import { fmtDur, MiniEqualizer, Modal, VideoStatusBadge } from "./UiPrimitives";

interface VideoListTabProps {
  detail: CampaignDetailResponse;
  queue: QueueState;
  onRefresh: () => void;
  onEditVideo: (videoId: string) => void;
  onOpenQueue: () => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

const HOOK_STRATEGY_OPTIONS = [
  { value: "pain_callout", label: "Pain Callout (Masalah)" },
  { value: "curiosity_gap", label: "Curiosity Gap (Penasaran)" },
  { value: "bukti_ekstrem", label: "Bukti Visual Ekstrem" },
  { value: "larangan", label: "Larangan / Warning" },
  { value: "before_after", label: "Before → After" },
  { value: "value_anchor", label: "Value / Harga Coret" },
  { value: "auto", label: "Otomatis" },
];

export const VideoListTab: React.FC<VideoListTabProps> = ({
  detail,
  queue,
  onRefresh,
  onEditVideo,
  onOpenQueue,
  notify,
}) => {
  const { campaign, videos } = detail;
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [playerVideo, setPlayerVideo] = useState<VideoUnitSummary | null>(null);
  const [playerNonce, setPlayerNonce] = useState<number>(0);
  const [variantSource, setVariantSource] = useState<VideoUnitSummary | null>(null);
  const [variantCount, setVariantCount] = useState<2 | 3>(2);
  const [variantHooks, setVariantHooks] = useState<
    Array<{ hookText: string; strategy: string }>
  >([
    { hookText: "", strategy: "pain_callout" },
    { hookText: "", strategy: "curiosity_gap" },
    { hookText: "", strategy: "bukti_ekstrem" },
  ]);
  const [creatingVariants, setCreatingVariants] = useState(false);
  const [pkgVideo, setPkgVideo] = useState<VideoUnitSummary | null>(null);
  const [multiVideo, setMultiVideo] = useState<VideoUnitSummary | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return videos.filter((v) => {
      if (statusFilter !== "all" && v.status !== statusFilter) return false;
      if (q && !v.title.toLowerCase().includes(q) && !v.id.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [videos, search, statusFilter]);

  const doneCount = videos.filter((v) => v.status === "selesai").length;

  const jobMap = useMemo(() => {
    const map = new Map<string, { status: string; pct: number; step: string }>();
    for (const j of queue.jobs) {
      if (j.status === "running" || j.status === "queued") {
        map.set(j.proyek_key, { status: j.status, pct: j.progress_pct, step: j.step });
      }
    }
    return map;
  }, [queue.jobs]);

  const enqueueMode = async (mode: QueueMode, videoIds?: string[]) => {
    try {
      const res = await api.enqueueCampaign(campaign.id, mode, videoIds ?? null, true);
      notify(
        `${res.added.length} video dimasukkan ke antrean.${
          res.skipped_duplicates.length
            ? ` (${res.skipped_duplicates.length} sudah antre)`
            : ""
        }`,
        "success"
      );
      setSelected(new Set());
      onOpenQueue();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const isFiltered = Boolean(search.trim()) || statusFilter !== "all";

  const handleMove = async (videoId: string, dir: -1 | 1) => {
    const ids = videos.map((v) => v.id);
    const idx = ids.indexOf(videoId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    try {
      await api.reorderVideos(campaign.id, ids);
      onRefresh();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleDeleteVideo = async (v: VideoUnitSummary) => {
    try {
      const res = await api.deleteOrReleaseVideo(campaign.id, v.id);
      notify(
        res.permanently_consumed
          ? `Video '${v.title}' dihapus (bahan terpakai tetap terkunci).`
          : `Video '${v.title}' dihapus; ${res.released_to_bank} bahan dikembalikan ke Bank Bahan.`,
        "info"
      );
      onRefresh();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleOpenVariantModal = (v: VideoUnitSummary) => {
    setVariantSource(v);
    setVariantCount(2);
    setVariantHooks([
      { hookText: "", strategy: "pain_callout" },
      { hookText: "", strategy: "curiosity_gap" },
      { hookText: "", strategy: "bukti_ekstrem" },
    ]);
  };

  const handleCreateVariants = async () => {
    if (!variantSource) return;
    setCreatingVariants(true);
    try {
      const slice = variantHooks.slice(0, variantCount).map((vh, i) => ({
        title: `${variantSource.title} [Hook ${String.fromCharCode(66 + i)}]`,
        hook_text_override: vh.hookText.trim() || null,
        strategi_hook: vh.strategy,
      }));
      const res = await api.createHookVariants(campaign.id, variantSource.id, {
        count: variantCount,
        variants: slice,
      });
      notify(
        `${res.created.length} variasi Hook A/B dibuat dari '${variantSource.title}'.`,
        "success"
      );
      setVariantSource(null);
      onRefresh();
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setCreatingVariants(false);
    }
  };

  const presetLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of EDIT_STYLE_PRESETS) map.set(p.id, p.nama);
    return map;
  }, []);

  return (
    <div className="flex-1 flex flex-col gap-4">
      {/* Batch Toolbar */}
      <div className="rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari video..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px] focus:outline-none focus:border-indigo-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
          >
            <option value="all">Semua Status ({videos.length})</option>
            <option value="siap_proses">Siap Diproses</option>
            <option value="draft_timeline">Draft Timeline</option>
            <option value="siap_ekspor">Siap Ekspor</option>
            <option value="selesai">Selesai</option>
            <option value="perlu_perhatian">Perlu Perhatian</option>
            <option value="menunggu_bahan">Menunggu Bahan</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selected.size > 0 ? (
            <>
              <button
                type="button"
                onClick={() => enqueueMode("full_auto", Array.from(selected))}
                className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Proses {selected.size} Terpilih
              </button>
              <button
                type="button"
                onClick={() => enqueueMode("auto_draft", Array.from(selected))}
                className="h-9 px-3 rounded-lg border border-indigo-500/25 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-[12.5px] font-medium cursor-pointer whitespace-nowrap"
              >
                Buat Draft ({selected.size})
              </button>
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="h-9 px-2.5 rounded-lg text-[12px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                Batal
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!videos.length}
              onClick={() => enqueueMode("full_auto")}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Proses Semua Siap
            </button>
          )}
        </div>
      </div>

      {/* Video Table / List */}
      <div className="rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
        {!filtered.length ? (
          <div className="p-10 text-center text-[12.5px] text-slate-500 dark:text-slate-400">
            {videos.length
              ? "Tidak ada video yang sesuai dengan filter."
              : "Belum ada daftar video. Buka tab Bahan lalu klik Pasangkan Otomatis."}
          </div>
        ) : (
          <div className="divide-y divide-[var(--cc-border)]">
            <div className="px-4 py-2 bg-[var(--cc-elevated)]/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-3">
              <input
                type="checkbox"
                checked={filtered.length > 0 && filtered.every((v) => selected.has(v.id))}
                onChange={(e) => {
                  if (e.target.checked) setSelected(new Set(filtered.map((v) => v.id)));
                  else setSelected(new Set());
                }}
                className="accent-indigo-600"
              />
              <span className="flex-1">Video & Bahan</span>
              <span className="w-32 hidden sm:block">Durasi / Slot</span>
              <span className="w-36">Status</span>
              <span className="w-56 text-right">Aksi</span>
            </div>

            {filtered.map((v, idx) => {
              const activeJob = jobMap.get(v.proyek_key);
              const clipCount = v.detail_files.length + v.demo_files.length + v.umum_files.length;
              const canCreateVariant =
                v.has_vo && (v.has_detail || v.has_demo || v.umum_files.length > 0);
              const presetBadge =
                v.gaya_edit && v.gaya_edit !== "custom" ? presetLabelMap.get(v.gaya_edit) : null;
              return (
                <div
                  key={v.id}
                  className="px-4 py-2.5 flex items-center gap-3 hover:bg-[var(--cc-elevated)]/45 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={selected.has(v.id)}
                    onChange={() => {
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (next.has(v.id)) next.delete(v.id);
                        else next.add(v.id);
                        return next;
                      });
                    }}
                    className="accent-indigo-600 shrink-0"
                  />

                  {/* Mini 9:16 visual badge */}
                  <button
                    type="button"
                    onClick={() => onEditVideo(v.id)}
                    className="w-8 h-12 rounded-md bg-[var(--cc-elevated)] border border-[var(--cc-border)] flex flex-col items-center justify-center shrink-0 text-[9.5px] font-mono tabular text-slate-500 hover:border-indigo-500 cursor-pointer"
                    title="Buka di Workspace Editing"
                  >
                    <Film className="w-3.5 h-3.5 mb-0.5 text-indigo-500/80" />
                    <span>{String(v.order || idx + 1).padStart(2, "0")}</span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEditVideo(v.id)}
                        className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-500 truncate text-left cursor-pointer max-w-full"
                      >
                        {v.title}
                      </button>
                      {v.is_variant && (
                        <span className="px-1.5 py-0.5 rounded border border-violet-500/30 bg-violet-500/12 text-violet-700 dark:text-violet-300 text-[10px] font-semibold inline-flex items-center gap-1 shrink-0">
                          <GitBranch className="w-2.5 h-2.5" />
                          Varian Hook
                        </span>
                      )}
                      {presetBadge && (
                        <span className="px-1.5 py-0.5 rounded border border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[10px] font-medium shrink-0">
                          {presetBadge}
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {v.vo_file || "Tanpa VO"} · {clipCount} klip bahan
                      {v.hook_text_override ? ` · Hook: "${v.hook_text_override}"` : ""}
                      {v.peringatan.length > 0 && !v.has_output ? ` · ${v.peringatan[0]}` : ""}
                    </div>
                    {activeJob && (
                      <div className="mt-1.5 max-w-md">
                        <div className="flex items-center justify-between text-[11px] text-indigo-600 dark:text-indigo-400">
                          <span className="inline-flex items-center gap-1.5 truncate">
                            <MiniEqualizer active={activeJob.status === "running"} className="text-indigo-500" />
                            {activeJob.step}
                          </span>
                          <span className="font-mono tabular">{activeJob.pct}%</span>
                        </div>
                        <div className="h-1.5 w-full bg-indigo-500/15 rounded-full mt-1 overflow-hidden">
                          <div
                            className="h-full bg-indigo-600 cc-shimmer-bar transition-all"
                            style={{ width: `${Math.max(8, activeJob.pct)}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="w-32 hidden sm:block text-[12px] font-mono tabular text-slate-600 dark:text-slate-300">
                    <div>VO: {fmtDur(v.vo_durasi)}</div>
                    <div className="text-[11px] text-slate-400">
                      {v.slot_count ? `${v.slot_count} adegan` : "Belum disusun"}
                    </div>
                  </div>

                  <div className="w-36 shrink-0">
                    <VideoStatusBadge status={v.status} />
                  </div>

                  <div className="w-56 flex items-center justify-end gap-1 shrink-0">
                    {v.has_output && (
                      <button
                        type="button"
                        title="Putar / Unduh Video"
                        onClick={() => {
                          setPlayerNonce(Date.now());
                          setPlayerVideo(v);
                        }}
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                    )}
                    {(v.has_rencana || v.has_output) && (
                      <>
                        <button
                          type="button"
                          title="Paket Siap Upload (Cover, Judul Hook & Caption)"
                          onClick={() => setPkgVideo(v)}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-amber-600 dark:text-amber-300 hover:bg-amber-500/12 cursor-pointer"
                        >
                          <PackageCheck className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          title="Ekspor Multi-Platform Sekaligus"
                          onClick={() => setMultiVideo(v)}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/12 cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    {canCreateVariant && (
                      <button
                        type="button"
                        title="Buat Variasi Hook A/B"
                        onClick={() => handleOpenVariantModal(v)}
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-violet-600 dark:text-violet-300 hover:bg-violet-500/12 cursor-pointer"
                      >
                        <GitBranch className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Edit Video Manual"
                      onClick={() => onEditVideo(v.id)}
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[var(--cc-elevated)] cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {!isFiltered && (
                      <>
                        <button
                          type="button"
                          title="Naikkan Urutan"
                          disabled={idx === 0}
                          onClick={() => handleMove(v.id, -1)}
                          className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Turunkan Urutan"
                          disabled={idx === filtered.length - 1}
                          onClick={() => handleMove(v.id, 1)}
                          className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      title="Hapus Video"
                      onClick={() => handleDeleteVideo(v)}
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Bottom Download All ZIP Footer */}
      {doneCount > 0 && (
        <div className="mt-auto sticky bottom-0 sm:bottom-2 z-20 rounded-xl border border-indigo-500/30 bg-[var(--cc-panel)]/95 backdrop-blur-md shadow-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[12.5px]">
            <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular">
              {doneCount} video selesai
            </span>
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              Siap diunduh sekaligus dalam arsip ZIP
            </span>
          </div>
          <a
            href={`/api/campaigns/${encodeURIComponent(campaign.id)}/download-all`}
            className="h-9 px-4 rounded-lg border border-indigo-500/30 bg-indigo-500/14 hover:bg-indigo-500/22 text-indigo-700 dark:text-indigo-200 text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <FolderArchive className="w-4 h-4" />
            Unduh Semua ZIP ({doneCount})
          </a>
        </div>
      )}

      {/* A/B Hook Variants Generator Modal */}
      <Modal
        open={Boolean(variantSource)}
        onClose={() => !creatingVariants && setVariantSource(null)}
        title={`Buat Variasi Hook A/B`}
        subtitle={
          variantSource
            ? `Sumber: ${variantSource.title} · Menggunakan VO & klip yang sama untuk uji retensi 3 detik pertama.`
            : undefined
        }
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              disabled={creatingVariants}
              onClick={() => setVariantSource(null)}
              className="h-9 px-3.5 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={creatingVariants}
              onClick={() => void handleCreateVariants()}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <GitBranch className="w-3.5 h-3.5" />
              {creatingVariants ? "Membuat Variasi..." : `Buat ${variantCount} Variasi Hook`}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold text-slate-700 dark:text-slate-200">
              Jumlah Variasi Tambahan
            </label>
            <div className="grid grid-cols-2 gap-2">
              {([2, 3] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setVariantCount(n)}
                  className={`h-9 rounded-lg border text-[12.5px] font-semibold cursor-pointer transition-colors ${
                    variantCount === n
                      ? "border-indigo-500 bg-indigo-500/14 text-indigo-700 dark:text-indigo-200"
                      : "border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {n} Variasi Hook (Total {n + 1} versi)
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {variantHooks.slice(0, variantCount).map((vh, idx) => (
              <div
                key={idx}
                className="p-3 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-elevated)]/40 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-indigo-600 dark:text-indigo-300">
                    Variasi {String.fromCharCode(66 + idx)}
                  </span>
                  <select
                    value={vh.strategy}
                    onChange={(e) => {
                      const next = [...variantHooks];
                      next[idx] = { ...next[idx], strategy: e.target.value };
                      setVariantHooks(next);
                    }}
                    className="h-7 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-[11px]"
                  >
                    {HOOK_STRATEGY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={vh.hookText}
                  onChange={(e) => {
                    const next = [...variantHooks];
                    next[idx] = { ...next[idx], hookText: e.target.value };
                    setVariantHooks(next);
                  }}
                  placeholder={`Teks hook pembuka Variasi ${String.fromCharCode(66 + idx)} (kosongkan = otomatis dari skrip)`}
                  className="w-full h-8 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-[12px]"
                />
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* Video Output Player & Download Modal */}
      <Modal
        open={Boolean(playerVideo)}
        onClose={() => setPlayerVideo(null)}
        title={playerVideo ? `Hasil Video: ${playerVideo.title}` : "Putar Video"}
        subtitle={playerVideo?.output_file || undefined}
        maxWidthClass="max-w-md"
        footer={
          playerVideo && (
            <>
              <button
                type="button"
                onClick={() => setPlayerVideo(null)}
                className="h-9 px-3.5 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium cursor-pointer"
              >
                Tutup
              </button>
              <a
                href={`/api/video?proyek=${encodeURIComponent(
                  playerVideo.proyek_key
                )}&jenis=final&download=1&filename=${encodeURIComponent(
                  playerVideo.output_file || `${playerVideo.id}.mp4`
                )}`}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                Unduh MP4
              </a>
            </>
          )
        }
      >
        {playerVideo && (
          <div className="flex justify-center">
            <video
              controls
              autoPlay
              playsInline
              className="w-full max-w-[270px] aspect-[9/16] rounded-xl bg-black border border-[var(--cc-border)]"
              src={`/api/video?proyek=${encodeURIComponent(
                playerVideo.proyek_key
              )}&jenis=final&t=${playerNonce}`}
            />
          </div>
        )}
      </Modal>

      <ExportPackageModal
        open={Boolean(pkgVideo)}
        campaignId={campaign.id}
        videoId={pkgVideo?.id || ""}
        videoTitle={pkgVideo?.title || ""}
        defaultPlatform={campaign.platform_target}
        onClose={() => setPkgVideo(null)}
        notify={notify}
      />

      <MultiPlatformExportModal
        open={Boolean(multiVideo)}
        campaignId={campaign.id}
        videoId={multiVideo?.id || ""}
        videoTitle={multiVideo?.title || ""}
        onClose={() => setMultiVideo(null)}
        onExportDone={onRefresh}
        notify={notify}
      />
    </div>
  );
};
