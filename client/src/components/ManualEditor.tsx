import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  FileAudio,
  Film,
  Grid,
  Loader2,
  Lock,
  Maximize2,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Save,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api } from "../api";
import type {
  CtaGaya,
  CtaJenis,
  FontGaya,
  HookAnimasi,
  HookGaya,
  HookWarna,
  KandidatItem,
  ModeBingkai,
  RencanaResponse,
  SlotRencana,
  SubtitlePosisi,
  VideoUnitSummary,
  WatermarkPosisi,
} from "../types";
import {
  fmtDur,
  fmtTimecode,
  Modal,
  roleAccentClass,
  ScoreMeter,
  SegmentedControl,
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
  const [playerMode, setPlayerMode] = useState<"slot" | "full">("slot");
  const [fullSlotIdx, setFullSlotIdx] = useState(0);
  const [showSafeZone, setShowSafeZone] = useState(false);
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
  const [ctaJenis, setCtaJenis] = useState<CtaJenis>("keranjang");
  const [ctaGaya, setCtaGaya] = useState<CtaGaya>("dual_card");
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
  const [savedOverlaySnap, setSavedOverlaySnap] = useState("");

  // Inline Inspector slot timing state
  const [inlineStart, setInlineStart] = useState(0);
  const [inlineDur, setInlineDur] = useState(2);

  // Modals: Swap Clip & Adjust Timing
  const [swapModalSlot, setSwapModalSlot] = useState<SlotRencana | null>(null);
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
      const nCtaJenis = (ov?.cta_jenis || "keranjang") as CtaJenis;
      const nCtaGaya = (ov?.cta_gaya_visual || "dual_card") as CtaGaya;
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
    setIsPlaying(false);
    wantPlayRef.current = false;
    seekTargetRef.current = null;
    endedFullRef.current = false;
    setMoreMenuOpen(false);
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
    const voFile = data?.media?.audio?.[0]?.file;
    if (!voFile) return "";
    return `/api/video?proyek=${encodeURIComponent(
      proyekKey
    )}&jenis=file&file=${encodeURIComponent(voFile)}&v=${mediaRevision}`;
  }, [data?.media?.audio, proyekKey, mediaRevision]);

  const canUseFinalVideo = Boolean(
    data?.has_output &&
      neighbors?.current?.status !== "perlu_ekspor_ulang" &&
      !hasUnsavedOverlay
  );
  const fullUseFinal = playerMode === "full" && canUseFinalVideo;

  const playingSlot = useMemo(() => {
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

  const finalVideoSrc = useMemo(
    () => `/api/video?proyek=${encodeURIComponent(proyekKey)}&jenis=final&v=${mediaRevision}`,
    [proyekKey, mediaRevision]
  );

  const playerSrc = useMemo(() => {
    if (fullUseFinal) return finalVideoSrc;
    if (playingSlot) return getSumberSrc(playingSlot.video_id);
    return "";
  }, [fullUseFinal, finalVideoSrc, playingSlot, getSumberSrc]);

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
        try {
          audio.currentTime = Math.max(0, atSec);
        } catch {
          // ignore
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

  const playSingleSlot = useCallback(
    (idx: number) => {
      const targetSlot = slots[idx] || slots[0];
      if (!targetSlot) return;
      fullVoAudioRef.current?.pause();
      endedFullRef.current = false;
      advancingSlotRef.current = false;
      setSelectedSlotIdx(idx);
      setPlayerMode("slot");

      const targetTime = Math.max(0, Number(targetSlot.sumber_mulai || 0));
      const expectedSrc = getSumberSrc(targetSlot.video_id);
      const v = videoRef.current;

      wantPlayRef.current = true;
      if (v && playerSrc === expectedSrc && v.readyState >= 1) {
        seekTargetRef.current = null;
        if (Math.abs(v.currentTime - targetTime) > 0.06) {
          const onSeeked = () => {
            if (wantPlayRef.current) void v.play().catch(() => {});
          };
          v.addEventListener("seeked", onSeeked, { once: true });
          v.currentTime = targetTime;
          setVideoTime(targetTime);
        } else {
          void v.play().catch(() => {});
        }
      } else {
        seekTargetRef.current = targetTime;
      }
    },
    [slots, getSumberSrc, playerSrc]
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
    } else {
      playFullVideo(playerMode !== "full");
    }
  }, [pauseAllPlayback, playFullVideo, playerMode]);

  const togglePlayPause = useCallback(() => {
    if (isPlayingRef.current) {
      pauseAllPlayback();
    } else if (playerMode === "full") {
      playFullVideo(false);
    } else {
      playSingleSlot(selectedSlotIdx);
    }
  }, [pauseAllPlayback, playerMode, playFullVideo, playSingleSlot, selectedSlotIdx]);

  const handleToggleMute = () => {
    const v = videoRef.current;
    const next = !isMuted;
    setIsMuted(next);
    if (v) v.muted = next || !fullUseFinal;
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
    try {
      await api.uploadEditorMedia(proyekKey, jenis, file);
      notify(`Berkas '${file.name}' berhasil ditambahkan.`, "success");
      await loadAll();
      onCampaignChanged();
    } catch (err: any) {
      notify(err.message, "error");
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
      if (swapModalSlot || timeModalSlot) return;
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
        setSelectedSlotIdx((i) => Math.max(0, i - 1));
        setPlayerMode("slot");
      } else if (e.key === "ArrowRight" && slots.length > 0) {
        e.preventDefault();
        pauseAllPlayback();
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
  }, [fullUseFinal, playerMode, slots, fullSlotIdx, totalDurasi, videoTime, activeSlot]);

  const playheadPct = useMemo(
    () => Math.max(0, Math.min(100, (timelinePlayheadSec / Math.max(totalDurasi, 0.1)) * 100)),
    [timelinePlayheadSec, totalDurasi]
  );

  // Scrubber current/max values for Transport Bar
  const transportMin = playerMode === "slot" && activeSlot ? Number(activeSlot.sumber_mulai || 0) : 0;
  const transportMax =
    playerMode === "slot" && activeSlot
      ? Math.max(transportMin + 0.5, transportMin + Number(activeSlot.durasi || 2))
      : Math.max(1, fullUseFinal ? videoDur || totalDurasi : totalDurasi);
  const transportVal =
    playerMode === "slot"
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
  const showProofSlot =
    proofCalloutAktif &&
    playingSlot &&
    (playingSlot.peran_alur?.toLowerCase() === "bukti" ||
      (playingSlot.label_bukti && playingSlot.label_bukti.length > 0));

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
      {/* Audio VO */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
            Voice Over ({data?.media?.audio?.length || 0})
          </span>
          <label className="text-[11.5px] font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 cursor-pointer hover:underline">
            <Upload className="w-3 h-3" />
            Unggah VO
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
        <div className="border border-[var(--cc-border)] rounded-lg divide-y divide-[var(--cc-border)] bg-[var(--cc-elevated)]/40">
          {!data?.media?.audio?.length ? (
            <div className="p-2.5 text-[11.5px] text-slate-400">Belum ada file VO.</div>
          ) : (
            data.media.audio.map((a) => {
              const isVoPlaying = playingVo === a.file;
              return (
                <div
                  key={a.file}
                  className="px-2.5 py-2 flex items-center justify-between gap-2 text-[11.5px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      title={isVoPlaying ? "Hentikan VO" : "Putar Pratinjau VO"}
                      onClick={() => handleTogglePlayVo(a.file)}
                      className="h-6 w-6 rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 cursor-pointer hover:bg-emerald-500/20"
                    >
                      {isVoPlaying ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                    </button>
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
                      onClick={() => handleDeleteEditorFile(a.file)}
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
          <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
            Klip Video Bahan ({data?.media?.video?.length || 0})
          </span>
          <label className="text-[11.5px] font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 cursor-pointer hover:underline">
            <Upload className="w-3 h-3" />
            Tambah Klip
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
        <div className="border border-[var(--cc-border)] rounded-lg divide-y divide-[var(--cc-border)] bg-[var(--cc-elevated)]/40">
          {!data?.media?.video?.length ? (
            <div className="p-2.5 text-[11.5px] text-slate-400">Belum ada video bahan.</div>
          ) : (
            data.media.video.map((v) => {
              const sumberObj = (data?.rencana?.video_sumber || []).find(
                (vs) => vs.file === v.file
              );
              return (
                <div
                  key={v.file}
                  className="px-2.5 py-2 flex items-center justify-between gap-2 text-[11.5px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {sumberObj ? (
                      <img
                        src={`/api/thumb?proyek=${encodeURIComponent(
                          proyekKey
                        )}&video_id=${sumberObj.id}&t=0.5`}
                        alt={v.file}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-6 h-10 rounded object-cover bg-slate-900 shrink-0"
                      />
                    ) : (
                      <div className="w-6 h-10 rounded bg-slate-800/80 flex items-center justify-center shrink-0 text-slate-400">
                        <Film className="w-3 h-3" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800 dark:text-slate-200">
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
                    onClick={() => handleDeleteEditorFile(v.file)}
                    className="h-6 w-6 rounded flex items-center justify-center text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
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
    const transkripSumber =
      data?.validasi?.transkrip_sumber ||
      (data?.rencana?.ringkasan?.transkrip_sumber as string | undefined);
    const transkripKemiripan =
      data?.validasi?.transkrip_kemiripan_skrip ??
      (data?.rencana?.ringkasan?.transkrip_kemiripan_skrip as number | null | undefined);

    return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
          Skrip Narasi
        </label>
        <div className="flex items-center gap-1.5">
          {hasUnsavedScript && (
            <span className="text-[10.5px] font-medium text-amber-600 dark:text-amber-400">
              Belum disimpan
            </span>
          )}
          <button
            type="button"
            disabled={transcribingVo || !data?.media?.audio?.length}
            onClick={() => void handleDeteksiUlangVo()}
            title="Transkripsi ulang langsung dari audio Voice Over"
            className="h-7 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] hover:bg-[var(--cc-elevated)] disabled:opacity-45 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            {transcribingVo ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            Deteksi VO
          </button>
          <button
            type="button"
            onClick={() => void handleSaveScript()}
            className="h-7 px-2.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
          >
            Simpan Skrip
          </button>
        </div>
      </div>

      {transkripPeringatan && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{transkripPeringatan}</span>
        </div>
      )}

      {transkripSumber && (
        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
          <span>Sumber transkrip aktif: {transkripSumber}</span>
          {typeof transkripKemiripan === "number" && (
            <span className="font-mono tabular">
              Kemiripan skrip: {Math.round(transkripKemiripan * 100)}%
            </span>
          )}
        </div>
      )}

      <textarea
        rows={6}
        value={skripTeks}
        onChange={(e) => setSkripTeks(e.target.value)}
        placeholder="Masukkan teks skrip narasi (atau biarkan kosong untuk transkripsi otomatis dari VO)..."
        className="w-full p-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] leading-relaxed focus:outline-none focus:border-indigo-500"
      />

      {slots.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Segmen Timeline (klik untuk lompat):
          </div>
          <div className="space-y-1">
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
      {/* Inspector Sub-Tabs */}
      <div className="px-3 pt-2.5 pb-2 border-b border-[var(--cc-border)] flex items-center gap-1 overflow-x-auto shrink-0">
        {(
          [
            { id: "slot", label: "Adegan" },
            { id: "hook_cta", label: "Hook & CTA" },
            { id: "style", label: "Teks & Bingkai" },
            { id: "audio", label: "Audio & Layar" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setInspectorTab(t.id)}
            className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              inspectorTab === t.id
                ? "bg-indigo-600 text-white font-semibold"
                : "text-slate-600 dark:text-slate-300 hover:bg-[var(--cc-elevated)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Inspector Scroll Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {!data?.has_rencana ? (
          <div className="p-6 text-center text-[12px] text-slate-500 space-y-3">
            <p>Susun draft timeline terlebih dahulu agar adegan dan overlay dapat disesuaikan.</p>
            <button
              type="button"
              disabled={taskProg.active}
              onClick={() =>
                runLongTask("Menyusun draft timeline", () => api.runAnalisis(proyekKey, false))
              }
              className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Buat Draft AI
            </button>
          </div>
        ) : (
          <>
            {inspectorTab === "slot" && (
              <div className="space-y-3.5">
                {!activeSlot ? (
                  <div className="p-4 text-center text-[12px] text-slate-500">
                    Pilih adegan pada timeline di bawah untuk mengedit.
                  </div>
                ) : (
                  <>
                    <div className="p-3 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-elevated)]/45 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-[11.5px] font-bold shrink-0 ${
                              roleAccentClass(activeSlot.peran_alur).text
                            }`}
                          >
                            Adegan #{activeSlot.indeks + 1} ·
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
                        <button
                          type="button"
                          onClick={() => handleOpenSwapModal(activeSlot)}
                          className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Ganti klip
                        </button>
                      </div>
                      {activeSlot.teks_terjemahan && (
                        <div className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-snug">
                          “{activeSlot.teks_terjemahan}”
                        </div>
                      )}
                    </div>

                    {/* Quick Slot Actions */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleLock(activeSlot)}
                        className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                          activeSlot.terkunci
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            : "border-[var(--cc-border-strong)] bg-[var(--cc-panel)] hover:bg-[var(--cc-elevated)]"
                        }`}
                      >
                        {activeSlot.terkunci ? (
                          <>
                            <Lock className="w-3 h-3" />
                            Terkunci
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3 h-3" />
                            Kunci Adegan
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSlot(activeSlot)}
                        className="h-8 px-2.5 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[11.5px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3 h-3" />
                        Hapus Adegan
                      </button>
                    </div>

                    {/* Inline Start & Duration Stepper */}
                    <div className="p-3 rounded-lg border border-[var(--cc-border)] space-y-3">
                      <div className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">
                        Potongan & Durasi Klip
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Mulai Sumber (detik)</label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setInlineStart((v) => Math.max(0, Number((v - 0.2).toFixed(1))))
                              }
                              className="h-8 w-7 rounded border border-[var(--cc-border-strong)] hover:bg-[var(--cc-elevated)] text-[12px] font-mono cursor-pointer shrink-0"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              step={0.1}
                              value={inlineStart}
                              onChange={(e) => setInlineStart(Number(e.target.value))}
                              className="w-full h-8 px-2 rounded border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] font-mono text-center tabular"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setInlineStart((v) => Number((v + 0.2).toFixed(1)))
                              }
                              className="h-8 w-7 rounded border border-[var(--cc-border-strong)] hover:bg-[var(--cc-elevated)] text-[12px] font-mono cursor-pointer shrink-0"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-500">Durasi Tampil (detik)</label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setInlineDur((v) => Math.max(0.5, Number((v - 0.2).toFixed(1))))
                              }
                              className="h-8 w-7 rounded border border-[var(--cc-border-strong)] hover:bg-[var(--cc-elevated)] text-[12px] font-mono cursor-pointer shrink-0"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0.5}
                              step={0.1}
                              value={inlineDur}
                              onChange={(e) => setInlineDur(Number(e.target.value))}
                              className="w-full h-8 px-2 rounded border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] font-mono text-center tabular"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setInlineDur((v) => Number((v + 0.2).toFixed(1)))
                              }
                              className="h-8 w-7 rounded border border-[var(--cc-border-strong)] hover:bg-[var(--cc-elevated)] text-[12px] font-mono cursor-pointer shrink-0"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleApplyInlineSlotTime}
                        className="w-full h-8 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-[11.5px] font-semibold hover:opacity-90 cursor-pointer"
                      >
                        Terapkan Perubahan Waktu
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {inspectorTab === "hook_cta" && (
              <div className="space-y-4">
                {/* Hook Group */}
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

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500">Warna Aksen</label>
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
                          Kuning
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
                          Merah
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500">Gaya Teks</label>
                      <select
                        value={hookGaya}
                        onChange={(e) => setHookGaya(e.target.value as HookGaya)}
                        className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                      >
                        <option value="box_kontras">Box Kontras</option>
                        <option value="outline">Outline</option>
                      </select>
                    </div>
                  </div>
                </div>

                <hr className="border-[var(--cc-border)]" />

                {/* CTA Group */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold">CTA Penutup</span>
                    <ToggleSwitch checked={ctaAktif} onChange={setCtaAktif} />
                  </div>
                  <input
                    type="text"
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    placeholder="Cek keranjang kiri bawah sekarang!"
                    className="w-full h-8 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500">Jenis CTA</label>
                      <select
                        value={ctaJenis}
                        onChange={(e) => setCtaJenis(e.target.value as CtaJenis)}
                        className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                      >
                        <option value="keranjang">Keranjang Kuning</option>
                        <option value="follow">Follow</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-500">Gaya Visual</label>
                      <select
                        value={ctaGaya}
                        onChange={(e) => setCtaGaya(e.target.value as CtaGaya)}
                        className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                      >
                        <option value="dual_card">Dual Card</option>
                        <option value="pill_minimal">Minimalis</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {inspectorTab === "style" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold">Subtitle Otomatis</span>
                  <ToggleSwitch checked={subAktif} onChange={setSubAktif} />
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

                <hr className="border-[var(--cc-border)]" />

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

            {inspectorTab === "audio" && (
              <div className="space-y-3.5">
                <div className="p-3 rounded-lg border border-[var(--cc-border)] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold">Musik Latar (BGM)</span>
                    <ToggleSwitch checked={bgmAktif} onChange={setBgmAktif} />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Volume BGM</span>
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

                <div className="p-3 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <span className="inline-flex items-center gap-1.5">
                      <VolumeX className="w-3.5 h-3.5" />
                      Audio Footage Asli Dibisukan
                    </span>
                    <span className="font-mono text-[10.5px]">VO + SFX + BGM</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                    Suara asli dari klip video bahan dibisukan sepenuhnya agar hasil video fokus pada Voice Over, SFX, dan BGM.
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Sticky Save Footer */}
      {data?.has_rencana && (
        <div className="px-3.5 py-2.5 border-t border-[var(--cc-border)] bg-[var(--cc-elevated)]/60 flex items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] truncate">
            {hasUnsavedOverlay ? (
              <span className="text-amber-600 dark:text-amber-400 font-medium">
                Perubahan belum disimpan
              </span>
            ) : (
              <span className="text-slate-400">Semua pengaturan tersimpan</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleSaveOverlay()}
            className={`h-8 px-3.5 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              hasUnsavedOverlay
                ? "bg-indigo-600 hover:bg-indigo-500 text-white"
                : "bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90"
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            Simpan Overlay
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
            className="h-8 px-2.5 rounded-lg border border-[var(--cc-border-strong)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--cc-elevated)] cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Daftar Video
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
                title="Opsi lainnya"
                aria-expanded={moreMenuOpen}
                onClick={() => setMoreMenuOpen((o) => !o)}
                className="h-8 w-8 rounded-lg border border-[var(--cc-border-strong)] hover:bg-[var(--cc-elevated)] text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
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
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Inline Progress Strip */}
      {taskProg.active && (
        <div className="shrink-0 rounded-lg border border-indigo-500/35 bg-indigo-500/10 px-3.5 py-2">
          <div className="flex items-center justify-between text-[12px] font-semibold text-indigo-600 dark:text-indigo-300">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {taskProg.step}
            </span>
            <span className="font-mono tabular">{taskProg.pct}%</span>
          </div>
          <div className="h-1 w-full rounded-full bg-indigo-950/20 dark:bg-slate-800 mt-1.5 overflow-hidden">
            <div
              className="h-full bg-indigo-500 transition-all duration-300"
              style={{ width: `${taskProg.pct}%` }}
            />
          </div>
        </div>
      )}

      {/* UPPER NLE 3-PANE WORKSPACE (Desktop XL: Bin | Stage | Inspector; Laptop/Mobile: Tabs + Stage) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        {/* Desktop XL Left Resource & Script Bin */}
        <div className="hidden xl:flex xl:col-span-3 flex-col min-h-0 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
          <div className="px-3 pt-2.5 pb-2 border-b border-[var(--cc-border)] flex items-center gap-1 shrink-0">
            {(
              [
                { id: "media", label: "Bahan" },
                { id: "script", label: "Skrip" },
                { id: "audit", label: "Audit" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setBinTab(t.id)}
                className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                  binTab === t.id
                    ? "bg-[var(--cc-elevated)] text-slate-900 dark:text-slate-100 font-semibold"
                    : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                {t.label}
                {t.id === "script" && hasUnsavedScript ? " •" : ""}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto p-3.5">
            {binTab === "media" && renderMediaListSection()}
            {binTab === "script" && renderScriptSection()}
            {binTab === "audit" && renderAuditSection()}
          </div>
        </div>

        {/* Laptop/Mobile Combined Left Panel (< xl only) */}
        <div className="xl:hidden order-2 lg:order-1 lg:col-span-7 flex flex-col min-h-[340px] lg:min-h-0 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
          <div className="px-3 pt-2.5 pb-2 border-b border-[var(--cc-border)] flex items-center gap-1 overflow-x-auto shrink-0">
            {(
              [
                { id: "inspector", label: "Inspector" },
                { id: "media", label: "Bahan" },
                { id: "script", label: "Skrip" },
                { id: "audit", label: "Audit" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCompactTab(t.id)}
                className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  compactTab === t.id
                    ? "bg-indigo-600 text-white font-semibold"
                    : "text-slate-500 hover:bg-[var(--cc-elevated)]"
                }`}
              >
                {t.label}
              </button>
            ))}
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

        {/* CENTER 9:16 MONITOR STAGE */}
        <div className="order-1 lg:order-2 lg:col-span-5 xl:col-span-5 flex flex-col min-h-[380px] lg:min-h-0 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
          {/* Monitor Toolbar */}
          <div className="px-3 py-2 border-b border-[var(--cc-border)] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <SegmentedControl
                size="sm"
                value={playerMode}
                onChange={(m) => {
                  pauseAllPlayback();
                  setPlayerMode(m);
                  if (m === "full") {
                    setFullSlotIdx(0);
                  }
                }}
                options={[
                  { value: "slot", label: "Klip Aktif" },
                  {
                    value: "full",
                    label: "Video Penuh",
                    disabled: !slots.length && !data?.has_output,
                  },
                ]}
              />
              {playerMode === "full" && (slots.length > 0 || data?.has_output) && (
                <span className="hidden sm:inline text-[11px] text-slate-400 whitespace-nowrap">
                  · {canUseFinalVideo ? "Final MP4" : "Pratinjau Live"}
                </span>
              )}
            </div>

            <button
              type="button"
              title="Garis batas aman agar teks tidak tertutup tombol Like/Komen & caption TikTok/Reels"
              onClick={() => setShowSafeZone((v) => !v)}
              className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                showSafeZone
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                  : "border-[var(--cc-border)] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
              }`}
            >
              <Grid className="w-3 h-3" />
              Safe Zone
            </button>
          </div>

          {/* Dark Studio Canvas + Centered 9:16 Viewport */}
          <div className="flex-1 min-h-0 cc-stage-grid flex items-center justify-center p-2.5 overflow-hidden">
            <div
              onClick={handleStageClick}
              title={
                isPlaying
                  ? "Klik untuk jeda"
                  : "Klik thumbnail untuk putar video secara keseluruhan"
              }
              className="group relative h-full max-h-[370px] xl:max-h-full aspect-[9/16] rounded-lg overflow-hidden bg-black border border-white/10 shadow-2xl select-none cursor-pointer"
            >
              {playerSrc ? (
                <video
                  ref={videoRef}
                  src={playerSrc}
                  muted={isMuted || !fullUseFinal}
                  playsInline
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => {
                    if (!advancingSlotRef.current) {
                      setIsPlaying(false);
                    }
                  }}
                  onEnded={() => {
                    if (playerMode === "full" && fullUseFinal) {
                      endedFullRef.current = true;
                      wantPlayRef.current = false;
                      setIsPlaying(false);
                    } else if (!advancingSlotRef.current) {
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

                    if (playerMode === "slot" && activeSlot) {
                      const clipEnd =
                        Number(activeSlot.sumber_mulai || 0) + Number(activeSlot.durasi || 2);
                      if (t >= clipEnd - 0.03) {
                        if (loopSlot) {
                          v.currentTime = Number(activeSlot.sumber_mulai || 0);
                        } else {
                          wantPlayRef.current = false;
                          v.pause();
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
                    modeBingkai === "blur" ? "object-contain bg-slate-950" : "object-cover"
                  }`}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 text-[12px] p-4 text-center">
                  <Film className="w-7 h-7 mb-2 opacity-60" />
                  <span>Susun draft timeline untuk melihat pratinjau adegan.</span>
                </div>
              )}

              {/* Subtle Centered Play Affordance when paused */}
              {playerSrc && !isPlaying && (
                <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-black/15 group-hover:bg-black/25 transition-colors">
                  <div className="w-11 h-11 rounded-full bg-black/60 border border-white/20 text-white flex items-center justify-center shadow-lg transition-transform duration-150 group-hover:scale-105">
                    <Play className="w-4 h-4 ml-0.5 fill-current" />
                  </div>
                  <span className="px-2 py-0.5 rounded bg-black/60 text-[10px] font-medium text-white/95 opacity-0 group-hover:opacity-100 transition-opacity">
                    Putar Video Penuh
                  </span>
                </div>
              )}

              {/* Live Client-Side Overlay Simulation (in Klip Aktif & Pratinjau Live modes) */}
              {!fullUseFinal && playingSlot && (
                <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2.5">
                  {progressBarAktif && (
                    <div className="absolute top-0 left-0 right-0 h-1 bg-white/20">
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
                      className={`absolute text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-black/50 text-white/90 ${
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

                  <div className="mt-5 flex flex-col items-center gap-1.5 text-center">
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
                      <div className="px-2 py-0.5 rounded bg-emerald-600/90 text-white text-[9.5px] font-semibold inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        {playingSlot.label_bukti?.[0] || "Bukti Teruji"}
                      </div>
                    )}
                  </div>

                  <div
                    className={`flex flex-col items-center gap-1.5 text-center ${
                      subPosisi === "agak_atas"
                        ? "mb-16"
                        : subPosisi === "bawah"
                          ? "mb-3"
                          : "mb-9"
                    }`}
                  >
                    {subAktif && playingSlot.teks_terjemahan && (
                      <div
                        style={{ fontSize: `${simSubFontPx}px` }}
                        className={`px-2 py-1 rounded bg-black/75 text-white leading-snug max-w-[92%] ${simFontClass}`}
                      >
                        {playingSlot.teks_terjemahan}
                      </div>
                    )}

                    {isCtaSlot && ctaText && (
                      <div
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold max-w-[92%] shadow ${
                          ctaGaya === "pill_minimal"
                            ? "bg-white/90 text-slate-900"
                            : "bg-amber-400 text-slate-950 border border-white"
                        }`}
                      >
                        {ctaText}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Safe Zone Guides */}
              {showSafeZone && (
                <div className="pointer-events-none absolute inset-0 border border-dashed border-amber-400/75">
                  <div className="absolute right-1.5 bottom-12 w-7 h-32 rounded border border-rose-400/80 bg-rose-500/20 flex items-center justify-center text-[8.5px] text-rose-100 [writing-mode:vertical-rl]">
                    Like/Komen
                  </div>
                  <div className="absolute left-1.5 right-10 bottom-1.5 h-11 rounded border border-rose-400/80 bg-rose-500/20 flex items-center justify-center text-[8.5px] text-rose-100">
                    Caption & Keranjang
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Dedicated NLE Transport Bar (never blocks bottom of 9:16 frame) */}
          <div className="px-3 py-2 border-t border-[var(--cc-border)] bg-[var(--cc-panel)] space-y-1.5 shrink-0">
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
                }
              }}
              className="w-full cc-range disabled:opacity-40"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Adegan Sebelumnya (Panah Kiri)"
                  disabled={!slots.length || selectedSlotIdx <= 0}
                  onClick={() => {
                    pauseAllPlayback();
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
                  className="h-7 w-8 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  title="Adegan Berikutnya (Panah Kanan)"
                  disabled={!slots.length || selectedSlotIdx >= slots.length - 1}
                  onClick={() => {
                    pauseAllPlayback();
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
                    title="Ulangi Klip Aktif"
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

              <div className="flex items-center gap-2 text-[11px] font-mono tabular text-slate-600 dark:text-slate-300">
                <span>
                  {fmtTimecode(timelinePlayheadSec)} / {fmtTimecode(totalDurasi)}
                </span>
                {playingSlot && (
                  <span className="hidden sm:inline text-slate-400">
                    · #{playingSlot.indeks + 1}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Desktop XL Right Contextual Inspector */}
        <div className="hidden xl:flex xl:col-span-4 flex-col min-h-0 rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] overflow-hidden">
          {renderInspectorSection()}
        </div>
      </div>

      {/* BOTTOM MULTI-TRACK VISUAL TIMELINE DOCK */}
      <div className="shrink-0 xl:h-[225px] rounded-xl border border-[var(--cc-border)] bg-[var(--cc-panel)] flex flex-col overflow-hidden">
        {/* Timeline Toolbar */}
        <div className="px-3.5 py-2 border-b border-[var(--cc-border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 text-[12px]">
            <span className="font-semibold text-slate-900 dark:text-slate-100">Timeline</span>
            <span className="font-mono tabular text-[11.5px] text-slate-500">
              {slots.length} Adegan · {fmtDur(totalDurasi)}
            </span>

            {slots.length > 0 && (
              <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-[var(--cc-border)]">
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
                  className="w-20 cc-range"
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
                  title="Pas Layar (tampilkan seluruh adegan tanpa scroll horizontal)"
                  onClick={() => setFitTimeline((f) => !f)}
                  className={`h-6 px-2 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                    fitTimeline
                      ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                      : "text-slate-500 hover:bg-[var(--cc-elevated)]"
                  }`}
                >
                  <Maximize2 className="w-3 h-3" />
                  Pas Layar
                </button>
              </div>
            )}
          </div>

          {/* Active Slot Quick Controls & Micro-Hint */}
          {activeSlot && (
            <div className="flex items-center gap-2 text-[11.5px]">
              <span className="hidden md:inline text-[11px] text-slate-400 mr-1">
                Klik 1x: Putar · Klik 2x: Ganti klip
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Atur Titik Mulai & Durasi"
                  onClick={() => {
                    setTimeModalSlot(activeSlot);
                    setEditSumberMulai(activeSlot.sumber_mulai);
                    setEditDurasi(activeSlot.durasi);
                  }}
                  className="h-7 px-2 rounded-md border border-[var(--cc-border)] hover:bg-[var(--cc-elevated)] inline-flex items-center gap-1 font-medium cursor-pointer whitespace-nowrap"
                >
                  <Clock className="w-3 h-3" />
                  Waktu
                </button>
                <button
                  type="button"
                  title="Kunci / Buka Kunci (L)"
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
                  title="Hapus Slot"
                  onClick={() => handleDeleteSlot(activeSlot)}
                  className="h-7 w-7 rounded-md border border-[var(--cc-border)] text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Timeline Tracks Area */}
        {!slots.length ? (
          <div className="flex-1 p-6 flex flex-col items-center justify-center text-center text-[12px] text-slate-500">
            <span>
              Timeline masih kosong. Klik{" "}
              <strong className="text-slate-800 dark:text-slate-200">Buat Draft AI</strong> di
              bagian atas untuk menyusun klip secara otomatis.
            </span>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden flex flex-col select-none">
            <div
              className="flex-1 flex flex-col min-w-full relative"
              style={
                fitTimeline
                  ? { width: "100%" }
                  : { minWidth: `${Math.max(760, Math.round(slots.length * 145 * timelineZoom))}px` }
              }
            >
              {/* Timecode Ruler (click to seek) */}
              <div
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = (e.clientX - rect.left) / Math.max(rect.width, 1);
                  jumpTimelineToPct(ratio);
                }}
                className="h-6 pl-16 pr-2 border-b border-[var(--cc-border)] bg-[var(--cc-elevated)]/50 flex items-center justify-between text-[10px] font-mono tabular text-slate-400 cursor-pointer shrink-0"
              >
                {rulerTicks.map((tick, i) => (
                  <span key={i}>{tick}</span>
                ))}
              </div>

              {/* 3 Stacked Multi-Tracks + Playhead */}
              <div className="flex-1 relative flex flex-col justify-between p-1.5 gap-1">
                {/* Playhead Needle across track lane */}
                <div
                  className="pointer-events-none absolute top-0 bottom-0 left-16 right-2 z-20"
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
                <div className="flex items-center gap-1.5 h-6 shrink-0">
                  <div className="w-14 shrink-0 text-[10.5px] font-mono text-slate-400 text-right pr-1">
                    T · Teks
                  </div>
                  <div className="flex-1 flex gap-1 h-full min-w-0">
                    {slots.map((slot, idx) => {
                      const pct = Math.max(4, (slot.durasi / totalDurasi) * 100);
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
                          className={`h-full px-1.5 rounded border text-[10px] truncate text-left cursor-pointer transition-colors ${
                            hasHook
                              ? "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300 font-semibold"
                              : hasCta
                                ? "border-pink-500/40 bg-pink-500/12 text-pink-700 dark:text-pink-300 font-semibold"
                                : "border-[var(--cc-border)] bg-[var(--cc-elevated)]/60 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Track V1: Main Video Clips */}
                <div className="flex items-stretch gap-1.5 flex-1 min-h-0">
                  <div className="w-14 shrink-0 text-[10.5px] font-mono text-slate-400 text-right pr-1 flex items-center justify-end">
                    V1 · Klip
                  </div>
                  <div className="flex-1 flex gap-1 min-w-0 h-full">
                    {slots.map((slot, idx) => {
                      const pct = Math.max(4, (slot.durasi / totalDurasi) * 100);
                      const highlightedIdx =
                        playerMode === "full" && !fullUseFinal ? fullSlotIdx : selectedSlotIdx;
                      const selected = idx === highlightedIdx;
                      const isDropTarget = dragOverIdx === idx && dragFromIdx !== idx;
                      const role = roleAccentClass(slot.peran_alur);
                      return (
                        <div
                          key={slot.indeks}
                          draggable
                          title="Klik 1x: Putar adegan · Klik 2x: Ganti klip"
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
                          className={`group relative rounded-lg border overflow-hidden cursor-pointer flex flex-col justify-between transition-colors ${
                            role.bar
                          } ${
                            selected
                              ? "ring-2 ring-indigo-500"
                              : isDropTarget
                                ? "ring-2 ring-amber-400"
                                : "opacity-90 hover:opacity-100"
                          }`}
                        >
                          {/* Top 3px Role Stripe */}
                          <div className={`h-[3px] w-full shrink-0 ${role.stripe}`} />

                          <div className="px-2 py-1.5 flex items-center gap-2 min-w-0 flex-1">
                            <div className="relative w-7 h-11 rounded overflow-hidden bg-slate-900 shrink-0">
                              <img
                                src={`/api/thumb?proyek=${encodeURIComponent(
                                  proyekKey
                                )}&video_id=${slot.video_id}&t=${slot.sumber_mulai}`}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <div className="pointer-events-none absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Play className="w-3 h-3 text-white fill-current" />
                              </div>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1 text-[10px]">
                                <span className={`font-bold truncate ${role.text}`}>
                                  #{idx + 1} {role.label}
                                </span>
                                <span className="font-mono tabular opacity-80 shrink-0 flex items-center gap-0.5">
                                  {slot.terkunci && <Lock className="w-2.5 h-2.5 text-amber-500" />}
                                  {slot.durasi.toFixed(1)}s
                                </span>
                              </div>
                              <div className="text-[11px] font-medium truncate mt-0.5">
                                {slot.video_file}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Track A1/A2: Voice Over & BGM */}
                <div className="flex items-center gap-1.5 h-7 shrink-0">
                  <div className="w-14 shrink-0 text-[10.5px] font-mono text-slate-400 text-right pr-1">
                    A · Audio
                  </div>
                  <div className="flex-1 flex flex-col gap-0.5 h-full min-w-0">
                    <div className="h-4 rounded bg-emerald-500/12 border border-emerald-500/30 px-2 flex items-center justify-between text-[10px] text-emerald-700 dark:text-emerald-300 overflow-hidden">
                      <span className="inline-flex items-center gap-1 truncate font-medium">
                        <FileAudio className="w-3 h-3 shrink-0" />
                        {data?.media?.audio?.[0]?.file || "Voice Over"}
                      </span>
                      <span className="font-mono tabular shrink-0">{fmtDur(totalDurasi)}</span>
                    </div>
                    <div
                      className={`h-2.5 rounded px-2 flex items-center text-[9px] overflow-hidden ${
                        bgmAktif
                          ? "bg-indigo-500/15 border border-indigo-500/30 text-indigo-600 dark:text-indigo-300"
                          : "bg-[var(--cc-elevated)] text-slate-400 opacity-50"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 truncate">
                        <Music className="w-2.5 h-2.5 shrink-0" />
                        BGM {bgmAktif ? `(${Math.round(bgmVol * 100)}%)` : "Nonaktif"}
                      </span>
                    </div>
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
        onClose={() => setSwapModalSlot(null)}
        title={`Ganti Klip Adegan #${swapModalSlot ? swapModalSlot.indeks + 1 : ""}${
          swapModalSlot?.peran_alur ? ` · ${swapModalSlot.peran_alur}` : ""
        }`}
        subtitle={swapModalSlot?.teks_terjemahan || undefined}
        maxWidthClass="max-w-2xl"
      >
        {kandidatLoading ? (
          <div className="p-8 text-center text-[12.5px] text-slate-500">
            Mencari kandidat klip terbaik...
          </div>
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
                  <div className="inline-flex rounded-lg bg-[var(--cc-elevated)] p-0.5 border border-[var(--cc-border)]">
                    <button
                      type="button"
                      onClick={() => setKandidatTab("rekomendasi")}
                      className={`h-7 px-3 rounded-md text-[11.5px] font-medium cursor-pointer transition-colors ${
                        kandidatTab === "rekomendasi"
                          ? "bg-indigo-600 text-white"
                          : "text-[var(--cc-text-secondary)] hover:text-[var(--cc-text)]"
                      }`}
                    >
                      Rekomendasi ({kandidatAlternatif.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setKandidatTab("semua")}
                      className={`h-7 px-3 rounded-md text-[11.5px] font-medium cursor-pointer transition-colors ${
                        kandidatTab === "semua"
                          ? "bg-indigo-600 text-white"
                          : "text-[var(--cc-text-secondary)] hover:text-[var(--cc-text)]"
                      }`}
                    >
                      Semua Potongan ({kandidatSemua.length})
                    </button>
                  </div>

                  {uniqueVideoFiles.length > 1 && (
                    <select
                      value={kandidatVideoFilter}
                      onChange={(e) => setKandidatVideoFilter(e.target.value)}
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
                      Aktif sekarang: <strong className="text-[var(--cc-text)]">{swapModalSlot.video_file}</strong> @{" "}
                      <span className="font-mono">{swapModalSlot.sumber_mulai.toFixed(1)}s</span>
                    </span>
                    <span className="font-mono shrink-0">Butuh {swapModalSlot.durasi.toFixed(1)}s</span>
                  </div>
                )}

                {!filtered.length ? (
                  <div className="p-6 text-center text-[12px] text-slate-500">
                    Tidak ada potongan pada filter video yang dipilih.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto pr-1">
                    {filtered.map((k, i) => {
                      const scoreVal = typeof k.skor?.total === "number" ? k.skor.total : null;
                      return (
                        <button
                          key={`${k.video_id}_${k.sumber_mulai}_${i}`}
                          type="button"
                          onClick={() => handleSwapWithKandidat(k)}
                          className="flex items-start gap-3 p-2.5 rounded-lg border border-[var(--cc-border)] hover:border-indigo-500 hover:bg-[var(--cc-elevated)]/50 text-left transition-colors cursor-pointer"
                        >
                          <img
                            src={`/api/thumb?proyek=${encodeURIComponent(proyekKey)}&video_id=${
                              k.video_id
                            }&t=${k.sumber_mulai}`}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-12 h-20 rounded object-cover bg-slate-900 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[12px] font-semibold truncate flex-1">
                                {k.video_file}
                              </span>
                              {k.kategori_media && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold uppercase shrink-0 ${
                                    k.kategori_media === "detail"
                                      ? "bg-emerald-500/15 text-emerald-500"
                                      : k.kategori_media === "demo"
                                        ? "bg-amber-500/15 text-amber-500"
                                        : "bg-slate-500/15 text-slate-400"
                                  }`}
                                >
                                  {k.kategori_media}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400 mt-0.5">
                              <span>
                                Mulai {k.sumber_mulai.toFixed(1)}s · {k.sumber_durasi.toFixed(1)}s
                              </span>
                              {k.jenis_bidikan && k.jenis_bidikan !== "-" && (
                                <span className="px-1 rounded bg-[var(--cc-elevated)] text-[10px]">
                                  {k.jenis_bidikan}
                                </span>
                              )}
                              {scoreVal !== null && (
                                <span className="ml-auto text-indigo-400 font-semibold">
                                  {(scoreVal * 100).toFixed(0)}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 line-clamp-2 mt-1">{k.alasan}</div>
                          </div>
                        </button>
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
    </div>
  );
};
