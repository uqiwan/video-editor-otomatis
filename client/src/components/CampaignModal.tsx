import React, { useEffect, useState } from "react";
import { BookmarkPlus, ChevronDown, ChevronRight, Sparkles, Wand2, X } from "lucide-react";
import { api } from "../api";
import {
  COLOR_LOOK_OPTIONS,
  EDIT_STYLE_PRESETS,
  EFEK_LAYOUT_BUKTI_OPTIONS,
  recommendEditStylePreset,
  TRANSISI_GAYA_OPTIONS,
} from "../presets";
import type {
  CampaignSummary,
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
  ModeBingkai,
  PlatformTarget,
  ProjectTemplate,
  RitmeEditing,
  SubtitlePosisi,
  SubtitleUkuranPreset,
  TransisiGaya,
  WatermarkPosisi,
} from "../types";
import { Modal, ToggleSwitch } from "./UiPrimitives";

interface CampaignModalProps {
  open: boolean;
  editing: CampaignSummary | null;
  templates: ProjectTemplate[];
  onClose: () => void;
  onSaved: (campaign: CampaignSummary) => void;
  onTemplatesChanged: () => void;
  notify: (msg: string, tone?: "info" | "success" | "error") => void;
}

const PRESET_OPTIONS = [
  { value: "umum", label: "Umum / Serbaguna" },
  { value: "skincare", label: "Skincare & Kecantikan" },
  { value: "fashion", label: "Fashion & Aksesoris" },
  { value: "elektronik", label: "Elektronik & Gadget" },
  { value: "rumah", label: "Peralatan Rumah Tangga" },
  { value: "kesehatan", label: "Kesehatan & Suplemen" },
  { value: "kuliner", label: "Makanan & Minuman" },
];

export const CampaignModal: React.FC<CampaignModalProps> = ({
  open,
  editing,
  templates,
  onClose,
  onSaved,
  onTemplatesChanged,
  notify,
}) => {
  const [title, setTitle] = useState("");
  const [namaProduk, setNamaProduk] = useState("");
  const [preset, setPreset] = useState("umum");
  const [platformTarget, setPlatformTarget] = useState<PlatformTarget>("universal");
  const [gayaEdit, setGayaEdit] = useState<EditStylePreset>("problem_solusi");
  const [modeBingkai, setModeBingkai] = useState<ModeBingkai>("crop");
  const [hookText, setHookText] = useState("");
  const [ctaText, setCtaText] = useState("Cek produknya di tautan sekarang!");
  const [promoBadgeText, setPromoBadgeText] = useState("");

  // Progressive disclosure advanced fields
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [profilWarna, setProfilWarna] = useState<ColorLookPreset>("natural_crisp");
  const [transisiGaya, setTransisiGaya] = useState<TransisiGaya>("key_flash");
  const [efekVignette, setEfekVignette] = useState(true);
  const [voMastering, setVoMastering] = useState(true);
  const [varAntiDup, setVarAntiDup] = useState(false);
  const [hookWarna, setHookWarna] = useState<HookWarna>("merah");
  const [hookGaya, setHookGaya] = useState<HookGaya>("box_kontras");
  const [hookAnimasi, setHookAnimasi] = useState<HookAnimasi>("ketik_cepat");
  const [varHook, setVarHook] = useState(true);
  const [ctaJenis, setCtaJenis] = useState<CtaJenis>("produk");
  const [ctaGaya, setCtaGaya] = useState<CtaGaya>("center_spotlight");
  const [ctaPosisi, setCtaPosisi] = useState<CtaPosisi>("auto");
  const [ctaWarna, setCtaWarna] = useState<CtaWarnaTema>("emerald_trust");
  const [ctaIkon, setCtaIkon] = useState<CtaIkon>("auto");
  const [ctaAnimasi, setCtaAnimasi] = useState<CtaAnimasi>("slide_arrow");
  const [ctaSfxPreset, setCtaSfxPreset] = useState<CtaSfxPreset>("whoosh_click");
  const [ctaAlasan, setCtaAlasan] = useState("");
  const [varCta, setVarCta] = useState(true);
  const [ritme, setRitme] = useState<RitmeEditing>("standar");
  const [speedLift, setSpeedLift] = useState(1.05);
  const [bgmAktif, setBgmAktif] = useState(true);
  const [bgmVolume, setBgmVolume] = useState(0.22);
  const [sfxAktif, setSfxAktif] = useState(true);
  const [trimVo, setTrimVo] = useState(true);
  const [bisukanFootage, setBisukanFootage] = useState(true);
  const [subAktif, setSubAktif] = useState(true);
  const [subUkuran, setSubUkuran] = useState<SubtitleUkuranPreset>("sedang");
  const [subPosisi, setSubPosisi] = useState<SubtitlePosisi>("standar");
  const [fontGaya, setFontGaya] = useState<FontGaya>("tebal_modern");
  const [progressBar, setProgressBar] = useState(true);
  const [proofCallout, setProofCallout] = useState(true);
  const [watermarkText, setWatermarkText] = useState("");
  const [watermarkPosisi, setWatermarkPosisi] = useState<WatermarkPosisi>("kanan_atas");
  const [apWajib, setApWajib] = useState(false);
  const [apMinDetail, setApMinDetail] = useState(0);
  const [apMinDemo, setApMinDemo] = useState(0);
  const [apRasio, setApRasio] = useState(1.2);
  const [autoTrimEdgeBlur, setAutoTrimEdgeBlur] = useState(true);
  const [subHighlightBukti, setSubHighlightBukti] = useState(true);
  const [seamlessLoop, setSeamlessLoop] = useState(false);
  const [efekLayoutBukti, setEfekLayoutBukti] = useState<EfekLayoutBukti>("normal");
  const [efekSpotlightBukti, setEfekSpotlightBukti] = useState(false);
  const [customPresetId, setCustomPresetId] = useState("");
  const [customPresets, setCustomPresets] = useState<CustomEditPreset[]>([]);
  const [customPresetName, setCustomPresetName] = useState("");
  const [recommendReason, setRecommendReason] = useState("");

  const [tplName, setTplName] = useState("");
  const [saving, setSaving] = useState(false);

  const applyEditStylePreset = (presetId: EditStylePreset) => {
    setGayaEdit(presetId);
    setCustomPresetId("");
    if (presetId === "custom") return;
    const p = EDIT_STYLE_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setRitme(p.ritme_editing);
    setSpeedLift(p.pacing_speed_lift);
    setProfilWarna(p.profil_warna);
    setTransisiGaya(p.transisi_gaya);
    setEfekVignette(p.efek_vignette);
    setHookGaya(p.hook_gaya_teks);
    setHookAnimasi(p.hook_animasi_mode);
    setHookWarna(p.hook_warna_tekanan);
    setSubUkuran(p.subtitle_ukuran);
    setFontGaya(p.font_gaya);
    setCtaGaya(p.cta_gaya_visual);
    setCtaWarna(p.cta_warna_tema);
    setCtaAnimasi(p.cta_animasi);
    setCtaSfxPreset(p.cta_sfx_preset);
    setProgressBar(p.progress_bar_aktif);
    setProofCallout(p.proof_callout_aktif);
    setBgmAktif(p.bgm_aktif);
    setBgmVolume(p.bgm_volume);
    setSfxAktif(p.sfx_aktif);
    setVoMastering(p.vo_mastering);
  };

  const applySettings = (s: Partial<CampaignSummary>) => {
    if (s.gaya_edit) setGayaEdit(s.gaya_edit);
    if (s.profil_warna) setProfilWarna(s.profil_warna);
    if (s.transisi_gaya) setTransisiGaya(s.transisi_gaya);
    if (s.efek_vignette !== undefined) setEfekVignette(s.efek_vignette);
    if (s.vo_mastering !== undefined) setVoMastering(s.vo_mastering);
    if (s.promo_badge_text !== undefined) setPromoBadgeText(s.promo_badge_text || "");
    if (s.variasi_anti_duplikat !== undefined) setVarAntiDup(s.variasi_anti_duplikat);
    if (s.preset) setPreset(s.preset);
    if (s.platform_target) setPlatformTarget(s.platform_target);
    if (s.mode_bingkai) setModeBingkai(s.mode_bingkai);
    if (s.hook_text_default !== undefined) setHookText(s.hook_text_default || "");
    if (s.hook_warna_tekanan) setHookWarna(s.hook_warna_tekanan);
    if (s.hook_gaya_teks) setHookGaya(s.hook_gaya_teks);
    if (s.hook_animasi_mode) setHookAnimasi(s.hook_animasi_mode);
    if (s.variasi_strategi_hook !== undefined) setVarHook(s.variasi_strategi_hook);
    if (s.cta_text_default !== undefined) {
      setCtaText(s.cta_text_default || "Cek produknya di tautan sekarang!");
    }
    if (s.cta_jenis) setCtaJenis(s.cta_jenis);
    if (s.cta_gaya_visual) setCtaGaya(s.cta_gaya_visual);
    if (s.cta_posisi) setCtaPosisi(s.cta_posisi);
    if (s.cta_warna_tema) setCtaWarna(s.cta_warna_tema);
    if (s.cta_ikon) setCtaIkon(s.cta_ikon);
    if (s.cta_animasi) setCtaAnimasi(s.cta_animasi);
    if (s.cta_sfx_preset) setCtaSfxPreset(s.cta_sfx_preset);
    if (s.cta_alasan_default !== undefined) setCtaAlasan(s.cta_alasan_default || "");
    if (s.variasi_strategi_cta !== undefined) setVarCta(s.variasi_strategi_cta);
    if (s.ritme_editing) setRitme(s.ritme_editing);
    if (s.pacing_speed_lift !== undefined) setSpeedLift(Number(s.pacing_speed_lift));
    if (s.bgm_aktif !== undefined) setBgmAktif(s.bgm_aktif);
    if (s.bgm_volume !== undefined) setBgmVolume(Number(s.bgm_volume));
    if (s.sfx_aktif !== undefined) setSfxAktif(s.sfx_aktif);
    if (s.trim_hening_vo !== undefined) setTrimVo(s.trim_hening_vo);
    if (s.bisukan_audio_footage !== undefined) setBisukanFootage(s.bisukan_audio_footage);
    if (s.subtitle_aktif !== undefined) setSubAktif(s.subtitle_aktif);
    if (s.subtitle_ukuran) setSubUkuran(s.subtitle_ukuran);
    if (s.subtitle_posisi) setSubPosisi(s.subtitle_posisi);
    if (s.font_gaya) setFontGaya(s.font_gaya);
    if (s.progress_bar_aktif !== undefined) setProgressBar(s.progress_bar_aktif);
    if (s.proof_callout_aktif !== undefined) setProofCallout(s.proof_callout_aktif);
    if (s.watermark_text !== undefined) setWatermarkText(s.watermark_text || "");
    if (s.watermark_posisi) setWatermarkPosisi(s.watermark_posisi);
    if (s.autopair_wajib_detail_demo !== undefined) setApWajib(s.autopair_wajib_detail_demo);
    if (s.autopair_min_detail !== undefined) setApMinDetail(Number(s.autopair_min_detail));
    if (s.autopair_min_demo !== undefined) setApMinDemo(Number(s.autopair_min_demo));
    if (s.autopair_rasio_durasi !== undefined) setApRasio(Number(s.autopair_rasio_durasi));
    if (s.auto_trim_edge_blur !== undefined) setAutoTrimEdgeBlur(Boolean(s.auto_trim_edge_blur));
    if (s.subtitle_highlight_bukti !== undefined) {
      setSubHighlightBukti(Boolean(s.subtitle_highlight_bukti));
    }
    if (s.seamless_loop !== undefined) setSeamlessLoop(Boolean(s.seamless_loop));
    if (s.efek_layout_bukti) setEfekLayoutBukti(s.efek_layout_bukti);
    if (s.efek_spotlight_bukti !== undefined) {
      setEfekSpotlightBukti(Boolean(s.efek_spotlight_bukti));
    }
    if (s.custom_preset_id !== undefined) setCustomPresetId(s.custom_preset_id || "");
  };

  useEffect(() => {
    if (!open) return;
    setShowAdvanced(false);
    setTplName("");
    setCustomPresetName("");
    setRecommendReason("");
    api
      .listCustomPresets()
      .then((res) => setCustomPresets(res.presets || []))
      .catch(() => {});
    if (editing) {
      setTitle(editing.title || "");
      setNamaProduk(editing.nama_produk || "");
      setGayaEdit(editing.gaya_edit || "custom");
      setAutoTrimEdgeBlur(editing.auto_trim_edge_blur !== false);
      setSubHighlightBukti(editing.subtitle_highlight_bukti !== false);
      setSeamlessLoop(Boolean(editing.seamless_loop));
      setEfekLayoutBukti(editing.efek_layout_bukti || "normal");
      setEfekSpotlightBukti(Boolean(editing.efek_spotlight_bukti));
      setCustomPresetId(editing.custom_preset_id || "");
      applySettings(editing);
    } else {
      setTitle("");
      setNamaProduk("");
      setPreset("umum");
      setPlatformTarget("universal");
      setModeBingkai("crop");
      setHookText("");
      setCtaText("Cek produknya di tautan sekarang!");
      setPromoBadgeText("");
      setVarAntiDup(false);
      setAutoTrimEdgeBlur(true);
      setSubHighlightBukti(true);
      setSeamlessLoop(false);
      setEfekLayoutBukti("normal");
      setEfekSpotlightBukti(false);
      setCustomPresetId("");
      setVarHook(true);
      setCtaJenis("produk");
      setCtaPosisi("auto");
      setCtaIkon("auto");
      setCtaAlasan("");
      setVarCta(true);
      setTrimVo(true);
      setBisukanFootage(true);
      setSubAktif(true);
      setSubPosisi("standar");
      setWatermarkText("");
      setWatermarkPosisi("kanan_atas");
      setApWajib(false);
      setApMinDetail(0);
      setApMinDemo(0);
      setApRasio(1.2);
      applyEditStylePreset("problem_solusi");
    }
  }, [open, editing]);

  const applyCustomPresetItem = (cp: CustomEditPreset) => {
    setGayaEdit("custom");
    setCustomPresetId(cp.id);
    applySettings(cp.settings as Partial<CampaignSummary>);
    notify(`Preset '${cp.name}' diterapkan.`, "info");
  };

  const handleRecommendPreset = () => {
    const rec = recommendEditStylePreset({
      preset,
      namaProduk: namaProduk.trim() || title.trim(),
    });
    applyEditStylePreset(rec.preset_id);
    setRecommendReason(`${rec.nama}: ${rec.alasan}`);
    notify(`Rekomendasi: ${rec.nama}`, "info");
  };

  const handleSaveCustomPreset = async () => {
    if (!customPresetName.trim()) {
      notify("Masukkan nama preset gaya terlebih dahulu.", "error");
      return;
    }
    try {
      const saved = await api.saveCustomPreset({
        name: customPresetName.trim(),
        settings: {
          ritme_editing: ritme,
          pacing_speed_lift: speedLift,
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
          subtitle_ukuran: subUkuran,
          subtitle_posisi: subPosisi,
          font_gaya: fontGaya,
          cta_gaya_visual: ctaGaya,
          cta_warna_tema: ctaWarna,
          cta_animasi: ctaAnimasi,
          cta_sfx_preset: ctaSfxPreset,
          progress_bar_aktif: progressBar,
          proof_callout_aktif: proofCallout,
          bgm_aktif: bgmAktif,
          bgm_volume: bgmVolume,
          sfx_aktif: sfxAktif,
          vo_mastering: voMastering,
        },
      });
      setCustomPresets((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setCustomPresetId(saved.id);
      setGayaEdit("custom");
      setCustomPresetName("");
      notify(`Preset '${saved.name}' disimpan ke Preset Saya.`, "success");
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const handleDeleteCustomPreset = async (id: string) => {
    try {
      await api.deleteCustomPreset(id);
      setCustomPresets((prev) => prev.filter((p) => p.id !== id));
      if (customPresetId === id) setCustomPresetId("");
      notify("Preset kustom dihapus.", "info");
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const collectPayload = () => ({
    title: title.trim(),
    nama_produk: namaProduk.trim() || title.trim(),
    preset,
    platform_target: platformTarget,
    gaya_edit: gayaEdit,
    custom_preset_id: customPresetId,
    profil_warna: profilWarna,
    transisi_gaya: transisiGaya,
    efek_vignette: efekVignette,
    efek_layout_bukti: efekLayoutBukti,
    efek_spotlight_bukti: efekSpotlightBukti,
    seamless_loop: seamlessLoop,
    auto_trim_edge_blur: autoTrimEdgeBlur,
    subtitle_highlight_bukti: subHighlightBukti,
    vo_mastering: voMastering,
    promo_badge_text: promoBadgeText.trim(),
    variasi_anti_duplikat: varAntiDup,
    mode_bingkai: modeBingkai,
    hook_text_default: hookText.trim(),
    hook_warna_tekanan: hookWarna,
    hook_gaya_teks: hookGaya,
    hook_animasi_mode: hookAnimasi,
    variasi_strategi_hook: varHook,
    cta_text_default: ctaText.trim() || "Cek produknya di tautan sekarang!",
    cta_jenis: ctaJenis,
    cta_gaya_visual: ctaGaya,
    cta_posisi: ctaPosisi,
    cta_warna_tema: ctaWarna,
    cta_ikon: ctaIkon,
    cta_animasi: ctaAnimasi,
    cta_sfx_preset: ctaSfxPreset,
    cta_alasan_default: ctaAlasan.trim(),
    variasi_strategi_cta: varCta,
    ritme_editing: ritme,
    pacing_speed_lift: speedLift,
    bgm_aktif: bgmAktif,
    bgm_volume: bgmVolume,
    sfx_aktif: sfxAktif,
    trim_hening_vo: trimVo,
    bisukan_audio_footage: bisukanFootage,
    subtitle_aktif: subAktif,
    subtitle_ukuran: subUkuran,
    subtitle_posisi: subPosisi,
    font_gaya: fontGaya,
    progress_bar_aktif: progressBar,
    proof_callout_aktif: proofCallout,
    watermark_text: watermarkText.trim(),
    watermark_posisi: watermarkPosisi,
    autopair_wajib_detail_demo: apWajib,
    autopair_min_detail: apMinDetail,
    autopair_min_demo: apMinDemo,
    autopair_rasio_durasi: apRasio,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      notify("Nama Project wajib diisi.", "error");
      return;
    }
    setSaving(true);
    try {
      const payload = collectPayload();
      const saved = editing
        ? await api.updateCampaign(editing.id, payload)
        : await api.createCampaign(payload);
      notify(
        editing ? "Pengaturan project diperbarui." : `Project '${saved.title}' berhasil dibuat.`,
        "success"
      );
      onSaved(saved);
      onClose();
    } catch (err: any) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!tplName.trim()) {
      notify("Masukkan nama template terlebih dahulu.", "error");
      return;
    }
    try {
      await api.saveTemplate(tplName.trim(), { settings: collectPayload() });
      setTplName("");
      onTemplatesChanged();
      notify("Template pengaturan berhasil disimpan.", "success");
    } catch (err: any) {
      notify(err.message, "error");
    }
  };

  const activePresetDef = EDIT_STYLE_PRESETS.find((p) => p.id === gayaEdit);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit Project: ${editing.title}` : "Buat Project Baru"}
      subtitle="Pilih Preset Gaya Edit 1-klik, platform target, dan teks Hook/CTA. Parameter teknis tersedia di Pengaturan Lanjutan."
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[var(--cc-border-strong)] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.04] cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            form="campaign-modal-form"
            disabled={saving}
            className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-[12.5px] font-semibold text-white cursor-pointer"
          >
            {saving ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Buat Project"}
          </button>
        </>
      }
    >
      <form id="campaign-modal-form" onSubmit={handleSave} className="space-y-4">
        {!editing && templates.length > 0 && (
          <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-[var(--cc-border)] bg-[var(--cc-canvas)]">
            <span className="text-[12px] font-medium text-slate-600 dark:text-slate-300">
              Terapkan Template Tersimpan
            </span>
            <select
              defaultValue=""
              onChange={(e) => {
                const tpl = templates.find((t) => t.id === e.target.value);
                if (tpl) {
                  applySettings(tpl.settings as Partial<CampaignSummary>);
                  notify(`Template '${tpl.name}' diterapkan.`, "info");
                }
              }}
              className="h-8 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
            >
              <option value="">Pilih template...</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* 1. Core Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
              Nama Project <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Batch Serum Niacinamide Des"
              className="w-full h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px] focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
              Nama Produk
            </label>
            <input
              type="text"
              value={namaProduk}
              onChange={(e) => setNamaProduk(e.target.value)}
              placeholder="Contoh: Serum Brightening 30ml"
              className="w-full h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px] focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
              Kategori Produk
            </label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px]"
            >
              {PRESET_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
              Platform Target
            </label>
            <select
              value={platformTarget}
              onChange={(e) => setPlatformTarget(e.target.value as PlatformTarget)}
              className="w-full h-9 px-2.5 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px]"
            >
              <option value="universal">Universal (Mirroring Multi-Platform)</option>
              <option value="tiktok">TikTok</option>
              <option value="shopee">Shopee Video</option>
              <option value="reels">IG Reels</option>
              <option value="shorts">YT Shorts</option>
            </select>
          </div>
        </div>

        {/* 2. 1-Click Edit Style Presets */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[12px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
              Preset Gaya Edit (1-Klik)
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleRecommendPreset}
                className="h-6 px-2 rounded border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-[11px] font-medium text-indigo-700 dark:text-indigo-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Wand2 className="w-3 h-3" />
                Rekomendasi Preset
              </button>
              <button
                type="button"
                onClick={() => {
                  setGayaEdit("custom");
                  setCustomPresetId("");
                }}
                className={`h-6 px-2 rounded border text-[11px] font-medium cursor-pointer transition-colors ${
                  gayaEdit === "custom" && !customPresetId
                    ? "border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 font-semibold"
                    : "border-[var(--cc-border)] text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
                }`}
              >
                Kustom
              </button>
            </div>
          </div>
          {recommendReason && (
            <div className="px-2.5 py-1.5 rounded-md border border-indigo-500/25 bg-indigo-500/8 text-[11px] text-indigo-700 dark:text-indigo-200">
              {recommendReason}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {EDIT_STYLE_PRESETS.map((p) => {
              const active = gayaEdit === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyEditStylePreset(p.id)}
                  className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? "border-indigo-500 bg-indigo-500/14 ring-1 ring-indigo-500/40"
                      : "border-[var(--cc-border)] bg-[var(--cc-canvas)] hover:border-[var(--cc-border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[12px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {p.nama}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--cc-elevated)] text-[10px] font-medium text-slate-500 dark:text-slate-300 shrink-0">
                      {p.badge}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-snug">
                    {p.deskripsi}
                  </div>
                </button>
              );
            })}
          </div>
          {customPresets.length > 0 && (
            <div className="pt-1 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Preset Saya ({customPresets.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {customPresets.map((cp) => {
                  const isActive = customPresetId === cp.id && gayaEdit === "custom";
                  return (
                    <div
                      key={cp.id}
                      className={`inline-flex items-center rounded-md border text-[11.5px] transition-colors ${
                        isActive
                          ? "border-indigo-500 bg-indigo-500/14 text-indigo-700 dark:text-indigo-200 font-semibold"
                          : "border-[var(--cc-border)] bg-[var(--cc-canvas)] text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => applyCustomPresetItem(cp)}
                        className="px-2.5 py-1 cursor-pointer"
                      >
                        {cp.name}
                      </button>
                      <button
                        type="button"
                        title="Hapus preset saya"
                        onClick={() => void handleDeleteCustomPreset(cp.id)}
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

        {/* 3. Hook & CTA Core Text */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
              Teks Hook Default (Opsional)
            </label>
            <input
              type="text"
              value={hookText}
              onChange={(e) => setHookText(e.target.value)}
              placeholder="Kosongkan untuk otomatis dari skrip"
              className="w-full h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[12px] font-semibold text-slate-700 dark:text-slate-300">
              Teks CTA Default
            </label>
            <input
              type="text"
              value={ctaText}
              onChange={(e) => setCtaText(e.target.value)}
              placeholder="Cek produknya di tautan sekarang!"
              className="w-full h-9 px-3 rounded-lg border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12.5px]"
            />
          </div>
        </div>

        {/* Collapsible Progressive Disclosure */}
        <div className="border border-[var(--cc-border)] rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left bg-[var(--cc-canvas)] hover:bg-slate-100/70 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <div>
              <div className="text-[12.5px] font-semibold text-slate-800 dark:text-slate-200">
                Pengaturan Lanjutan (Efek Visual, Audio, Hook/CTA & Anti-Duplikasi)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Gaya: {activePresetDef ? activePresetDef.nama : "Kustom"} · Warna:{" "}
                {COLOR_LOOK_OPTIONS.find((c) => c.value === profilWarna)?.label || profilWarna} ·
                VO Master: {voMastering ? "Aktif" : "Mati"} · Anti-Dup:{" "}
                {varAntiDup ? "Aktif" : "Mati"}
              </div>
            </div>
            {showAdvanced ? (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {showAdvanced && (
            <div className="p-4 space-y-4 border-t border-[var(--cc-border)]">
              {/* Visual Look, Transition, Frame Mode & Mid-Roll Badge */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Look Warna Video
                  </label>
                  <select
                    value={profilWarna}
                    onChange={(e) => setProfilWarna(e.target.value as ColorLookPreset)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    {COLOR_LOOK_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label} — {c.hint}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Transisi Segmen Kunci
                  </label>
                  <select
                    value={transisiGaya}
                    onChange={(e) => setTransisiGaya(e.target.value as TransisiGaya)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    {TRANSISI_GAYA_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Badge Promo Tengah Video (Mid-Roll Trust)
                  </label>
                  <input
                    type="text"
                    value={promoBadgeText}
                    onChange={(e) => setPromoBadgeText(e.target.value)}
                    placeholder="Contoh: BEST SELLER · BAHAN ADEM (kosongkan = otomatis)"
                    maxLength={40}
                    className="w-full h-8 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Mode Bingkai 9:16
                  </label>
                  <select
                    value={modeBingkai}
                    onChange={(e) => setModeBingkai(e.target.value as ModeBingkai)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="crop">Penuh (Crop 9:16)</option>
                    <option value="blur">Latar Blur</option>
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Efek Layout Segmen Bukti
                  </label>
                  <select
                    value={efekLayoutBukti}
                    onChange={(e) => setEfekLayoutBukti(e.target.value as EfekLayoutBukti)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    {EFEK_LAYOUT_BUKTI_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} — {opt.hint}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Ritme & Audio */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Ritme Potongan
                  </label>
                  <select
                    value={ritme}
                    onChange={(e) => setRitme(e.target.value as RitmeEditing)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="santai">Santai</option>
                    <option value="standar">Standar</option>
                    <option value="cepat">Cepat</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Kecepatan (1.0–1.25x)
                  </label>
                  <input
                    type="number"
                    min={1.0}
                    max={1.25}
                    step={0.05}
                    value={speedLift}
                    onChange={(e) => setSpeedLift(Number(e.target.value))}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Volume BGM
                  </label>
                  <input
                    type="number"
                    min={0.05}
                    max={0.6}
                    step={0.02}
                    value={bgmVolume}
                    onChange={(e) => setBgmVolume(Number(e.target.value))}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px] font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Warna Aksen Hook
                  </label>
                  <select
                    value={hookWarna}
                    onChange={(e) => setHookWarna(e.target.value as HookWarna)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="kuning">Kuning</option>
                    <option value="merah">Merah</option>
                  </select>
                </div>
              </div>

              {/* Hook & CTA style */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Gaya Kotak Hook
                  </label>
                  <select
                    value={hookGaya}
                    onChange={(e) => setHookGaya(e.target.value as HookGaya)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="box_kontras">Box Kontras</option>
                    <option value="outline">Outline Tebal</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Animasi Hook
                  </label>
                  <select
                    value={hookAnimasi}
                    onChange={(e) => setHookAnimasi(e.target.value as HookAnimasi)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="instant_pop">Instant Pop</option>
                    <option value="ketik_cepat">Ketik Cepat</option>
                    <option value="statis">Statis</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Tujuan CTA
                  </label>
                  <select
                    value={ctaJenis}
                    onChange={(e) => setCtaJenis(e.target.value as CtaJenis)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="produk">Produk / Tautan (Universal)</option>
                    <option value="promo">Promo / Diskon</option>
                    <option value="follow">Follow / Simpan</option>
                    <option value="komentar">Komentar / Diskusi</option>
                    <option value="keranjang">Keranjang (Khusus Toko)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Gaya Visual CTA
                  </label>
                  <select
                    value={ctaGaya}
                    onChange={(e) => setCtaGaya(e.target.value as CtaGaya)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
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

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Posisi CTA
                  </label>
                  <select
                    value={ctaPosisi}
                    onChange={(e) => setCtaPosisi(e.target.value as CtaPosisi)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="auto">Otomatis (Anti-Tabrak)</option>
                    <option value="atas">Atas</option>
                    <option value="tengah">Tengah</option>
                    <option value="bawah">Bawah</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Tema Warna CTA
                  </label>
                  <select
                    value={ctaWarna}
                    onChange={(e) => setCtaWarna(e.target.value as CtaWarnaTema)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="neutral_contrast">Netral Kontras</option>
                    <option value="dark_glass">Dark Glass</option>
                    <option value="emerald_trust">Emerald Trust</option>
                    <option value="coral_amber">Coral Promo</option>
                    <option value="gold_accent">Gold Accent</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Ikon CTA
                  </label>
                  <select
                    value={ctaIkon}
                    onChange={(e) => setCtaIkon(e.target.value as CtaIkon)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="auto">Otomatis</option>
                    <option value="bag">Tas Belanja</option>
                    <option value="link">Tautan / Link</option>
                    <option value="tag">Label Promo</option>
                    <option value="tap">Jari Tap</option>
                    <option value="follow">Follow Akun</option>
                    <option value="comment">Komentar</option>
                    <option value="cart">Keranjang Netral</option>
                    <option value="none">Tanpa Ikon</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Animasi & Suara CTA
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={ctaAnimasi}
                      onChange={(e) => setCtaAnimasi(e.target.value as CtaAnimasi)}
                      title="Animasi CTA"
                      className="w-full h-8 px-1.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                    >
                      <option value="shimmer_pop">Shimmer Pop</option>
                      <option value="tap_pulse">Tap Pulse</option>
                      <option value="slide_arrow">Slide Masuk</option>
                      <option value="halo_pulse">Halo Pulse</option>
                      <option value="statis">Statis</option>
                    </select>
                    <select
                      value={ctaSfxPreset}
                      onChange={(e) => setCtaSfxPreset(e.target.value as CtaSfxPreset)}
                      title="Efek Suara CTA"
                      className="w-full h-8 px-1.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[11.5px]"
                    >
                      <option value="whoosh_click">Whoosh+Klik</option>
                      <option value="ting_pop">Ting+Pop</option>
                      <option value="promo_sparkle">Sparkle</option>
                      <option value="silent">Senyap</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                  Subteks / Alasan CTA Default (Opsional)
                </label>
                <input
                  type="text"
                  value={ctaAlasan}
                  onChange={(e) => setCtaAlasan(e.target.value)}
                  placeholder="Contoh: MUMPUNG PROMO & STOK TERSEDIA"
                  maxLength={48}
                  className="w-full h-8 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                />
              </div>

              {/* Subtitle & Watermark */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Ukuran Subtitle
                  </label>
                  <select
                    value={subUkuran}
                    onChange={(e) => setSubUkuran(e.target.value as SubtitleUkuranPreset)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="kecil">Kecil</option>
                    <option value="sedang">Sedang</option>
                    <option value="besar">Besar</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Posisi Subtitle
                  </label>
                  <select
                    value={subPosisi}
                    onChange={(e) => setSubPosisi(e.target.value as SubtitlePosisi)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="bawah">Bawah</option>
                    <option value="standar">Standar</option>
                    <option value="agak_atas">Agak Atas</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Teks Watermark
                  </label>
                  <input
                    type="text"
                    value={watermarkText}
                    onChange={(e) => setWatermarkText(e.target.value)}
                    placeholder="@toko_anda"
                    maxLength={32}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-medium text-slate-600 dark:text-slate-400">
                    Posisi Watermark
                  </label>
                  <select
                    value={watermarkPosisi}
                    onChange={(e) => setWatermarkPosisi(e.target.value as WatermarkPosisi)}
                    className="w-full h-8 px-2 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  >
                    <option value="kiri_atas">Kiri Atas</option>
                    <option value="kanan_atas">Kanan Atas</option>
                    <option value="bawah_kanan">Bawah Kanan</option>
                  </select>
                </div>
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[var(--cc-border)]">
                {[
                  { label: "Auto-Mastering VO (-14 LUFS)", checked: voMastering, set: setVoMastering },
                  { label: "Auto-Trim Klip Goyang/Blur", checked: autoTrimEdgeBlur, set: setAutoTrimEdgeBlur },
                  { label: "Highlight Kata Kunci Subtitle", checked: subHighlightBukti, set: setSubHighlightBukti },
                  { label: "Spotlight Produk pada Bukti", checked: efekSpotlightBukti, set: setEfekSpotlightBukti },
                  { label: "Mode Seamless Loop", checked: seamlessLoop, set: setSeamlessLoop },
                  { label: "Vignette Fokus Hook/CTA", checked: efekVignette, set: setEfekVignette },
                  { label: "Anti-Duplikasi Multi-Akun", checked: varAntiDup, set: setVarAntiDup },
                  { label: "Subtitle Otomatis", checked: subAktif, set: setSubAktif },
                  { label: "BGM Aktif", checked: bgmAktif, set: setBgmAktif },
                  { label: "Efek Suara (SFX)", checked: sfxAktif, set: setSfxAktif },
                  { label: "Trim Hening VO", checked: trimVo, set: setTrimVo },
                  { label: "Bisukan Audio Footage", checked: bisukanFootage, set: setBisukanFootage },
                  { label: "Progress Bar Atas", checked: progressBar, set: setProgressBar },
                  { label: "Badge Bukti", checked: proofCallout, set: setProofCallout },
                  { label: "Variasi Hook Batch", checked: varHook, set: setVarHook },
                  { label: "Variasi CTA Batch", checked: varCta, set: setVarCta },
                  { label: "Wajib Detail + Demo", checked: apWajib, set: setApWajib },
                ].map((item) => (
                  <ToggleSwitch
                    key={item.label}
                    checked={item.checked}
                    onChange={item.set}
                    label={item.label}
                  />
                ))}
              </div>

              {/* Save as custom preset or template inline */}
              <div className="pt-2 border-t border-[var(--cc-border)] space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customPresetName}
                    onChange={(e) => setCustomPresetName(e.target.value)}
                    placeholder="Nama preset gaya saya (opsional)"
                    className="flex-1 h-8 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveCustomPreset()}
                    className="h-8 px-3 rounded-md border border-indigo-500/35 bg-indigo-500/12 text-[12px] font-medium text-indigo-700 dark:text-indigo-200 inline-flex items-center gap-1.5 hover:bg-indigo-500/20 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Simpan Preset Saya
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="Nama template project baru (opsional)"
                    className="flex-1 h-8 px-2.5 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-elevated)] text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={handleSaveTemplate}
                    className="h-8 px-3 rounded-md border border-[var(--cc-border-strong)] bg-[var(--cc-panel)] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--cc-elevated)] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5 text-indigo-500" />
                    Simpan Template
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
};
