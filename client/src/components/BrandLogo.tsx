import React, { useState } from "react";

interface BrandLogoProps {
  onClick?: () => void;
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ onClick, compact = false }) => {
  const [imgError, setImgError] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      title="Kembali ke Halaman Utama ClipCut"
      className="group flex items-center gap-2.5 text-left rounded-lg focus-visible:outline-2 focus-visible:outline-indigo-500 cursor-pointer transition-opacity hover:opacity-90 shrink-0"
    >
      <div className="relative h-8 w-8 shrink-0 rounded-lg overflow-hidden bg-[var(--cc-elevated)] border border-[var(--cc-border)] flex items-center justify-center p-0.5">
        {!imgError ? (
          <img
            src="/assets/aistudio/ClipCut_004e4c2a.png"
            alt="Logo ClipCut"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">CC</span>
        )}
      </div>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="text-[14.5px] font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            ClipCut
          </div>
          <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Video Studio
          </div>
        </div>
      )}
    </button>
  );
};
