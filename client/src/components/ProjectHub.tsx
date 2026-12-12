import React, { useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowRight,
  Film,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type { CampaignSummary, SessionState } from "../types";

interface ProjectHubProps {
  campaigns: CampaignSummary[];
  loading: boolean;
  session: SessionState | null;
  onCreateNew: () => void;
  onOpenCampaign: (id: string) => void;
  onEditCampaign: (c: CampaignSummary) => void;
  onArchiveOrDelete: (c: CampaignSummary, mode: "archive" | "delete") => void;
  onResumeSession: () => void;
}

export const ProjectHub: React.FC<ProjectHubProps> = ({
  campaigns,
  loading,
  session,
  onCreateNew,
  onOpenCampaign,
  onEditCampaign,
  onArchiveOrDelete,
  onResumeSession,
}) => {
  const [query, setQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (!menuOpenId) return;
    const onDocClick = () => setMenuOpenId(null);
    window.addEventListener("click", onDocClick);
    return () => window.removeEventListener("click", onDocClick);
  }, [menuOpenId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (platformFilter !== "all" && c.platform_target !== platformFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.nama_produk || "").toLowerCase().includes(q) ||
        (c.preset || "").toLowerCase().includes(q)
      );
    });
  }, [campaigns, query, platformFilter]);

  const lastCampaign = useMemo(() => {
    if (!session?.last_campaign_id) return null;
    return campaigns.find((c) => c.id === session.last_campaign_id) || null;
  }, [campaigns, session]);

  return (
    <div className="flex-1 flex flex-col gap-5">
      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama project atau produk..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-panel)] text-[12.5px] focus:outline-none focus:border-indigo-500"
            />
          </div>
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-panel)] text-[12.5px]"
          >
            <option value="all">Semua Platform</option>
            <option value="universal">Universal (Mirroring)</option>
            <option value="tiktok">TikTok</option>
            <option value="shopee">Shopee Video</option>
            <option value="reels">IG Reels</option>
            <option value="shorts">YT Shorts</option>
          </select>
        </div>
        <div className="text-[12px] text-slate-500 dark:text-slate-400 font-mono tabular">
          {filtered.length} Project
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && !campaigns.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-44 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] p-4 animate-pulse"
            >
              <div className="h-4 w-2/3 bg-slate-200 dark:bg-slate-800 rounded mb-3" />
              <div className="h-3 w-1/2 bg-slate-200 dark:bg-slate-800 rounded mb-6" />
              <div className="h-2 w-full bg-slate-200 dark:bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      ) : !filtered.length ? (
        /* Empty State */
        <div className="rounded-xl border border-dashed border-[var(--cc-border-strong)] bg-[var(--cc-panel)]/70 p-10 text-center">
          <div className="mx-auto w-11 h-11 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center mb-3">
            <Film className="w-5 h-5" />
          </div>
          <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
            {campaigns.length ? "Tidak ada project yang cocok" : "Belum ada Project di ClipCut"}
          </h3>
          <p className="text-[12.5px] text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1 mb-4">
            {campaigns.length
              ? "Coba ubah kata kunci pencarian atau filter platform Anda."
              : "Buat project pertama Anda untuk mulai mengunggah bahan VO & klip video, lalu produksi banyak variasi video 9:16 secara otomatis."}
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            Buat Project Pertama
          </button>
        </div>
      ) : (
        /* Populated Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((c) => {
            const total = c.progres.total_video || 0;
            const selesai = c.progres.selesai || 0;
            const pct = total > 0 ? Math.round((selesai / total) * 100) : 0;
            const stokTotal =
              c.stok.vo_tersedia +
              c.stok.detail_tersedia +
              c.stok.demo_tersedia +
              c.stok.umum_tersedia;
            const isMenuOpen = menuOpenId === c.id;

            return (
              <div
                key={c.id}
                className="group relative rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] p-4 flex flex-col justify-between gap-4 hover:border-[var(--cc-border-strong)] transition-colors duration-150"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenCampaign(c.id)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <h3 className="text-[14.5px] font-semibold text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors truncate">
                        {c.title}
                      </h3>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {c.nama_produk || c.title} ·{" "}
                        <span className="uppercase font-medium">{c.platform_target}</span>
                      </p>
                    </button>

                    {/* Clean Overflow Menu Trigger (transparent blue to distinguish menu from action buttons) */}
                    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        title="Opsi Project"
                        aria-expanded={isMenuOpen}
                        onClick={() => setMenuOpenId(isMenuOpen ? null : c.id)}
                        className={`h-7 w-7 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                          isMenuOpen
                            ? "bg-indigo-500/22 border-indigo-500/45 text-indigo-700 dark:text-indigo-200"
                            : "bg-indigo-500/10 border-indigo-500/25 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/18"
                        }`}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      {isMenuOpen && (
                        <div className="absolute right-0 top-8 z-20 w-44 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] shadow-xl py-1 text-[12px]">
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpenId(null);
                              onEditCampaign(c);
                            }}
                            className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5 text-slate-400" />
                            Edit Pengaturan
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpenId(null);
                              onArchiveOrDelete(c, "archive");
                            }}
                            className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            Arsipkan Project
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpenId(null);
                              onArchiveOrDelete(c, "delete");
                            }}
                            className="w-full px-3 py-1.5 flex items-center gap-2 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hapus Permanen
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Single-elevation numeric grid */}
                  <div className="grid grid-cols-3 gap-2 mt-3.5 py-2.5 border-y border-[var(--cc-border)] text-[11.5px]">
                    <div>
                      <div className="text-slate-400 dark:text-slate-500">Stok VO</div>
                      <div className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular">
                        {c.stok.vo_tersedia} siap
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 dark:text-slate-500">Klip Bahan</div>
                      <div className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular">
                        {stokTotal - c.stok.vo_tersedia} klip
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 dark:text-slate-500">Video Jadi</div>
                      <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular">
                        {selesai}/{total}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Progres Produksi</span>
                      <span className="font-mono tabular">{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenCampaign(c.id)}
                    className="w-full h-9 rounded-lg border border-indigo-500/25 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    Buka Workspace
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Dashed Ghost Project Card positioned right after the last project */}
          {campaigns.length > 0 && (
            <button
              type="button"
              onClick={onCreateNew}
              className="group min-h-[214px] rounded-xl border-2 border-dashed border-[var(--cc-border-strong)] hover:border-indigo-500/70 bg-[var(--cc-panel)]/45 hover:bg-indigo-500/[0.05] p-6 flex flex-col items-center justify-center gap-2.5 text-center transition-colors duration-150 cursor-pointer"
            >
              <span className="w-11 h-11 rounded-xl border border-indigo-500/30 bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Plus className="w-5 h-5" />
              </span>
              <span className="text-[13.5px] font-semibold text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-300">
                Buat Project Baru
              </span>
            </button>
          )}
        </div>
      )}

      {/* Floating Bottom Footer for Last Session */}
      {lastCampaign && (
        <div className="mt-auto sticky bottom-0 sm:bottom-2 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-indigo-500/30 bg-[var(--cc-panel)]/95 backdrop-blur-md shadow-xl">
          <div className="flex items-center gap-2.5 min-w-0 text-[12.5px]">
            <span className="font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
              Sesi Terakhir
            </span>
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {lastCampaign.title}
              {session?.last_video_id ? ` · ${session.last_video_id}` : ""}
            </span>
          </div>
          <button
            type="button"
            onClick={onResumeSession}
            className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 transition-colors"
          >
            Lanjutkan Pekerjaan
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
