import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  FileAudio,
  FileText,
  Film,
  FolderSearch,
  FolderUp,
  Layers,
  Music,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
  XCircle,
} from "lucide-react";
import { api } from "../api";
import type {
  AssetBucket,
  AutoPairPreview,
  CampaignDetailResponse,
  LedgerEntry,
  SmartImportJobSummary,
} from "../types";
import { DirBrowserModal } from "./DirBrowserModal";
import { SmartImportModal, type SmartUploadProgressState } from "./SmartImportModal";
import {
  fmtBytes,
  fmtDur,
  MiniEqualizer,
  Modal,
  SegmentedControl,
  StudioProcessAnimation,
  ToggleSwitch,
} from "./UiPrimitives";

interface BankBahanTabProps {
  detail: CampaignDetailResponse;
  onRefresh: () => void;
  onGoToVideos: () => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

interface UploadTask {
  id: string;
  name: string;
  bucket: AssetBucket;
  pct: number;
  state: "uploading" | "done" | "duplicate" | "error";
  note?: string;
}

const BUCKET_META: Array<{
  key: AssetBucket;
  title: string;
  desc: string;
  accept: string;
}> = [
  {
    key: "vo",
    title: "VO + Skrip",
    desc: "Rekaman suara narasi (.mp3/.wav/.m4a) & skrip (.txt/.srt)",
    accept: ".mp3,.wav,.m4a,.aac,.ogg,.flac,.txt,.srt,.vtt",
  },
  {
    key: "detail",
    title: "Detail Produk",
    desc: "Video close-up tekstur, kemasan, detail fitur produk",
    accept: ".mp4,.mov,.m4v,.webm,.mkv,.avi",
  },
  {
    key: "demo",
    title: "Demo Pemakaian",
    desc: "Video saat produk dipakai, hasil sebelum-sesudah",
    accept: ".mp4,.mov,.m4v,.webm,.mkv,.avi",
  },
  {
    key: "umum",
    title: "Umum (Opsional)",
    desc: "Video pelengkap B-roll yang fleksibel untuk slot apa saja",
    accept: ".mp4,.mov,.m4v,.webm,.mkv,.avi",
  },
  {
    key: "bgm",
    title: "BGM Musik",
    desc: "Musik latar bebas hak cipta untuk project ini",
    accept: ".mp3,.wav,.m4a,.aac,.ogg,.flac",
  },
];

export const BankBahanTab: React.FC<BankBahanTabProps> = ({
  detail,
  onRefresh,
  onGoToVideos,
  notify,
}) => {
  const { campaign, ledger, bgm_files, auto_pair_preview } = detail;

  const [intakeMode, setIntakeMode] = useState<"smart" | "manual">("smart");
  const [activeBucket, setActiveBucket] = useState<AssetBucket>("vo");
  const [skipDuplicate, setSkipDuplicate] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "available" | "reserved" | "consumed">(
    "all"
  );
  const [dragOver, setDragOver] = useState(false);
  const [uploadTasks, setUploadTasks] = useState<UploadTask[]>([]);

  // Auto-pair modal state
  const [autoPairOpen, setAutoPairOpen] = useState(false);
  const [apWajib, setApWajib] = useState(Boolean(campaign.autopair_wajib_detail_demo));
  const [apMinDet, setApMinDet] = useState(Number(campaign.autopair_min_detail ?? 0));
  const [apMinDem, setApMinDem] = useState(Number(campaign.autopair_min_demo ?? 0));
  const [apRasio, setApRasio] = useState(Number(campaign.autopair_rasio_durasi ?? 1.2));
  const [apPreview, setApPreview] = useState<AutoPairPreview>(auto_pair_preview);
  const [apRunning, setApRunning] = useState(false);

  // Manual pair modal state
  const [manualOpen, setManualOpen] = useState(false);
  const [manTitle, setManTitle] = useState("");
  const [manVoId, setManVoId] = useState("");
  const [manClips, setManClips] = useState<Set<string>>(new Set());
  const [manCreating, setManCreating] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const smartFolderInputRef = useRef<HTMLInputElement | null>(null);
  const smartFilesInputRef = useRef<HTMLInputElement | null>(null);

  // Smart Auto-Intake state
  const [aiVisionAvailable, setAiVisionAvailable] = useState(false);
  const [useAiVision, setUseAiVision] = useState(true);
  const [smartDragOver, setSmartDragOver] = useState(false);
  const [smartDirBrowserOpen, setSmartDirBrowserOpen] = useState(false);
  const [smartModalOpen, setSmartModalOpen] = useState(false);
  const [smartJob, setSmartJob] = useState<SmartImportJobSummary | null>(null);
  const [smartUploadProgress, setSmartUploadProgress] =
    useState<SmartUploadProgressState | null>(null);

  useEffect(() => {
    api
      .getSmartCapabilities(campaign.id)
      .then((res) => {
        setAiVisionAvailable(res.ai_vision_available);
        setUseAiVision(res.ai_vision_available);
      })
      .catch(() => setAiVisionAvailable(false));
  }, [campaign.id]);

  const bucketCounts = useMemo(() => {
    const counts: Record<AssetBucket, number> = {
      vo: 0,
      detail: 0,
      demo: 0,
      umum: 0,
      bgm: bgm_files.length,
    };
    for (const e of ledger) {
      if (e.bucket in counts && e.bucket !== "bgm") {
        counts[e.bucket] += 1;
      }
    }
    return counts;
  }, [ledger, bgm_files]);

  const filteredEntries = useMemo(() => {
    if (activeBucket === "bgm") return [];
    const q = search.trim().toLowerCase();
    return ledger.filter((e) => {
      if (e.bucket !== activeBucket) return false;
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (q && !e.filename.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [ledger, activeBucket, statusFilter, search]);

  const availVo = useMemo(
    () => ledger.filter((e) => e.bucket === "vo" && e.status === "available"),
    [ledger]
  );
  const availClips = useMemo(
    () =>
      ledger.filter(
        (e) =>
          (e.bucket === "detail" || e.bucket === "demo" || e.bucket === "umum") &&
          e.status === "available"
      ),
    [ledger]
  );

  const handleFilesSelected = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => {
      const name = f.name || "";
      return name && !name.startsWith(".") && !name.startsWith("._");
    });
    if (!list.length) return;

    const bucket = activeBucket;
    const newTasks: UploadTask[] = list.map((f, idx) => ({
      id: `${Date.now()}_${idx}_${f.name}`,
      name: f.name,
      bucket,
      pct: 0,
      state: "uploading",
    }));

    setUploadTasks((prev) => [...newTasks, ...prev].slice(0, 30));

    let successCount = 0;
    let dupCount = 0;
    let errCount = 0;

    // Upload concurrently in small batches of 3 for speed + smooth progress
    const queue = list.map((file, idx) => ({ file, taskId: newTasks[idx].id }));
    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length > 0) {
        const next = queue.shift();
        if (!next) break;
        try {
          const res = await api.uploadBankAsset(
            campaign.id,
            bucket,
            next.file,
            skipDuplicate,
            (pct) => {
              setUploadTasks((prev) =>
                prev.map((t) => (t.id === next.taskId ? { ...t, pct } : t))
              );
            }
          );
          if (res.skipped_duplicate) {
            dupCount++;
            setUploadTasks((prev) =>
              prev.map((t) =>
                t.id === next.taskId
                  ? {
                      ...t,
                      pct: 100,
                      state: "duplicate",
                      note: `Duplikat dari ${res.duplicate_of}`,
                    }
                  : t
              )
            );
          } else {
            successCount++;
            setUploadTasks((prev) =>
              prev.map((t) =>
                t.id === next.taskId
                  ? {
                      ...t,
                      pct: 100,
                      state: "done",
                      note: res.script_attached_to
                        ? `Terhubung ke ${res.script_attached_to}`
                        : undefined,
                    }
                  : t
              )
            );
          }
        } catch (err: any) {
          errCount++;
          setUploadTasks((prev) =>
            prev.map((t) =>
              t.id === next.taskId
                ? { ...t, state: "error", note: err.message }
                : t
            )
          );
        }
      }
    });

    await Promise.all(workers);
    onRefresh();
    if (successCount > 0 || dupCount > 0) {
      notify(
        `Unggah selesai: ${successCount} masuk${dupCount ? `, ${dupCount} duplikat dilewati` : ""}${
          errCount ? `, ${errCount} gagal` : ""
        }.`,
        errCount ? "info" : "success"
      );
    } else if (errCount > 0) {
      notify(`${errCount} berkas gagal diunggah.`, "error");
    }
  };

  const extractDroppedFiles = async (
    dt: DataTransfer
  ): Promise<Array<{ file: File; relPath: string }>> => {
    const items = Array.from(dt.items || []);
    const results: Array<{ file: File; relPath: string }> = [];

    const readEntry = async (entry: any, prefix: string): Promise<void> => {
      if (!entry) return;
      if (entry.isFile) {
        const file = await new Promise<File | null>((resolve) =>
          entry.file(
            (f: File) => resolve(f),
            () => resolve(null)
          )
        );
        if (file && !file.name.startsWith(".") && !file.name.startsWith("._")) {
          results.push({ file, relPath: prefix ? `${prefix}/${file.name}` : file.name });
        }
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        const readAll = async (): Promise<any[]> => {
          const all: any[] = [];
          while (true) {
            const batch = await new Promise<any[]>((resolve) =>
              reader.readEntries(
                (ents: any[]) => resolve(ents || []),
                () => resolve([])
              )
            );
            if (!batch.length) break;
            all.push(...batch);
          }
          return all;
        };
        const subEntries = await readAll();
        const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
        for (const sub of subEntries) {
          await readEntry(sub, nextPrefix);
        }
      }
    };

    const hasWebkitEntries = items.some((it) => typeof (it as any).webkitGetAsEntry === "function");
    if (hasWebkitEntries) {
      for (const it of items) {
        const entry = (it as any).webkitGetAsEntry?.();
        if (entry) await readEntry(entry, "");
      }
      if (results.length > 0) return results;
    }

    for (const file of Array.from(dt.files || [])) {
      if (!file.name || file.name.startsWith(".") || file.name.startsWith("._")) continue;
      results.push({
        file,
        relPath: (file as any).webkitRelativePath || file.name,
      });
    }
    return results;
  };

  const handleSmartUploadMixed = async (
    entries: Array<{ file: File; relPath: string }>
  ) => {
    const valid = entries.filter(
      ({ file }) => file.name && !file.name.startsWith(".") && !file.name.startsWith("._")
    );
    if (!valid.length) {
      notify("Tidak ada berkas media/skrip yang valid di pilihan Anda.", "error");
      return;
    }

    const batchId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const aiRequested = aiVisionAvailable && useAiVision;

    setSmartJob(null);
    setSmartUploadProgress({
      active: true,
      done: 0,
      total: valid.length,
      currentName: valid[0].file.name,
      finalizing: false,
    });
    setSmartModalOpen(true);

    const queue = [...valid];
    let done = 0;
    let uploadedOk = 0;

    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length > 0) {
        const next = queue.shift();
        if (!next) break;
        setSmartUploadProgress((prev) =>
          prev ? { ...prev, currentName: next.relPath || next.file.name } : prev
        );
        try {
          await api.uploadSmartFile(
            campaign.id,
            batchId,
            next.file,
            next.relPath,
            skipDuplicate,
            aiRequested
          );
          uploadedOk++;
        } catch {
          // continue remaining files
        } finally {
          done++;
          setSmartUploadProgress((prev) => (prev ? { ...prev, done } : prev));
        }
      }
    });

    await Promise.all(workers);

    if (uploadedOk === 0) {
      setSmartUploadProgress(null);
      setSmartModalOpen(false);
      notify("Semua berkas gagal diproses.", "error");
      return;
    }

    setSmartUploadProgress((prev) => (prev ? { ...prev, finalizing: true } : prev));
    try {
      const finalized = await api.finalizeSmartUpload(campaign.id, batchId, aiRequested);
      setSmartJob(finalized);
    } catch (err: any) {
      notify(err.message, "error");
      setSmartModalOpen(false);
    } finally {
      setSmartUploadProgress(null);
    }
  };

  const handleStartSmartLocalScan = async (folderPath: string) => {
    try {
      const aiRequested = aiVisionAvailable && useAiVision;
      setSmartUploadProgress(null);
      const job = await api.startSmartLocalScan(campaign.id, {
        folder_path: folderPath,
        skip_duplicate: skipDuplicate,
        use_ai_vision: aiRequested,
      });
      setSmartJob(job);
      setSmartModalOpen(true);
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleCloseDiscardSmart = async () => {
    const activeBatch = smartJob?.batch_id;
    setSmartModalOpen(false);
    setSmartJob(null);
    setSmartUploadProgress(null);
    if (activeBatch) {
      try {
        await api.discardSmartJob(campaign.id, activeBatch);
      } catch {
        // ignore cleanup error
      }
    }
  };

  const handleDeleteAsset = async (entryIdOrName: string, bucket?: AssetBucket) => {
    try {
      await api.deleteBankAsset(campaign.id, entryIdOrName, bucket);
      notify("Bahan dihapus dari stok.", "info");
      onRefresh();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleMoveAssetBucket = async (
    entryId: string,
    targetBucket: Extract<AssetBucket, "detail" | "demo" | "umum">
  ) => {
    try {
      await api.moveBankAssetBucket(campaign.id, entryId, targetBucket);
      const label =
        targetBucket === "demo"
          ? "Demo Pemakaian"
          : targetBucket === "detail"
            ? "Detail Produk"
            : "Umum";
      notify(`Video dipindahkan ke ${label} & aturan diingat.`, "success");
      onRefresh();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const openAutoPairModal = async () => {
    setAutoPairOpen(true);
    try {
      const prev = await api.previewAutoPair(campaign.id, {
        wajib_detail_dan_demo: apWajib,
        min_detail: apMinDet,
        min_demo: apMinDem,
        rasio_durasi_min: apRasio,
      });
      setApPreview(prev);
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const refreshAutoPairPreview = async (
    wajib: boolean,
    minDet: number,
    minDem: number,
    rasio: number
  ) => {
    try {
      const prev = await api.previewAutoPair(campaign.id, {
        wajib_detail_dan_demo: wajib,
        min_detail: minDet,
        min_demo: minDem,
        rasio_durasi_min: rasio,
      });
      setApPreview(prev);
    } catch {
      // ignore transient preview error
    }
  };

  const handleConfirmAutoPair = async () => {
    setApRunning(true);
    try {
      const res = await api.runAutoPair(campaign.id, {
        wajib_detail_dan_demo: apWajib,
        min_detail: apMinDet,
        min_demo: apMinDem,
        rasio_durasi_min: apRasio,
      });
      notify(`${res.created.length} video baru berhasil dipasangkan!`, "success");
      setAutoPairOpen(false);
      onRefresh();
      if (res.created.length > 0) onGoToVideos();
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setApRunning(false);
    }
  };

  const handleCreateManualVideo = async () => {
    if (!manVoId) {
      notify("Pilih minimal 1 Voice Over.", "error");
      return;
    }
    const chosen = availClips.filter((c) => manClips.has(c.id));
    if (!chosen.length) {
      notify("Pilih minimal 1 klip video bahan.", "error");
      return;
    }
    setManCreating(true);
    try {
      await api.createManualVideo(campaign.id, {
        title: manTitle.trim() || null,
        vo_entry_id: manVoId,
        detail_entry_ids: chosen.filter((c) => c.bucket === "detail").map((c) => c.id),
        demo_entry_ids: chosen.filter((c) => c.bucket === "demo").map((c) => c.id),
        umum_entry_ids: chosen.filter((c) => c.bucket === "umum").map((c) => c.id),
      });
      notify("Video manual berhasil disusun.", "success");
      setManualOpen(false);
      setManTitle("");
      setManVoId("");
      setManClips(new Set());
      onRefresh();
      onGoToVideos();
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setManCreating(false);
    }
  };

  const currentMeta = BUCKET_META.find((b) => b.key === activeBucket)!;

  return (
    <div className="flex-1 flex flex-col gap-4">
      {/* Intake Mode Container (Smart 1-Folder vs Manual per Kategori) */}
      <div className="rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--cc-border)] flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            value={intakeMode}
            onChange={setIntakeMode}
            options={[
              {
                value: "smart",
                label: (
                  <>
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Impor Pintar (1 Folder Campuran)</span>
                  </>
                ),
              },
              {
                value: "manual",
                label: (
                  <>
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Unggah per Kategori</span>
                  </>
                ),
              },
            ]}
          />

          <div className="flex flex-wrap items-center gap-4">
            {intakeMode === "smart" && (
              <ToggleSwitch
                checked={aiVisionAvailable && useAiVision}
                disabled={!aiVisionAvailable}
                onChange={setUseAiVision}
                label={aiVisionAvailable ? "Vision AI" : "Mode Lokal FFmpeg"}
                title={
                  aiVisionAvailable
                    ? "Gunakan analisis visual AI untuk membedakan video Detail Produk dan Demo Pemakaian"
                    : "Berjalan dengan analisis sinyal lokal FFmpeg"
                }
              />
            )}
            <ToggleSwitch
              checked={skipDuplicate}
              onChange={setSkipDuplicate}
              label="Lewati duplikat"
            />
          </div>
        </div>

        <div className="p-4">
          {intakeMode === "smart" ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setSmartDragOver(true);
              }}
              onDragLeave={() => setSmartDragOver(false)}
              onDrop={async (e) => {
                e.preventDefault();
                setSmartDragOver(false);
                const extracted = await extractDroppedFiles(e.dataTransfer);
                if (extracted.length) {
                  void handleSmartUploadMixed(extracted);
                }
              }}
              className={`rounded-xl border border-dashed p-5 transition-colors flex flex-wrap items-center justify-between gap-4 ${
                smartDragOver
                  ? "border-indigo-500 bg-indigo-500/10"
                  : "border-[var(--cc-border-strong)] bg-[var(--cc-elevated)]/40"
              }`}
            >
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Wand2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                    Seret 1 folder campuran ke sini atau pilih folder sumber
                  </div>
                  <div className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                    ClipCut memilah otomatis mana Voice Over, Skrip, Video Detail, Demo Pemakaian, dan BGM musik sebelum dimasukkan ke Bank Bahan.
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={smartFolderInputRef}
                  type="file"
                  multiple
                  webkitdirectory=""
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      const list = Array.from(e.target.files).map((f) => ({
                        file: f,
                        relPath: (f as any).webkitRelativePath || f.name,
                      }));
                      void handleSmartUploadMixed(list);
                    }
                    e.target.value = "";
                  }}
                />
                <input
                  ref={smartFilesInputRef}
                  type="file"
                  multiple
                  accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.mp4,.mov,.mkv,.avi,.webm,.m4v,.txt,.srt,.md,.vtt"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      const list = Array.from(e.target.files).map((f) => ({
                        file: f,
                        relPath: f.name,
                      }));
                      void handleSmartUploadMixed(list);
                    }
                    e.target.value = "";
                  }}
                />

                <button
                  type="button"
                  onClick={() => setSmartDirBrowserOpen(true)}
                  className="h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-[var(--cc-elevated)] cursor-pointer whitespace-nowrap"
                >
                  <FolderSearch className="w-4 h-4" />
                  Scan Folder Lokal
                </button>
                <button
                  type="button"
                  onClick={() => smartFilesInputRef.current?.click()}
                  className="h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] cursor-pointer whitespace-nowrap"
                >
                  Pilih Banyak File
                </button>
                <button
                  type="button"
                  onClick={() => smartFolderInputRef.current?.click()}
                  className="h-9 px-4 rounded-lg bg-black hover:bg-neutral-800 text-white border border-neutral-800 dark:border-white/25 text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs transition-colors"
                >
                  <FolderUp className="w-4 h-4" />
                  Pilih Folder
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Manual Bucket Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (e.dataTransfer.files?.length) {
                    void handleFilesSelected(e.dataTransfer.files);
                  }
                }}
                className={`rounded-xl border border-dashed p-5 transition-colors flex flex-wrap items-center justify-between gap-4 ${
                  dragOver
                    ? "border-indigo-500 bg-indigo-500/10"
                    : "border-[var(--cc-border-strong)] bg-[var(--cc-elevated)]/40"
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/12 text-indigo-500 flex items-center justify-center shrink-0">
                    <UploadCloud className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                      Unggah ke Kantong: {currentMeta.title}
                    </div>
                    <div className="text-[12px] text-slate-500 dark:text-slate-400">
                      {currentMeta.desc}. Pilih tab kategori di bawah lalu seret berkas ke sini.
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={currentMeta.accept}
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) void handleFilesSelected(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <input
                    ref={folderInputRef}
                    type="file"
                    multiple
                    webkitdirectory=""
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) void handleFilesSelected(e.target.files);
                      e.target.value = "";
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 px-3.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] cursor-pointer whitespace-nowrap"
                  >
                    Pilih Berkas
                  </button>
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="h-9 px-4 rounded-lg bg-black hover:bg-neutral-800 text-white border border-neutral-800 dark:border-white/25 text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs transition-colors"
                  >
                    <FolderUp className="w-4 h-4" />
                    Pilih Folder
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Upload Progress Queue */}
      {uploadTasks.length > 0 && (
        <div className="rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
          <div className="px-4 py-2 border-b border-[var(--cc-border)] flex items-center justify-between text-[12px]">
            <span className="font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2">
              {uploadTasks.some((t) => t.state === "uploading") && (
                <MiniEqualizer active className="text-indigo-500" />
              )}
              <span>Progres Unggahan ({uploadTasks.length})</span>
            </span>
            <button
              type="button"
              onClick={() => setUploadTasks([])}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              Tutup
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-[var(--cc-border)]">
            {uploadTasks.map((t) => (
              <div key={t.id} className="px-4 py-2 flex items-center gap-3 text-[12px]">
                {t.state === "done" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : t.state === "error" ? (
                  <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                ) : (
                  <Layers className="w-4 h-4 text-indigo-500 cc-float-bob shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{t.name}</span>
                    <span className="font-mono tabular text-[11px] text-slate-500">
                      {t.state === "uploading" ? `${t.pct}%` : t.note || t.state}
                    </span>
                  </div>
                  {t.state === "uploading" && (
                    <div className="h-1.5 w-full bg-indigo-500/15 rounded-full mt-1 overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 cc-shimmer-bar transition-all"
                        style={{ width: `${Math.max(8, t.pct)}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bucket Selector + Bank Inventory List */}
      <div className="rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
        {/* Bucket Tabs (Transparent blue menu style) */}
        <div className="px-4 py-2.5 border-b border-[var(--cc-border)] flex items-center gap-1.5 overflow-x-auto">
          {BUCKET_META.map((b) => {
            const active = activeBucket === b.key;
            return (
              <button
                key={b.key}
                type="button"
                onClick={() => setActiveBucket(b.key)}
                className={`h-8 px-3 rounded-lg border text-[12px] font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? "bg-indigo-500/18 text-indigo-700 dark:text-indigo-200 border-indigo-500/35 font-semibold"
                    : "border-transparent text-slate-600 dark:text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-200"
                }`}
              >
                <span>{b.title}</span>
                <span className="font-mono text-[11px] tabular opacity-80">
                  {bucketCounts[b.key]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & Status Filter */}
        <div className="px-4 py-2.5 border-b border-[var(--cc-border)] bg-[var(--cc-elevated)]/40 flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Cari file di ${currentMeta.title}...`}
              className="w-full h-8 pl-8 pr-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-[12px]"
            />
          </div>
          {activeBucket !== "bgm" && (
            <SegmentedControl
              size="sm"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: "all", label: "Semua" },
                { value: "available", label: "Tersedia" },
                { value: "reserved", label: "Terkunci" },
                { value: "consumed", label: "Terpakai" },
              ]}
            />
          )}
        </div>

        {activeBucket === "bgm" ? (
          (() => {
            const bgmList =
              detail.bgm_items && detail.bgm_items.length > 0
                ? detail.bgm_items
                : bgm_files.map((filename) => ({
                    filename,
                    mood: "santai" as const,
                    manual: false,
                  }));
            const filteredBgm = bgmList.filter(
              (item) => !search || item.filename.toLowerCase().includes(search.toLowerCase())
            );
            const moodLabel = {
              enerjik: "Enerjik Promo",
              santai: "Santai Review",
              estetik: "Estetik Elegan",
            } as const;
            const moodTone = {
              enerjik: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
              santai: "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25",
              estetik: "bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/25",
            } as const;

            return bgmList.length === 0 ? (
              <div className="p-8 text-center text-[12.5px] text-slate-500">
                Belum ada file musik BGM di project ini.
              </div>
            ) : (
              <div>
                <div className="px-4 py-2 border-b border-[var(--cc-border)] bg-indigo-500/[0.04] text-[11.5px] text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                  <span>
                    Musik latar otomatis dipilih berdasarkan mood yang cocok dengan Preset Gaya Edit project.
                  </span>
                </div>
                <div className="divide-y divide-[var(--cc-border)]">
                  {filteredBgm.map((item) => (
                    <div
                      key={item.filename}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <Music className="w-4 h-4 text-indigo-500 shrink-0" />
                        <span className="text-[12.5px] font-medium truncate">{item.filename}</span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold shrink-0 ${moodTone[item.mood]}`}
                        >
                          {moodLabel[item.mood]}
                          {item.manual ? " · Manual" : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Mood BGM ${item.filename}`}
                          value={item.mood}
                          onChange={async (e) => {
                            const nextMood = e.target.value as "enerjik" | "santai" | "estetik";
                            try {
                              await api.setBgmMood(campaign.id, item.filename, nextMood);
                              notify(
                                `Mood BGM '${item.filename}' diatur ke ${moodLabel[nextMood]}.`,
                                "success"
                              );
                              onRefresh();
                            } catch (err: any) {
                              notify(err.message, "error");
                            }
                          }}
                          className="h-7 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <option value="enerjik">Enerjik Promo</option>
                          <option value="santai">Santai Review</option>
                          <option value="estetik">Estetik Elegan</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleDeleteAsset(item.filename, "bgm")}
                          title="Hapus musik BGM"
                          className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()
        ) : !filteredEntries.length ? (
          <div className="p-8 text-center text-[12.5px] text-slate-500">
            Belum ada bahan di kategori {currentMeta.title}.
          </div>
        ) : (
          <div className="divide-y divide-[var(--cc-border)]">
            {filteredEntries.map((entry: LedgerEntry) => (
              <div
                key={entry.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--cc-elevated)]/40"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {entry.bucket === "vo" ? (
                    <FileAudio className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <Film className="w-4 h-4 text-indigo-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[12.5px] font-medium truncate">{entry.filename}</span>
                      {entry.script_file && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                          <FileText className="w-3 h-3" />
                          {entry.script_file}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular">
                      {fmtDur(entry.durasi)} · {fmtBytes(entry.size_bytes)}
                      {entry.assigned_video_id ? ` · Dipasang ke ${entry.assigned_video_id}` : ""}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span
                    className={`text-[11.5px] font-medium ${
                      entry.status === "available"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : entry.status === "reserved"
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-slate-400"
                    }`}
                  >
                    {entry.status === "available"
                      ? "Tersedia"
                      : entry.status === "reserved"
                        ? "Terkunci"
                        : "Terpakai"}
                  </span>
                  {entry.status === "available" &&
                    (entry.bucket === "detail" ||
                      entry.bucket === "demo" ||
                      entry.bucket === "umum") && (
                      <select
                        aria-label={`Pindahkan kategori ${entry.filename}`}
                        value={entry.bucket}
                        onChange={(e) => {
                          const nextBucket = e.target.value as "detail" | "demo" | "umum";
                          if (nextBucket !== entry.bucket) {
                            void handleMoveAssetBucket(entry.id, nextBucket);
                          }
                        }}
                        title="Pindahkan ke kategori lain & ingat pilihan"
                        className="h-7 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <option value="detail">Detail Produk</option>
                        <option value="demo">Demo Pemakaian</option>
                        <option value="umum">Umum</option>
                      </select>
                    )}
                  {entry.status === "available" && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAsset(entry.id)}
                      title="Hapus bahan"
                      className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Floating Bottom Stock & Auto-Pair Footer */}
      <div className="mt-auto sticky bottom-0 sm:bottom-2 z-20 rounded-xl border border-indigo-500/30 bg-[var(--cc-panel)]/95 backdrop-blur-md shadow-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px]">
          <div>
            <span className="text-slate-400 dark:text-slate-500 mr-1.5">VO Tersedia</span>
            <span className="font-mono text-[14px] font-bold text-slate-900 dark:text-slate-100 tabular">
              {campaign.stok.vo_tersedia}
            </span>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 mr-1.5">Detail Produk</span>
            <span className="font-mono text-[14px] font-bold text-slate-900 dark:text-slate-100 tabular">
              {campaign.stok.detail_tersedia}{" "}
              <span className="text-[11px] font-normal text-slate-400">
                ({campaign.stok.durasi_detail_tersedia}s)
              </span>
            </span>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 mr-1.5">Demo Pemakaian</span>
            <span className="font-mono text-[14px] font-bold text-slate-900 dark:text-slate-100 tabular">
              {campaign.stok.demo_tersedia}{" "}
              <span className="text-[11px] font-normal text-slate-400">
                ({campaign.stok.durasi_demo_tersedia}s)
              </span>
            </span>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 mr-1.5">Umum / BGM</span>
            <span className="font-mono text-[14px] font-bold text-slate-900 dark:text-slate-100 tabular">
              {campaign.stok.umum_tersedia} / {campaign.stok.bgm_tersedia}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={() => setManualOpen(true)}
            disabled={!availVo.length || !availClips.length}
            className="h-9 px-3.5 rounded-lg border border-indigo-500/25 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 disabled:opacity-40 text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            Susun Manual
          </button>
          <button
            type="button"
            onClick={openAutoPairModal}
            className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors shadow-xs"
          >
            <Sparkles className="w-4 h-4" />
            Pasangkan Otomatis ({auto_pair_preview.ringkasan.akan_dibuat})
          </button>
        </div>
      </div>

      {/* Auto-Pair Modal */}
      <Modal
        open={autoPairOpen}
        onClose={() => setAutoPairOpen(false)}
        title="Pasangkan Bahan Otomatis"
        subtitle="ClipCut memasangkan setiap VO dengan klip video unik tanpa duplikasi antar video."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAutoPairOpen(false)}
              className="h-9 px-4 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={apRunning || !apPreview.siap_dibuat.length}
              onClick={handleConfirmAutoPair}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[12.5px] font-semibold cursor-pointer"
            >
              {apRunning
                ? "Membuat Video..."
                : `Buat ${apPreview.siap_dibuat.length} Video Sekarang`}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {apRunning && (
            <StudioProcessAnimation
              stage="pair"
              compact
              title={`Memasangkan ${apPreview.siap_dibuat.length} video otomatis...`}
              subtitle="Menghubungkan VO dengan klip unik sesuai durasi & alur."
            />
          )}
          <div className="grid grid-cols-3 gap-3 text-center p-3 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-elevated)]/60">
            <div>
              <div className="text-[11px] text-slate-500">Akan Dibuat</div>
              <div className="text-[18px] font-bold font-mono text-indigo-600 dark:text-indigo-400 tabular">
                {apPreview.ringkasan.akan_dibuat}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">VO Tersedia</div>
              <div className="text-[18px] font-bold font-mono tabular">
                {apPreview.ringkasan.vo_tersedia}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Klip Tersedia</div>
              <div className="text-[18px] font-bold font-mono tabular">
                {apPreview.ringkasan.footage_tersedia}
              </div>
            </div>
          </div>

          <div className="space-y-3 text-[12.5px]">
            <ToggleSwitch
              checked={apWajib}
              onChange={(next) => {
                setApWajib(next);
                void refreshAutoPairPreview(next, apMinDet, apMinDem, apRasio);
              }}
              label="Wajib memiliki minimal klip Detail Produk + Demo Pemakaian"
            />

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-slate-500">Min Detail</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={apMinDet}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setApMinDet(v);
                    void refreshAutoPairPreview(apWajib, v, apMinDem, apRasio);
                  }}
                  className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-500">Min Demo</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={apMinDem}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setApMinDem(v);
                    void refreshAutoPairPreview(apWajib, apMinDet, v, apRasio);
                  }}
                  className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-500">Rasio Durasi</label>
                <input
                  type="number"
                  min={0.8}
                  max={2.5}
                  step={0.1}
                  value={apRasio}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setApRasio(v);
                    void refreshAutoPairPreview(apWajib, apMinDet, apMinDem, v);
                  }}
                  className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] font-mono"
                />
              </div>
            </div>
          </div>

          {apPreview.sisa_vo_kurang.length > 0 && (
            <div className="text-[11.5px] text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/25 rounded-lg p-3">
              {apPreview.sisa_vo_kurang.length} VO belum dapat dipasangkan karena stok video bahan belum mencukupi.
            </div>
          )}
        </div>
      </Modal>

      {/* Manual Pairing Modal */}
      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Susun 1 Video Secara Manual"
        subtitle="Pilih 1 VO dan klip bahan yang tersedia dari Bank Bahan."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="h-9 px-4 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={manCreating}
              onClick={handleCreateManualVideo}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[12.5px] font-semibold cursor-pointer"
            >
              {manCreating ? "Menyusun..." : "Buat Video"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {manCreating && (
            <StudioProcessAnimation
              stage="pair"
              compact
              title="Menyusun video manual..."
              subtitle="Menyiapkan paket bahan ke daftar video."
            />
          )}
          <div className="space-y-1">
            <label className="text-[12px] font-semibold">Judul Video (Opsional)</label>
            <input
              type="text"
              value={manTitle}
              onChange={(e) => setManTitle(e.target.value)}
              placeholder="Contoh: Hook Pain Point 01"
              className="w-full h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[12px] font-semibold">Pilih Voice Over</label>
            <select
              value={manVoId}
              onChange={(e) => setManVoId(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px]"
            >
              <option value="">-- Pilih VO tersedia --</option>
              {availVo.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.filename} ({fmtDur(v.durasi)})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold">
              Pilih Klip Bahan ({manClips.size} dipilih)
            </label>
            <div className="border border-[var(--cc-border)] rounded-lg max-h-52 overflow-y-auto divide-y divide-[var(--cc-border)]">
              {availClips.map((c) => {
                const checked = manClips.has(c.id);
                return (
                  <label
                    key={c.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-[12px] cursor-pointer hover:bg-[var(--cc-elevated)]/60"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setManClips((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.id)) next.delete(c.id);
                            else next.add(c.id);
                            return next;
                          });
                        }}
                        className="accent-indigo-600"
                      />
                      <span className="truncate">{c.filename}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {c.bucket} · {fmtDur(c.durasi)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>

      <DirBrowserModal
        open={smartDirBrowserOpen}
        onClose={() => setSmartDirBrowserOpen(false)}
        title="Pilih Folder Bahan Campuran"
        subtitle="Pilih 1 folder di komputer Anda yang berisi campuran VO, skrip, video detail, demo, atau BGM."
        confirmLabel="Scan Folder Ini"
        onSelect={(selectedPath) => {
          void handleStartSmartLocalScan(selectedPath);
        }}
        notify={notify}
      />

      <SmartImportModal
        open={smartModalOpen}
        campaignId={campaign.id}
        job={smartJob}
        uploadProgress={smartUploadProgress}
        skipDuplicate={skipDuplicate}
        existingLedger={ledger}
        onJobUpdated={(next) => setSmartJob(next)}
        onCommitted={(msg) => {
          setSmartModalOpen(false);
          setSmartJob(null);
          setSmartUploadProgress(null);
          notify(msg, "success");
          onRefresh();
        }}
        onCloseDiscard={() => {
          void handleCloseDiscardSmart();
        }}
        notify={notify}
      />
    </div>
  );
};
