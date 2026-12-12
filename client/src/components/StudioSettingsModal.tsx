import React, { useEffect, useState } from "react";
import {
  ExternalLink,
  FolderOpen,
  Moon,
  RotateCcw,
  Sun,
} from "lucide-react";
import { api } from "../api";
import type {
  OutputNamingFormat,
  RenderQualityPreset,
  StudioSettingsInfo,
  ThemeMode,
} from "../types";
import { DirBrowserModal } from "./DirBrowserModal";
import { Modal, SegmentedControl } from "./UiPrimitives";

interface StudioSettingsModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onSaved: () => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

export const StudioSettingsModal: React.FC<StudioSettingsModalProps> = ({
  open,
  onClose,
  theme,
  onThemeChange,
  onSaved,
  notify,
}) => {
  const [info, setInfo] = useState<StudioSettingsInfo | null>(null);
  const [outputDir, setOutputDir] = useState("");
  const [namingFmt, setNamingFmt] = useState<OutputNamingFormat>("id");
  const [qualityPreset, setQualityPreset] = useState<RenderQualityPreset>("standar_1080p");
  const [workers, setWorkers] = useState(2);
  const [saving, setSaving] = useState(false);

  const [browserOpen, setBrowserOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    api
      .getStudioSettings()
      .then((res) => {
        setInfo(res);
        setOutputDir(res.output_dir || res.default_output_dir);
        setNamingFmt(res.studio_settings.output_naming_format);
        setQualityPreset(res.studio_settings.render_quality_preset);
        setWorkers(res.studio_settings.jumlah_worker_render);
      })
      .catch((err) => notify(err.message, "error"));
  }, [open, notify]);

  const handleBrowseFolder = async () => {
    if (info?.is_macos) {
      try {
        const res = await api.browseNativeDir();
        if (res.cancelled) return;
        if (res.path) {
          setOutputDir(res.path);
          notify(`Folder dipilih: ${res.path}`, "info");
          return;
        }
      } catch {
        // Fallback cleanly to local browser modal
      }
    }
    setBrowserOpen(true);
  };

  const handleOpenFolder = async () => {
    try {
      const res = await api.openOutputDir(outputDir);
      if (res.ok) {
        notify(`Membuka folder output: ${res.path}`, "success");
      } else {
        notify(res.message || `Folder aktif: ${res.path}`, "info");
      }
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleResetDir = async () => {
    setSaving(true);
    try {
      const res = await api.saveStudioSettings({ reset_dir: true });
      setOutputDir(res.output_dir);
      notify("Lokasi folder output dikembalikan ke folder bawaan.", "success");
      onSaved();
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.saveStudioSettings({
        output_dir: outputDir.trim() || undefined,
        output_naming_format: namingFmt,
        render_quality_preset: qualityPreset,
        jumlah_worker_render: workers,
      });
      notify("Pengaturan ClipCut Studio berhasil disimpan.", "success");
      onSaved();
      onClose();
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Pengaturan ClipCut Studio"
        subtitle="Atur folder hasil video, tampilan studio, format nama berkas, dan performa ekspor."
        maxWidthClass="max-w-xl"
        footer={
          <>
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-[12.5px] font-semibold text-white cursor-pointer"
            >
              {saving ? "Menyimpan..." : "Simpan Pengaturan"}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          {/* Lokasi Folder Output */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-200">
                Lokasi Folder Output Video
              </label>
              <button
                type="button"
                onClick={handleResetDir}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Bawaan
              </button>
            </div>
            <input
              type="text"
              value={outputDir}
              onChange={(e) => setOutputDir(e.target.value)}
              placeholder="/path/ke/folder/output"
              className="w-full h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px] font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleBrowseFolder}
                className="h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] hover:bg-[var(--cc-elevated)] text-[12px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-indigo-500" />
                Pilih Direktori Lokal
              </button>
              <button
                type="button"
                onClick={handleOpenFolder}
                className="h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] hover:bg-[var(--cc-elevated)] text-[12px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-emerald-500" />
                Buka Folder Output
              </button>
            </div>
            {info?.presets?.length ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {info.presets.map((p) => (
                  <button
                    key={p.path}
                    type="button"
                    onClick={() => setOutputDir(p.path)}
                    className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium transition-colors cursor-pointer ${
                      outputDir === p.path
                        ? "border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                        : "border-[var(--cc-border)] text-slate-600 dark:text-slate-400 hover:bg-[var(--cc-elevated)]"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <hr className="border-[var(--cc-border)]" />

          {/* Mode Tampilan Studio */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-200">
                Mode Tampilan Studio
              </div>
              <div className="text-[11.5px] text-slate-500 dark:text-slate-400">
                Pilih tema gelap atau terang sesuai kenyamanan mata Anda.
              </div>
            </div>
            <SegmentedControl
              value={theme}
              onChange={onThemeChange}
              options={[
                {
                  value: "dark",
                  label: (
                    <>
                      <Moon className="w-3.5 h-3.5" />
                      <span>Gelap</span>
                    </>
                  ),
                },
                {
                  value: "light",
                  label: (
                    <>
                      <Sun className="w-3.5 h-3.5" />
                      <span>Terang</span>
                    </>
                  ),
                },
              ]}
            />
          </div>

          <hr className="border-[var(--cc-border)]" />

          {/* Format Nama & Kualitas Ekspor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
                Format Penamaan Berkas
              </label>
              <select
                value={namingFmt}
                onChange={(e) => setNamingFmt(e.target.value as OutputNamingFormat)}
                className="w-full h-9 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px] text-slate-900 dark:text-slate-100"
              >
                <option value="id">ID Video (v001.mp4)</option>
                <option value="order_title">Urutan + Judul (01_hook.mp4)</option>
                <option value="product_title">Produk + Urutan + Judul</option>
                <option value="date_product">Tanggal + Produk + Judul</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
                Kualitas Render Default
              </label>
              <select
                value={qualityPreset}
                onChange={(e) => setQualityPreset(e.target.value as RenderQualityPreset)}
                className="w-full h-9 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px] text-slate-900 dark:text-slate-100"
              >
                <option value="cepat_720p">Cepat (720p · Hemat Waktu)</option>
                <option value="standar_1080p">Standar (1080p · Seimbang)</option>
                <option value="tinggi_1080p">Tinggi (1080p · Bitrate Maksimal)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-200">
                Pekerja Render Paralel
              </div>
              <div className="text-[11.5px] text-slate-500 dark:text-slate-400">
                Jumlah proses FFmpeg bersamaan (1–4).
              </div>
            </div>
            <SegmentedControl
              value={String(workers)}
              onChange={(v) => setWorkers(Number(v))}
              options={[
                { value: "1", label: "1" },
                { value: "2", label: "2" },
                { value: "3", label: "3" },
                { value: "4", label: "4" },
              ]}
            />
          </div>
        </div>
      </Modal>

      <DirBrowserModal
        open={browserOpen}
        onClose={() => setBrowserOpen(false)}
        title="Pilih Direktori Lokal"
        subtitle="Telusuri dan pilih folder tempat video hasil ClipCut akan disimpan."
        confirmLabel="Pilih Folder Ini"
        initialPath={outputDir}
        onSelect={(selected) => setOutputDir(selected)}
        notify={notify}
      />
    </>
  );
};
