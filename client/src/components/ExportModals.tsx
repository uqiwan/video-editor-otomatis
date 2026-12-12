import React, { useEffect, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FolderArchive,
  Image as ImageIcon,
  Layers,
  Loader2,
  Share2,
} from "lucide-react";
import { api } from "../api";
import type {
  ExportPackageMetadata,
  MultiPlatformExportResult,
  PlatformTarget,
} from "../types";
import { Modal } from "./UiPrimitives";

interface ExportPackageModalProps {
  open: boolean;
  campaignId: string;
  videoId: string;
  videoTitle: string;
  defaultPlatform?: PlatformTarget;
  onClose: () => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

const PLATFORM_OPTIONS: Array<{ value: PlatformTarget; label: string }> = [
  { value: "universal", label: "Universal (Semua Platform)" },
  { value: "tiktok", label: "TikTok" },
  { value: "shopee", label: "Shopee Video" },
  { value: "reels", label: "Instagram Reels" },
  { value: "shorts", label: "YouTube Shorts" },
];

export const ExportPackageModal: React.FC<ExportPackageModalProps> = ({
  open,
  campaignId,
  videoId,
  videoTitle,
  defaultPlatform = "universal",
  onClose,
  notify,
}) => {
  const [platform, setPlatform] = useState<PlatformTarget>(defaultPlatform);
  const [loading, setLoading] = useState(false);
  const [pkg, setPkg] = useState<ExportPackageMetadata | null>(null);
  const [copiedField, setCopiedField] = useState<"hook" | "caption" | null>(null);

  const generatePackage = async (targetPlatform: PlatformTarget) => {
    setLoading(true);
    try {
      const res = await api.exportPackage(campaignId, videoId, targetPlatform);
      setPkg(res);
    } catch (err: any) {
      notify(err.message || "Gagal menyiapkan paket upload.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setPlatform(defaultPlatform);
    setCopiedField(null);
    void generatePackage(defaultPlatform);
  }, [open, campaignId, videoId, defaultPlatform]);

  const handleCopy = async (field: "hook" | "caption", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField((cur) => (cur === field ? null : cur)), 1600);
      notify(field === "hook" ? "Judul Hook disalin." : "Caption & tagar disalin.", "success");
    } catch {
      notify("Gagal menyalin ke clipboard.", "error");
    }
  };

  const fullCaptionCopy = pkg
    ? `${pkg.caption}${pkg.hashtags.length ? `\n\n${pkg.hashtags.join(" ")}` : ""}`
    : "";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Paket Siap Upload"
      subtitle={`${videoTitle} · Cover JPG, Judul Hook, Caption & Arsip ZIP`}
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium cursor-pointer"
          >
            Tutup
          </button>
          {pkg && (
            <a
              href={api.exportPackageDownloadUrl(campaignId, videoId, platform)}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FolderArchive className="w-4 h-4" />
              Unduh Paket ZIP
            </a>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--cc-border)]">
          <div className="flex items-center gap-2">
            <label className="text-[12px] font-medium text-slate-600 dark:text-slate-300">
              Adaptasi Platform
            </label>
            <select
              value={platform}
              disabled={loading}
              onChange={(e) => {
                const next = e.target.value as PlatformTarget;
                setPlatform(next);
                void generatePackage(next);
              }}
              className="h-8 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
            >
              {PLATFORM_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          {pkg?.video_file && (
            <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 truncate max-w-[260px]">
              MP4 termasuk: {pkg.video_file}
            </span>
          )}
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-[12.5px] text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
            <span>Mengekstrak cover terbaik & menyusun caption...</span>
          </div>
        ) : !pkg ? (
          <div className="py-8 text-center text-[12.5px] text-slate-500">
            Paket upload belum tersedia.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            {/* Cover Thumbnail Preview */}
            <div className="sm:col-span-4 space-y-2">
              <div className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-indigo-500" />
                Cover Hook (9:16)
              </div>
              <div className="aspect-[9/16] max-h-[260px] mx-auto sm:mx-0 rounded-lg overflow-hidden bg-slate-950 border border-[var(--cc-border)] flex items-center justify-center">
                {pkg.cover_url ? (
                  <img
                    src={pkg.cover_url}
                    alt="Cover Hook"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400 px-3 text-center">
                    Cover belum tersedia (buat draft terlebih dahulu)
                  </span>
                )}
              </div>
              {pkg.cover_url && (
                <a
                  href={pkg.cover_url}
                  download={pkg.cover_file || "cover.jpg"}
                  className="w-full h-8 rounded-md border border-[var(--cc-border-strong)] hover:bg-[var(--cc-elevated)] text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Cover JPG
                </a>
              )}
            </div>

            {/* Hook Title, CTA & Copyable Caption */}
            <div className="sm:col-span-8 space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
                    Judul Hook / Cover
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCopy("hook", pkg.title_hook)}
                    className="h-6 px-2 rounded border border-[var(--cc-border)] hover:bg-[var(--cc-elevated)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedField === "hook" ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    Salin
                  </button>
                </div>
                <div className="px-3 py-2 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-elevated)]/40 text-[12.5px] font-semibold text-slate-900 dark:text-slate-100">
                  {pkg.title_hook}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
                    Caption & Hashtag Siap Posting
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCopy("caption", fullCaptionCopy)}
                    className="h-6 px-2 rounded border border-[var(--cc-border)] hover:bg-[var(--cc-elevated)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedField === "caption" ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    Salin Semua
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={6}
                  value={fullCaptionCopy}
                  className="w-full p-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] leading-relaxed focus:outline-none"
                />
              </div>

              <div className="px-3 py-2 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-canvas)] text-[11.5px] text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                <span className="truncate">
                  CTA Adaptif: <strong className="text-slate-900 dark:text-slate-100">{pkg.cta_text}</strong>
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

interface MultiPlatformExportModalProps {
  open: boolean;
  campaignId: string;
  videoId: string;
  videoTitle: string;
  onClose: () => void;
  onExportDone?: () => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

const MULTI_PLATFORMS: Array<{
  id: Exclude<PlatformTarget, "universal">;
  label: string;
  note: string;
}> = [
  { id: "tiktok", label: "TikTok", note: "Safe zone & CTA keranjang kuning" },
  { id: "shopee", label: "Shopee Video", note: "Safe zone & CTA keranjang oranye" },
  { id: "reels", label: "Instagram Reels", note: "CTA tautan/bio bebas watermark toko" },
  { id: "shorts", label: "YouTube Shorts", note: "CTA kolom komentar/deskripsi" },
];

export const MultiPlatformExportModal: React.FC<MultiPlatformExportModalProps> = ({
  open,
  campaignId,
  videoId,
  videoTitle,
  onClose,
  onExportDone,
  notify,
}) => {
  const [selected, setSelected] = useState<Array<Exclude<PlatformTarget, "universal">>>([
    "tiktok",
    "shopee",
    "reels",
    "shorts",
  ]);
  const [exporting, setExporting] = useState(false);
  const [result, setResult] = useState<MultiPlatformExportResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setResult(null);
  }, [open, campaignId, videoId]);

  const togglePlatform = (id: Exclude<PlatformTarget, "universal">) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRunExport = async () => {
    if (!selected.length) {
      notify("Pilih minimal 1 platform target.", "error");
      return;
    }
    setExporting(true);
    try {
      const res = await api.exportMultiPlatform(campaignId, videoId, selected);
      setResult(res);
      notify(`Berhasil mengekspor ${res.items.length} versi platform.`, "success");
      onExportDone?.();
    } catch (err: any) {
      notify(err.message || "Gagal mengekspor multi-platform.", "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !exporting && onClose()}
      title="Ekspor Multi-Platform Sekaligus"
      subtitle={`${videoTitle} · Adaptasi CTA, safe-zone, cover & caption per platform dalam 1 ZIP`}
      maxWidthClass="max-w-xl"
      footer={
        <>
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            className="h-9 px-3.5 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium cursor-pointer"
          >
            Tutup
          </button>
          {result ? (
            <a
              href={result.zip_download_url}
              className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FolderArchive className="w-4 h-4" />
              Unduh Semua Platform (.zip)
            </a>
          ) : (
            <button
              type="button"
              disabled={exporting || !selected.length}
              onClick={() => void handleRunExport()}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {exporting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Merender {selected.length} Platform...
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  Ekspor {selected.length} Platform
                </>
              )}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {MULTI_PLATFORMS.map((p) => {
            const checked = selected.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                disabled={exporting}
                onClick={() => togglePlatform(p.id)}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  checked
                    ? "border-indigo-500 bg-indigo-500/12"
                    : "border-[var(--cc-border)] bg-[var(--cc-canvas)] hover:border-[var(--cc-border-strong)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-slate-900 dark:text-slate-100">
                    {p.label}
                  </span>
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center ${
                      checked
                        ? "bg-indigo-600 border-indigo-600 text-white"
                        : "border-[var(--cc-border-strong)]"
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {p.note}
                </div>
              </button>
            );
          })}
        </div>

        {result && (
          <div className="space-y-2 pt-2 border-t border-[var(--cc-border)]">
            <div className="text-[12px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              Selesai ({result.items.length} versi siap diunduh)
            </div>
            <div className="divide-y divide-[var(--cc-border)] rounded-lg border border-[var(--cc-border)] bg-[var(--cc-elevated)]/30">
              {result.items.map((item) => (
                <div
                  key={item.platform}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-[11.5px]"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.platform_label}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      CTA: {item.cta_text}
                    </div>
                  </div>
                  <span className="font-mono tabular text-[11px] text-slate-500 shrink-0">
                    {item.durasi_total.toFixed(1)}s
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
