import React, { useEffect } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import type { VideoUnitStatus } from "../types";

export function fmtDur(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return "—";
  const s = Math.max(0, Number(sec));
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(0).padStart(2, "0");
  return `${m}:${rem}`;
}

export function fmtTimecode(sec: number): string {
  const s = Math.max(0, Number(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  return `${String(m).padStart(2, "0")}:${rem.toFixed(1).padStart(4, "0")}`;
}

export function fmtBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function videoStatusMeta(status: VideoUnitStatus): {
  label: string;
  textClass: string;
  Icon: React.FC<{ className?: string }>;
} {
  switch (status) {
    case "selesai":
      return {
        label: "Selesai",
        textClass: "text-emerald-600 dark:text-emerald-400",
        Icon: CheckCircle2,
      };
    case "siap_ekspor":
      return {
        label: "Siap Ekspor",
        textClass: "text-indigo-600 dark:text-indigo-400",
        Icon: Sparkles,
      };
    case "perlu_ekspor_ulang":
      return {
        label: "Perlu Ekspor Ulang",
        textClass: "text-amber-600 dark:text-amber-400",
        Icon: AlertTriangle,
      };
    case "draft_timeline":
      return {
        label: "Draft Timeline",
        textClass: "text-sky-600 dark:text-sky-400",
        Icon: Clock,
      };
    case "siap_proses":
      return {
        label: "Siap Diproses",
        textClass: "text-teal-600 dark:text-teal-400",
        Icon: Loader2,
      };
    case "perlu_perhatian":
      return {
        label: "Perlu Perhatian",
        textClass: "text-rose-600 dark:text-rose-400",
        Icon: FileWarning,
      };
    default:
      return {
        label: "Menunggu Bahan",
        textClass: "text-slate-500 dark:text-slate-400",
        Icon: Clock,
      };
  }
}

export const VideoStatusBadge: React.FC<{ status: VideoUnitStatus }> = ({ status }) => {
  const { label, textClass, Icon } = videoStatusMeta(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold whitespace-nowrap shrink-0 ${textClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
};

export function roleAccentClass(peran: string | null | undefined): {
  bar: string;
  stripe: string;
  text: string;
  label: string;
} {
  const p = String(peran || "").toLowerCase();
  if (p === "hook") {
    return {
      bar: "bg-rose-500/[0.04] border-[var(--cc-border)] text-slate-800 dark:text-slate-100",
      stripe: "bg-rose-500/45",
      text: "text-rose-600/85 dark:text-rose-300/85",
      label: "Hook",
    };
  }
  if (p === "masalah") {
    return {
      bar: "bg-amber-500/[0.04] border-[var(--cc-border)] text-slate-800 dark:text-slate-100",
      stripe: "bg-amber-500/45",
      text: "text-amber-600/85 dark:text-amber-300/85",
      label: "Masalah",
    };
  }
  if (p === "solusi") {
    return {
      bar: "bg-emerald-500/[0.04] border-[var(--cc-border)] text-slate-800 dark:text-slate-100",
      stripe: "bg-emerald-500/45",
      text: "text-emerald-600/85 dark:text-emerald-300/85",
      label: "Solusi",
    };
  }
  if (p === "bukti") {
    return {
      bar: "bg-blue-500/[0.04] border-[var(--cc-border)] text-slate-800 dark:text-slate-100",
      stripe: "bg-blue-500/45",
      text: "text-blue-600/85 dark:text-blue-300/85",
      label: "Bukti",
    };
  }
  if (p === "keinginan") {
    return {
      bar: "bg-violet-500/[0.04] border-[var(--cc-border)] text-slate-800 dark:text-slate-100",
      stripe: "bg-violet-500/45",
      text: "text-violet-600/85 dark:text-violet-300/85",
      label: "Keinginan",
    };
  }
  if (p === "cta") {
    return {
      bar: "bg-pink-500/[0.04] border-[var(--cc-border)] text-slate-800 dark:text-slate-100",
      stripe: "bg-pink-500/45",
      text: "text-pink-600/85 dark:text-pink-300/85",
      label: "CTA",
    };
  }
  return {
    bar: "bg-slate-500/[0.03] border-[var(--cc-border)] text-slate-800 dark:text-slate-100",
    stripe: "bg-slate-500/35",
    text: "text-slate-600/85 dark:text-slate-300/85",
    label: peran || "Klip",
  };
}

export const ToggleSwitch: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  title?: string;
}> = ({ checked, disabled = false, onChange, label, title }) => (
  <label
    title={title}
    className={`inline-flex items-center gap-2 select-none ${
      disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
    }`}
  >
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-indigo-500 ${
        checked
          ? "bg-indigo-600 border-indigo-600"
          : "bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700"
      } ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? "translate-x-[18px]" : "translate-x-[2px]"
        }`}
      />
    </button>
    {label && (
      <span className="text-[12px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
        {label}
      </span>
    )}
  </label>
);

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  size = "md",
}: {
  value: T;
  options: Array<{ value: T; label: React.ReactNode; disabled?: boolean; title?: string }>;
  onChange: (val: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex p-0.5 rounded-lg border border-indigo-500/20 bg-indigo-500/[0.05]">
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            title={opt.title}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            className={`${
              size === "sm" ? "h-6 px-2 text-[11px]" : "h-7 px-2.5 text-[12px]"
            } rounded-md font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed border ${
              active
                ? "bg-indigo-500/18 text-indigo-700 dark:text-indigo-200 border-indigo-500/35 font-semibold"
                : "border-transparent text-slate-600 dark:text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-200"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export const MiniEqualizer: React.FC<{ active?: boolean; className?: string }> = ({
  active = true,
  className = "",
}) => (
  <span
    aria-hidden="true"
    className={`inline-flex items-end gap-[2px] h-3.5 shrink-0 ${className}`}
  >
    {[0, 160, 320, 120].map((delay, i) => (
      <span
        key={i}
        style={active ? { animationDelay: `${delay}ms` } : undefined}
        className={`w-[2.5px] rounded-full bg-current ${
          active ? "h-full cc-eq-bar" : "h-1.5 opacity-60"
        }`}
      />
    ))}
  </span>
);

export type StudioProcessStage =
  | "upload"
  | "scan"
  | "pair"
  | "transcribe"
  | "ai_draft"
  | "render";

export const StudioProcessAnimation: React.FC<{
  stage: StudioProcessStage;
  title: string;
  subtitle?: string;
  pct?: number;
  compact?: boolean;
}> = ({ stage, title, subtitle, pct, compact = false }) => {
  const safePct =
    typeof pct === "number" && Number.isFinite(pct)
      ? Math.max(6, Math.min(100, Math.round(pct)))
      : null;

  const visualScene = (
    <div
      className={`relative rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 flex items-center justify-center overflow-hidden shrink-0 ${
        compact ? "w-10 h-10" : "w-16 h-16 mx-auto"
      }`}
    >
      {stage === "upload" && (
        <div className="flex flex-col items-center justify-center gap-1">
          <div className="cc-float-bob w-5 h-5 rounded-md bg-indigo-600 text-white flex items-center justify-center shadow-xs">
            <span className="text-[11px] font-bold leading-none">↑</span>
          </div>
          <div className="w-7 h-1 rounded-full bg-indigo-500/35 overflow-hidden">
            <div className="h-full w-full bg-indigo-500 cc-shimmer-bar" />
          </div>
        </div>
      )}

      {stage === "scan" && (
        <div className="relative w-full h-full flex items-center justify-center">
          <div className="grid grid-cols-2 gap-1 opacity-85">
            <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500/35" />
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/45" />
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500/45" />
            <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500/35" />
          </div>
          <div className="cc-scan-sweep absolute inset-x-1.5 h-[2px] rounded-full bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.9)]" />
        </div>
      )}

      {stage === "pair" && (
        <div className="flex items-center gap-1">
          <span className="cc-float-bob w-3.5 h-5 rounded-xs border border-indigo-500/60 bg-indigo-500/20" />
          <span className="w-2 h-[2px] bg-indigo-500 rounded-full" />
          <span
            style={{ animationDelay: "280ms" }}
            className="cc-float-bob w-3.5 h-5 rounded-xs border border-emerald-500/60 bg-emerald-500/25"
          />
        </div>
      )}

      {stage === "transcribe" && <MiniEqualizer active className="h-5 text-indigo-500" />}

      {stage === "ai_draft" && (
        <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
          <div className="cc-film-glide flex items-center gap-1 pl-4">
            {[0, 1, 2, 3, 4].map((n) => (
              <span
                key={n}
                className="w-3 h-5 rounded-xs border border-indigo-500/50 bg-indigo-500/25 shrink-0"
              />
            ))}
          </div>
          <Sparkles className="w-4 h-4 absolute top-1 right-1 text-amber-400 cc-float-bob" />
        </div>
      )}

      {stage === "render" && (
        <div className="relative flex items-center justify-center gap-1">
          <div className="relative w-5 h-8 rounded-xs border border-indigo-500/70 bg-slate-950/80 overflow-hidden flex items-center justify-center">
            <MiniEqualizer active className="h-3 text-indigo-400" />
            <div className="cc-scan-sweep absolute inset-x-0 h-[1.5px] bg-emerald-400" />
          </div>
        </div>
      )}
    </div>
  );

  if (compact) {
    return (
      <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2.5 flex items-center gap-3">
        {visualScene}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-indigo-700 dark:text-indigo-200">
            <span className="truncate">{title}</span>
            {safePct !== null && <span className="font-mono tabular shrink-0">{safePct}%</span>}
          </div>
          {subtitle && (
            <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{subtitle}</div>
          )}
          <div className="h-1.5 w-full rounded-full bg-indigo-500/20 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-600 cc-shimmer-bar transition-all duration-300"
              style={{ width: `${safePct ?? 65}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="py-6 px-4 text-center space-y-3.5">
      {visualScene}
      <div className="space-y-1">
        <div className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">{title}</div>
        {subtitle && (
          <div className="text-[12px] text-slate-500 dark:text-slate-400 truncate max-w-md mx-auto">
            {subtitle}
          </div>
        )}
      </div>
      <div className="max-w-sm mx-auto space-y-1.5">
        <div className="h-2 w-full rounded-full bg-indigo-500/15 overflow-hidden">
          <div
            className="h-full rounded-full bg-indigo-600 cc-shimmer-bar transition-all duration-300"
            style={{ width: `${safePct ?? 60}%` }}
          />
        </div>
        {safePct !== null && (
          <div className="text-[11.5px] font-mono tabular text-slate-500 dark:text-slate-400">
            {safePct}% selesai
          </div>
        )}
      </div>
    </div>
  );
};

export const ScoreMeter: React.FC<{ label: string; score: number | null | undefined }> = ({
  label,
  score,
}) => {
  const val = typeof score === "number" && Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : null;
  const barTone =
    val == null
      ? "bg-slate-400/40"
      : val >= 80
        ? "bg-emerald-500"
        : val >= 60
          ? "bg-amber-500"
          : "bg-rose-500";
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11.5px]">
        <span className="text-slate-500 dark:text-slate-400">{label}</span>
        <span className="font-mono tabular font-semibold text-slate-900 dark:text-slate-100">
          {val == null ? "—" : `${val}/100`}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-200 ${barTone}`}
          style={{ width: `${val ?? 0}%` }}
        />
      </div>
    </div>
  );
};

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = "max-w-xl",
  children,
  footer,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90vh] flex flex-col rounded-xl bg-[var(--cc-panel)] border border-[var(--cc-border)] shadow-2xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--cc-border)]">
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-[var(--cc-border)] bg-[var(--cc-elevated)]/60 flex items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export interface ToastItem {
  id: string;
  message: string;
  tone: "info" | "success" | "error";
}

export const ToastStack: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (!toasts.length) return null;
  return (
    <div className="fixed top-4 right-4 z-[80] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => {
        const toneCls =
          t.tone === "success"
            ? "border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/95 dark:text-emerald-100"
            : t.tone === "error"
              ? "border-rose-500/40 bg-rose-50 text-rose-900 dark:bg-rose-950/95 dark:text-rose-100"
              : "border-[var(--cc-border)] bg-[var(--cc-panel)] text-slate-900 dark:text-slate-100";
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start justify-between gap-2.5 px-3.5 py-2.5 rounded-lg border shadow-lg text-[12.5px] font-medium ${toneCls}`}
          >
            <span className="leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  message,
  confirmLabel = "Lanjutkan",
  danger = false,
  onConfirm,
  onCancel,
}) => (
  <Modal
    open={open}
    onClose={onCancel}
    title={title}
    maxWidthClass="max-w-md"
    footer={
      <>
        <button
          type="button"
          onClick={onCancel}
          className="h-9 px-3.5 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`h-9 px-3.5 rounded-lg text-[12.5px] font-semibold text-white cursor-pointer ${
            danger
              ? "bg-rose-600 hover:bg-rose-500"
              : "bg-indigo-600 hover:bg-indigo-500"
          }`}
        >
          {confirmLabel}
        </button>
      </>
    }
  >
    <p className="text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
      {message}
    </p>
  </Modal>
);
