import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileAudio,
  FileText,
  Film,
  GitBranch,
  Grid,
  Layers,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  MessageCircle,
  Minus,
  MoreHorizontal,
  MousePointerClick,
  Music,
  PackageCheck,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Save,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Type,
  Unlock,
  Upload,
  UserPlus,
  Volume2,
  VolumeX,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api } from "../api";
import {
  COLOR_LOOK_OPTIONS,
  EDIT_STYLE_PRESETS,
  EFEK_LAYOUT_BUKTI_OPTIONS,
  recommendEditStylePreset,
  TRANSISI_GAYA_OPTIONS,
} from "../presets";
import type {
  ColorLookPreset,
  CtaAnimasi,
  CtaGaya,
  CtaIkon,
  CtaJenis,
  CtaPosisi,
  CtaSfxPreset,
  CtaWarnaTema,
  CustomEditPreset,
  EditStylePreset,
  EfekLayoutBukti,
  FontGaya,
  HookAnimasi,
  HookGaya,
  HookWarna,
  KandidatItem,
  ModeBingkai,
  PlatformTarget,
  RencanaResponse,
  SlotRencana,
  SubtitlePosisi,
  SubtitleUkuranPreset,
  TransisiGaya,
  VideoUnitSummary,
  WatermarkPosisi,
} from "../types";
import { ExportPackageModal, MultiPlatformExportModal } from "./ExportModals";
import {
  fmtDur,
  fmtTimecode,
  Modal,
  roleAccentClass,
  ScoreMeter,
  SegmentedControl,
  StudioProcessAnimation,
  ToggleSwitch,
  VideoStatusBadge,
} from "./UiPrimitives";

interface ManualEditorProps {
  campaignId: string;
  videoId: string;
  projectVideos?: VideoUnitSummary[];
  onSelectVideo: (videoId: string) => void;
  onBackToList: () => void;
  onCampaignChanged: () => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

type InspectorTab = "slot" | "hook_cta" | "style" | "audio";
type BinTab = "media" | "script" | "audit";
type CompactPanelTab = "inspector" | "media" | "script" | "audit";

interface KandidatSwapCardProps {
  k: KandidatItem;
  proyekKey: string;
  mediaRevision: number;
  isPreviewing: boolean;
  onTogglePreview: () => void;
  onApply: () => void;
}

const KandidatSwapCard: React.FC<KandidatSwapCardProps> = ({
  k,
  proyekKey,
  mediaRevision,
  isPreviewing,
  onTogglePreview,
  onApply,
}) => {
  const vidRef = useRef<HTMLVideoElement | null>(null);
  const [clipMuted, setClipMuted] = useState(true);
  const scoreVal = typeof k.skor?.total === "number" ? k.skor.total : null;
  const videoSrc = `/api/video?proyek=${encodeURIComponent(
    proyekKey
  )}&jenis=sumber&video_id=${k.video_id}&v=${mediaRevision}`;
  const thumbSrc = `/api/thumb?proyek=${encodeURIComponent(
    proyekKey
  )}&video_id=${k.video_id}&t=${k.sumber_mulai}`;

  return (
    <div
      className={`flex items-stretch gap-3 p-2.5 rounded-lg border transition-colors ${
        isPreviewing
          ? "border-indigo-500 bg-indigo-500/[0.06]"
          : "border-[var(--cc-border)] bg-[var(--cc-elevated)]/25 hover:border-[var(--cc-border-strong)]"
      }`}
    >
      <div className="relative w-16 aspect-[9/16] rounded-md overflow-hidden bg-slate-950 shrink-0 border border-white/10">
        <button
          type="button"
          onClick={onTogglePreview}
          title={isPreviewing ? "Hentikan pratinjau adegan" : "Putar pratinjau adegan"}
          className="group relative w-full h-full block cursor-pointer"
        >
          {isPreviewing ? (
            <video
              ref={vidRef}
              src={videoSrc}
              muted={clipMuted}
              playsInline
              autoPlay
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                const start = Math.max(0, Number(k.sumber_mulai || 0));
                const maxTarget = Math.max(0, (v.duration || 999) - 0.05);
                v.currentTime = Math.min(start, maxTarget);
                void v.play().catch(() => {});
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                const start = Math.max(0, Number(k.sumber_mulai || 0));
                const end = start + Math.max(0.4, Number(k.sumber_durasi || 1.5));
                if (v.currentTime >= end - 0.04) {
                  v.currentTime = start;
                }
              }}
              className="w-full h-full object-cover"
            />
          ) : (
            <img
              src={thumbSrc}
              alt={k.video_file}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          )}

          <span
            className={`absolute inset-0 flex items-center justify-center transition-opacity ${
              isPreviewing
                ? "bg-black/10 opacity-0 group-hover:opacity-100"
                : "bg-black/30 group-hover:bg-black/45"
            }`}
          >
            <span className="w-7 h-7 rounded-full bg-black/70 border border-white/25 text-white flex items-center justify-center shadow">
              {isPreviewing ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 ml-0.5 fill-current" />
              )}
            </span>
          </span>
        </button>

        {isPreviewing && (
          <button
            type="button"
            title={clipMuted ? "Nyalakan suara klip" : "Bisukan suara klip"}
            onClick={(e) => {
              e.stopPropagation();
              setClipMuted((m) => !m);
            }}
            className="absolute top-1 right-1 w-5 h-5 rounded bg-black/70 text-white flex items-center justify-center cursor-pointer hover:bg-black"
          >
            {clipMuted ? (
              <VolumeX className="w-2.5 h-2.5" />
            ) : (
              <Volume2 className="w-2.5 h-2.5" />
            )}
          </button>
        )}
      </div>

      <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[12px] font-semibold truncate text-slate-900 dark:text-slate-100">
              {k.video_file}
            </span>
            {scoreVal !== null && (
              <span className="text-[11px] font-mono tabular font-semibold text-indigo-500 dark:text-indigo-400 shrink-0">
                {(scoreVal * 100).toFixed(0)}
              </span>
            )}
          </div>

          <div className="text-[11px] font-mono tabular text-slate-500 dark:text-slate-400 truncate">
            {k.sumber_mulai.toFixed(1)}s · {k.sumber_durasi.toFixed(1)}s
            {k.kategori_media ? ` · ${k.kategori_media}` : ""}
            {k.jenis_bidikan && k.jenis_bidikan !== "-" ? ` · ${k.jenis_bidikan}` : ""}
          </div>

          {k.alasan && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
              {k.alasan}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[10.5px] text-slate-400">
            {isPreviewing ? "Memutar pratinjau" : "Klik thumbnail untuk putar"}
          </span>
          <button
            type="button"
            onClick={onApply}
            className="h-7 px-2.5 rounded-md border border-indigo-500/30 bg-indigo-500/14 hover:bg-indigo-500/22 text-indigo-700 dark:text-indigo-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <Check className="w-3 h-3" />
            Terapkan
          </button>
        </div>
      </div>
    </div>
  );
};

export const ManualEditor: React.FC<ManualEditorProps> = ({
  campaignId,
  videoId,
  projectVideos,
  onSelectVideo,
  onBackToList,
  onCampaignChanged,
  notify,
}) => {
  const proyekKey = `c:${campaignId}:${videoId}`;
  const [data, setData] = useState<RencanaResponse | null>(null);
  const [neighbors, setNeighbors] = useState<{
    current: VideoUnitSummary;
    prev: VideoUnitSummary | null;
    next: VideoUnitSummary | null;
    index: number;
    total: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // Panel tabs
  const [binTab, setBinTab] = useState<BinTab>("media");
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("slot");
  const [compactTab, setCompactTab] = useState<CompactPanelTab>("inspector");
  const [selectedSlotIdx, setSelectedSlotIdx] = useState(0);

  // Stage monitor & transport state
  const [playerMode, setPlayerMode] = useState<"slot" | "full" | "raw">("slot");
  const [rawMediaFile, setRawMediaFile] = useState<string | null>(null);
  const [fullSlotIdx, setFullSlotIdx] = useState(0);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [safeZonePlatform, setSafeZonePlatform] = useState<PlatformTarget>("universal");
  const [mediaRevision, setMediaRevision] = useState(Date.now());
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [loopSlot, setLoopSlot] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDur, setVideoDur] = useState(0);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fullVoAudioRef = useRef<HTMLAudioElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  // Playback intent & click disambiguation refs
  const wantPlayRef = useRef(false);
  const seekTargetRef = useRef<number | null>(null);
  const slotClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const advancingSlotRef = useRef(false);
  const endedFullRef = useRef(false);
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;

  // VO audio mini-player in resource bin
  const [playingVo, setPlayingVo] = useState<string | null>(null);
  const voAudioRef = useRef<HTMLAudioElement | null>(null);

  // Timeline view state
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [fitTimeline, setFitTimeline] = useState(false);

  // Task progress state
  const [taskProg, setTaskProg] = useState<{ active: boolean; step: string; pct: number }>({
    active: false,
    step: "",
    pct: 0,
  });
  const [uploadingEditorMedia, setUploadingEditorMedia] = useState<string | null>(null);

  // Script & Overlay form state
  const [skripTeks, setSkripTeks] = useState("");
  const [savedScriptSnap, setSavedScriptSnap] = useState("");
  const [transcribingVo, setTranscribingVo] = useState(false);
  const [hookAktif, setHookAktif] = useState(true);
  const [hookText, setHookText] = useState("");
  const [hookWarna, setHookWarna] = useState<HookWarna>("kuning");
  const [hookGaya, setHookGaya] = useState<HookGaya>("box_kontras");
  const [hookAnimasi, setHookAnimasi] = useState<HookAnimasi>("instant_pop");
  const [ctaAktif, setCtaAktif] = useState(true);
  const [ctaText, setCtaText] = useState("");
  const [ctaAlasan, setCtaAlasan] = useState("");
  const [ctaAlasanAktif, setCtaAlasanAktif] = useState(true);
  const [ctaJenis, setCtaJenis] = useState<CtaJenis>("produk");
  const [ctaGaya, setCtaGaya] = useState<CtaGaya>("floating_pill");
  const [ctaPosisi, setCtaPosisi] = useState<CtaPosisi>("auto");
  const [ctaWarna, setCtaWarna] = useState<CtaWarnaTema>("neutral_contrast");
  const [ctaIkon, setCtaIkon] = useState<CtaIkon>("auto");
  const [ctaAnimasi, setCtaAnimasi] = useState<CtaAnimasi>("shimmer_pop");
  const [ctaSfxPreset, setCtaSfxPreset] = useState<CtaSfxPreset>("whoosh_click");
  const [subAktif, setSubAktif] = useState(true);
  const [subFontSize, setSubFontSize] = useState(52);
  const [subPosisi, setSubPosisi] = useState<SubtitlePosisi>("standar");
  const [fontGaya, setFontGaya] = useState<FontGaya>("tebal_modern");
  const [watermarkText, setWatermarkText] = useState("");
  const [watermarkPosisi, setWatermarkPosisi] = useState<WatermarkPosisi>("kanan_atas");
  const [bgmAktif, setBgmAktif] = useState(true);
  const [bgmVol, setBgmVol] = useState(0.22);
  const [sfxAktif, setSfxAktif] = useState(true);
  const [progressBarAktif, setProgressBarAktif] = useState(true);
  const [proofCalloutAktif, setProofCalloutAktif] = useState(true);
  const [modeBingkai, setModeBingkai] = useState<ModeBingkai>("crop");
  const [gayaEdit, setGayaEdit] = useState<EditStylePreset>("custom");
  const [profilWarna, setProfilWarna] = useState<ColorLookPreset>("natural_crisp");
  const [transisiGaya, setTransisiGaya] = useState<TransisiGaya>("key_flash");
  const [efekVignette, setEfekVignette] = useState(false);
  const [voMastering, setVoMastering] = useState(true);
  const [promoBadgeText, setPromoBadgeText] = useState("");
  const [varAntiDup, setVarAntiDup] = useState(false);
  const [autoTrimEdgeBlur, setAutoTrimEdgeBlur] = useState(true);
  const [subHighlightBukti, setSubHighlightBukti] = useState(true);
  const [seamlessLoop, setSeamlessLoop] = useState(false);
  const [efekLayoutBukti, setEfekLayoutBukti] = useState<EfekLayoutBukti>("normal");
  const [efekSpotlightBukti, setEfekSpotlightBukti] = useState(false);
  const [customPresets, setCustomPresets] = useState<CustomEditPreset[]>([]);
  const [customPresetId, setCustomPresetId] = useState("");
  const [customPresetName, setCustomPresetName] = useState("");
  const [showSaveCustomInput, setShowSaveCustomInput] = useState(false);
  const [exportPkgModalOpen, setExportPkgModalOpen] = useState(false);
  const [multiPlatModalOpen, setMultiPlatModalOpen] = useState(false);
  const [showAdvancedHookCta, setShowAdvancedHookCta] = useState(false);
  const [showAdvancedStyle, setShowAdvancedStyle] = useState(false);
  const [savedOverlaySnap, setSavedOverlaySnap] = useState("");

  // Inline Inspector slot timing state
  const [inlineStart, setInlineStart] = useState(0);
  const [inlineDur, setInlineDur] = useState(2);

  // Modals: Swap Clip & Adjust Timing
  const [swapModalSlot, setSwapModalSlot] = useState<SlotRencana | null>(null);
  const [previewKandidatKey, setPreviewKandidatKey] = useState<string | null>(null);
  const [kandidatAlternatif, setKandidatAlternatif] = useState<KandidatItem[]>([]);
  const [kandidatSemua, setKandidatSemua] = useState<KandidatItem[]>([]);
  const [kandidatTab, setKandidatTab] = useState<"rekomendasi" | "semua">("rekomendasi");
  const [kandidatVideoFilter, setKandidatVideoFilter] = useState<string>("all");
  const [kandidatLoading, setKandidatLoading] = useState(false);

  const [timeModalSlot, setTimeModalSlot] = useState<SlotRencana | null>(null);
  const [editSumberMulai, setEditSumberMulai] = useState(0);
  const [editDurasi, setEditDurasi] = useState(2);

  // Drag & drop slot index
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const serializeOverlay = useCallback(
    (vals: {
      hookAktif: boolean;
      hookText: string;
      hookWarna: HookWarna;
      hookGaya: HookGaya;
      hookAnimasi: HookAnimasi;
      ctaAktif: boolean;
      ctaText: string;
      ctaAlasan: string;
      ctaAlasanAktif: boolean;
      ctaJenis: CtaJenis;
      ctaGaya: CtaGaya;
      ctaPosisi: CtaPosisi;
      ctaWarna: CtaWarnaTema;
      ctaIkon: CtaIkon;
      ctaAnimasi: CtaAnimasi;
      ctaSfxPreset: CtaSfxPreset;
      subAktif: boolean;
      subFontSize: number;
      subPosisi: SubtitlePosisi;
      fontGaya: FontGaya;
      watermarkText: string;
      watermarkPosisi: WatermarkPosisi;
      bgmAktif: boolean;
      bgmVol: number;
      sfxAktif: boolean;
      progressBarAktif: boolean;
      proofCalloutAktif: boolean;
      modeBingkai: ModeBingkai;
      gayaEdit: EditStylePreset;
      profilWarna: ColorLookPreset;
      transisiGaya: TransisiGaya;
      efekVignette: boolean;
      voMastering: boolean;
      promoBadgeText: string;
      varAntiDup: boolean;
      autoTrimEdgeBlur: boolean;
      subHighlightBukti: boolean;
      seamlessLoop: boolean;
      efekLayoutBukti: EfekLayoutBukti;
      efekSpotlightBukti: boolean;
    }) => JSON.stringify(vals),
    []
  );

  const currentOverlaySnap = useMemo(
    () =>
      serializeOverlay({
        hookAktif,
        hookText,
        hookWarna,
        hookGaya,
        hookAnimasi,
        ctaAktif,
        ctaText,
        ctaAlasan,
        ctaAlasanAktif,
        ctaJenis,
        ctaGaya,
        ctaPosisi,
        ctaWarna,
        ctaIkon,
        ctaAnimasi,
        ctaSfxPreset,
        subAktif,
        subFontSize,
        subPosisi,
        fontGaya,
        watermarkText,
        watermarkPosisi,
        bgmAktif,
        bgmVol,
        sfxAktif,
        progressBarAktif,
        proofCalloutAktif,
        modeBingkai,
        gayaEdit,
        profilWarna,
        transisiGaya,
        efekVignette,
        voMastering,
        promoBadgeText,
        varAntiDup,
        autoTrimEdgeBlur,
        subHighlightBukti,
        seamlessLoop,
        efekLayoutBukti,
        efekSpotlightBukti,
      }),
    [
      serializeOverlay,
      hookAktif,
      hookText,
      hookWarna,
      hookGaya,
      hookAnimasi,
      ctaAktif,
      ctaText,
      ctaAlasan,
      ctaAlasanAktif,
      ctaJenis,
      ctaGaya,
      ctaPosisi,
      ctaWarna,
      ctaIkon,
      ctaAnimasi,
      ctaSfxPreset,
      subAktif,
      subFontSize,
      subPosisi,
      fontGaya,
      watermarkText,
      watermarkPosisi,
      bgmAktif,
      bgmVol,
      sfxAktif,
      progressBarAktif,
      proofCalloutAktif,
      modeBingkai,
      gayaEdit,
      profilWarna,
      transisiGaya,
      efekVignette,
      voMastering,
      promoBadgeText,
      varAntiDup,
      autoTrimEdgeBlur,
      subHighlightBukti,
      seamlessLoop,
      efekLayoutBukti,
      efekSpotlightBukti,
    ]
  );

  const hasUnsavedOverlay = Boolean(
    data?.has_rencana && savedOverlaySnap && currentOverlaySnap !== savedOverlaySnap
  );
  const hasUnsavedScript = skripTeks !== savedScriptSnap;

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ren, nb] = await Promise.all([
        api.getRencana(proyekKey),
        api.getVideoNeighbors(campaignId, videoId),
      ]);
      setData(ren);
      setNeighbors(nb);
      const scriptTxt = ren.media?.skrip?.teks || "";
      setSkripTeks(scriptTxt);
      setSavedScriptSnap(scriptTxt);

      const ov = ren.rencana?.overlay;
      const peng = ren.rencana?.pengaturan || {};

      const nHookAktif = ov ? ov.hook_aktif !== false : true;
      const nHookText = ov?.hook_text || "";
      const nHookWarna = (ov?.hook_warna_tekanan || "kuning") as HookWarna;
      const nHookGaya = (ov?.hook_gaya_teks || "box_kontras") as HookGaya;
      const nHookAnimasi = (ov?.hook_animasi_mode || "instant_pop") as HookAnimasi;
      const nCtaAktif = ov ? ov.cta_aktif !== false : true;
      const nCtaText = ov?.cta_text || "";
      const nCtaAlasan = ov?.cta_alasan_text || "";
      const nCtaAlasanAktif = ov ? ov.cta_alasan_aktif !== false : true;
      const nCtaJenis = (ov?.cta_jenis || peng.cta_jenis || "produk") as CtaJenis;
      const nCtaGaya = (ov?.cta_gaya_visual || peng.cta_gaya_visual || "floating_pill") as CtaGaya;
      const nCtaPosisi = (ov?.cta_posisi || peng.cta_posisi || "auto") as CtaPosisi;
      const nCtaWarna = (ov?.cta_warna_tema || peng.cta_warna_tema || "neutral_contrast") as CtaWarnaTema;
      const nCtaIkon = (ov?.cta_ikon || peng.cta_ikon || "auto") as CtaIkon;
      const nCtaAnimasi = (ov?.cta_animasi || peng.cta_animasi || "shimmer_pop") as CtaAnimasi;
      const nCtaSfxPreset = (ov?.cta_sfx_preset || peng.cta_sfx_preset || "whoosh_click") as CtaSfxPreset;
      const nPlatformTarget = (peng.platform_target || "universal") as PlatformTarget;
      const nSubAktif = ov ? ov.subtitle_aktif !== false : true;
      const nSubFontSize = Number(ov?.subtitle_ukuran_font ?? peng.subtitle_ukuran_font ?? 52);
      const nSubPosisi = (ov?.subtitle_posisi || peng.subtitle_posisi || "standar") as SubtitlePosisi;
      const nFontGaya = (ov?.font_gaya || peng.font_gaya || "tebal_modern") as FontGaya;
      const nWatermarkText = ov?.watermark_text || peng.watermark_text || "";
      const nWatermarkPosisi = (ov?.watermark_posisi ||
        peng.watermark_posisi ||
        "kanan_atas") as WatermarkPosisi;
      const nProgressBar = ov ? ov.progress_bar_aktif !== false : true;
      const nProofCallout = ov ? ov.proof_callout_aktif !== false : true;
      const nBgmAktif = peng.bgm_aktif !== false;
      const nBgmVol = Number(peng.bgm_volume ?? 0.22);
      const nSfxAktif = peng.sfx_aktif !== false;
      const nModeBingkai: ModeBingkai = peng.mode_bingkai === "blur" ? "blur" : "crop";
      const nGayaEdit = (ov?.gaya_edit || peng.gaya_edit || "custom") as EditStylePreset;
      const nProfilWarna = (ov?.profil_warna || peng.profil_warna || "natural_crisp") as ColorLookPreset;
      const nTransisiGaya = (ov?.transisi_gaya || peng.transisi_gaya || "key_flash") as TransisiGaya;
      const nEfekVignette =
        ov?.efek_vignette !== undefined ? Boolean(ov.efek_vignette) : Boolean(peng.efek_vignette);
      const nVoMastering =
        ov?.vo_mastering !== undefined ? Boolean(ov.vo_mastering) : peng.vo_mastering !== false;
      const nPromoBadgeText = String(ov?.promo_badge_text ?? peng.promo_badge_text ?? "");
      const nVarAntiDup =
        ov?.variasi_anti_duplikat !== undefined
          ? Boolean(ov.variasi_anti_duplikat)
          : Boolean(peng.variasi_anti_duplikat);
      const nAutoTrimEdgeBlur =
        ov?.auto_trim_edge_blur !== undefined
          ? Boolean(ov.auto_trim_edge_blur)
          : peng.auto_trim_edge_blur !== false;
      const nSubHighlightBukti =
        ov?.subtitle_highlight_bukti !== undefined
          ? Boolean(ov.subtitle_highlight_bukti)
          : peng.subtitle_highlight_bukti !== false;
      const nSeamlessLoop =
        ov?.seamless_loop !== undefined
          ? Boolean(ov.seamless_loop)
          : Boolean(peng.seamless_loop);
      const nEfekLayoutBukti = (ov?.efek_layout_bukti ||
        peng.efek_layout_bukti ||
        "normal") as EfekLayoutBukti;
      const nEfekSpotlightBukti =
        ov?.efek_spotlight_bukti !== undefined
          ? Boolean(ov.efek_spotlight_bukti)
          : Boolean(peng.efek_spotlight_bukti);

      setHookAktif(nHookAktif);
      setHookText(nHookText);
      setHookWarna(nHookWarna);
      setHookGaya(nHookGaya);
      setHookAnimasi(nHookAnimasi);
      setCtaAktif(nCtaAktif);
      setCtaText(nCtaText);
      setCtaAlasan(nCtaAlasan);
      setCtaAlasanAktif(nCtaAlasanAktif);
      setCtaJenis(nCtaJenis);
      setCtaGaya(nCtaGaya);
      setCtaPosisi(nCtaPosisi);
      setCtaWarna(nCtaWarna);
      setCtaIkon(nCtaIkon);
      setCtaAnimasi(nCtaAnimasi);
      setCtaSfxPreset(nCtaSfxPreset);
      setSafeZonePlatform(nPlatformTarget);
      setSubAktif(nSubAktif);
      setSubFontSize(nSubFontSize);
      setSubPosisi(nSubPosisi);
      setFontGaya(nFontGaya);
      setWatermarkText(nWatermarkText);
      setWatermarkPosisi(nWatermarkPosisi);
      setProgressBarAktif(nProgressBar);
      setProofCalloutAktif(nProofCallout);
      setBgmAktif(nBgmAktif);
      setBgmVol(nBgmVol);
      setSfxAktif(nSfxAktif);
      setModeBingkai(nModeBingkai);
      setGayaEdit(nGayaEdit);
      setProfilWarna(nProfilWarna);
      setTransisiGaya(nTransisiGaya);
      setEfekVignette(nEfekVignette);
      setVoMastering(nVoMastering);
      setPromoBadgeText(nPromoBadgeText);
      setVarAntiDup(nVarAntiDup);
      setAutoTrimEdgeBlur(nAutoTrimEdgeBlur);
      setSubHighlightBukti(nSubHighlightBukti);
      setSeamlessLoop(nSeamlessLoop);
      setEfekLayoutBukti(nEfekLayoutBukti);
      setEfekSpotlightBukti(nEfekSpotlightBukti);

      setSavedOverlaySnap(
        serializeOverlay({
          hookAktif: nHookAktif,
          hookText: nHookText,
          hookWarna: nHookWarna,
          hookGaya: nHookGaya,
          hookAnimasi: nHookAnimasi,
          ctaAktif: nCtaAktif,
          ctaText: nCtaText,
          ctaAlasan: nCtaAlasan,
          ctaAlasanAktif: nCtaAlasanAktif,
          ctaJenis: nCtaJenis,
          ctaGaya: nCtaGaya,
          ctaPosisi: nCtaPosisi,
          ctaWarna: nCtaWarna,
          ctaIkon: nCtaIkon,
          ctaAnimasi: nCtaAnimasi,
          ctaSfxPreset: nCtaSfxPreset,
          subAktif: nSubAktif,
          subFontSize: nSubFontSize,
          subPosisi: nSubPosisi,
          fontGaya: nFontGaya,
          watermarkText: nWatermarkText,
          watermarkPosisi: nWatermarkPosisi,
          bgmAktif: nBgmAktif,
          bgmVol: nBgmVol,
          sfxAktif: nSfxAktif,
          progressBarAktif: nProgressBar,
          proofCalloutAktif: nProofCallout,
          modeBingkai: nModeBingkai,
          gayaEdit: nGayaEdit,
          profilWarna: nProfilWarna,
          transisiGaya: nTransisiGaya,
          efekVignette: nEfekVignette,
          voMastering: nVoMastering,
          promoBadgeText: nPromoBadgeText,
          varAntiDup: nVarAntiDup,
          autoTrimEdgeBlur: nAutoTrimEdgeBlur,
          subHighlightBukti: nSubHighlightBukti,
          seamlessLoop: nSeamlessLoop,
          efekLayoutBukti: nEfekLayoutBukti,
          efekSpotlightBukti: nEfekSpotlightBukti,
        })
      );

      const isOutdated = nb.current?.status === "perlu_ekspor_ulang";
      if (ren.has_output && !isOutdated) setPlayerMode("full");
      else if (ren.rencana?.slot?.length) setPlayerMode("slot");
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [proyekKey, campaignId, videoId, notify, serializeOverlay]);

  useEffect(() => {
    setSelectedSlotIdx(0);
    setFullSlotIdx(0);
    setRawMediaFile(null);
    setPreviewKandidatKey(null);
    setIsPlaying(false);
    wantPlayRef.current = false;
    seekTargetRef.current = null;
    endedFullRef.current = false;
    setMoreMenuOpen(false);
    api
      .listCustomPresets()
      .then((res) => setCustomPresets(res.presets || []))
      .catch(() => {});
    void loadAll();
  }, [loadAll]);

  // Close overflow menu on outside click
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [moreMenuOpen]);

  // Cleanup VO audio previews & timers on unmount or video switch
  useEffect(() => {
    return () => {
      if (slotClickTimerRef.current) {
        clearTimeout(slotClickTimerRef.current);
        slotClickTimerRef.current = null;
      }
      if (voAudioRef.current) {
        voAudioRef.current.pause();
        voAudioRef.current = null;
      }
      if (fullVoAudioRef.current) {
        fullVoAudioRef.current.pause();
        fullVoAudioRef.current = null;
      }
    };
  }, [proyekKey]);

  // Poll active task progress when running
  useEffect(() => {
    if (!taskProg.active) return;
    const id = setInterval(() => {
      api
        .getAnalisisProgress(proyekKey)
        .then((st) => setTaskProg(st))
        .catch(() => {});
    }, 650);
    return () => clearInterval(id);
  }, [taskProg.active, proyekKey]);

  const slots = useMemo(() => data?.rencana?.slot || [], [data]);
  const activeSlot = slots[selectedSlotIdx] || slots[0] || null;
  const totalDurasi = useMemo(() => {
    const ovDur = data?.rencana?.overlay?.durasi_video_total;
    if (ovDur && ovDur > 0) return ovDur;
    const sum = slots.reduce((s, x) => s + Number(x.durasi || 0), 0);
    return Math.max(sum, 1);
  }, [data, slots]);

  const voUrl = useMemo(() => {
    if (!data?.media?.audio?.length) return "";
    return `/api/video?proyek=${encodeURIComponent(
      proyekKey
    )}&jenis=vo&v=${mediaRevision}`;
  }, [data?.media?.audio, proyekKey, mediaRevision]);

  const canUseFinalVideo = Boolean(
    data?.has_output &&
      neighbors?.current?.status !== "perlu_ekspor_ulang" &&
      !hasUnsavedOverlay
  );
  const fullUseFinal = playerMode === "full" && canUseFinalVideo;

  const playingSlot = useMemo(() => {
    if (playerMode === "raw") return null;
    if (playerMode === "full" && !fullUseFinal) {
      return slots[fullSlotIdx] || slots[0] || null;
    }
    return activeSlot;
  }, [playerMode, fullUseFinal, slots, fullSlotIdx, activeSlot]);

  // Keep inline timing controls synced with selected slot
  useEffect(() => {
    if (!activeSlot) return;
    setInlineStart(Number(activeSlot.sumber_mulai || 0));
    setInlineDur(Number(activeSlot.durasi || 1.5));
  }, [activeSlot]);

  // Passive seek when active slot changes in "slot" mode (without triggering play)
  useEffect(() => {
    if (playerMode !== "slot" || !activeSlot || !videoRef.current) return;
    if (wantPlayRef.current) return;
    const v = videoRef.current;
    const seekTarget = Math.max(0, Number(activeSlot.sumber_mulai || 0));
    const onLoaded = () => {
      if (wantPlayRef.current) return;
      try {
        v.currentTime = seekTarget;
        setVideoTime(seekTarget);
      } catch {
        // ignore seek error
      }
    };
    v.addEventListener("loadedmetadata", onLoaded, { once: true });
    if (v.readyState >= 1) {
      try {
        v.currentTime = seekTarget;
        setVideoTime(seekTarget);
      } catch {
        // ignore
      }
    }
    return () => v.removeEventListener("loadedmetadata", onLoaded);
  }, [playerMode, activeSlot]);

  const getSumberSrc = useCallback(
    (videoIdNum: number) =>
      `/api/video?proyek=${encodeURIComponent(proyekKey)}&jenis=sumber&video_id=${videoIdNum}&v=${mediaRevision}`,
    [proyekKey, mediaRevision]
  );

  const getRawFileSrc = useCallback(
    (filename: string) =>
      `/api/video?proyek=${encodeURIComponent(proyekKey)}&jenis=file&file=${encodeURIComponent(
        filename
      )}&v=${mediaRevision}`,
    [proyekKey, mediaRevision]
  );

  const finalVideoSrc = useMemo(
    () => `/api/video?proyek=${encodeURIComponent(proyekKey)}&jenis=final&v=${mediaRevision}`,
    [proyekKey, mediaRevision]
  );

  const playerSrc = useMemo(() => {
    if (playerMode === "raw" && rawMediaFile) return getRawFileSrc(rawMediaFile);
    if (fullUseFinal) return finalVideoSrc;
    if (playingSlot) return getSumberSrc(playingSlot.video_id);
    return "";
  }, [playerMode, rawMediaFile, getRawFileSrc, fullUseFinal, finalVideoSrc, playingSlot, getSumberSrc]);

  const syncFullVoAudio = useCallback(
    (play: boolean, atSec?: number) => {
      if (!voUrl) return;
      if (!fullVoAudioRef.current || fullVoAudioRef.current.dataset.src !== voUrl) {
        if (fullVoAudioRef.current) {
          fullVoAudioRef.current.pause();
        }
        const audio = new Audio(voUrl);
        audio.dataset.src = voUrl;
        fullVoAudioRef.current = audio;
      }
      const audio = fullVoAudioRef.current;
      audio.muted = isMuted;
      if (typeof atSec === "number" && Number.isFinite(atSec)) {
        const clampedAt = Math.max(0, atSec);
        if (Math.abs((audio.currentTime || 0) - clampedAt) > 0.08) {
          try {
            audio.currentTime = clampedAt;
          } catch {
            // ignore
          }
        }
      }
      if (play) {
        void audio.play().catch(() => {});
      } else {
        audio.pause();
      }
    },
    [voUrl, isMuted]
  );

  const pauseAllPlayback = useCallback(() => {
    wantPlayRef.current = false;
    seekTargetRef.current = null;
    videoRef.current?.pause();
    fullVoAudioRef.current?.pause();
    setIsPlaying(false);
  }, []);

  const playRawMediaClip = useCallback(
    (filename: string) => {
      if (slotClickTimerRef.current) {
        clearTimeout(slotClickTimerRef.current);
        slotClickTimerRef.current = null;
      }
      if (voAudioRef.current) {
        voAudioRef.current.pause();
        setPlayingVo(null);
      }
      fullVoAudioRef.current?.pause();
      advancingSlotRef.current = false;
      endedFullRef.current = false;

      if (playerMode === "raw" && rawMediaFile === filename && isPlayingRef.current) {
        pauseAllPlayback();
        return;
      }

      const expectedSrc = getRawFileSrc(filename);
      const isSameRaw = playerMode === "raw" && rawMediaFile === filename && playerSrc === expectedSrc;
      setRawMediaFile(filename);
      setPlayerMode("raw");

      const v = videoRef.current;
      wantPlayRef.current = true;
      if (v && isSameRaw && v.readyState >= 1) {
        seekTargetRef.current = null;
        if (v.ended || v.currentTime >= Math.max(0.1, (v.duration || 0) - 0.1)) {
          v.currentTime = 0;
          setVideoTime(0);
        }
        void v.play().catch(() => {});
      } else {
        seekTargetRef.current = 0;
      }
    },
    [playerMode, rawMediaFile, pauseAllPlayback, getRawFileSrc, playerSrc]
  );

  const playSingleSlot = useCallback(
    (idx: number) => {
      const targetSlot = slots[idx] || slots[0];
      if (!targetSlot) return;
      fullVoAudioRef.current?.pause();
      endedFullRef.current = false;
      advancingSlotRef.current = false;
      setRawMediaFile(null);
      setSelectedSlotIdx(idx);
      setPlayerMode("slot");

      const targetTime = Math.max(0, Number(targetSlot.sumber_mulai || 0));
      const targetVoStart = Math.max(0, Number(targetSlot.mulai || 0));
      const expectedSrc = getSumberSrc(targetSlot.video_id);
      const v = videoRef.current;

      // Prime VO audio at the exact scene start time; onPlay keeps visual & VO locked
      syncFullVoAudio(false, targetVoStart);
      wantPlayRef.current = true;
      if (v && playerSrc === expectedSrc && v.readyState >= 1) {
        seekTargetRef.current = null;
        if (Math.abs(v.currentTime - targetTime) > 0.06) {
          const onSeeked = () => {
            if (wantPlayRef.current) {
              syncFullVoAudio(true, targetVoStart);
              void v.play().catch(() => {});
            }
          };
          v.addEventListener("seeked", onSeeked, { once: true });
          v.currentTime = targetTime;
          setVideoTime(targetTime);
        } else {
          syncFullVoAudio(true, targetVoStart);
          void v.play().catch(() => {});
        }
      } else {
        seekTargetRef.current = targetTime;
      }
    },
    [slots, getSumberSrc, playerSrc, syncFullVoAudio]
  );

  const playFullVideo = useCallback(
    (fromBeginning = false) => {
      if (!slots.length && !data?.has_output) return;
      if (slotClickTimerRef.current) {
        clearTimeout(slotClickTimerRef.current);
        slotClickTimerRef.current = null;
      }
      advancingSlotRef.current = false;
      const startFresh = fromBeginning || playerMode !== "full" || endedFullRef.current;
      endedFullRef.current = false;
      setRawMediaFile(null);
      setPlayerMode("full");

      const v = videoRef.current;
      if (canUseFinalVideo) {
        fullVoAudioRef.current?.pause();
        wantPlayRef.current = true;
        if (v && playerSrc === finalVideoSrc && v.readyState >= 1) {
          seekTargetRef.current = null;
          if (startFresh) {
            v.currentTime = 0;
            setVideoTime(0);
          }
          void v.play().catch(() => {});
        } else {
          seekTargetRef.current = 0;
        }
        return;
      }

      if (!slots.length) return;
      const targetIdx = startFresh
        ? 0
        : Math.max(0, Math.min(slots.length - 1, fullSlotIdx));
      const targetSlot = slots[targetIdx];
      const targetClipTime = startFresh
        ? Math.max(0, Number(targetSlot.sumber_mulai || 0))
        : Math.max(
            Number(targetSlot.sumber_mulai || 0),
            Math.min(
              Number(targetSlot.sumber_mulai || 0) + Number(targetSlot.durasi || 1.5),
              videoTime
            )
          );
      const targetGlobalTime =
        Number(targetSlot.mulai || 0) +
        Math.max(0, targetClipTime - Number(targetSlot.sumber_mulai || 0));

      setFullSlotIdx(targetIdx);
      const expectedSrc = getSumberSrc(targetSlot.video_id);
      syncFullVoAudio(true, targetGlobalTime);
      wantPlayRef.current = true;

      if (v && playerSrc === expectedSrc && v.readyState >= 1) {
        seekTargetRef.current = null;
        if (Math.abs(v.currentTime - targetClipTime) > 0.06) {
          const onSeeked = () => {
            if (wantPlayRef.current) void v.play().catch(() => {});
          };
          v.addEventListener("seeked", onSeeked, { once: true });
          v.currentTime = targetClipTime;
          setVideoTime(targetClipTime);
        } else {
          void v.play().catch(() => {});
        }
      } else {
        seekTargetRef.current = targetClipTime;
      }
    },
    [
      slots,
      data?.has_output,
      playerMode,
      canUseFinalVideo,
      playerSrc,
      finalVideoSrc,
      fullSlotIdx,
      videoTime,
      getSumberSrc,
      syncFullVoAudio,
    ]
  );

  const handleStageClick = useCallback(() => {
    if (isPlayingRef.current) {
      pauseAllPlayback();
    } else if (playerMode === "raw" && rawMediaFile) {
      playRawMediaClip(rawMediaFile);
    } else if (playerMode === "slot") {
      playSingleSlot(selectedSlotIdx);
    } else {
      playFullVideo(false);
    }
  }, [
    pauseAllPlayback,
    playerMode,
    rawMediaFile,
    playRawMediaClip,
    playSingleSlot,
    selectedSlotIdx,
    playFullVideo,
  ]);

  const togglePlayPause = useCallback(() => {
    if (isPlayingRef.current) {
      pauseAllPlayback();
    } else if (playerMode === "raw" && rawMediaFile) {
      playRawMediaClip(rawMediaFile);
    } else if (playerMode === "full") {
      playFullVideo(false);
    } else {
      playSingleSlot(selectedSlotIdx);
    }
  }, [
    pauseAllPlayback,
    playerMode,
    rawMediaFile,
    playRawMediaClip,
    playFullVideo,
    playSingleSlot,
    selectedSlotIdx,
  ]);

  const handleToggleMute = () => {
    const v = videoRef.current;
    const next = !isMuted;
    setIsMuted(next);
    if (v) v.muted = next || !(fullUseFinal || playerMode === "raw");
    if (fullVoAudioRef.current) fullVoAudioRef.current.muted = next;
  };

  const handleTogglePlayVo = (filename: string) => {
    if (playingVo === filename && voAudioRef.current) {
      voAudioRef.current.pause();
      setPlayingVo(null);
      return;
    }
    if (voAudioRef.current) {
      voAudioRef.current.pause();
    }
    const url = `/api/video?proyek=${encodeURIComponent(
      proyekKey
    )}&jenis=file&file=${encodeURIComponent(filename)}`;
    const audio = new Audio(url);
    voAudioRef.current = audio;
    setPlayingVo(filename);
    audio.onended = () => setPlayingVo(null);
    audio.onerror = () => {
      setPlayingVo(null);
      notify(`Audio VO '${filename}' gagal diputar.`, "error");
    };
    void audio.play().catch(() => setPlayingVo(null));
  };

  const applyEditStylePresetInEditor = useCallback((presetId: EditStylePreset) => {
    setGayaEdit(presetId);
    setCustomPresetId("");
    if (presetId === "custom") return;
    const p = EDIT_STYLE_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setProfilWarna(p.profil_warna);
    setTransisiGaya(p.transisi_gaya);
    setEfekVignette(p.efek_vignette);
    setHookGaya(p.hook_gaya_teks);
    setHookAnimasi(p.hook_animasi_mode);
    setHookWarna(p.hook_warna_tekanan);
    setSubFontSize(p.subtitle_ukuran_font);
    setFontGaya(p.font_gaya);
    setCtaGaya(p.cta_gaya_visual);
    setCtaWarna(p.cta_warna_tema);
    setCtaAnimasi(p.cta_animasi);
    setCtaSfxPreset(p.cta_sfx_preset);
    setProgressBarAktif(p.progress_bar_aktif);
    setProofCalloutAktif(p.proof_callout_aktif);
    setBgmAktif(p.bgm_aktif);
    setBgmVol(p.bgm_volume);
    setSfxAktif(p.sfx_aktif);
    setVoMastering(p.vo_mastering);
  }, []);

  const applyCustomPresetInEditor = useCallback(
    (cp: CustomEditPreset) => {
      const s = cp.settings || {};
      setGayaEdit("custom");
      setCustomPresetId(cp.id);
      if (s.profil_warna) setProfilWarna(s.profil_warna);
      if (s.transisi_gaya) setTransisiGaya(s.transisi_gaya);
      if (s.efek_vignette !== undefined) setEfekVignette(Boolean(s.efek_vignette));
      if (s.efek_layout_bukti) setEfekLayoutBukti(s.efek_layout_bukti);
      if (s.efek_spotlight_bukti !== undefined) {
        setEfekSpotlightBukti(Boolean(s.efek_spotlight_bukti));
      }
      if (s.seamless_loop !== undefined) setSeamlessLoop(Boolean(s.seamless_loop));
      if (s.auto_trim_edge_blur !== undefined) {
        setAutoTrimEdgeBlur(Boolean(s.auto_trim_edge_blur));
      }
      if (s.subtitle_highlight_bukti !== undefined) {
        setSubHighlightBukti(Boolean(s.subtitle_highlight_bukti));
      }
      if (s.hook_gaya_teks) setHookGaya(s.hook_gaya_teks);
      if (s.hook_animasi_mode) setHookAnimasi(s.hook_animasi_mode);
      if (s.hook_warna_tekanan) setHookWarna(s.hook_warna_tekanan);
      if (s.subtitle_ukuran) {
        setSubFontSize(
          s.subtitle_ukuran === "kecil" ? 46 : s.subtitle_ukuran === "besar" ? 68 : 58
        );
      }
      if (s.subtitle_posisi) setSubPosisi(s.subtitle_posisi);
      if (s.font_gaya) setFontGaya(s.font_gaya);
      if (s.cta_gaya_visual) setCtaGaya(s.cta_gaya_visual);
      if (s.cta_warna_tema) setCtaWarna(s.cta_warna_tema);
      if (s.cta_animasi) setCtaAnimasi(s.cta_animasi);
      if (s.cta_sfx_preset) setCtaSfxPreset(s.cta_sfx_preset);
      if (s.progress_bar_aktif !== undefined) setProgressBarAktif(Boolean(s.progress_bar_aktif));
      if (s.proof_callout_aktif !== undefined) setProofCalloutAktif(Boolean(s.proof_callout_aktif));
      if (s.bgm_aktif !== undefined) setBgmAktif(Boolean(s.bgm_aktif));
      if (typeof s.bgm_volume === "number") setBgmVol(s.bgm_volume);
      if (s.sfx_aktif !== undefined) setSfxAktif(Boolean(s.sfx_aktif));
      if (s.vo_mastering !== undefined) setVoMastering(Boolean(s.vo_mastering));
      notify(`Preset '${cp.name}' diterapkan.`, "info");
    },
    [notify]
  );

  const handleRecommendPresetInEditor = useCallback(() => {
    const rec = recommendEditStylePreset({
      preset: data?.rencana?.produk?.preset || "umum",
      voDurasi: totalDurasi,
      namaProduk: data?.rencana?.produk?.nama_produk || "",
    });
    applyEditStylePresetInEditor(rec.preset_id);
    notify(`Rekomendasi: ${rec.nama} — ${rec.alasan}`, "info");
  }, [data?.rencana?.produk, totalDurasi, applyEditStylePresetInEditor, notify]);

  const handleSaveCustomPresetInEditor = useCallback(async () => {
    if (!customPresetName.trim()) {
      notify("Masukkan nama preset saya terlebih dahulu.", "error");
      return;
    }
    try {
      const subUk: SubtitleUkuranPreset =
        subFontSize <= 50 ? "kecil" : subFontSize >= 64 ? "besar" : "sedang";
      const saved = await api.saveCustomPreset({
        name: customPresetName.trim(),
        settings: {
          profil_warna: profilWarna,
          transisi_gaya: transisiGaya,
          efek_vignette: efekVignette,
          efek_layout_bukti: efekLayoutBukti,
          efek_spotlight_bukti: efekSpotlightBukti,
          seamless_loop: seamlessLoop,
          auto_trim_edge_blur: autoTrimEdgeBlur,
          subtitle_highlight_bukti: subHighlightBukti,
          hook_gaya_teks: hookGaya,
          hook_animasi_mode: hookAnimasi,
          hook_warna_tekanan: hookWarna,
          subtitle_ukuran: subUk,
          subtitle_posisi: subPosisi,
          font_gaya: fontGaya,
          cta_gaya_visual: ctaGaya,
          cta_warna_tema: ctaWarna,
          cta_animasi: ctaAnimasi,
          cta_sfx_preset: ctaSfxPreset,
          progress_bar_aktif: progressBarAktif,
          proof_callout_aktif: proofCalloutAktif,
          bgm_aktif: bgmAktif,
          bgm_volume: bgmVol,
          sfx_aktif: sfxAktif,
          vo_mastering: voMastering,
        },
      });
      setCustomPresets((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setCustomPresetId(saved.id);
      setGayaEdit("custom");
      setCustomPresetName("");
      setShowSaveCustomInput(false);
      notify(`Preset '${saved.name}' disimpan.`, "success");
    } catch (err: any) {
      notify(err.message, "error");
    }
  }, [
    customPresetName,
    subFontSize,
    profilWarna,
    transisiGaya,
    efekVignette,
    efekLayoutBukti,
    efekSpotlightBukti,
    seamlessLoop,
    autoTrimEdgeBlur,
    subHighlightBukti,
    hookGaya,
    hookAnimasi,
    hookWarna,
    subPosisi,
    fontGaya,
    ctaGaya,
    ctaWarna,
    ctaAnimasi,
    ctaSfxPreset,
    progressBarAktif,
    proofCalloutAktif,
    bgmAktif,
    bgmVol,
    sfxAktif,
    voMastering,
    notify,
  ]);

  const handleDeleteCustomPresetInEditor = useCallback(
    async (id: string) => {
      try {
        await api.deleteCustomPreset(id);
        setCustomPresets((prev) => prev.filter((p) => p.id !== id));
        if (customPresetId === id) setCustomPresetId("");
        notify("Preset kustom dihapus.", "info");
      } catch (err: any) {
        notify(err.message, "error");
      }
    },
    [customPresetId, notify]
  );

  const buildOverlayPayload = useCallback(
    () => ({
      proyek: proyekKey,
      hook_aktif: hookAktif,
      hook_text: hookText,
      hook_warna_tekanan: hookWarna,
      hook_gaya_teks: hookGaya,
      hook_animasi_mode: hookAnimasi,
      cta_aktif: ctaAktif,
      cta_text: ctaText,
      cta_alasan: ctaAlasan,
      cta_alasan_aktif: ctaAlasanAktif,
      cta_jenis: ctaJenis,
      cta_gaya_visual: ctaGaya,
      cta_posisi: ctaPosisi,
      cta_warna_tema: ctaWarna,
      cta_ikon: ctaIkon,
      cta_animasi: ctaAnimasi,
      cta_sfx_preset: ctaSfxPreset,
      subtitle_aktif: subAktif,
      subtitle_ukuran_font: subFontSize,
      subtitle_posisi: subPosisi,
      font_gaya: fontGaya,
      watermark_text: watermarkText,
      watermark_posisi: watermarkPosisi,
      bgm_aktif: bgmAktif,
      bgm_volume: bgmVol,
      sfx_aktif: sfxAktif,
      progress_bar_aktif: progressBarAktif,
      proof_callout_aktif: proofCalloutAktif,
      mode_bingkai: modeBingkai,
      gaya_edit: gayaEdit,
      profil_warna: profilWarna,
      transisi_gaya: transisiGaya,
      efek_vignette: efekVignette,
      vo_mastering: voMastering,
      promo_badge_text: promoBadgeText,
      variasi_anti_duplikat: varAntiDup,
      auto_trim_edge_blur: autoTrimEdgeBlur,
      subtitle_highlight_bukti: subHighlightBukti,
      seamless_loop: seamlessLoop,
      efek_layout_bukti: efekLayoutBukti,
      efek_spotlight_bukti: efekSpotlightBukti,
    }),
    [
      proyekKey,
      hookAktif,
      hookText,
      hookWarna,
      hookGaya,
      hookAnimasi,
      ctaAktif,
      ctaText,
      ctaAlasan,
      ctaAlasanAktif,
      ctaJenis,
      ctaGaya,
      ctaPosisi,
      ctaWarna,
      ctaIkon,
      ctaAnimasi,
      ctaSfxPreset,
      subAktif,
      subFontSize,
      subPosisi,
      fontGaya,
      watermarkText,
      watermarkPosisi,
      bgmAktif,
      bgmVol,
      sfxAktif,
      progressBarAktif,
      proofCalloutAktif,
      modeBingkai,
      gayaEdit,
      profilWarna,
      transisiGaya,
      efekVignette,
      voMastering,
      promoBadgeText,
      varAntiDup,
      autoTrimEdgeBlur,
      subHighlightBukti,
      seamlessLoop,
      efekLayoutBukti,
      efekSpotlightBukti,
    ]
  );

  const handleSaveOverlay = useCallback(async () => {
    try {
      await api.simpanOverlay(buildOverlayPayload());
      notify("Pengaturan overlay & gaya berhasil disimpan.", "success");
      await loadAll();
    } catch (err: any) {
      notify(err.message, "error");
    }
  }, [buildOverlayPayload, notify, loadAll]);

  const handleSaveScript = useCallback(async () => {
    try {
      await api.saveSkrip(proyekKey, skripTeks);
      notify("Skrip narasi disimpan.", "success");
      await loadAll();
    } catch (err: any) {
      notify(err.message, "error");
    }
  }, [proyekKey, skripTeks, notify, loadAll]);

  const handleDeteksiUlangVo = useCallback(async () => {
    if (!data?.media?.audio?.length) {
      notify("Tambahkan file audio VO terlebih dahulu sebelum mendeteksi transkrip.", "error");
      return;
    }
    setTranscribingVo(true);
    try {
      const res = await api.transkripVo(proyekKey);
      if (res.teks_transkrip.trim()) {
        setSkripTeks(res.teks_transkrip.trim());
        await api.saveSkrip(proyekKey, res.teks_transkrip.trim());
        notify(
          res.peringatan
            ? `Transkrip VO dideteksi: ${res.peringatan}`
            : `Transkrip VO diselaraskan dari audio (${res.sumber}).`,
          res.peringatan ? "info" : "success"
        );
      } else {
        notify(res.peringatan || "Tidak ada ucapan terdeteksi pada audio VO.", "info");
      }
      await loadAll();
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setTranscribingVo(false);
    }
  }, [data?.media?.audio?.length, proyekKey, notify, loadAll]);

  const runLongTask = async (
    label: string,
    fn: () => Promise<unknown>,
    switchMode?: "slot" | "full"
  ) => {
    pauseAllPlayback();
    setTaskProg({ active: true, step: label, pct: 10 });
    try {
      await fn();
      setMediaRevision(Date.now());
      if (switchMode) setPlayerMode(switchMode);
      await loadAll();
      onCampaignChanged();
      notify(`${label} selesai.`, "success");
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setTaskProg({ active: false, step: "", pct: 100 });
    }
  };

  const handleExportFinal = async () => {
    await runLongTask(
      "Merender video akhir 9:16",
      async () => {
        if (hasUnsavedScript) {
          await api.saveSkrip(proyekKey, skripTeks);
        }
        if (hasUnsavedOverlay && data?.has_rencana) {
          await api.simpanOverlay(buildOverlayPayload());
        }
        return api.renderFinal(proyekKey);
      },
      "full"
    );
  };

  const handleOpenSwapModal = async (slot: SlotRencana) => {
    pauseAllPlayback();
    setPreviewKandidatKey(null);
    setSwapModalSlot(slot);
    setKandidatTab("rekomendasi");
    setKandidatVideoFilter("all");
    setKandidatAlternatif([]);
    setKandidatSemua([]);
    setKandidatLoading(true);
    try {
      const res = await api.getKandidat(proyekKey, slot.indeks);
      const alt = Array.isArray(res?.alternatif) ? res.alternatif : [];
      const semua = Array.isArray(res?.semua_kandidat) ? res.semua_kandidat : alt;
      setKandidatAlternatif(alt);
      setKandidatSemua(semua);
      if (!alt.length && semua.length) {
        setKandidatTab("semua");
      }
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setKandidatLoading(false);
    }
  };

  const handleSwapWithKandidat = async (k: KandidatItem) => {
    if (!swapModalSlot) return;
    try {
      await api.gantiKlipSlot({
        proyek: proyekKey,
        slot_indeks: swapModalSlot.indeks,
        video_id: k.video_id,
        sumber_mulai: k.sumber_mulai,
        sumber_durasi: k.sumber_durasi,
        alasan: k.alasan,
      });
      setSwapModalSlot(null);
      notify("Klip adegan berhasil diganti.", "success");
      await loadAll();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleSaveSlotTime = async () => {
    if (!timeModalSlot) return;
    try {
      await api.ubahWaktuSlot({
        proyek: proyekKey,
        slot_indeks: timeModalSlot.indeks,
        sumber_mulai: editSumberMulai,
        durasi: editDurasi,
      });
      setTimeModalSlot(null);
      notify("Durasi dan titik mulai adegan diperbarui.", "success");
      await loadAll();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleApplyInlineSlotTime = async () => {
    if (!activeSlot) return;
    try {
      await api.ubahWaktuSlot({
        proyek: proyekKey,
        slot_indeks: activeSlot.indeks,
        sumber_mulai: Math.max(0, Number(inlineStart)),
        durasi: Math.max(0.5, Number(inlineDur)),
      });
      notify(`Waktu Adegan #${activeSlot.indeks + 1} diperbarui.`, "success");
      await loadAll();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleMoveSlot = async (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= slots.length) return;
    try {
      await api.pindahSlot(proyekKey, fromIdx, toIdx);
      setSelectedSlotIdx(toIdx);
      await loadAll();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleToggleLock = useCallback(
    async (slot: SlotRencana) => {
      try {
        await api.kunciSlot(proyekKey, slot.indeks, !slot.terkunci);
        await loadAll();
      } catch (err: any) {
        notify(err.message, "error");
      }
    },
    [proyekKey, loadAll, notify]
  );

  const handleDeleteSlot = async (slot: SlotRencana) => {
    try {
      await api.hapusSlot(proyekKey, slot.indeks);
      setSelectedSlotIdx((i) => Math.max(0, i - 1));
      await loadAll();
      notify("Slot dihapus dari timeline.", "info");
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleUploadEditorFile = async (
    jenis: "audio" | "video" | "skrip",
    file: File
  ) => {
    setUploadingEditorMedia(file.name);
    try {
      await api.uploadEditorMedia(proyekKey, jenis, file);
      notify(`Berkas '${file.name}' berhasil ditambahkan.`, "success");
      await loadAll();
      onCampaignChanged();
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setUploadingEditorMedia(null);
    }
  };

  const handleDeleteEditorFile = async (filename: string) => {
    try {
      await api.deleteEditorMedia(proyekKey, filename);
      notify(`Berkas '${filename}' dihapus.`, "info");
      await loadAll();
      onCampaignChanged();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleToggleReady = async () => {
    if (!neighbors?.current) return;
    try {
      await api.updateVideoMeta(campaignId, videoId, {
        marked_ready: !neighbors.current.marked_ready,
      });
      await loadAll();
      onCampaignChanged();
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  // Global NLE Keyboard Shortcuts (Space = play/pause, Arrows = prev/next slot, L = lock, Cmd/Ctrl+S = save)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (swapModalSlot || timeModalSlot || exportPkgModalOpen || multiPlatModalOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || "";
      const isEditingText =
        tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (binTab === "script" || compactTab === "script") {
          void handleSaveScript();
        } else if (data?.has_rencana) {
          void handleSaveOverlay();
        }
        return;
      }

      if (isEditingText) return;

      if (e.code === "Space") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === "ArrowLeft" && slots.length > 0) {
        e.preventDefault();
        pauseAllPlayback();
        setRawMediaFile(null);
        setSelectedSlotIdx((i) => Math.max(0, i - 1));
        setPlayerMode("slot");
      } else if (e.key === "ArrowRight" && slots.length > 0) {
        e.preventDefault();
        pauseAllPlayback();
        setRawMediaFile(null);
        setSelectedSlotIdx((i) => Math.min(slots.length - 1, i + 1));
        setPlayerMode("slot");
      } else if (e.key.toLowerCase() === "l" && activeSlot) {
        e.preventDefault();
        void handleToggleLock(activeSlot);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    swapModalSlot,
    timeModalSlot,
    exportPkgModalOpen,
    multiPlatModalOpen,
    binTab,
    compactTab,
    data?.has_rencana,
    slots.length,
    activeSlot,
    togglePlayPause,
    pauseAllPlayback,
    handleSaveOverlay,
    handleSaveScript,
    handleToggleLock,
  ]);

  // Compute global playhead time across the full timeline (0..totalDurasi)
  const timelinePlayheadSec = useMemo(() => {
    if (playerMode === "raw") return 0;
    if (fullUseFinal) {
      return Math.min(totalDurasi, Math.max(0, videoTime));
    }
    const refSlot = playerMode === "full" ? slots[fullSlotIdx] || slots[0] : activeSlot;
    if (!refSlot) return 0;
    const offsetInClip = Math.max(
      0,
      Math.min(refSlot.durasi, videoTime - Number(refSlot.sumber_mulai || 0))
    );
    return Math.min(totalDurasi, Number(refSlot.mulai || 0) + offsetInClip);
  }, [playerMode, fullUseFinal, slots, fullSlotIdx, totalDurasi, videoTime, activeSlot]);

  const playheadPct = useMemo(
    () => Math.max(0, Math.min(100, (timelinePlayheadSec / Math.max(totalDurasi, 0.1)) * 100)),
    [timelinePlayheadSec, totalDurasi]
  );

  // Scrubber current/max values for Transport Bar
  const transportMin = playerMode === "slot" && activeSlot ? Number(activeSlot.sumber_mulai || 0) : 0;
  const transportMax =
    playerMode === "raw"
      ? Math.max(1, videoDur || 1)
      : playerMode === "slot" && activeSlot
        ? Math.max(transportMin + 0.5, transportMin + Number(activeSlot.durasi || 2))
        : Math.max(1, fullUseFinal ? videoDur || totalDurasi : totalDurasi);
  const transportVal =
    playerMode === "raw"
      ? Math.min(transportMax, Math.max(0, videoTime))
      : playerMode === "slot"
        ? Math.min(transportMax, Math.max(transportMin, videoTime))
        : fullUseFinal
          ? Math.min(transportMax, Math.max(0, videoTime))
          : timelinePlayheadSec;

  const seekFullToSec = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, Math.min(totalDurasi, targetSec));
      if (fullUseFinal) {
        if (videoRef.current) {
          videoRef.current.currentTime = clamped;
          setVideoTime(clamped);
        }
        return;
      }
      if (!slots.length) return;
      const foundIdx = slots.findIndex(
        (s) => clamped >= s.mulai && clamped <= s.akhir + 0.01
      );
      const idx = foundIdx >= 0 ? foundIdx : Math.max(0, slots.length - 1);
      const targetSlot = slots[idx];
      const clipOffset = Math.max(0, clamped - Number(targetSlot.mulai || 0));
      const clipTime = Number(targetSlot.sumber_mulai || 0) + clipOffset;
      setFullSlotIdx(idx);
      if (isPlayingRef.current) {
        syncFullVoAudio(true, clamped);
      } else if (fullVoAudioRef.current) {
        try {
          fullVoAudioRef.current.currentTime = clamped;
        } catch {
          // ignore
        }
      }
      const expectedSrc = getSumberSrc(targetSlot.video_id);
      const v = videoRef.current;
      if (v && playerSrc === expectedSrc && v.readyState >= 1) {
        v.currentTime = clipTime;
        setVideoTime(clipTime);
      } else {
        seekTargetRef.current = clipTime;
      }
    },
    [totalDurasi, fullUseFinal, slots, syncFullVoAudio, getSumberSrc, playerSrc]
  );

  const jumpTimelineToPct = (pctRatio: number) => {
    const targetSec = Math.max(0, Math.min(totalDurasi, pctRatio * totalDurasi));
    if (playerMode === "full") {
      seekFullToSec(targetSec);
      return;
    }
    const foundIdx = slots.findIndex(
      (s) => targetSec >= s.mulai && targetSec <= s.akhir + 0.01
    );
    const idx = foundIdx >= 0 ? foundIdx : Math.max(0, slots.length - 1);
    pauseAllPlayback();
    setSelectedSlotIdx(idx);
    setPlayerMode("slot");
  };

  // Overlay simulation flags & dynamic styles (uses currently visible/playing slot)
  const isHookSlot =
    hookAktif &&
    playingSlot &&
    (playingSlot.peran_alur?.toLowerCase() === "hook" || playingSlot.indeks === 0);
  const isCtaSlot =
    ctaAktif &&
    playingSlot &&
    (playingSlot.peran_alur?.toLowerCase() === "cta" ||
      playingSlot.indeks === slots.length - 1);
  const roleLower = playingSlot?.peran_alur?.toLowerCase() || "";
  const isBuktiSlot = roleLower === "bukti";
  const isProofLayoutSlot =
    isBuktiSlot ||
    (efekLayoutBukti === "pip_bukti" &&
      (roleLower === "solusi" || roleLower === "keinginan"));
  const secondaryProofClip = useMemo(() => {
    if (!playingSlot) return null;
    const sources = data?.rencana?.video_sumber || [];
    return sources.find((s) => s.id !== playingSlot.video_id) || null;
  }, [data?.rencana?.video_sumber, playingSlot]);

  const highlightKeywordSet = useMemo(() => {
    const words = new Set<string>([
      "bukti",
      "hasil",
      "promo",
      "diskon",
      "gratis",
      "cek",
      "keranjang",
      "tautan",
      "hemat",
      "asli",
      "ori",
      "halal",
      "bpom",
      "terbukti",
      "awet",
      "adem",
      "lembut",
      "cerah",
      "glowing",
    ]);
    const sources = [
      data?.rencana?.produk?.nama_produk || "",
      ...(data?.rencana?.produk?.daftar_bukti || []),
      promoBadgeText || "",
    ];
    for (const src of sources) {
      for (const token of src.toLowerCase().split(/[^a-z0-9]+/)) {
        if (token.length >= 3) words.add(token);
      }
    }
    return words;
  }, [data?.rencana?.produk, promoBadgeText]);

  const isMidRollBadgeSlot =
    Boolean(promoBadgeText.trim()) &&
    !isHookSlot &&
    !isCtaSlot &&
    Boolean(playingSlot) &&
    (roleLower === "bukti" || roleLower === "solusi" || roleLower === "keinginan");
  const showProofSlot =
    (proofCalloutAktif || Boolean(promoBadgeText.trim())) &&
    playingSlot &&
    (isMidRollBadgeSlot ||
      roleLower === "bukti" ||
      (playingSlot.label_bukti && playingSlot.label_bukti.length > 0));

  const simColorFilterClass =
    profilWarna === "vivid_promo"
      ? "contrast-110 saturate-125 brightness-105"
      : profilWarna === "warm_cozy"
        ? "sepia-[.12] saturate-105 brightness-105"
        : profilWarna === "clean_bright"
          ? "brightness-105 contrast-105"
          : "contrast-105";

  const simFontClass =
    fontGaya === "minimalis"
      ? "font-medium tracking-wide"
      : fontGaya === "rounded"
        ? "font-bold tracking-normal"
        : "font-extrabold tracking-tight";

  const simSubFontPx = Math.max(9.5, Math.min(15, Math.round((subFontSize / 52) * 11.5)));

  // Ruler ticks (5 evenly spaced markers)
  const rulerTicks = useMemo(
    () => [0, 0.25, 0.5, 0.75, 1].map((r) => fmtTimecode(totalDurasi * r)),
    [totalDurasi]
  );

  // Reusable inner section renderers (shared between 3-pane desktop & 2-pane laptop/mobile)
  const renderMediaListSection = () => (
    <div className="space-y-4">
      {uploadingEditorMedia && (
        <StudioProcessAnimation
          stage="upload"
          compact
          title="Mengunggah bahan ke workspace..."
          subtitle={uploadingEditorMedia}
        />
      )}
      {/* Audio VO */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
            <FileAudio className="w-3.5 h-3.5 text-emerald-500" />
            Voice Over ({data?.media?.audio?.length || 0})
          </span>
          <label
            title="Unggah file audio Voice Over"
            className="h-6 px-2 rounded-md border border-[var(--cc-border)] hover:bg-[var(--cc-elevated)] text-[11px] font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3 h-3" />
            <Plus className="w-2.5 h-2.5" />
            <input
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.ogg,.flac"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadEditorFile("audio", f);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <div className="border border-[var(--cc-border)] rounded-lg divide-y divide-[var(--cc-border)] bg-[var(--cc-elevated)]/30">
          {!data?.media?.audio?.length ? (
            <div className="p-2.5 text-[11.5px] text-slate-400">Belum ada file VO.</div>
          ) : (
            data.media.audio.map((a) => {
              const isVoPlaying = playingVo === a.file;
              return (
                <div
                  key={a.file}
                  onClick={() => handleTogglePlayVo(a.file)}
                  title={isVoPlaying ? "Hentikan VO" : "Putar Voice Over"}
                  className={`px-2.5 py-2 flex items-center justify-between gap-2 text-[11.5px] cursor-pointer transition-colors ${
                    isVoPlaying
                      ? "bg-emerald-500/10"
                      : "hover:bg-[var(--cc-elevated)]/60"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="h-6 w-6 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      {isVoPlaying ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                    </span>
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {a.file}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono text-[11px] tabular text-slate-500">
                      {fmtDur(a.durasi)}
                    </span>
                    <button
                      type="button"
                      title="Hapus file VO"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteEditorFile(a.file);
                      }}
                      className="h-6 w-6 rounded flex items-center justify-center text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Video Clips */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-indigo-500" />
            Klip Video Bahan ({data?.media?.video?.length || 0})
          </span>
          <label
            title="Tambah klip video bahan"
            className="h-6 px-2 rounded-md border border-[var(--cc-border)] hover:bg-[var(--cc-elevated)] text-[11px] font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3 h-3" />
            <Plus className="w-2.5 h-2.5" />
            <input
              type="file"
              multiple
              accept=".mp4,.mov,.m4v,.webm,.mkv"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                files.forEach((f) => void handleUploadEditorFile("video", f));
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <div className="border border-[var(--cc-border)] rounded-lg divide-y divide-[var(--cc-border)] bg-[var(--cc-elevated)]/30">
          {!data?.media?.video?.length ? (
            <div className="p-2.5 text-[11.5px] text-slate-400">Belum ada video bahan.</div>
          ) : (
            data.media.video.map((v) => {
              const sumberObj = (data?.rencana?.video_sumber || []).find(
                (vs) => vs.file === v.file
              );
              const isRawActive = playerMode === "raw" && rawMediaFile === v.file;
              const isRawPlaying = isRawActive && isPlaying;
              return (
                <div
                  key={v.file}
                  onClick={() => playRawMediaClip(v.file)}
                  title={isRawPlaying ? "Jeda video bahan" : "Klik untuk putar video bahan"}
                  className={`group px-2.5 py-2 flex items-center justify-between gap-2.5 text-[11.5px] cursor-pointer transition-colors ${
                    isRawActive
                      ? "bg-indigo-500/12"
                      : "hover:bg-[var(--cc-elevated)]/65"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`relative w-8 aspect-[9/16] rounded overflow-hidden bg-slate-900 shrink-0 border ${
                        isRawActive ? "border-indigo-500" : "border-white/10"
                      }`}
                    >
                      {sumberObj ? (
                        <img
                          src={`/api/thumb?proyek=${encodeURIComponent(
                            proyekKey
                          )}&video_id=${sumberObj.id}&t=0.5`}
                          alt={v.file}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <Film className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <div
                        className={`absolute inset-0 flex items-center justify-center bg-black/45 text-white transition-opacity ${
                          isRawActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                        }`}
                      >
                        {isRawPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 ml-0.5 fill-current" />
                        )}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div
                        className={`truncate font-medium ${
                          isRawActive
                            ? "text-indigo-600 dark:text-indigo-300 font-semibold"
                            : "text-slate-800 dark:text-slate-200"
                        }`}
                      >
                        {v.file}
                      </div>
                      <div className="text-[10.5px] font-mono tabular text-slate-500">
                        {fmtDur(v.durasi)}
                        {sumberObj?.role ? ` · ${sumberObj.role}` : ""}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    title="Hapus klip bahan"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (rawMediaFile === v.file) {
                        pauseAllPlayback();
                        setRawMediaFile(null);
                        setPlayerMode("slot");
                      }
                      void handleDeleteEditorFile(v.file);
                    }}
                    className="h-6 w-6 rounded flex items-center justify-center text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  const renderScriptSection = () => {
    const transkripPeringatan =
      data?.validasi?.transkrip_peringatan ||
      (data?.rencana?.ringkasan?.transkrip_peringatan as string | null | undefined);

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
            Skrip Narasi
          </label>
          <div className="flex items-center gap-1.5">
            {hasUnsavedScript && (
              <span
                title="Perubahan skrip belum disimpan"
                className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
              />
            )}
            <button
              type="button"
              disabled={transcribingVo || !data?.media?.audio?.length}
              onClick={() => void handleDeteksiUlangVo()}
              title="Transkripsi ulang dari audio VO"
              className="h-7 w-7 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] hover:bg-[var(--cc-elevated)] disabled:opacity-45 flex items-center justify-center cursor-pointer"
            >
              {transcribingVo ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveScript()}
              title="Simpan Skrip"
              className="h-7 px-2.5 rounded-md border border-indigo-500/30 bg-indigo-500/14 hover:bg-indigo-500/22 text-indigo-700 dark:text-indigo-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Save className="w-3 h-3" />
              Simpan
            </button>
          </div>
        </div>

        {transcribingVo && (
          <StudioProcessAnimation
            stage="transcribe"
            compact
            title="Mendeteksi ucapan Voice Over..."
            subtitle="Menyelaraskan teks skrip dengan audio narasi"
          />
        )}

        {transkripPeringatan && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>{transkripPeringatan}</span>
          </div>
        )}

        <textarea
          rows={5}
          value={skripTeks}
          onChange={(e) => setSkripTeks(e.target.value)}
          placeholder="Tulis skrip narasi (atau kosongkan untuk transkripsi otomatis)..."
          className="w-full p-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] leading-relaxed focus:outline-none focus:border-indigo-500"
        />

        {slots.length > 0 && (
          <div className="space-y-1 pt-0.5">
            {slots.map((s, idx) => {
              const active = idx === selectedSlotIdx;
              const role = roleAccentClass(s.peran_alur);
              return (
                <button
                  key={s.indeks}
                  type="button"
                  onClick={() => {
                    playSingleSlot(idx);
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-md border text-[11.5px] transition-colors cursor-pointer ${
                    active
                      ? "border-indigo-500 bg-indigo-500/10"
                      : "border-[var(--cc-border)] hover:bg-[var(--cc-elevated)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className={`font-semibold ${role.text}`}>
                      #{idx + 1} · {role.label}
                    </span>
                    <span className="font-mono tabular text-slate-400">
                      {fmtTimecode(s.mulai)}
                    </span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-200 line-clamp-2 mt-0.5 leading-snug">
                    {s.teks_terjemahan || s.alasan || s.video_file}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderAuditSection = () => (
    <div className="space-y-3">
      {!data?.validasi ? (
        <div className="p-5 text-center text-[12px] text-slate-500 border border-dashed border-[var(--cc-border)] rounded-lg">
          Audit kualitas tersedia setelah draft timeline disusun.
        </div>
      ) : (
        <>
          <div className="p-3 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-elevated)]/40 flex items-center justify-between text-[12px]">
            <span className="text-slate-500 dark:text-slate-400">Sinkronisasi Audio</span>
            <span
              className={`font-semibold font-mono tabular ${
                data.validasi.sinkron
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }`}
            >
              {data.validasi.sinkron
                ? "Sinkron"
                : `Selisih ${data.validasi.selisih_detik.toFixed(2)}s`}
            </span>
          </div>

          <div className="space-y-2.5 p-3 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-elevated)]/30">
            <ScoreMeter label="Skor Hook" score={data.validasi.hook_audit?.skor} />
            <ScoreMeter label="Skor Retensi" score={data.validasi.retensi_audit?.skor} />
            <ScoreMeter label="Skor CTA" score={data.validasi.cta_audit?.skor} />
          </div>

          {data.validasi.peringatan_alur?.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-1.5 text-[11.5px] text-amber-800 dark:text-amber-200">
              {data.validasi.peringatan_alur.map((p, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <span>{p}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );

  const renderInspectorSection = () => (
    <div className="flex flex-col h-full min-h-0">
      {/* Inspector Sub-Tabs (Transparent blue menu style) */}
      <div className="px-3 pt-2 pb-2 border-b border-[var(--cc-border)] flex items-center gap-1 overflow-x-auto shrink-0">
        {(
          [
            { id: "slot", label: "Adegan", Icon: Layers },
            { id: "hook_cta", label: "Hook & CTA", Icon: Sparkles },
            { id: "style", label: "Gaya", Icon: Type },
            { id: "audio", label: "Audio", Icon: SlidersHorizontal },
          ] as const
        ).map((t) => {
          const TabIcon = t.Icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setInspectorTab(t.id)}
              className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                inspectorTab === t.id
                  ? "bg-indigo-500/18 text-indigo-700 dark:text-indigo-200 border-indigo-500/35 font-semibold"
                  : "border-transparent text-slate-600 dark:text-slate-300 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-200"
              }`}
            >
              <TabIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Inspector Scroll Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {!data?.has_rencana ? (
          <div className="p-6 text-center text-[12px] text-slate-500 space-y-3">
            <p>Susun draft timeline terlebih dahulu untuk mengedit adegan.</p>
            <button
              type="button"
              disabled={taskProg.active}
              onClick={() =>
                runLongTask("Menyusun draft timeline", () => api.runAnalisis(proyekKey, false))
              }
              className="h-8 px-3.5 rounded-lg border border-indigo-500/30 bg-indigo-500/14 hover:bg-indigo-500/22 text-indigo-700 dark:text-indigo-200 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Buat Draft AI
            </button>
          </div>
        ) : (
          <>
            {inspectorTab === "slot" && (
              <div className="space-y-3">
                {!activeSlot ? (
                  <div className="p-4 text-center text-[12px] text-slate-500">
                    Pilih adegan pada timeline.
                  </div>
                ) : (
                  <>
                    <div className="p-3 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-elevated)]/40 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-[11.5px] font-bold shrink-0 ${
                              roleAccentClass(activeSlot.peran_alur).text
                            }`}
                          >
                            #{activeSlot.indeks + 1}
                          </span>
                          <select
                            value={activeSlot.peran_alur || "Solusi"}
                            onChange={async (e) => {
                              const nextRole = e.target.value;
                              try {
                                await api.ubahWaktuSlot({
                                  proyek: proyekKey,
                                  slot_indeks: activeSlot.indeks,
                                  peran_alur: nextRole,
                                });
                                notify(`Peran Adegan #${activeSlot.indeks + 1} diubah ke ${nextRole}.`, "success");
                                await loadAll();
                              } catch (err: any) {
                                notify(err.message || "Gagal mengubah peran adegan.", "error");
                              }
                            }}
                            aria-label="Ubah peran segmen adegan"
                            className={`h-6 px-1.5 rounded border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-[11px] font-bold cursor-pointer ${
                              roleAccentClass(activeSlot.peran_alur).text
                            }`}
                          >
                            <option value="Hook">Hook</option>
                            <option value="Masalah">Masalah</option>
                            <option value="Solusi">Solusi</option>
                            <option value="Bukti">Bukti</option>
                            <option value="Keinginan">Keinginan</option>
                            <option value="CTA">CTA</option>
                          </select>
                        </div>
                        <span className="text-[11px] font-mono tabular text-slate-500 shrink-0">
                          {fmtTimecode(activeSlot.mulai)} – {fmtTimecode(activeSlot.akhir)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[12.5px] font-semibold truncate text-slate-900 dark:text-slate-100">
                          {activeSlot.video_file}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            title="Ganti klip adegan"
                            onClick={() => handleOpenSwapModal(activeSlot)}
                            className="h-7 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] hover:bg-[var(--cc-elevated)] text-[11px] font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Repeat className="w-3 h-3" />
                            Ganti
                          </button>
                          <button
                            type="button"
                            title={activeSlot.terkunci ? "Buka kunci adegan (L)" : "Kunci adegan (L)"}
                            onClick={() => handleToggleLock(activeSlot)}
                            className={`h-7 w-7 rounded-md border flex items-center justify-center cursor-pointer ${
                              activeSlot.terkunci
                                ? "border-amber-500/40 bg-amber-500/10 text-amber-500"
                                : "border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-slate-500 hover:bg-[var(--cc-elevated)]"
                            }`}
                          >
                            {activeSlot.terkunci ? (
                              <Lock className="w-3.5 h-3.5" />
                            ) : (
                              <Unlock className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            title="Hapus adegan dari timeline"
                            onClick={() => handleDeleteSlot(activeSlot)}
                            className="h-7 w-7 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-slate-500 hover:text-rose-500 hover:border-rose-500/40 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {activeSlot.teks_terjemahan && (
                        <div className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-snug">
                          “{activeSlot.teks_terjemahan}”
                        </div>
                      )}
                    </div>

                    {/* Inline Start & Duration Stepper */}
                    <div className="p-3 rounded-lg border border-[var(--cc-border)] space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Mulai (d)</label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Kurangi mulai sumber"
                              onClick={() =>
                                setInlineStart((v) => Math.max(0, Number((v - 0.2).toFixed(1))))
                              }
                              className="h-7 w-7 rounded border border-[var(--cc-border-strong)] hover:bg-[var(--cc-elevated)] flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              step={0.1}
                              value={inlineStart}
                              onChange={(e) => setInlineStart(Number(e.target.value))}
                              className="w-full h-7 px-1.5 rounded border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] font-mono text-center tabular"
                            />
                            <button
                              type="button"
                              aria-label="Tambah mulai sumber"
                              onClick={() =>
                                setInlineStart((v) => Number((v + 0.2).toFixed(1)))
                              }
                              className="h-7 w-7 rounded border border-[var(--cc-border-strong)] hover:bg-[var(--cc-elevated)] flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Durasi (d)</label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Kurangi durasi"
                              onClick={() =>
                                setInlineDur((v) => Math.max(0.5, Number((v - 0.2).toFixed(1))))
                              }
                              className="h-7 w-7 rounded border border-[var(--cc-border-strong)] hover:bg-[var(--cc-elevated)] flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={0.5}
                              step={0.1}
                              value={inlineDur}
                              onChange={(e) => setInlineDur(Number(e.target.value))}
                              className="w-full h-7 px-1.5 rounded border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] font-mono text-center tabular"
                            />
                            <button
                              type="button"
                              aria-label="Tambah durasi"
                              onClick={() =>
                                setInlineDur((v) => Number((v + 0.2).toFixed(1)))
                              }
                              className="h-7 w-7 rounded border border-[var(--cc-border-strong)] hover:bg-[var(--cc-elevated)] flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleApplyInlineSlotTime}
                        className="w-full h-7 rounded-md border border-indigo-500/30 bg-indigo-500/14 hover:bg-indigo-500/22 text-indigo-700 dark:text-indigo-200 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Terapkan Waktu
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {inspectorTab === "hook_cta" && (
              <div className="space-y-4">
                {/* Hook Group (Core Upfront) */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold">Hook Pembuka</span>
                    <ToggleSwitch checked={hookAktif} onChange={setHookAktif} />
                  </div>
                  <input
                    type="text"
                    value={hookText}
                    onChange={(e) => setHookText(e.target.value)}
                    placeholder="Teks hook di layar awal"
                    className="w-full h-8 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  />

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHookWarna("kuning")}
                      className={`h-8 px-2 rounded-md border text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer ${
                        hookWarna === "kuning"
                          ? "border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                          : "border-[var(--cc-border)]"
                      }`}
                    >
                      <span className="w-3 h-3 rounded-sm bg-amber-400 shrink-0" />
                      Aksen Kuning
                    </button>
                    <button
                      type="button"
                      onClick={() => setHookWarna("merah")}
                      className={`h-8 px-2 rounded-md border text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer ${
                        hookWarna === "merah"
                          ? "border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
                          : "border-[var(--cc-border)]"
                      }`}
                    >
                      <span className="w-3 h-3 rounded-sm bg-rose-600 shrink-0" />
                      Aksen Merah
                    </button>
                  </div>
                </div>

                {/* Mid-Roll Promo / Trust Badge */}
                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold block">
                    Badge Promo Tengah Video
                  </label>
                  <input
                    type="text"
                    value={promoBadgeText}
                    onChange={(e) => setPromoBadgeText(e.target.value)}
                    placeholder="Contoh: BEST SELLER · CEK PROMO"
                    maxLength={40}
                    className="w-full h-8 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  />
                </div>

                <hr className="border-[var(--cc-border)]" />

                {/* CTA Group (Core Text Upfront) */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold">CTA Penutup</span>
                    <ToggleSwitch checked={ctaAktif} onChange={setCtaAktif} />
                  </div>
                  <input
                    type="text"
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    placeholder="Cek produknya di tautan sekarang!"
                    className="w-full h-8 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  />
                </div>

                {/* Collapsible Advanced Hook & CTA Controls */}
                <div className="border border-[var(--cc-border)] rounded-lg overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedHookCta((v) => !v)}
                    className="w-full px-3 py-2 flex items-center justify-between text-left bg-[var(--cc-elevated)]/40 hover:bg-[var(--cc-elevated)]/70 transition-colors cursor-pointer"
                  >
                    <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
                      Pengaturan Lanjutan Hook & CTA
                    </span>
                    {showAdvancedHookCta ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </button>

                  {showAdvancedHookCta && (
                    <div className="p-3 space-y-3 border-t border-[var(--cc-border)]">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Gaya Teks Hook</label>
                          <select
                            value={hookGaya}
                            onChange={(e) => setHookGaya(e.target.value as HookGaya)}
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="box_kontras">Box Kontras</option>
                            <option value="outline">Outline</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Animasi Hook</label>
                          <select
                            value={hookAnimasi}
                            onChange={(e) => setHookAnimasi(e.target.value as HookAnimasi)}
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="instant_pop">Instant Pop</option>
                            <option value="ketik_cepat">Ketik Cepat</option>
                            <option value="statis">Statis</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={ctaAlasan}
                          onChange={(e) => setCtaAlasan(e.target.value)}
                          placeholder="Subteks alasan / urgensi CTA..."
                          maxLength={48}
                          className="flex-1 h-8 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                        />
                        <ToggleSwitch
                          checked={ctaAlasanAktif}
                          onChange={setCtaAlasanAktif}
                          label="Alasan"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Tujuan CTA</label>
                          <select
                            value={ctaJenis}
                            onChange={(e) => setCtaJenis(e.target.value as CtaJenis)}
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="produk">Produk / Tautan</option>
                            <option value="promo">Promo / Diskon</option>
                            <option value="follow">Follow / Simpan</option>
                            <option value="komentar">Komentar</option>
                            <option value="keranjang">Keranjang Toko</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Gaya Visual</label>
                          <select
                            value={ctaGaya}
                            onChange={(e) => setCtaGaya(e.target.value as CtaGaya)}
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="floating_pill">Floating Pill</option>
                            <option value="dual_card">Dual Card</option>
                            <option value="center_spotlight">Center Spotlight</option>
                            <option value="glass_banner">Glass Banner</option>
                            <option value="promo_ribbon">Promo Ribbon</option>
                            <option value="cursor_tap">Cursor Tap</option>
                            <option value="pill_minimal">Minimalis</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-500">Posisi CTA</label>
                        <SegmentedControl
                          value={ctaPosisi}
                          onChange={setCtaPosisi}
                          size="sm"
                          options={[
                            { value: "auto", label: "Auto" },
                            { value: "atas", label: "Atas" },
                            { value: "tengah", label: "Tengah" },
                            { value: "bawah", label: "Bawah" },
                          ]}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Tema Warna</label>
                          <select
                            value={ctaWarna}
                            onChange={(e) => setCtaWarna(e.target.value as CtaWarnaTema)}
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="neutral_contrast">Netral Kontras</option>
                            <option value="dark_glass">Dark Glass</option>
                            <option value="emerald_trust">Emerald Trust</option>
                            <option value="coral_amber">Coral Promo</option>
                            <option value="gold_accent">Gold Accent</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Ikon CTA</label>
                          <select
                            value={ctaIkon}
                            onChange={(e) => setCtaIkon(e.target.value as CtaIkon)}
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="auto">Otomatis</option>
                            <option value="bag">Tas Belanja</option>
                            <option value="link">Tautan</option>
                            <option value="tag">Label Promo</option>
                            <option value="tap">Jari Tap</option>
                            <option value="follow">Follow Akun</option>
                            <option value="comment">Komentar</option>
                            <option value="cart">Keranjang Netral</option>
                            <option value="none">Tanpa Ikon</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Animasi CTA</label>
                          <select
                            value={ctaAnimasi}
                            onChange={(e) => setCtaAnimasi(e.target.value as CtaAnimasi)}
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="shimmer_pop">Shimmer Pop</option>
                            <option value="tap_pulse">Tap Pulse</option>
                            <option value="slide_arrow">Slide Masuk</option>
                            <option value="halo_pulse">Halo Pulse</option>
                            <option value="statis">Statis</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Efek Suara CTA</label>
                          <select
                            value={ctaSfxPreset}
                            onChange={(e) => setCtaSfxPreset(e.target.value as CtaSfxPreset)}
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="whoosh_click">Whoosh + Klik</option>
                            <option value="ting_pop">Ting + Pop</option>
                            <option value="promo_sparkle">Promo Sparkle</option>
                            <option value="silent">Tanpa SFX</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {inspectorTab === "style" && (
              <div className="space-y-4">
                {/* 1-Click Preset Gaya Edit */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <label className="text-[12px] font-semibold">Preset Gaya Edit</label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleRecommendPresetInEditor}
                        title="Rekomendasikan preset berdasarkan durasi VO & produk"
                        className="h-6 px-2 rounded border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-[10.5px] font-medium text-indigo-700 dark:text-indigo-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Wand2 className="w-3 h-3" />
                        Rekomendasi
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSaveCustomInput((v) => !v)}
                        title="Simpan gaya saat ini ke Preset Saya"
                        className="h-6 px-2 rounded border border-[var(--cc-border)] hover:bg-[var(--cc-elevated)] text-[10.5px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        + Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGayaEdit("custom");
                          setCustomPresetId("");
                        }}
                        className={`h-6 px-2 rounded border text-[10.5px] font-medium cursor-pointer ${
                          gayaEdit === "custom" && !customPresetId
                            ? "border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-200"
                            : "border-[var(--cc-border)] text-slate-500"
                        }`}
                      >
                        Kustom
                      </button>
                    </div>
                  </div>
                  {showSaveCustomInput && (
                    <div className="flex items-center gap-1.5 pb-1">
                      <input
                        type="text"
                        value={customPresetName}
                        onChange={(e) => setCustomPresetName(e.target.value)}
                        placeholder="Nama preset gaya saya..."
                        className="flex-1 h-7 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveCustomPresetInEditor()}
                        className="h-7 px-2.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        Simpan
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    {EDIT_STYLE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyEditStylePresetInEditor(p.id)}
                        className={`text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                          gayaEdit === p.id
                            ? "border-indigo-500 bg-indigo-500/14 text-indigo-700 dark:text-indigo-100"
                            : "border-[var(--cc-border)] bg-[var(--cc-elevated)]/30 hover:border-[var(--cc-border-strong)]"
                        }`}
                      >
                        <div className="text-[11.5px] font-semibold truncate">{p.nama}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {p.badge}
                        </div>
                      </button>
                    ))}
                  </div>
                  {customPresets.length > 0 && (
                    <div className="pt-1 space-y-1">
                      <div className="text-[10.5px] font-medium text-slate-500">
                        Preset Saya ({customPresets.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {customPresets.map((cp) => {
                          const activeCp = customPresetId === cp.id && gayaEdit === "custom";
                          return (
                            <div
                              key={cp.id}
                              className={`inline-flex items-center rounded-md border text-[11px] ${
                                activeCp
                                  ? "border-indigo-500 bg-indigo-500/14 text-indigo-700 dark:text-indigo-200 font-semibold"
                                  : "border-[var(--cc-border)] bg-[var(--cc-elevated)]/30 text-slate-700 dark:text-slate-200"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => applyCustomPresetInEditor(cp)}
                                className="px-2 py-1 cursor-pointer"
                              >
                                {cp.name}
                              </button>
                              <button
                                type="button"
                                title="Hapus preset saya"
                                onClick={() => void handleDeleteCustomPresetInEditor(cp.id)}
                                className="pr-1.5 pl-0.5 py-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Curated Visual Effects */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-500">Look Warna Video</label>
                    <select
                      value={profilWarna}
                      onChange={(e) => setProfilWarna(e.target.value as ColorLookPreset)}
                      className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                    >
                      {COLOR_LOOK_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-500">Transisi Segmen</label>
                    <select
                      value={transisiGaya}
                      onChange={(e) => setTransisiGaya(e.target.value as TransisiGaya)}
                      className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                    >
                      {TRANSISI_GAYA_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-slate-500">Efek Layout Segmen Bukti</label>
                  <select
                    value={efekLayoutBukti}
                    onChange={(e) => setEfekLayoutBukti(e.target.value as EfekLayoutBukti)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                  >
                    {EFEK_LAYOUT_BUKTI_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold">Subtitle Otomatis</span>
                  <ToggleSwitch checked={subAktif} onChange={setSubAktif} />
                </div>

                {/* Collapsible Advanced Appearance */}
                <div className="border border-[var(--cc-border)] rounded-lg overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedStyle((v) => !v)}
                    className="w-full px-3 py-2 flex items-center justify-between text-left bg-[var(--cc-elevated)]/40 hover:bg-[var(--cc-elevated)]/70 transition-colors cursor-pointer"
                  >
                    <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
                      Pengaturan Lanjutan Tampilan & Anti-Duplikasi
                    </span>
                    {showAdvancedStyle ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </button>

                  {showAdvancedStyle && (
                    <div className="p-3 space-y-3 border-t border-[var(--cc-border)]">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11.5px] font-medium">Spotlight Produk pada Bukti</span>
                          <ToggleSwitch
                            checked={efekSpotlightBukti}
                            onChange={setEfekSpotlightBukti}
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11.5px] font-medium">Highlight Kata Kunci Subtitle</span>
                          <ToggleSwitch
                            checked={subHighlightBukti}
                            onChange={setSubHighlightBukti}
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11.5px] font-medium">Auto-Trim Klip Goyang/Blur</span>
                          <ToggleSwitch
                            checked={autoTrimEdgeBlur}
                            onChange={setAutoTrimEdgeBlur}
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11.5px] font-medium">Vignette Fokus Hook/CTA</span>
                          <ToggleSwitch checked={efekVignette} onChange={setEfekVignette} />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11.5px] font-medium">Variasi Anti-Duplikasi Akun</span>
                          <ToggleSwitch checked={varAntiDup} onChange={setVarAntiDup} />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11.5px]">
                          <span className="text-slate-500">Ukuran Subtitle</span>
                          <span className="font-mono tabular font-semibold">{subFontSize} px</span>
                        </div>
                        <input
                          type="range"
                          min={36}
                          max={76}
                          step={2}
                          value={subFontSize}
                          onChange={(e) => setSubFontSize(Number(e.target.value))}
                          className="w-full cc-range"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-slate-500">Posisi Subtitle</label>
                        <SegmentedControl
                          value={subPosisi}
                          onChange={setSubPosisi}
                          size="sm"
                          options={[
                            { value: "bawah", label: "Bawah" },
                            { value: "standar", label: "Standar" },
                            { value: "agak_atas", label: "Agak Atas" },
                          ]}
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Gaya Font</label>
                          <select
                            value={fontGaya}
                            onChange={(e) => setFontGaya(e.target.value as FontGaya)}
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="tebal_modern">Tebal Modern</option>
                            <option value="rounded">Rounded</option>
                            <option value="minimalis">Minimalis</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Mode Bingkai</label>
                          <select
                            value={modeBingkai}
                            onChange={(e) => setModeBingkai(e.target.value as ModeBingkai)}
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="crop">Crop Penuh</option>
                            <option value="blur">Latar Blur</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Watermark</label>
                          <input
                            type="text"
                            value={watermarkText}
                            onChange={(e) => setWatermarkText(e.target.value)}
                            placeholder="@akun_anda"
                            maxLength={32}
                            className="w-full h-8 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Posisi Watermark</label>
                          <select
                            value={watermarkPosisi}
                            onChange={(e) =>
                              setWatermarkPosisi(e.target.value as WatermarkPosisi)
                            }
                            className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                          >
                            <option value="kiri_atas">Kiri Atas</option>
                            <option value="kanan_atas">Kanan Atas</option>
                            <option value="bawah_kanan">Bawah Kanan</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {inspectorTab === "audio" && (
              <div className="space-y-3.5">
                <div className="p-3 rounded-lg border border-[var(--cc-border)] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold">Musik Latar (BGM)</span>
                    <ToggleSwitch checked={bgmAktif} onChange={setBgmAktif} />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Volume</span>
                      <span className="font-mono tabular font-semibold">
                        {Math.round(bgmVol * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.6}
                      step={0.02}
                      disabled={!bgmAktif}
                      value={bgmVol}
                      onChange={(e) => setBgmVol(Number(e.target.value))}
                      className="w-full cc-range disabled:opacity-40"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 p-3 rounded-lg border border-[var(--cc-border)]">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium">Auto-Mastering VO (-14 LUFS)</span>
                    <ToggleSwitch checked={voMastering} onChange={setVoMastering} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium">Mode Seamless Loop (Tanpa Outro Beku)</span>
                    <ToggleSwitch checked={seamlessLoop} onChange={setSeamlessLoop} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium">Efek Suara (SFX)</span>
                    <ToggleSwitch checked={sfxAktif} onChange={setSfxAktif} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium">Progress Bar Atas</span>
                    <ToggleSwitch checked={progressBarAktif} onChange={setProgressBarAktif} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-medium">Badge Bukti</span>
                    <ToggleSwitch checked={proofCalloutAktif} onChange={setProofCalloutAktif} />
                  </div>
                </div>

                <div className="px-3 py-2 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.05] flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <VolumeX className="w-3.5 h-3.5 shrink-0" />
                    Audio klip bahan dibisukan
                  </span>
                  <span className="font-mono text-[10.5px] opacity-80">VO + SFX + BGM</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Sticky Save Footer */}
      {data?.has_rencana && (
        <div className="px-3.5 py-2 border-t border-[var(--cc-border)] bg-[var(--cc-elevated)]/60 flex items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] inline-flex items-center gap-1.5 truncate">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                hasUnsavedOverlay ? "bg-amber-500" : "bg-emerald-500"
              }`}
            />
            <span className={hasUnsavedOverlay ? "text-amber-600 dark:text-amber-400 font-medium" : "text-slate-400"}>
              {hasUnsavedOverlay ? "Belum disimpan" : "Tersimpan"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleSaveOverlay()}
            className={`h-8 px-3 rounded-lg border text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              hasUnsavedOverlay
                ? "border-indigo-500/45 bg-indigo-500/20 hover:bg-indigo-500/28 text-indigo-700 dark:text-indigo-100 shadow-xs"
                : "border-indigo-500/25 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200"
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            Simpan
          </button>
        </div>
      )}
    </div>
  );

  if (loading && !data) {
    return (
      <div className="flex-1 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] p-12 flex items-center justify-center text-[13px] text-slate-500">
        Memuat ruang edit video ClipCut...
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5">
      {/* Compact Studio Action & Video Navigator Bar */}
      <div className="shrink-0 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] px-3 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToList}
            title="Kembali ke Daftar Video"
            aria-label="Kembali ke Daftar Video"
            className="h-8 w-8 rounded-lg border border-[var(--cc-border-strong)] inline-flex items-center justify-center hover:bg-[var(--cc-elevated)] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          {neighbors && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!neighbors.prev}
                onClick={() => neighbors.prev && onSelectVideo(neighbors.prev.id)}
                className="h-8 w-7 rounded-lg border border-[var(--cc-border-strong)] flex items-center justify-center disabled:opacity-35 hover:bg-[var(--cc-elevated)] cursor-pointer"
                title="Video Sebelumnya"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>

              {projectVideos && projectVideos.length > 1 ? (
                <select
                  value={videoId}
                  onChange={(e) => onSelectVideo(e.target.value)}
                  className="h-8 px-2 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] font-semibold max-w-[200px] truncate cursor-pointer"
                >
                  {projectVideos.map((v, idx) => (
                    <option key={v.id} value={v.id}>
                      #{String(idx + 1).padStart(2, "0")} · {v.title}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="px-1.5 text-[12.5px] font-semibold truncate max-w-[180px]">
                  {neighbors.current.title}
                </span>
              )}

              <button
                type="button"
                disabled={!neighbors.next}
                onClick={() => neighbors.next && onSelectVideo(neighbors.next.id)}
                className="h-8 w-7 rounded-lg border border-[var(--cc-border-strong)] flex items-center justify-center disabled:opacity-35 hover:bg-[var(--cc-elevated)] cursor-pointer"
                title="Video Berikutnya"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <span className="hidden sm:inline text-[11px] font-mono tabular text-slate-400 px-1">
                {neighbors.index + 1}/{neighbors.total}
              </span>
              <VideoStatusBadge status={neighbors.current.status} />
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!data?.has_rencana ? (
            <button
              type="button"
              disabled={taskProg.active}
              onClick={() =>
                runLongTask("Menyusun draft timeline", () => api.runAnalisis(proyekKey, false))
              }
              className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Buat Draft AI
            </button>
          ) : data?.has_output && neighbors?.current?.status !== "perlu_ekspor_ulang" ? (
            <a
              href={`/api/video?proyek=${encodeURIComponent(
                proyekKey
              )}&jenis=final&download=1&filename=${encodeURIComponent(
                data.output_file || `${videoId}.mp4`
              )}`}
              className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh MP4
            </a>
          ) : (
            <button
              type="button"
              disabled={taskProg.active}
              onClick={() => void handleExportFinal()}
              className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {data?.has_output ? "Ekspor Ulang Video" : "Ekspor Video"}
            </button>
          )}

          {(data?.has_rencana || neighbors?.current) && (
            <div ref={moreMenuRef} className="relative">
              <button
                type="button"
                title="Menu Opsi Lainnya"
                aria-expanded={moreMenuOpen}
                onClick={() => setMoreMenuOpen((o) => !o)}
                className={`h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                  moreMenuOpen
                    ? "bg-indigo-500/24 border-indigo-500/45 text-indigo-700 dark:text-indigo-200"
                    : "bg-indigo-500/12 border-indigo-500/25 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/20"
                }`}
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {moreMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] shadow-xl py-1 z-40">
                  {data?.has_rencana && (
                    <button
                      type="button"
                      disabled={taskProg.active}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void runLongTask("Menyusun ulang draft timeline", () =>
                          api.runAnalisis(proyekKey, false)
                        );
                      }}
                      className="w-full px-3 py-2 text-left text-[12px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Susun Ulang Draft AI</span>
                    </button>
                  )}

                  {data?.has_output && neighbors?.current?.status !== "perlu_ekspor_ulang" && (
                    <button
                      type="button"
                      disabled={taskProg.active}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void handleExportFinal();
                      }}
                      className="w-full px-3 py-2 text-left text-[12px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Ekspor Ulang Video</span>
                    </button>
                  )}

                  {data?.has_output && neighbors?.current?.status === "perlu_ekspor_ulang" && (
                    <a
                      href={`/api/video?proyek=${encodeURIComponent(
                        proyekKey
                      )}&jenis=final&download=1&filename=${encodeURIComponent(
                        data.output_file || `${videoId}.mp4`
                      )}`}
                      onClick={() => setMoreMenuOpen(false)}
                      className="w-full px-3 py-2 text-left text-[12px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>Unduh MP4 Lama</span>
                    </a>
                  )}

                  {neighbors?.current && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void handleToggleReady();
                      }}
                      className="w-full px-3 py-2 text-left text-[12px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] flex items-center gap-2 cursor-pointer"
                    >
                      <CheckCircle2
                        className={`w-3.5 h-3.5 shrink-0 ${
                          neighbors.current.marked_ready
                            ? "text-emerald-500"
                            : "text-slate-400"
                        }`}
                      />
                      <span>
                        {neighbors.current.marked_ready
                          ? "Batalkan Siap Antrean"
                          : "Tandai Siap Antrean"}
                      </span>
                    </button>
                  )}

                  {(data?.has_rencana || data?.has_output) && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setExportPkgModalOpen(true);
                        }}
                        className="w-full px-3 py-2 text-left text-[12px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] flex items-center gap-2 cursor-pointer"
                      >
                        <PackageCheck className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span>Paket Upload (Cover & Caption)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setMultiPlatModalOpen(true);
                        }}
                        className="w-full px-3 py-2 text-left text-[12px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] flex items-center gap-2 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span>Ekspor Multi-Platform</span>
                      </button>
                    </>
                  )}

                  {neighbors?.current?.has_vo &&
                    (neighbors.current.has_detail ||
                      neighbors.current.has_demo ||
                      neighbors.current.umum_files.length > 0) && (
                      <button
                        type="button"
                        onClick={async () => {
                          setMoreMenuOpen(false);
                          try {
                            const res = await api.createHookVariants(campaignId, videoId, {
                              count: 2,
                            });
                            notify(
                              `${res.created.length} variasi Hook A/B ditambahkan ke Daftar Video.`,
                              "success"
                            );
                            onCampaignChanged();
                          } catch (err: any) {
                            notify(err.message, "error");
                          }
                        }}
                        className="w-full px-3 py-2 text-left text-[12px] font-medium text-slate-700 dark:text-slate-200 hover:bg-[var(--cc-elevated)] flex items-center gap-2 cursor-pointer"
                      >
                        <GitBranch className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                        <span>Buat 2 Variasi Hook A/B</span>
                      </button>
                    )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Animated Stage Progress Banner */}
      {taskProg.active && (
        <div className="shrink-0">
          <StudioProcessAnimation
            stage={
              taskProg.step.toLowerCase().includes("render") ||
              taskProg.step.toLowerCase().includes("ekspor")
                ? "render"
                : "ai_draft"
            }
            compact
            title={taskProg.step}
            subtitle="ClipCut sedang memproses video Anda, silakan tunggu sebentar..."
            pct={taskProg.pct}
          />
        </div>
      )}

      {/* UPPER NLE 3-PANE WORKSPACE (Desktop XL: Wider Bin & Inspector | Compact 9:16 Stage) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        {/* Desktop XL Left Resource & Script Bin */}
        <div className="hidden xl:flex xl:col-span-4 flex-col min-h-0 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
          <div className="px-3 pt-2 pb-2 border-b border-[var(--cc-border)] flex items-center gap-1 shrink-0">
            {(
              [
                { id: "media", label: "Bahan", Icon: Film },
                { id: "script", label: "Skrip", Icon: FileText },
                { id: "audit", label: "Audit", Icon: BarChart3 },
              ] as const
            ).map((t) => {
              const TabIcon = t.Icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setBinTab(t.id)}
                  className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                    binTab === t.id
                      ? "bg-indigo-500/18 text-indigo-700 dark:text-indigo-200 border-indigo-500/35 font-semibold"
                      : "border-transparent text-slate-600 dark:text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-200"
                  }`}
                >
                  <TabIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.label}</span>
                  {t.id === "script" && hasUnsavedScript ? " •" : ""}
                </button>
              );
            })}
          </div>
          <div className="flex-1 overflow-y-auto p-3.5">
            {binTab === "media" && renderMediaListSection()}
            {binTab === "script" && renderScriptSection()}
            {binTab === "audit" && renderAuditSection()}
          </div>
        </div>

        {/* Laptop/Mobile Combined Left Panel (< xl only) */}
        <div className="xl:hidden order-2 lg:order-1 lg:col-span-8 flex flex-col min-h-[340px] lg:min-h-0 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
          <div className="px-3 pt-2 pb-2 border-b border-[var(--cc-border)] flex items-center gap-1 overflow-x-auto shrink-0">
            {(
              [
                { id: "inspector", label: "Edit", Icon: Layers },
                { id: "media", label: "Bahan", Icon: Film },
                { id: "script", label: "Skrip", Icon: FileText },
                { id: "audit", label: "Audit", Icon: BarChart3 },
              ] as const
            ).map((t) => {
              const TabIcon = t.Icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCompactTab(t.id)}
                  className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    compactTab === t.id
                      ? "bg-indigo-500/18 text-indigo-700 dark:text-indigo-200 border-indigo-500/35 font-semibold"
                      : "border-transparent text-slate-600 dark:text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-200"
                  }`}
                >
                  <TabIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {compactTab === "inspector" ? (
              renderInspectorSection()
            ) : (
              <div className="flex-1 overflow-y-auto p-3.5">
                {compactTab === "media" && renderMediaListSection()}
                {compactTab === "script" && renderScriptSection()}
                {compactTab === "audit" && renderAuditSection()}
              </div>
            )}
          </div>
        </div>

        {/* CENTER COMPACT 9:16 MONITOR STAGE */}
        <div className="order-1 lg:order-2 lg:col-span-4 xl:col-span-3 flex flex-col min-h-[360px] lg:min-h-0 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
          {/* Monitor Toolbar */}
          <div className="px-2.5 py-2 border-b border-[var(--cc-border)] flex items-center justify-between gap-1.5 shrink-0">
            {playerMode === "raw" && rawMediaFile ? (
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 truncate">
                  {rawMediaFile}
                </span>
                <button
                  type="button"
                  title="Kembali ke pratinjau adegan"
                  onClick={() => {
                    pauseAllPlayback();
                    setRawMediaFile(null);
                    setPlayerMode("slot");
                  }}
                  className="h-6 w-6 rounded flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-[var(--cc-elevated)] cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <SegmentedControl
                size="sm"
                value={playerMode === "full" ? "full" : "slot"}
                onChange={(m) => {
                  pauseAllPlayback();
                  setRawMediaFile(null);
                  setPlayerMode(m);
                  if (m === "full") {
                    setFullSlotIdx(0);
                  }
                }}
                options={[
                  { value: "slot", label: "Adegan" },
                  {
                    value: "full",
                    label: "Penuh",
                    disabled: !slots.length && !data?.has_output,
                  },
                ]}
              />
            )}

            <div className="flex items-center gap-1 shrink-0">
              {showSafeZone && playerMode !== "raw" && (
                <select
                  value={safeZonePlatform}
                  onChange={(e) => setSafeZonePlatform(e.target.value as PlatformTarget)}
                  title="Pilih platform simulasi Safe Zone"
                  className="h-7 px-1 rounded-md border border-amber-500/40 bg-amber-500/10 text-[10.5px] font-medium text-amber-700 dark:text-amber-300"
                >
                  <option value="universal">Univ</option>
                  <option value="tiktok">TikTok</option>
                  <option value="shopee">Shopee</option>
                  <option value="reels">Reels</option>
                  <option value="shorts">Shorts</option>
                </select>
              )}
              {playerMode !== "raw" && (
                <button
                  type="button"
                  title="Garis batas aman (Safe Zone)"
                  aria-label="Safe Zone"
                  onClick={() => setShowSafeZone((v) => !v)}
                  className={`h-7 w-7 rounded-md border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                    showSafeZone
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                      : "border-[var(--cc-border)] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                  }`}
                >
                  <Grid className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Dark Studio Canvas + Centered 9:16 Viewport */}
          <div className="flex-1 min-h-0 cc-stage-grid flex items-center justify-center p-2 overflow-hidden">
            <div
              onClick={handleStageClick}
              title={isPlaying ? "Klik untuk jeda" : "Klik untuk putar"}
              className="group relative h-full max-h-[350px] xl:max-h-full max-w-full aspect-[9/16] rounded-lg overflow-hidden bg-black border border-white/10 shadow-2xl select-none cursor-pointer"
            >
              {playerSrc ? (
                <video
                  ref={videoRef}
                  src={playerSrc}
                  muted={isMuted || !(fullUseFinal || playerMode === "raw")}
                  playsInline
                  onPlay={() => {
                    setIsPlaying(true);
                    if (playerMode === "raw") {
                      fullVoAudioRef.current?.pause();
                    } else if (playerMode === "slot" && activeSlot && videoRef.current) {
                      const offset = Math.max(
                        0,
                        videoRef.current.currentTime - Number(activeSlot.sumber_mulai || 0)
                      );
                      syncFullVoAudio(true, Number(activeSlot.mulai || 0) + offset);
                    }
                  }}
                  onPause={() => {
                    if (!advancingSlotRef.current) {
                      fullVoAudioRef.current?.pause();
                      setIsPlaying(false);
                    }
                  }}
                  onEnded={() => {
                    if (playerMode === "raw") {
                      wantPlayRef.current = false;
                      setIsPlaying(false);
                    } else if (playerMode === "full" && fullUseFinal) {
                      endedFullRef.current = true;
                      wantPlayRef.current = false;
                      setIsPlaying(false);
                    } else if (!advancingSlotRef.current) {
                      fullVoAudioRef.current?.pause();
                      setIsPlaying(false);
                    }
                  }}
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget;
                    setVideoDur(v.duration || 0);
                    advancingSlotRef.current = false;
                    const target = seekTargetRef.current;
                    seekTargetRef.current = null;
                    if (target !== null) {
                      const clamped = Math.min(
                        Math.max(0, target),
                        Math.max(0, (v.duration || 999) - 0.05)
                      );
                      if (Math.abs(v.currentTime - clamped) > 0.05) {
                        const onSeeked = () => {
                          if (wantPlayRef.current) {
                            void v.play().catch(() => {});
                          }
                        };
                        v.addEventListener("seeked", onSeeked, { once: true });
                        v.currentTime = clamped;
                        setVideoTime(clamped);
                        return;
                      }
                    }
                    if (wantPlayRef.current) {
                      void v.play().catch(() => {});
                    }
                  }}
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    const t = v.currentTime;
                    setVideoTime(t);

                    if (playerMode === "raw") {
                      return;
                    }

                    if (playerMode === "slot" && activeSlot) {
                      const clipStart = Number(activeSlot.sumber_mulai || 0);
                      const clipEnd = clipStart + Number(activeSlot.durasi || 2);
                      if (t >= clipEnd - 0.03) {
                        if (loopSlot) {
                          v.currentTime = clipStart;
                          if (fullVoAudioRef.current) {
                            try {
                              fullVoAudioRef.current.currentTime = Math.max(
                                0,
                                Number(activeSlot.mulai || 0)
                              );
                            } catch {
                              // ignore
                            }
                          }
                        } else {
                          wantPlayRef.current = false;
                          v.pause();
                          fullVoAudioRef.current?.pause();
                          setIsPlaying(false);
                        }
                      }
                      return;
                    }

                    if (playerMode === "full" && !fullUseFinal && slots.length > 0 && !advancingSlotRef.current) {
                      const curSlot = slots[fullSlotIdx];
                      if (!curSlot) return;
                      const clipEnd =
                        Number(curSlot.sumber_mulai || 0) + Number(curSlot.durasi || 2);
                      if (t >= clipEnd - 0.04) {
                        if (fullSlotIdx < slots.length - 1) {
                          const nextIdx = fullSlotIdx + 1;
                          const nextSlot = slots[nextIdx];
                          const nextStart = Math.max(0, Number(nextSlot.sumber_mulai || 0));
                          advancingSlotRef.current = true;
                          wantPlayRef.current = true;
                          if (nextSlot.video_id === curSlot.video_id) {
                            setFullSlotIdx(nextIdx);
                            if (Math.abs(v.currentTime - nextStart) < 0.08) {
                              advancingSlotRef.current = false;
                            } else {
                              const fallbackTimer = setTimeout(() => {
                                advancingSlotRef.current = false;
                              }, 300);
                              const onSeeked = () => {
                                clearTimeout(fallbackTimer);
                                advancingSlotRef.current = false;
                                if (wantPlayRef.current && v.paused) {
                                  void v.play().catch(() => {});
                                }
                              };
                              v.addEventListener("seeked", onSeeked, { once: true });
                              v.currentTime = nextStart;
                              setVideoTime(nextStart);
                            }
                          } else {
                            seekTargetRef.current = nextStart;
                            setFullSlotIdx(nextIdx);
                          }
                        } else {
                          endedFullRef.current = true;
                          wantPlayRef.current = false;
                          v.pause();
                          fullVoAudioRef.current?.pause();
                          setIsPlaying(false);
                        }
                      }
                    }
                  }}
                  className={`w-full h-full ${
                    modeBingkai === "blur" && playerMode !== "raw"
                      ? "object-contain bg-slate-950"
                      : "object-cover"
                  } ${!fullUseFinal && playerMode !== "raw" ? simColorFilterClass : ""}`}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 text-[12px] p-4 text-center">
                  <Film className="w-7 h-7 mb-2 opacity-60" />
                  <span>Pilih klip bahan atau susun timeline.</span>
                </div>
              )}

              {/* Subtle Centered Play Affordance when paused */}
              {playerSrc && !isPlaying && !taskProg.active && (
                <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-black/15 group-hover:bg-black/25 transition-colors">
                  <div className="w-10 h-10 rounded-full bg-black/60 border border-white/20 text-white flex items-center justify-center shadow-lg transition-transform duration-150 group-hover:scale-105">
                    <Play className="w-4 h-4 ml-0.5 fill-current" />
                  </div>
                </div>
              )}

              {/* Active Stage Processing Overlay inside 9:16 Monitor */}
              {taskProg.active && (
                <div className="pointer-events-none absolute inset-0 z-30 bg-slate-950/80 backdrop-blur-[2px] flex items-center justify-center p-3">
                  <div className="w-full rounded-xl bg-[var(--cc-panel)]/95 border border-indigo-500/35 shadow-xl">
                    <StudioProcessAnimation
                      stage={
                        taskProg.step.toLowerCase().includes("render") ||
                        taskProg.step.toLowerCase().includes("ekspor")
                          ? "render"
                          : "ai_draft"
                      }
                      title={taskProg.step}
                      pct={taskProg.pct}
                    />
                  </div>
                </div>
              )}

              {/* Live Client-Side Overlay Simulation (in Klip Aktif & Pratinjau Live modes) */}
              {!fullUseFinal && playingSlot && (() => {
                const resolvedCtaPos: "atas" | "tengah" | "bawah" =
                  ctaPosisi === "atas" || ctaPosisi === "tengah" || ctaPosisi === "bawah"
                    ? ctaPosisi
                    : ctaGaya === "center_spotlight"
                      ? "tengah"
                      : safeZonePlatform === "universal" ||
                          safeZonePlatform === "reels" ||
                          safeZonePlatform === "shorts"
                        ? subAktif && subPosisi === "agak_atas"
                          ? "tengah"
                          : "atas"
                        : subAktif && subPosisi === "bawah"
                          ? "tengah"
                          : "bawah";

                const effectiveIcon: Exclude<CtaIkon, "auto"> =
                  ctaIkon !== "auto"
                    ? ctaIkon
                    : ctaJenis === "promo"
                      ? "tag"
                      : ctaJenis === "follow"
                        ? "follow"
                        : ctaJenis === "komentar"
                          ? "comment"
                          : ctaJenis === "keranjang"
                            ? "cart"
                            : "bag";

                const ctaThemeCls: Record<
                  CtaWarnaTema,
                  { card: string; iconBox: string; badge: string; reason: string }
                > = {
                  neutral_contrast: {
                    card: "bg-white/95 text-slate-900 border-slate-300",
                    iconBox: "bg-emerald-500 text-white",
                    badge: "bg-emerald-500 text-white",
                    reason: "bg-slate-900/95 text-slate-100",
                  },
                  dark_glass: {
                    card: "bg-slate-900/90 text-white border-slate-400/50 backdrop-blur-sm",
                    iconBox: "bg-indigo-500 text-white",
                    badge: "bg-indigo-500 text-white",
                    reason: "bg-slate-800/95 text-slate-200",
                  },
                  emerald_trust: {
                    card: "bg-emerald-600/95 text-white border-emerald-200/80",
                    iconBox: "bg-emerald-950 text-white",
                    badge: "bg-emerald-950 text-emerald-50",
                    reason: "bg-slate-900/95 text-emerald-50",
                  },
                  coral_amber: {
                    card: "bg-gradient-to-r from-orange-500 to-rose-600 text-white border-orange-200/80",
                    iconBox: "bg-indigo-950 text-white",
                    badge: "bg-indigo-950 text-amber-100",
                    reason: "bg-zinc-900/95 text-amber-100",
                  },
                  gold_accent: {
                    card: "bg-amber-400/95 text-slate-950 border-white",
                    iconBox: "bg-slate-950 text-amber-300",
                    badge: "bg-slate-950 text-amber-300",
                    reason: "bg-slate-950 text-white",
                  },
                };
                const themeStyle = ctaThemeCls[ctaWarna] || ctaThemeCls.neutral_contrast;

                const ctaLabel =
                  ctaText.trim() ||
                  (ctaJenis === "follow"
                    ? "FOLLOW UNTUK REKOMENDASI"
                    : ctaJenis === "promo"
                      ? "AMBIL PROMONYA SEKARANG"
                      : ctaJenis === "komentar"
                        ? "KOMEN UNTUK INFO PRODUK"
                        : "CEK PRODUK DI TAUTAN INI");

                const renderCtaIconEl = (cls: string) => {
                  switch (effectiveIcon) {
                    case "bag":
                      return <ShoppingBag className={cls} />;
                    case "cart":
                      return <ShoppingCart className={cls} />;
                    case "link":
                      return <Link2 className={cls} />;
                    case "tag":
                      return <Tag className={cls} />;
                    case "tap":
                      return <MousePointerClick className={cls} />;
                    case "follow":
                      return <UserPlus className={cls} />;
                    case "comment":
                      return <MessageCircle className={cls} />;
                    default:
                      return null;
                  }
                };

                const ctaOverlayNode = isCtaSlot ? (
                  <div className="relative flex flex-col items-center gap-1 max-w-[92%]">
                    {ctaAlasanAktif &&
                      ctaAlasan.trim() &&
                      ctaGaya !== "pill_minimal" && (
                        <div
                          className={`px-2 py-0.5 rounded-full text-[7.5px] font-semibold tracking-wide truncate max-w-full shadow ${themeStyle.reason}`}
                        >
                          {ctaAlasan.trim().toUpperCase()}
                        </div>
                      )}
                    <div
                      className={`relative flex items-center gap-1.5 border shadow-lg ${themeStyle.card} ${
                        ctaGaya === "pill_minimal"
                          ? "px-2.5 py-1 rounded-full text-[9px] font-bold"
                          : ctaGaya === "center_spotlight"
                            ? "flex-col px-3 py-2 rounded-xl text-center"
                            : ctaGaya === "glass_banner"
                              ? "px-2.5 py-1.5 rounded-xl w-full justify-between"
                              : ctaGaya === "promo_ribbon"
                                ? "px-2.5 py-1.5 rounded-lg"
                                : ctaGaya === "dual_card"
                                  ? "px-2.5 py-1.5 rounded-xl"
                                  : "px-2.5 py-1 rounded-full"
                      }`}
                    >
                      {ctaGaya === "promo_ribbon" && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[7px] font-extrabold tracking-wider shrink-0 ${themeStyle.badge}`}
                        >
                          PROMO
                        </span>
                      )}
                      {effectiveIcon !== "none" && ctaGaya !== "pill_minimal" && (
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${themeStyle.iconBox}`}
                        >
                          {renderCtaIconEl("w-3 h-3")}
                        </span>
                      )}
                      <span className="text-[9.5px] font-extrabold leading-tight truncate max-w-[140px]">
                        {ctaLabel}
                      </span>
                      {(ctaGaya === "floating_pill" ||
                        ctaGaya === "glass_banner" ||
                        ctaGaya === "cursor_tap") && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[7.5px] font-extrabold shrink-0 ${themeStyle.badge}`}
                        >
                          CEK
                        </span>
                      )}
                      {(ctaGaya === "cursor_tap" || ctaAnimasi === "tap_pulse") && (
                        <span className="absolute -bottom-2 -right-1 w-4 h-4 rounded-full bg-white text-slate-900 border border-slate-300 shadow flex items-center justify-center">
                          <MousePointerClick className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                  </div>
                ) : null;

                return (
                  <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2.5">
                    {((efekVignette && (isHookSlot || isCtaSlot)) ||
                      (efekSpotlightBukti && isBuktiSlot)) && (
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_40%,rgba(0,0,0,0.52)_100%)]" />
                    )}

                    {efekLayoutBukti === "pip_bukti" && isProofLayoutSlot && (
                      <div className="absolute top-12 right-2.5 z-10 w-[33%] aspect-[9/16] rounded-md border border-white/80 bg-slate-900/90 shadow-lg overflow-hidden flex flex-col justify-between">
                        {secondaryProofClip && (
                          <img
                            src={`/api/thumb?proyek=${encodeURIComponent(
                              proyekKey
                            )}&video_id=${secondaryProofClip.id}&t=0.5`}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-black/70 px-1 py-0.5 text-[7px] font-semibold text-white truncate text-center">
                          PiP Bukti
                        </div>
                      </div>
                    )}

                    {efekLayoutBukti === "split_before_after" && isBuktiSlot && (
                      <div className="absolute inset-0 z-0 pointer-events-none">
                        <div className="absolute inset-x-0 top-0 h-1/2 bg-black/20 border-b border-white/80 flex items-start justify-end p-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-black/65 text-[7px] font-semibold text-slate-200">
                            Pembanding
                          </span>
                        </div>
                        <div className="absolute inset-x-0 bottom-0 h-1/2 flex items-end justify-end p-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-600/85 text-[7px] font-semibold text-white">
                            Bukti Produk
                          </span>
                        </div>
                      </div>
                    )}

                    {isCtaSlot && ctaGaya === "center_spotlight" && (
                      <div className="absolute inset-0 bg-black/40" />
                    )}

                    {progressBarAktif && (
                      <div className="absolute top-0 left-0 right-0 h-1 bg-white/20 z-10">
                        <div
                          className="h-full bg-amber-400"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                ((playerMode === "full"
                                  ? timelinePlayheadSec
                                  : playingSlot.akhir || 1) /
                                  totalDurasi) *
                                  100
                              )
                            )}%`,
                          }}
                        />
                      </div>
                    )}

                    {watermarkText && (
                      <div
                        className={`absolute z-10 text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-black/50 text-white/90 ${
                          watermarkPosisi === "kiri_atas"
                            ? "top-2.5 left-2.5"
                            : watermarkPosisi === "bawah_kanan"
                              ? "bottom-12 right-2.5"
                              : "top-2.5 right-2.5"
                        }`}
                      >
                        {watermarkText}
                      </div>
                    )}

                    <div className="relative z-10 mt-6 flex flex-col items-center gap-1.5 text-center">
                      {isHookSlot && hookText && (
                        <div
                          className={`px-2 py-1 rounded-md text-[11px] leading-tight max-w-[92%] shadow ${simFontClass} ${
                            hookGaya === "outline"
                              ? "bg-transparent text-white [text-shadow:0_2px_6px_rgba(0,0,0,0.95)]"
                              : hookWarna === "merah"
                                ? "bg-rose-600 text-white"
                                : "bg-amber-400 text-slate-950"
                          }`}
                        >
                          {hookText}
                        </div>
                      )}

                      {showProofSlot && (
                        <div
                          className={`px-2 py-0.5 rounded text-white text-[9.5px] font-semibold inline-flex items-center gap-1 shadow ${
                            isMidRollBadgeSlot ? "bg-amber-600/95" : "bg-emerald-600/90"
                          }`}
                        >
                          {isMidRollBadgeSlot ? (
                            <Tag className="w-3 h-3" />
                          ) : (
                            <ShieldCheck className="w-3 h-3" />
                          )}
                          {isMidRollBadgeSlot
                            ? promoBadgeText.trim()
                            : playingSlot.label_bukti?.[0] || "Bukti Teruji"}
                        </div>
                      )}

                      {resolvedCtaPos === "atas" && ctaOverlayNode}
                    </div>

                    {resolvedCtaPos === "tengah" && ctaOverlayNode && (
                      <div className="relative z-10 flex items-center justify-center my-auto">
                        {ctaOverlayNode}
                      </div>
                    )}

                    <div
                      className={`relative z-10 flex flex-col items-center gap-1.5 text-center ${
                        subPosisi === "agak_atas"
                          ? "mb-16"
                          : subPosisi === "bawah"
                            ? "mb-3"
                            : "mb-9"
                      }`}
                    >
                      {resolvedCtaPos === "bawah" && ctaOverlayNode}

                      {subAktif && playingSlot.teks_terjemahan && (
                        <div
                          style={{ fontSize: `${simSubFontPx}px` }}
                          className={`px-2 py-1 rounded bg-black/75 text-white leading-snug max-w-[92%] ${simFontClass}`}
                        >
                          {subHighlightBukti
                            ? playingSlot.teks_terjemahan.split(/(\s+)/).map((part, idx) => {
                                const cleaned = part
                                  .toLowerCase()
                                  .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
                                const hit =
                                  cleaned.length > 0 &&
                                  (/\d/.test(cleaned) || highlightKeywordSet.has(cleaned));
                                return hit ? (
                                  <span key={idx} className="text-amber-300 font-extrabold">
                                    {part}
                                  </span>
                                ) : (
                                  <React.Fragment key={idx}>{part}</React.Fragment>
                                );
                              })
                            : playingSlot.teks_terjemahan}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Multi-Platform Safe Zone Guides */}
              {showSafeZone && (
                <div className="pointer-events-none absolute inset-0 z-20">
                  <div className="absolute inset-x-2 top-[13%] bottom-[22%] border border-dashed border-emerald-400/70 rounded" />
                  <div className="absolute inset-x-0 top-0 h-[13%] bg-rose-500/20 border-b border-rose-400/60 flex items-center justify-center text-[8px] font-medium text-rose-100">
                    {safeZonePlatform === "universal"
                      ? "UI Atas (Universal)"
                      : `Header ${safeZonePlatform.toUpperCase()}`}
                  </div>
                  <div className="absolute right-1 bottom-[19%] w-7 h-32 rounded border border-rose-400/80 bg-rose-500/25 flex items-center justify-center text-[8px] text-rose-100 [writing-mode:vertical-rl]">
                    Like/Komen/Bagikan
                  </div>
                  <div
                    className={`absolute left-0 right-0 bottom-0 border-t border-rose-400/70 bg-rose-500/25 flex items-center justify-center text-[8.5px] font-medium text-rose-100 ${
                      safeZonePlatform === "universal" || safeZonePlatform === "shorts"
                        ? "h-[22%]"
                        : "h-[18%]"
                    }`}
                  >
                    {safeZonePlatform === "universal"
                      ? "Zona Caption & UI Bawah (Semua Platform)"
                      : safeZonePlatform === "tiktok"
                        ? "Caption & Keranjang TikTok"
                        : safeZonePlatform === "shopee"
                          ? "Caption & Keranjang Shopee"
                          : safeZonePlatform === "reels"
                            ? "Caption & Audio Reels"
                            : "Judul & Channel YT Shorts"}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Dedicated NLE Transport Bar (never blocks bottom of 9:16 frame) */}
          <div className="px-2.5 py-2 border-t border-[var(--cc-border)] bg-[var(--cc-panel)] space-y-1.5 shrink-0">
            <input
              type="range"
              min={transportMin}
              max={transportMax}
              step={0.05}
              disabled={!playerSrc}
              value={transportVal}
              onChange={(e) => {
                const t = Number(e.target.value);
                if (playerMode === "full") {
                  seekFullToSec(t);
                } else {
                  setVideoTime(t);
                  if (videoRef.current) videoRef.current.currentTime = t;
                  if (playerMode === "slot" && activeSlot && fullVoAudioRef.current) {
                    try {
                      const offset = Math.max(0, t - Number(activeSlot.sumber_mulai || 0));
                      fullVoAudioRef.current.currentTime = Math.max(
                        0,
                        Number(activeSlot.mulai || 0) + offset
                      );
                    } catch {
                      // ignore
                    }
                  }
                }
              }}
              className="w-full cc-range disabled:opacity-40"
            />
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  title="Adegan Sebelumnya (Panah Kiri)"
                  disabled={!slots.length || selectedSlotIdx <= 0}
                  onClick={() => {
                    pauseAllPlayback();
                    setRawMediaFile(null);
                    setSelectedSlotIdx((i) => Math.max(0, i - 1));
                    setPlayerMode("slot");
                  }}
                  className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-[var(--cc-elevated)] disabled:opacity-35 cursor-pointer"
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Putar / Jeda (Spasi)"
                  disabled={!playerSrc}
                  onClick={togglePlayPause}
                  className="h-7 w-8 rounded-md border border-indigo-500/35 bg-indigo-500/16 hover:bg-indigo-500/25 disabled:opacity-40 text-indigo-700 dark:text-indigo-200 flex items-center justify-center cursor-pointer transition-colors"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  title="Adegan Berikutnya (Panah Kanan)"
                  disabled={!slots.length || selectedSlotIdx >= slots.length - 1}
                  onClick={() => {
                    pauseAllPlayback();
                    setRawMediaFile(null);
                    setSelectedSlotIdx((i) => Math.min(slots.length - 1, i + 1));
                    setPlayerMode("slot");
                  }}
                  className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-[var(--cc-elevated)] disabled:opacity-35 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
                {playerMode === "slot" && (
                  <button
                    type="button"
                    title="Ulangi Adegan Aktif"
                    onClick={() => setLoopSlot((v) => !v)}
                    className={`h-7 w-7 rounded-md flex items-center justify-center cursor-pointer ${
                      loopSlot
                        ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                        : "text-slate-500 hover:bg-[var(--cc-elevated)]"
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title={isMuted ? "Nyalakan Suara" : "Bisukan Suara"}
                  onClick={handleToggleMute}
                  className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-[var(--cc-elevated)] cursor-pointer"
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-1.5 text-[10.5px] font-mono tabular text-slate-500 dark:text-slate-300 shrink-0">
                {playerMode === "raw" ? (
                  <span>
                    {fmtTimecode(videoTime)} / {fmtTimecode(videoDur)}
                  </span>
                ) : (
                  <>
                    <span>
                      {fmtTimecode(timelinePlayheadSec)} / {fmtTimecode(totalDurasi)}
                    </span>
                    {playingSlot && (
                      <span className="text-slate-400">#{playingSlot.indeks + 1}</span>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Desktop XL Right Contextual Inspector */}
        <div className="hidden xl:flex xl:col-span-5 flex-col min-h-0 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
          {renderInspectorSection()}
        </div>
      </div>

      {/* BOTTOM MULTI-TRACK VISUAL TIMELINE DOCK */}
      <div className="shrink-0 xl:h-[272px] rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] flex flex-col overflow-hidden">
        {/* Timeline Toolbar */}
        <div className="px-3 py-1.5 border-b border-[var(--cc-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 text-[12px]">
            <span className="font-semibold text-slate-900 dark:text-slate-100">Timeline</span>
            <span className="font-mono tabular text-[11px] text-slate-500">
              {slots.length} Adegan · {fmtDur(totalDurasi)}
            </span>

            {slots.length > 0 && (
              <div className="hidden sm:flex items-center gap-1 pl-2 border-l border-[var(--cc-border)]">
                <button
                  type="button"
                  title="Perkecil Timeline"
                  onClick={() => {
                    setFitTimeline(false);
                    setTimelineZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(1))));
                  }}
                  className="h-6 w-6 rounded flex items-center justify-center text-slate-500 hover:bg-[var(--cc-elevated)] cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <input
                  type="range"
                  min={0.6}
                  max={2.4}
                  step={0.2}
                  value={timelineZoom}
                  onChange={(e) => {
                    setFitTimeline(false);
                    setTimelineZoom(Number(e.target.value));
                  }}
                  className="w-16 cc-range"
                />
                <button
                  type="button"
                  title="Perbesar Timeline"
                  onClick={() => {
                    setFitTimeline(false);
                    setTimelineZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(1))));
                  }}
                  className="h-6 w-6 rounded flex items-center justify-center text-slate-500 hover:bg-[var(--cc-elevated)] cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Pas Layar"
                  aria-label="Pas Layar"
                  onClick={() => setFitTimeline((f) => !f)}
                  className={`h-6 w-6 rounded flex items-center justify-center cursor-pointer ${
                    fitTimeline
                      ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                      : "text-slate-500 hover:bg-[var(--cc-elevated)]"
                  }`}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Active Slot Quick Icon Controls */}
          {activeSlot && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Ganti Klip Adegan"
                aria-label="Ganti Klip Adegan"
                onClick={() => void handleOpenSwapModal(activeSlot)}
                className="h-7 w-7 rounded-md border border-[var(--cc-border)] text-slate-500 hover:text-indigo-500 hover:bg-[var(--cc-elevated)] flex items-center justify-center cursor-pointer"
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Atur Titik Mulai & Durasi"
                aria-label="Atur Titik Mulai & Durasi"
                onClick={() => {
                  setTimeModalSlot(activeSlot);
                  setEditSumberMulai(activeSlot.sumber_mulai);
                  setEditDurasi(activeSlot.durasi);
                }}
                className="h-7 w-7 rounded-md border border-[var(--cc-border)] text-slate-500 hover:bg-[var(--cc-elevated)] flex items-center justify-center cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title={activeSlot.terkunci ? "Buka Kunci (L)" : "Kunci Adegan (L)"}
                aria-label="Kunci Adegan"
                onClick={() => handleToggleLock(activeSlot)}
                className={`h-7 w-7 rounded-md border flex items-center justify-center cursor-pointer ${
                  activeSlot.terkunci
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-500"
                    : "border-[var(--cc-border)] text-slate-500 hover:bg-[var(--cc-elevated)]"
                }`}
              >
                {activeSlot.terkunci ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : (
                  <Unlock className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                title="Hapus Adegan"
                aria-label="Hapus Adegan"
                onClick={() => handleDeleteSlot(activeSlot)}
                className="h-7 w-7 rounded-md border border-[var(--cc-border)] text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Timeline Tracks Area */}
        {!slots.length ? (
          <div className="flex-1 p-6 flex flex-col items-center justify-center text-center text-[12px] text-slate-500">
            <span>
              Timeline kosong. Gunakan <strong className="text-slate-800 dark:text-slate-200">Buat Draft AI</strong> untuk menyusun adegan.
            </span>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden flex flex-col select-none">
            <div
              className="flex-1 min-h-0 flex flex-col min-w-full relative"
              style={
                fitTimeline
                  ? { width: "100%" }
                  : { minWidth: `${Math.max(820, Math.round(slots.length * 170 * timelineZoom))}px` }
              }
            >
              {/* Timecode Ruler (click to seek) */}
              <div
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = (e.clientX - rect.left) / Math.max(rect.width, 1);
                  jumpTimelineToPct(ratio);
                }}
                className="h-5 pl-10 pr-2 border-b border-[var(--cc-border)] bg-[var(--cc-elevated)]/40 flex items-center justify-between text-[10px] font-mono tabular text-slate-400 cursor-pointer shrink-0"
              >
                {rulerTicks.map((tick, i) => (
                  <span key={i}>{tick}</span>
                ))}
              </div>

              {/* 3 Stacked Multi-Tracks + Playhead */}
              <div className="flex-1 min-h-0 relative flex flex-col justify-between p-1.5 gap-1">
                {/* Playhead Needle across track lane */}
                <div
                  className="pointer-events-none absolute top-0 bottom-0 left-10 right-2 z-20"
                  aria-hidden="true"
                >
                  <div
                    className="absolute top-0 bottom-0 w-[1.5px] bg-indigo-500"
                    style={{ left: `${playheadPct}%` }}
                  >
                    <div className="w-2.5 h-2.5 -ml-[4.5px] -mt-1 rounded-sm bg-indigo-500 rotate-45" />
                  </div>
                </div>

                {/* Track T: Overlay & Text */}
                <div className="flex items-center gap-1.5 h-5 shrink-0">
                  <div
                    title="Track Teks & Overlay"
                    className="w-7 shrink-0 text-[10px] font-mono text-slate-400 text-right pr-0.5"
                  >
                    T
                  </div>
                  <div className="flex-1 flex gap-1 h-full min-w-0">
                    {slots.map((slot, idx) => {
                      const pct = Math.max(4, (slot.durasi / totalDurasi) * 100);
                      const highlightedIdx =
                        playerMode === "full" && !fullUseFinal ? fullSlotIdx : selectedSlotIdx;
                      const isActiveTrack = playerMode !== "raw" && idx === highlightedIdx;
                      const hasHook = hookAktif && (slot.peran_alur?.toLowerCase() === "hook" || idx === 0);
                      const hasCta =
                        ctaAktif && (slot.peran_alur?.toLowerCase() === "cta" || idx === slots.length - 1);
                      const label = hasHook
                        ? "HOOK"
                        : hasCta
                          ? "CTA"
                          : subAktif && slot.teks_terjemahan
                            ? slot.teks_terjemahan
                            : "—";
                      return (
                        <button
                          key={`t_${slot.indeks}`}
                          type="button"
                          onClick={() => {
                            playSingleSlot(idx);
                          }}
                          style={{ width: `${pct}%`, flexGrow: slot.durasi }}
                          className={`h-full px-1.5 rounded border text-[9.5px] truncate text-left cursor-pointer transition-colors ${
                            isActiveTrack
                              ? "border-indigo-500/60 bg-indigo-500/12 text-indigo-700 dark:text-indigo-200 font-semibold"
                              : "border-[var(--cc-border)] bg-[var(--cc-elevated)]/25 text-slate-500 dark:text-slate-400 hover:bg-[var(--cc-elevated)]/55"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Track V1: Main Video Clips with Proportional 9:16 Thumbnails */}
                <div className="flex items-stretch gap-1.5 flex-1 min-h-[132px]">
                  <div
                    title="Track Video Adegan"
                    className="w-7 shrink-0 text-[10px] font-mono text-slate-400 text-right pr-0.5 flex items-center justify-end"
                  >
                    V1
                  </div>
                  <div className="flex-1 flex gap-1 min-w-0 min-h-0">
                    {slots.map((slot, idx) => {
                      const pct = Math.max(4, (slot.durasi / totalDurasi) * 100);
                      const highlightedIdx =
                        playerMode === "full" && !fullUseFinal ? fullSlotIdx : selectedSlotIdx;
                      const selected = playerMode !== "raw" && idx === highlightedIdx;
                      const isDropTarget = dragOverIdx === idx && dragFromIdx !== idx;
                      const role = roleAccentClass(slot.peran_alur);
                      return (
                        <div
                          key={slot.indeks}
                          draggable
                          title={`#${idx + 1} ${role.label} · ${slot.video_file}${
                            slot.teks_terjemahan ? ` — ${slot.teks_terjemahan}` : ""
                          } (Klik untuk putar visual + VO)`}
                          onDragStart={() => setDragFromIdx(idx)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverIdx(idx);
                          }}
                          onDragLeave={() => setDragOverIdx((cur) => (cur === idx ? null : cur))}
                          onDrop={() => {
                            if (dragFromIdx !== null && dragFromIdx !== idx) {
                              void handleMoveSlot(dragFromIdx, idx);
                            }
                            setDragFromIdx(null);
                            setDragOverIdx(null);
                          }}
                          onDragEnd={() => {
                            setDragFromIdx(null);
                            setDragOverIdx(null);
                          }}
                          onClick={(e) => {
                            setSelectedSlotIdx(idx);
                            setPlayerMode("slot");
                            if (slotClickTimerRef.current) {
                              clearTimeout(slotClickTimerRef.current);
                              slotClickTimerRef.current = null;
                            }
                            if (e.detail >= 2) return;
                            slotClickTimerRef.current = setTimeout(() => {
                              slotClickTimerRef.current = null;
                              playSingleSlot(idx);
                            }, 185);
                          }}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            if (slotClickTimerRef.current) {
                              clearTimeout(slotClickTimerRef.current);
                              slotClickTimerRef.current = null;
                            }
                            pauseAllPlayback();
                            setSelectedSlotIdx(idx);
                            void handleOpenSwapModal(slot);
                          }}
                          style={{ width: `${pct}%`, flexGrow: slot.durasi }}
                          className={`group relative rounded-lg border overflow-hidden cursor-pointer flex flex-col justify-between min-h-0 transition-all ${
                            selected
                              ? "border-indigo-500 bg-indigo-500/14 ring-2 ring-indigo-500/80 opacity-100 shadow-sm"
                              : isDropTarget
                                ? "border-amber-400 bg-amber-500/10 ring-2 ring-amber-400 opacity-100"
                                : `${role.bar} opacity-75 hover:opacity-100`
                          }`}
                        >
                          {/* Subtle Top Accent Bar (Full focus on active slot) */}
                          <div
                            className={`h-[2px] w-full shrink-0 ${
                              selected ? "bg-indigo-500" : role.stripe
                            }`}
                          />

                          <div className="px-2 py-1.5 flex flex-col items-center justify-between gap-1.5 min-w-0 flex-1 min-h-0 text-center">
                            {/* 1. Segment Info at Top (Centered) */}
                            <div className="w-full flex items-center justify-center gap-1 text-[10.5px] leading-tight min-w-0 shrink-0">
                              <span
                                className={`font-bold truncate ${
                                  selected ? "text-indigo-600 dark:text-indigo-300" : role.text
                                }`}
                              >
                                #{idx + 1} · {role.label}
                              </span>
                              {slot.terkunci && (
                                <Lock className="w-2.5 h-2.5 text-amber-500 shrink-0" />
                              )}
                              <span className="font-mono tabular text-[9.5px] text-slate-500 dark:text-slate-400 shrink-0">
                                {slot.durasi.toFixed(1)}s
                              </span>
                            </div>

                            {/* 2. Proportional 9:16 Thumbnail Centered in Middle */}
                            <div className="flex-1 min-h-0 w-full flex items-center justify-center">
                              <div
                                className={`relative h-[76px] xl:h-[84px] aspect-[9/16] rounded-md overflow-hidden bg-slate-900 shrink-0 border ${
                                  selected ? "border-indigo-400/70" : "border-white/10"
                                }`}
                              >
                                <img
                                  src={`/api/thumb?proyek=${encodeURIComponent(
                                    proyekKey
                                  )}&video_id=${slot.video_id}&t=${slot.sumber_mulai}`}
                                  alt=""
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                                <div
                                  className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35 transition-opacity ${
                                    selected && isPlaying
                                      ? "opacity-100"
                                      : "opacity-0 group-hover:opacity-100"
                                  }`}
                                >
                                  {selected && isPlaying ? (
                                    <Pause className="w-3.5 h-3.5 text-white fill-current" />
                                  ) : (
                                    <Play className="w-3.5 h-3.5 ml-0.5 text-white fill-current" />
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* 3. Filename at Bottom (Centered) */}
                            <div className="w-full text-[10.5px] font-medium truncate text-center text-slate-800 dark:text-slate-100 leading-tight shrink-0">
                              {slot.video_file}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Track A: Voice Over & BGM */}
                <div className="flex items-center gap-1.5 h-6 shrink-0">
                  <div
                    title="Track Audio VO & BGM"
                    className="w-7 shrink-0 text-[10px] font-mono text-slate-400 text-right pr-0.5"
                  >
                    A
                  </div>
                  <div className="flex-1 flex gap-1 h-full min-w-0">
                    <div className="flex-1 h-full rounded bg-emerald-500/[0.06] border border-[var(--cc-border)] px-2 flex items-center justify-between text-[10px] text-emerald-700/90 dark:text-emerald-300/90 overflow-hidden">
                      <span className="inline-flex items-center gap-1 truncate font-medium">
                        <FileAudio className="w-3 h-3 shrink-0" />
                        {data?.media?.audio?.[0]?.file || "Voice Over"}
                      </span>
                      <span className="font-mono tabular shrink-0">{fmtDur(totalDurasi)}</span>
                    </div>
                    {bgmAktif && (
                      <div className="h-full rounded bg-indigo-500/[0.06] border border-[var(--cc-border)] px-2 flex items-center gap-1 text-[10px] text-indigo-600/85 dark:text-indigo-300/85 shrink-0">
                        <Music className="w-3 h-3 shrink-0" />
                        <span className="font-mono tabular">{Math.round(bgmVol * 100)}%</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Swap Clip Modal */}
      <Modal
        open={Boolean(swapModalSlot)}
        onClose={() => {
          setPreviewKandidatKey(null);
          setSwapModalSlot(null);
        }}
        title={`Ganti Klip Adegan #${swapModalSlot ? swapModalSlot.indeks + 1 : ""}${
          swapModalSlot?.peran_alur ? ` · ${swapModalSlot.peran_alur}` : ""
        }`}
        subtitle={swapModalSlot?.teks_terjemahan || undefined}
        maxWidthClass="max-w-2xl"
      >
        {kandidatLoading ? (
          <StudioProcessAnimation
            stage="scan"
            title="Mencari kandidat klip terbaik..."
            subtitle="Menilai kecocokan visual & durasi dengan segmen VO"
          />
        ) : !kandidatAlternatif.length && !kandidatSemua.length ? (
          <div className="p-8 text-center text-[12.5px] text-slate-500">
            Tidak ada kandidat klip alternatif lain di slot ini.
          </div>
        ) : (
          (() => {
            const activePool =
              kandidatTab === "rekomendasi"
                ? kandidatAlternatif.length
                  ? kandidatAlternatif
                  : kandidatSemua
                : kandidatSemua;
            const uniqueVideoFiles = Array.from(
              new Set(kandidatSemua.map((k) => k.video_file).filter(Boolean))
            );
            const filtered =
              kandidatVideoFilter === "all"
                ? activePool
                : activePool.filter((k) => k.video_file === kandidatVideoFilter);

            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--cc-border)]">
                  <div className="inline-flex rounded-lg bg-indigo-500/[0.05] p-0.5 border border-indigo-500/20">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewKandidatKey(null);
                        setKandidatTab("rekomendasi");
                      }}
                      className={`h-7 px-3 rounded-md border text-[11.5px] font-medium cursor-pointer transition-colors ${
                        kandidatTab === "rekomendasi"
                          ? "bg-indigo-500/18 text-indigo-700 dark:text-indigo-200 border-indigo-500/35 font-semibold"
                          : "border-transparent text-slate-600 dark:text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-200"
                      }`}
                    >
                      Rekomendasi ({kandidatAlternatif.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewKandidatKey(null);
                        setKandidatTab("semua");
                      }}
                      className={`h-7 px-3 rounded-md border text-[11.5px] font-medium cursor-pointer transition-colors ${
                        kandidatTab === "semua"
                          ? "bg-indigo-500/18 text-indigo-700 dark:text-indigo-200 border-indigo-500/35 font-semibold"
                          : "border-transparent text-slate-600 dark:text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-700 dark:hover:text-indigo-200"
                      }`}
                    >
                      Semua Potongan ({kandidatSemua.length})
                    </button>
                  </div>

                  {uniqueVideoFiles.length > 1 && (
                    <select
                      value={kandidatVideoFilter}
                      onChange={(e) => {
                        setPreviewKandidatKey(null);
                        setKandidatVideoFilter(e.target.value);
                      }}
                      className="h-7 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-surface)] text-[11.5px] max-w-[240px]"
                    >
                      <option value="all">Semua Video ({uniqueVideoFiles.length})</option>
                      {uniqueVideoFiles.map((vf) => (
                        <option key={vf} value={vf}>
                          {vf}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {swapModalSlot && (
                  <div className="px-3 py-1.5 rounded-lg bg-[var(--cc-elevated)]/70 border border-[var(--cc-border)] text-[11px] text-[var(--cc-text-secondary)] flex items-center justify-between gap-2">
                    <span className="truncate">
                      Aktif: <strong className="text-[var(--cc-text)]">{swapModalSlot.video_file}</strong> ·{" "}
                      <span className="font-mono tabular">{swapModalSlot.sumber_mulai.toFixed(1)}s</span>
                    </span>
                    <span className="font-mono tabular shrink-0">Durasi {swapModalSlot.durasi.toFixed(1)}s</span>
                  </div>
                )}

                {!filtered.length ? (
                  <div className="p-6 text-center text-[12px] text-slate-500">
                    Tidak ada potongan pada filter video yang dipilih.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto pr-1">
                    {filtered.map((k, i) => {
                      const cardKey = `${k.video_id}_${k.sumber_mulai}_${i}`;
                      return (
                        <KandidatSwapCard
                          key={cardKey}
                          k={k}
                          proyekKey={proyekKey}
                          mediaRevision={mediaRevision}
                          isPreviewing={previewKandidatKey === cardKey}
                          onTogglePreview={() =>
                            setPreviewKandidatKey((cur) => (cur === cardKey ? null : cardKey))
                          }
                          onApply={() => {
                            setPreviewKandidatKey(null);
                            void handleSwapWithKandidat(k);
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()
        )}
      </Modal>

      {/* Adjust Timing Modal */}
      <Modal
        open={Boolean(timeModalSlot)}
        onClose={() => setTimeModalSlot(null)}
        title={`Atur Waktu Adegan #${timeModalSlot ? timeModalSlot.indeks + 1 : ""}`}
        maxWidthClass="max-w-sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTimeModalSlot(null)}
              className="h-9 px-3.5 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSaveSlotTime}
              className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12.5px] font-semibold cursor-pointer"
            >
              Simpan Waktu
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-[12px] font-semibold">Titik Mulai Sumber (detik)</label>
            <input
              type="number"
              min={0}
              step={0.1}
              value={editSumberMulai}
              onChange={(e) => setEditSumberMulai(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[12px] font-semibold">Durasi Tampil (detik)</label>
            <input
              type="number"
              min={0.5}
              step={0.1}
              value={editDurasi}
              onChange={(e) => setEditDurasi(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] font-mono"
            />
          </div>
        </div>
      </Modal>

      <ExportPackageModal
        open={exportPkgModalOpen}
        campaignId={campaignId}
        videoId={videoId}
        videoTitle={neighbors?.current?.title || videoId}
        defaultPlatform={safeZonePlatform}
        onClose={() => setExportPkgModalOpen(false)}
        notify={notify}
      />

      <MultiPlatformExportModal
        open={multiPlatModalOpen}
        campaignId={campaignId}
        videoId={videoId}
        videoTitle={neighbors?.current?.title || videoId}
        onClose={() => setMultiPlatModalOpen(false)}
        onExportDone={() => {
          void loadAll();
          onCampaignChanged();
        }}
        notify={notify}
      />
    </div>
  );
};
