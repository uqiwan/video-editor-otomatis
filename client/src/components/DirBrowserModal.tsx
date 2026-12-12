import React, { useCallback, useEffect, useState } from "react";
import { ArrowUp, Folder } from "lucide-react";
import { api } from "../api";
import type { DirectoryListResponse } from "../types";
import { Modal } from "./UiPrimitives";

interface DirBrowserModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  confirmLabel?: string;
  initialPath?: string;
  onSelect: (selectedPath: string) => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

export const DirBrowserModal: React.FC<DirBrowserModalProps> = ({
  open,
  onClose,
  title = "Pilih Direktori Lokal",
  subtitle = "Telusuri dan pilih folder di komputer Anda.",
  confirmLabel = "Pilih Folder Ini",
  initialPath,
  onSelect,
  notify,
}) => {
  const [data, setData] = useState<DirectoryListResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const loadDir = useCallback(
    async (target?: string) => {
      setLoading(true);
      try {
        const res = await api.listDirectories(target);
        setData(res);
      } catch (err: any) {
        notify(err.message, "error");
      } finally {
        setLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    if (!open) return;
    void loadDir(initialPath);
  }, [open, initialPath, loadDir]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!data?.current_path}
              onClick={() => {
                if (data?.current_path) {
                  onSelect(data.current_path);
                  onClose();
                }
              }}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-[12.5px] font-semibold text-white cursor-pointer"
            >
              {confirmLabel}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {data?.shortcuts?.length ? (
            <div className="flex flex-wrap gap-1.5">
              {data.shortcuts.map((s) => (
                <button
                  key={s.path}
                  type="button"
                  onClick={() => void loadDir(s.path)}
                  className="h-7 px-2.5 rounded-md border border-[var(--cc-border)] text-[11.5px] font-medium text-slate-700 dark:text-slate-300 hover:bg-[var(--cc-elevated)] cursor-pointer whitespace-nowrap"
                >
                  {s.label}
                </button>
              ))}
            </div>
          ) : null}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!data?.can_go_up || loading}
              onClick={() => data?.parent_path && void loadDir(data.parent_path)}
              className="h-8 px-2.5 rounded-lg border border-[var(--cc-border-strong)] text-[12px] text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 disabled:opacity-40 hover:bg-[var(--cc-elevated)] cursor-pointer shrink-0"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              Naik
            </button>
            <div className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--cc-elevated)] text-[11.5px] font-mono text-slate-800 dark:text-slate-200 truncate border border-[var(--cc-border)]">
              {data?.current_path || "..."}
            </div>
          </div>

          <div className="border border-[var(--cc-border)] rounded-lg max-h-64 overflow-y-auto divide-y divide-[var(--cc-border)]">
            {loading ? (
              <div className="p-6 text-center text-[12px] text-slate-500">Memuat folder...</div>
            ) : !data?.directories?.length ? (
              <div className="p-6 text-center text-[12px] text-slate-500">
                Tidak ada sub-folder di direktori ini.
              </div>
            ) : (
              data.directories.map((dir) => (
                <button
                  key={dir.path}
                  type="button"
                  onClick={() => void loadDir(dir.path)}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-[var(--cc-elevated)] transition-colors cursor-pointer"
                >
                  <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-[12.5px] font-medium text-slate-800 dark:text-slate-200 truncate">
                    {dir.name}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>
    );
  };
