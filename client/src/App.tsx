import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronRight,
  FolderKanban,
  FolderPlus,
  Layers,
  ListChecks,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sliders,
  X,
} from "lucide-react";
import { api } from "./api";
import { BankBahanTab } from "./components/BankBahanTab";
import { BrandLogo } from "./components/BrandLogo";
import { CampaignModal } from "./components/CampaignModal";
import { ManualEditor } from "./components/ManualEditor";
import { ProjectHub } from "./components/ProjectHub";
import { QueueDrawer } from "./components/QueueDrawer";
import { StudioSettingsModal } from "./components/StudioSettingsModal";
import { ConfirmModal, ToastStack, type ToastItem } from "./components/UiPrimitives";
import { VideoListTab } from "./components/VideoListTab";
import type {
  CampaignDetailResponse,
  CampaignSummary,
  ProjectTemplate,
  QueueState,
  SessionState,
  ThemeMode,
} from "./types";

type AppView = "hub" | "campaign";
type CampaignStep = "bank" | "videos" | "editor";

export const App: React.FC = () => {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem("clipcut_theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
    try {
      localStorage.setItem("clipcut_theme", theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const [view, setView] = useState<AppView>("hub");
  const [step, setStep] = useState<CampaignStep>("bank");
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);

  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(true);
  const [templates, setTemplates] = useState<ProjectTemplate[]>([]);
  const [session, setSession] = useState<SessionState | null>(null);
  const [campaignDetail, setCampaignDetail] = useState<CampaignDetailResponse | null>(null);

  const [queue, setQueue] = useState<QueueState>({
    status: "idle",
    pause_after_current: false,
    anti_sleep: true,
    active_job_id: null,
    jobs: [],
    updated_at: "",
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<CampaignSummary | null>(null);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  }>({
    open: false,
    title: "",
    message: "",
    confirmLabel: "Ya",
    onConfirm: () => {},
  });

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const isEditorView = view === "campaign" && step === "editor" && Boolean(activeVideoId);

  // Auto-collapse sidebar into slim icon rail when entering NLE video editor
  useEffect(() => {
    setSidebarCollapsed(isEditorView);
  }, [isEditorView]);

  const notify = useCallback(
    (message: string, tone: "info" | "success" | "error" = "info") => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, message, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const refreshHub = useCallback(async () => {
    try {
      const res = await api.listCampaigns();
      setCampaigns(res.campaigns);
      setSession(res.session);
      setTemplates(res.templates);
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setCampaignsLoading(false);
    }
  }, [notify]);

  const refreshCampaignDetail = useCallback(
    async (cid: string) => {
      try {
        const res = await api.getCampaignDetail(cid);
        setCampaignDetail(res);
      } catch (err: any) {
        notify(err.message, "error");
      }
    },
    [notify]
  );

  useEffect(() => {
    void refreshHub();
  }, [refreshHub]);

  // Real-time SSE Queue Stream
  useEffect(() => {
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      es = new EventSource("/api/queue/stream");
      es.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as QueueState;
          setQueue(parsed);
        } catch {
          // ignore malformed event
        }
      };
      es.onerror = () => {
        es?.close();
        retryTimer = setTimeout(connect, 3000);
      };
    };

    connect();
    return () => {
      es?.close();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);

  // Refresh active campaign detail when a queue job completes
  const completedCount = queue.jobs.filter((j) => j.status === "completed").length;
  useEffect(() => {
    if (activeCampaignId && completedCount > 0) {
      void refreshCampaignDetail(activeCampaignId);
      void refreshHub();
    }
  }, [completedCount, activeCampaignId, refreshCampaignDetail, refreshHub]);

  const goHome = useCallback(() => {
    setView("hub");
    setMobileMenuOpen(false);
    void refreshHub();
  }, [refreshHub]);

  const openCampaign = useCallback(
    async (cid: string, targetStep: CampaignStep = "bank", videoId?: string | null) => {
      setActiveCampaignId(cid);
      setActiveVideoId(videoId ?? null);
      setStep(targetStep);
      setView("campaign");
      setMobileMenuOpen(false);
      await refreshCampaignDetail(cid);
      void api.saveSession({
        last_campaign_id: cid,
        last_video_id: videoId ?? null,
        last_proyek_key: videoId ? `c:${cid}:${videoId}` : null,
      });
    },
    [refreshCampaignDetail]
  );

  const openVideoEditor = useCallback(
    (cid: string, vid: string) => {
      void openCampaign(cid, "editor", vid);
    },
    [openCampaign]
  );

  const handleArchiveOrDelete = (c: CampaignSummary, mode: "archive" | "delete") => {
    setConfirmState({
      open: true,
      title: mode === "delete" ? "Hapus Project Permanen?" : "Arsipkan Project?",
      message:
        mode === "delete"
          ? `Project '${c.title}' beserta seluruh bahan dan draft di dalamnya akan dihapus permanen.`
          : `Project '${c.title}' akan dipindahkan ke folder arsip (_arsip).`,
      confirmLabel: mode === "delete" ? "Hapus Permanen" : "Arsipkan",
      danger: mode === "delete",
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, open: false }));
        try {
          await api.deleteCampaign(c.id, mode);
          notify(
            mode === "delete"
              ? `Project '${c.title}' dihapus.`
              : `Project '${c.title}' diarsipkan.`,
            "info"
          );
          if (activeCampaignId === c.id) {
            setActiveCampaignId(null);
            setCampaignDetail(null);
            setView("hub");
          }
          await refreshHub();
        } catch (err: any) {
          notify(err.message, "error");
        }
      },
    });
  };

  const pendingQueueCount = queue.jobs.filter(
    (j) => j.status === "queued" || j.status === "running"
  ).length;
  const activeQueueJob = queue.jobs.find((j) => j.id === queue.active_job_id) || null;

  const renderSidebar = (collapsed: boolean, isMobile = false) => (
    <div className="flex flex-col h-full bg-[var(--cc-panel)] border-r border-[var(--cc-border)] select-none">
      {/* Brand Lockup + Collapse Toggle */}
      <div
        className={`h-12 shrink-0 border-b border-[var(--cc-border)] flex items-center ${
          collapsed ? "justify-center px-2" : "justify-between px-3.5"
        }`}
      >
        <BrandLogo onClick={goHome} compact={collapsed} />
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-[var(--cc-elevated)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : !collapsed ? (
          <button
            type="button"
            title="Ciutkan Sidebar"
            onClick={() => setSidebarCollapsed(true)}
            className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-[var(--cc-elevated)] cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      <div className={`flex-1 overflow-y-auto ${collapsed ? "p-2 space-y-2" : "p-3 space-y-5"}`}>
        {/* Expand button when collapsed */}
        {collapsed && !isMobile && (
          <button
            type="button"
            title="Perluas Sidebar"
            onClick={() => setSidebarCollapsed(false)}
            className="w-full h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-[var(--cc-elevated)] cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}

        {/* Main Navigation */}
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              Navigasi
            </div>
          )}
          <button
            type="button"
            title="Daftar Project"
            onClick={goHome}
            className={`w-full h-9 rounded-lg flex items-center ${
              collapsed ? "justify-center px-0" : "gap-2.5 px-3"
            } text-[12.5px] font-medium transition-colors duration-150 cursor-pointer ${
              view === "hub"
                ? "bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 font-semibold"
                : "text-slate-600 dark:text-slate-300 hover:bg-[var(--cc-elevated)]"
            }`}
          >
            <FolderKanban className="w-4 h-4 shrink-0" />
            {!collapsed && <span className="truncate">Daftar Project</span>}
          </button>

          {activeCampaignId && campaignDetail && (
            <button
              type="button"
              title={`Project: ${campaignDetail.campaign.title}`}
              onClick={() => {
                setView("campaign");
                setMobileMenuOpen(false);
              }}
              className={`w-full h-9 rounded-lg flex items-center ${
                collapsed ? "justify-center px-0" : "gap-2.5 px-3"
              } text-[12.5px] font-medium transition-colors duration-150 cursor-pointer ${
                view === "campaign"
                  ? "bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 font-semibold"
                  : "text-slate-600 dark:text-slate-300 hover:bg-[var(--cc-elevated)]"
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">{campaignDetail.campaign.title}</span>}
            </button>
          )}
        </div>

        {/* Studio & Batch Tools */}
        <div className="space-y-1">
          {!collapsed && (
            <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              Studio & Batch
            </div>
          )}
          <button
            type="button"
            title="Antrean Pembuatan"
            onClick={() => {
              setQueueOpen(true);
              setMobileMenuOpen(false);
            }}
            className={`relative w-full h-9 rounded-lg flex items-center ${
              collapsed ? "justify-center px-0" : "justify-between gap-2 px-3"
            } text-[12.5px] font-medium text-slate-600 dark:text-slate-300 hover:bg-[var(--cc-elevated)] transition-colors duration-150 cursor-pointer`}
          >
            <span className={`flex items-center ${collapsed ? "" : "gap-2.5 truncate"}`}>
              <Loader2
                className={`w-4 h-4 shrink-0 ${
                  queue.status === "running" ? "animate-spin text-indigo-500" : ""
                }`}
              />
              {!collapsed && <span>Antrean Pembuatan</span>}
            </span>
            {pendingQueueCount > 0 && (
              <span
                className={`${
                  collapsed ? "absolute top-1 right-1 px-1 text-[9.5px]" : "px-1.5 py-0.5 text-[10.5px]"
                } rounded bg-indigo-600 text-white font-mono tabular leading-tight`}
              >
                {pendingQueueCount}
              </span>
            )}
          </button>

          <button
            type="button"
            title="Pengaturan Studio"
            onClick={() => {
              setSettingsOpen(true);
              setMobileMenuOpen(false);
            }}
            className={`w-full h-9 rounded-lg flex items-center ${
              collapsed ? "justify-center px-0" : "gap-2.5 px-3"
            } text-[12.5px] font-medium text-slate-600 dark:text-slate-300 hover:bg-[var(--cc-elevated)] transition-colors duration-150 cursor-pointer`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Pengaturan Studio</span>}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="px-3.5 py-2.5 border-t border-[var(--cc-border)] text-[11px] text-slate-400 dark:text-slate-500 flex items-center justify-between">
          <span>ClipCut Studio</span>
          <span className="font-mono tabular">9:16</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="h-screen w-full flex overflow-hidden bg-[var(--cc-canvas)] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar (auto-collapses to 60px rail in Video Editor) */}
      <aside
        className={`hidden lg:block shrink-0 h-full transition-[width] duration-150 ${
          sidebarCollapsed ? "w-[60px]" : "w-[244px]"
        }`}
      >
        {renderSidebar(sidebarCollapsed, false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-slate-950/60"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-[248px] h-full">{renderSidebar(false, true)}</div>
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Single Unified Top Bar (48px compact) */}
        <header className="h-12 shrink-0 px-3 sm:px-5 border-b border-[var(--cc-border)] bg-[var(--cc-panel)] flex items-center justify-between gap-3">
          {/* Zone 1: Mobile trigger + Compact Brand + Breadcrumb */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden h-8 w-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[var(--cc-elevated)] cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="lg:hidden shrink-0">
              <BrandLogo onClick={goHome} compact />
            </div>

            <nav className="flex items-center gap-1.5 text-[12.5px] min-w-0">
              <button
                type="button"
                onClick={goHome}
                className={`font-medium hover:text-indigo-500 whitespace-nowrap shrink-0 cursor-pointer ${
                  view === "hub"
                    ? "text-slate-900 dark:text-slate-100 font-semibold"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                ClipCut
              </button>

              {view === "campaign" && campaignDetail && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setStep("videos")}
                    className={`hover:text-indigo-500 truncate max-w-[140px] sm:max-w-[220px] cursor-pointer ${
                      step !== "editor"
                        ? "text-slate-900 dark:text-slate-100 font-semibold"
                        : "text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {campaignDetail.campaign.title}
                  </button>
                </>
              )}
            </nav>
          </div>

          {/* Zone 2: Single Unified Production Stepper (only when inside a campaign) */}
          {view === "campaign" && activeCampaignId && campaignDetail && (
            <div className="hidden md:flex items-center gap-1 p-0.5 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-elevated)] shrink-0">
              <button
                type="button"
                onClick={() => setStep("bank")}
                className={`h-7 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                  step === "bank"
                    ? "bg-[var(--cc-panel)] text-slate-900 dark:text-slate-100 font-semibold shadow-xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>1. Bahan</span>
              </button>
              <button
                type="button"
                onClick={() => setStep("videos")}
                className={`h-7 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                  step === "videos"
                    ? "bg-[var(--cc-panel)] text-slate-900 dark:text-slate-100 font-semibold shadow-xs"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>2. Daftar Video ({campaignDetail.videos.length})</span>
              </button>
              <button
                type="button"
                disabled={!activeVideoId && !campaignDetail.videos.length}
                onClick={() => {
                  if (!activeVideoId && campaignDetail.videos[0]) {
                    setActiveVideoId(campaignDetail.videos[0].id);
                  }
                  setStep("editor");
                }}
                className={`h-7 px-2.5 rounded-md text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed ${
                  step === "editor"
                    ? "bg-indigo-600 text-white font-semibold"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>3. Edit Video</span>
              </button>
            </div>
          )}

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            {view === "hub" ? (
              <button
                type="button"
                onClick={() => {
                  setEditingCampaign(null);
                  setCampaignModalOpen(true);
                }}
                className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Buat Project Baru
              </button>
            ) : campaignDetail ? (
              <button
                type="button"
                onClick={() => {
                  setEditingCampaign(campaignDetail.campaign);
                  setCampaignModalOpen(true);
                }}
                className="h-8 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] hover:bg-[var(--cc-elevated)] text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
              >
                Pengaturan Project
              </button>
            ) : null}
          </div>
        </header>

        {/* Mobile Stepper Strip (< md only when inside campaign) */}
        {view === "campaign" && activeCampaignId && campaignDetail && (
          <div className="md:hidden shrink-0 px-3 py-1.5 border-b border-[var(--cc-border)] bg-[var(--cc-panel)] flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setStep("bank")}
              className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                step === "bank"
                  ? "bg-indigo-600 text-white font-semibold"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              1. Bahan
            </button>
            <button
              type="button"
              onClick={() => setStep("videos")}
              className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                step === "videos"
                  ? "bg-indigo-600 text-white font-semibold"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              2. Video ({campaignDetail.videos.length})
            </button>
            <button
              type="button"
              disabled={!activeVideoId && !campaignDetail.videos.length}
              onClick={() => {
                if (!activeVideoId && campaignDetail.videos[0]) {
                  setActiveVideoId(campaignDetail.videos[0].id);
                }
                setStep("editor");
              }}
              className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                step === "editor"
                  ? "bg-indigo-600 text-white font-semibold"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              3. Edit
            </button>
          </div>
        )}

        {/* Workspace Viewport: Full-bleed fixed viewport in Editor, scrollable container otherwise */}
        <main
          className={
            isEditorView
              ? "flex-1 min-h-0 overflow-y-auto xl:overflow-hidden p-2.5 lg:p-3 flex flex-col"
              : "flex-1 min-h-0 overflow-y-auto p-4 sm:p-6"
          }
        >
          <div className={isEditorView ? "flex-1 min-h-0 w-full flex flex-col" : "max-w-7xl mx-auto"}>
            {view === "hub" && (
              <ProjectHub
                campaigns={campaigns}
                loading={campaignsLoading}
                session={session}
                onCreateNew={() => {
                  setEditingCampaign(null);
                  setCampaignModalOpen(true);
                }}
                onOpenCampaign={(id) => void openCampaign(id, "bank")}
                onEditCampaign={(c) => {
                  setEditingCampaign(c);
                  setCampaignModalOpen(true);
                }}
                onArchiveOrDelete={handleArchiveOrDelete}
                onResumeSession={() => {
                  if (!session?.last_campaign_id) return;
                  if (session.last_video_id) {
                    void openCampaign(session.last_campaign_id, "editor", session.last_video_id);
                  } else {
                    void openCampaign(session.last_campaign_id, "videos");
                  }
                }}
              />
            )}

            {view === "campaign" && activeCampaignId && campaignDetail && (
              <>
                {step === "bank" && (
                  <BankBahanTab
                    detail={campaignDetail}
                    onRefresh={() => {
                      void refreshCampaignDetail(activeCampaignId);
                      void refreshHub();
                    }}
                    onGoToVideos={() => setStep("videos")}
                    notify={notify}
                  />
                )}

                {step === "videos" && (
                  <VideoListTab
                    detail={campaignDetail}
                    queue={queue}
                    onRefresh={() => {
                      void refreshCampaignDetail(activeCampaignId);
                      void refreshHub();
                    }}
                    onEditVideo={(vid) => openVideoEditor(activeCampaignId, vid)}
                    onOpenQueue={() => setQueueOpen(true)}
                    notify={notify}
                  />
                )}

                {step === "editor" && activeVideoId && (
                  <ManualEditor
                    campaignId={activeCampaignId}
                    videoId={activeVideoId}
                    projectVideos={campaignDetail.videos}
                    onSelectVideo={(vid) => openVideoEditor(activeCampaignId, vid)}
                    onBackToList={() => {
                      setStep("videos");
                      void refreshCampaignDetail(activeCampaignId);
                    }}
                    onCampaignChanged={() => {
                      void refreshCampaignDetail(activeCampaignId);
                      void refreshHub();
                    }}
                    notify={notify}
                  />
                )}
              </>
            )}
          </div>
        </main>

        {/* Compact Bottom Queue Dock (only when jobs are active and drawer closed) */}
        {!queueOpen && pendingQueueCount > 0 && (
          <div className="shrink-0 px-4 py-1.5 border-t border-[var(--cc-border)] bg-[var(--cc-panel)] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 text-[12px]">
              <Loader2
                className={`w-3.5 h-3.5 shrink-0 ${
                  queue.status === "running"
                    ? "animate-spin text-indigo-500"
                    : "text-amber-500"
                }`}
              />
              <span className="font-medium truncate">
                {activeQueueJob
                  ? `${activeQueueJob.video_title}: ${activeQueueJob.step}`
                  : `Antrean ${queue.status === "paused" ? "Dijeda" : "Siap"} (${pendingQueueCount} video)`}
              </span>
              {activeQueueJob && (
                <span className="font-mono tabular text-indigo-600 dark:text-indigo-400 font-semibold">
                  {activeQueueJob.progress_pct}%
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setQueueOpen(true)}
              className="h-7 px-2.5 rounded-md border border-[var(--cc-border-strong)] text-[11.5px] font-medium hover:bg-[var(--cc-elevated)] cursor-pointer shrink-0"
            >
              Lihat Antrean
            </button>
          </div>
        )}
      </div>

      {/* Modals & Drawers */}
      <CampaignModal
        open={campaignModalOpen}
        editing={editingCampaign}
        templates={templates}
        onClose={() => setCampaignModalOpen(false)}
        onSaved={(saved) => {
          void refreshHub();
          if (editingCampaign && activeCampaignId === saved.id) {
            void refreshCampaignDetail(saved.id);
          } else if (!editingCampaign) {
            void openCampaign(saved.id, "bank");
          }
        }}
        onTemplatesChanged={() => void refreshHub()}
        notify={notify}
      />

      <StudioSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        onThemeChange={setTheme}
        onSaved={() => void refreshHub()}
        notify={notify}
      />

      <QueueDrawer
        open={queueOpen}
        onClose={() => setQueueOpen(false)}
        queue={queue}
        onOpenVideoEditor={(cid, vid) => openVideoEditor(cid, vid)}
        notify={notify}
      />

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        danger={confirmState.danger}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
};
