import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  FOLDER_UTAMA,
  buatKonfigurasiDefault,
  terapkanPresetGayaEdit,
} from "./config.js";
import {
  buildLibx264EncoderConfig,
  buatSfx,
  cariBgm,
  deteksiInfoVideo,
  deteksiKapabilitasFfmpeg,
  jalankanPerintah,
  kumpulkanSfxTransisi,
  markVideoToolboxUnavailable,
  pilihEncoderVideo,
  siapkanSfxOverlay,
  ukurLoudnessEbur128,
  ukurLoudnessTwoPass,
} from "./ffmpeg.js";
import { renderCtaOverlayAssets } from "./cta_renderer.js";
import {
  bangunFileAss,
  bangunFilterOverlayVideo,
  hitungRencanaOverlay,
} from "./overlay.js";
import {
  muatRencana,
  pathOutputProyek,
  simpanRencana,
} from "./project.js";
import type {
  ColorLookPreset,
  CtaAnimasi,
  CtaGayaVisual,
  CtaIkon,
  CtaJenis,
  CtaPosisi,
  CtaSfxPreset,
  CtaWarnaTema,
  EditStylePreset,
  EfekLayoutBukti,
  InfoProyek,
  InfoVideo,
  KandidatAlternatif,
  KonfigurasiData,
  LoudnessInfo,
  PlatformTarget,
  Rencana,
  StrategiCta,
  StrategiHook,
  TransisiGaya,
  ValidasiResult,
} from "./types.js";

const URUTAN_PERAN_BAKU: Record<string, number> = {
  Hook: 0,
  Masalah: 1,
  Solusi: 2,
  Bukti: 3,
  Keinginan: 4,
  CTA: 5,
};

export function cfgDariRencana(
  rencana: Rencana,
  override?: KonfigurasiData | null
): KonfigurasiData {
  if (override) return { ...override };
  return buatKonfigurasiDefault(rencana.pengaturan || {});
}

function infoProyekDariRencana(rencana: Rencana): InfoProyek {
  const prod = rencana.produk || ({} as any);
  return {
    folder: path.dirname(path.resolve(rencana.audio || ".")),
    nama: String(rencana.proyek || "proyek"),
    nama_produk: prod.nama_produk || null,
    kategori_produk: prod.kategori_produk || null,
    daftar_bukti: Array.isArray(prod.daftar_bukti) ? [...prod.daftar_bukti] : [],
    hook_text: prod.hook_text || null,
    cta_text: prod.cta_text || null,
    cta_alasan: prod.cta_alasan || null,
    bahasa: null,
    pengaturan: { ...(rencana.pengaturan || {}) },
    sumber_config: null,
    preset: prod.preset || null,
    hook_varian: Array.isArray(prod.hook_varian) ? [...prod.hook_varian] : [],
    strategi_hook: prod.strategi_hook || null,
    strategi_cta: prod.strategi_cta || null,
  };
}

export function rehitungTimelineSlot(rencana: Rencana, cfg: KonfigurasiData): void {
  const slots = rencana.slot;
  if (!slots.length) {
    throw new Error("rencana.json harus memiliki minimal 1 slot.");
  }

  const durAudio = Number(rencana.durasi_audio);
  let t = 0;
  slots.forEach((s, i) => {
    s.indeks = i;
    let mulaiBaru: number;
    let akhirBaru: number;
    if (i === slots.length - 1) {
      mulaiBaru = Number(t.toFixed(6));
      akhirBaru = Number(durAudio.toFixed(6));
    } else {
      const dur = Math.max(0.25, Number(s.durasi));
      mulaiBaru = Number(t.toFixed(6));
      akhirBaru = Number((t + dur).toFixed(6));
    }

    const mulaiLama = Number(s.mulai ?? mulaiBaru);
    const geser = mulaiBaru - mulaiLama;
    if (Math.abs(geser) > 1e-4 && Array.isArray(s.kata)) {
      for (const kw of s.kata) {
        if (kw && typeof kw.mulai === "number" && typeof kw.akhir === "number") {
          kw.mulai = Number(Math.max(0, kw.mulai + geser).toFixed(4));
          kw.akhir = Number(Math.max(kw.mulai + 0.04, kw.akhir + geser).toFixed(4));
        }
      }
    }

    s.mulai = mulaiBaru;
    s.akhir = akhirBaru;
    s.durasi = Number((akhirBaru - mulaiBaru).toFixed(6));

    const srcDur = Math.max(0.1, Number(s.sumber_durasi || s.durasi));
    s.faktor_slowmo = Number(
      Math.min(cfg.slowmo_maks, Math.max(1.0, s.durasi / srcDur)).toFixed(6)
    );
    t = akhirBaru;
  });

  rencana.ringkasan = rencana.ringkasan || {};
  rencana.ringkasan.jumlah_slot = slots.length;
  rencana.ringkasan.durasi_total = Number(
    slots.reduce((acc, x) => acc + Number(x.durasi), 0).toFixed(6)
  );

  const info = infoProyekDariRencana(rencana);
  const ovLama: Record<string, any> = { ...(rencana.overlay || {}) };
  const cfgLokal = { ...cfg };
  if ("hook_aktif" in ovLama) cfgLokal.hook_text_aktif = Boolean(ovLama.hook_aktif);
  if ("cta_aktif" in ovLama) cfgLokal.cta_aktif = Boolean(ovLama.cta_aktif);
  if ("subtitle_aktif" in ovLama) cfgLokal.subtitle_aktif = Boolean(ovLama.subtitle_aktif);
  if ("progress_bar_aktif" in ovLama) cfgLokal.retention_progress_bar = Boolean(ovLama.progress_bar_aktif);
  if ("proof_callout_aktif" in ovLama) cfgLokal.retention_proof_callout = Boolean(ovLama.proof_callout_aktif);
  if ("cta_alasan_aktif" in ovLama) cfgLokal.cta_alasan_aktif = Boolean(ovLama.cta_alasan_aktif);
  if (ovLama.cta_gaya_visual) cfgLokal.cta_gaya_visual = ovLama.cta_gaya_visual;
  if (ovLama.cta_posisi) cfgLokal.cta_posisi = ovLama.cta_posisi;
  if (ovLama.cta_warna_tema) cfgLokal.cta_warna_tema = ovLama.cta_warna_tema;
  if (ovLama.cta_ikon) cfgLokal.cta_ikon = ovLama.cta_ikon;
  if (ovLama.cta_animasi) cfgLokal.cta_animasi = ovLama.cta_animasi;
  if (ovLama.cta_sfx_preset) cfgLokal.cta_sfx_preset = ovLama.cta_sfx_preset;
  if (
    ovLama.cta_sumber === "manual" &&
    (ovLama.cta_jenis === "produk" ||
      ovLama.cta_jenis === "promo" ||
      ovLama.cta_jenis === "follow" ||
      ovLama.cta_jenis === "komentar" ||
      ovLama.cta_jenis === "keranjang")
  ) {
    cfgLokal.cta_jenis = ovLama.cta_jenis;
  }
  if (ovLama.hook_warna_tekanan) cfgLokal.hook_warna_tekanan = ovLama.hook_warna_tekanan;
  if (ovLama.hook_animasi_mode) cfgLokal.hook_animasi_mode = ovLama.hook_animasi_mode;
  if (ovLama.hook_gaya_teks) cfgLokal.hook_gaya_teks = ovLama.hook_gaya_teks;
  if (ovLama.strategi_hook) {
    cfgLokal.strategi_hook = ovLama.strategi_hook;
    info.strategi_hook = ovLama.strategi_hook;
  }
  if (ovLama.strategi_cta) {
    cfgLokal.strategi_cta = ovLama.strategi_cta;
    info.strategi_cta = ovLama.strategi_cta;
  }
  if (typeof ovLama.subtitle_ukuran_font === "number") {
    cfgLokal.subtitle_ukuran_font = ovLama.subtitle_ukuran_font;
  }
  if (ovLama.subtitle_posisi) cfgLokal.subtitle_posisi = ovLama.subtitle_posisi;
  if (ovLama.font_gaya) cfgLokal.font_gaya = ovLama.font_gaya;
  if (typeof ovLama.watermark_text === "string") cfgLokal.watermark_text = ovLama.watermark_text;
  if (ovLama.watermark_posisi) cfgLokal.watermark_posisi = ovLama.watermark_posisi;
  if (typeof ovLama.watermark_opasitas === "number") cfgLokal.watermark_opasitas = ovLama.watermark_opasitas;
  if (ovLama.gaya_edit) cfgLokal.gaya_edit = ovLama.gaya_edit;
  if (ovLama.profil_warna) cfgLokal.profil_warna = ovLama.profil_warna;
  if (ovLama.transisi_gaya) cfgLokal.transisi_gaya = ovLama.transisi_gaya;
  if (typeof ovLama.efek_vignette === "boolean") cfgLokal.efek_vignette = ovLama.efek_vignette;
  if (typeof ovLama.vo_mastering === "boolean") cfgLokal.vo_mastering = ovLama.vo_mastering;
  if (typeof ovLama.promo_badge_text === "string") cfgLokal.promo_badge_text = ovLama.promo_badge_text;
  if (typeof ovLama.variasi_anti_duplikat === "boolean") {
    cfgLokal.variasi_anti_duplikat = ovLama.variasi_anti_duplikat;
  }
  if (typeof ovLama.seamless_loop === "boolean") {
    cfgLokal.seamless_loop = ovLama.seamless_loop;
  }
  if (typeof ovLama.subtitle_highlight_bukti === "boolean") {
    cfgLokal.subtitle_highlight_bukti = ovLama.subtitle_highlight_bukti;
  }
  if (
    ovLama.efek_layout_bukti === "normal" ||
    ovLama.efek_layout_bukti === "pip_bukti" ||
    ovLama.efek_layout_bukti === "split_before_after"
  ) {
    cfgLokal.efek_layout_bukti = ovLama.efek_layout_bukti;
  }
  if (typeof ovLama.efek_spotlight_bukti === "boolean") {
    cfgLokal.efek_spotlight_bukti = ovLama.efek_spotlight_bukti;
  }

  const ovBaru = hitungRencanaOverlay(info, slots, durAudio, cfgLokal, {
    ctaManual: ovLama.cta_sumber === "manual",
  });
  if (ovLama.bgm_file) ovBaru.bgm_file = ovLama.bgm_file;
  if (typeof ovLama.bgm_start_offset === "number") ovBaru.bgm_start_offset = ovLama.bgm_start_offset;
  if (
    ovLama.cta_sumber === "manual" &&
    (ovLama.cta_jenis === "produk" ||
      ovLama.cta_jenis === "promo" ||
      ovLama.cta_jenis === "follow" ||
      ovLama.cta_jenis === "komentar" ||
      ovLama.cta_jenis === "keranjang")
  ) {
    ovBaru.cta_jenis = ovLama.cta_jenis;
    ovBaru.cta_sumber = "manual";
  }
  rencana.overlay = ovBaru;

  slots.forEach((s, i) => {
    s.overlay = s.overlay || { hook_text: null, cta_text: null, subtitle: null };
    s.overlay.hook_text =
      ovBaru.hook_aktif && s.mulai < ovBaru.hook_akhir ? ovBaru.hook_text : null;
    s.overlay.cta_text =
      ovBaru.cta_aktif && (i === slots.length - 1 || s.peran_alur === "CTA")
        ? ovBaru.cta_text
        : null;
    s.overlay.subtitle = ovBaru.subtitle_aktif ? s.teks_asli : null;
  });
}

export function validasiSinkronDanAlur(rencana: Rencana): ValidasiResult {
  const slots = rencana.slot || [];
  const durAudio = Number(rencana.durasi_audio || 0);
  const totalSlot = slots.reduce((acc, s) => acc + Number(s.durasi || 0), 0);
  const selisih = Math.abs(totalSlot - durAudio);

  let kontinu = true;
  let tEks = 0;
  for (const s of slots) {
    if (Math.abs(Number(s.mulai || 0) - tEks) > 0.02) {
      kontinu = false;
      break;
    }
    tEks = Number(s.akhir || 0);
  }

  const ov = rencana.overlay;
  const outro = Number(ov?.outro_detik || 0);
  const fps = Math.max(1, Number(rencana.pengaturan?.fps || 30));
  const frameTol = 1 / fps + 0.03;
  const durTotalOv = Number(ov?.durasi_video_total || durAudio + outro);
  const sinkronOutro =
    durTotalOv + 0.005 >= durAudio + outro &&
    Math.abs(durTotalOv - (durAudio + outro)) <= frameTol;
  const sinkron = Boolean(slots.length) && selisih <= frameTol && kontinu && sinkronOutro;

  const peringatan: string[] = [];
  if (!sinkron) {
    peringatan.push(
      `Durasi slot (${totalSlot.toFixed(2)}s) belum sinkron dengan audio (${durAudio.toFixed(2)}s).`
    );
  }
  if (slots.length) {
    if (slots[0].peran_alur && slots[0].peran_alur !== "Hook") {
      peringatan.push(
        `Urutan alur: slot pertama sebaiknya 'Hook', saat ini '${slots[0].peran_alur}'.`
      );
    }
    if (slots.length > 1 && slots[slots.length - 1].peran_alur && !["CTA", "Keinginan"].includes(slots[slots.length - 1].peran_alur!)) {
      peringatan.push(
        `Urutan alur: slot terakhir sebaiknya 'CTA', saat ini '${slots[slots.length - 1].peran_alur}'.`
      );
    }
    let urutanMaks = -1;
    slots.forEach((s, i) => {
      const peran = String(s.peran_alur || "");
      const rank = URUTAN_PERAN_BAKU[peran];
      if (rank !== undefined) {
        if (rank < urutanMaks) {
          peringatan.push(
            `Urutan alur kurang tepat di slot ${i + 1} ('${peran}' muncul setelah bagian berikutnya).`
          );
        }
        urutanMaks = Math.max(urutanMaks, rank);
      }
    });
  }

  const ringkasan = (rencana.ringkasan || {}) as Record<string, any>;
  if (typeof ringkasan.transkrip_peringatan === "string" && ringkasan.transkrip_peringatan.trim()) {
    peringatan.push(ringkasan.transkrip_peringatan.trim());
  }

  const hookSlots = slots.filter((s) => s.peran_alur === "Hook");
  const hookDur = hookSlots.reduce((acc, s) => acc + Number(s.durasi || 0), 0);
  const strategiHook: StrategiHook =
    (ov?.strategi_hook as StrategiHook) ||
    ((rencana.produk as any)?.strategi_hook as StrategiHook) ||
    (rencana.pengaturan?.strategi_hook as StrategiHook) ||
    "auto";
  let hookSkor = 0;
  const hookCatatan: string[] = [];

  if (hookSlots.length >= 2) {
    hookSkor += 25;
  } else if (hookSlots.length === 1 && hookDur <= 1.8) {
    hookSkor += 18;
  } else {
    hookCatatan.push("Hook terlalu panjang tanpa pergantian klip (disarankan <= 1.5d atau >= 2 klip pembuka).");
  }

  if (hookSlots.length >= 2) {
    const sameVid = hookSlots[0].video_id === hookSlots[1].video_id;
    const sameShot =
      hookSlots[0].jenis_bidikan && hookSlots[0].jenis_bidikan === hookSlots[1].jenis_bidikan;
    if (!sameVid && !sameShot) {
      hookSkor += 25;
    } else if (!sameVid || !sameShot) {
      hookSkor += 16;
      hookCatatan.push("Kontras pembuka bisa ditingkatkan dengan beda sumber klip dan tipe bidikan.");
    } else {
      hookSkor += 6;
      hookCatatan.push("Dua adegan pembuka memakai sumber video & tipe bidikan yang sama.");
    }
  } else if (hookSlots.length === 1) {
    hookSkor += 12;
  }

  const gerakAwal = Number(hookSlots[0]?.skor?.gerakan ?? 0.5);
  if (gerakAwal >= 0.45) {
    hookSkor += 25;
  } else if (gerakAwal >= 0.3) {
    hookSkor += 15;
    hookCatatan.push("Gerakan klip pertama agak tenang; pertimbangkan klip aksi/pemakaian.");
  } else {
    hookSkor += 5;
    hookCatatan.push("Klip pembuka terlalu statis.");
  }

  const hookText = String(ov?.hook_text || "").trim();
  const hookKata = hookText ? hookText.split(/\s+/).filter(Boolean).length : 0;
  if (ov?.hook_aktif && hookKata >= 2 && hookKata <= 8) {
    hookSkor += 25;
  } else if (ov?.hook_aktif && hookKata > 0) {
    hookSkor += 14;
    hookCatatan.push("Judul pembuka idealnya 2-8 kata singkat agar terbaca dalam sekejap.");
  } else {
    hookCatatan.push("Judul pembuka nonaktif atau belum terisi.");
  }

  const hookStatus: "kuat" | "cukup" | "lemah" =
    hookSkor >= 80 ? "kuat" : hookSkor >= 55 ? "cukup" : "lemah";

  const durs = slots.map((s) => Math.max(0.1, Number(s.durasi || 0)));
  const avgCut = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : 0;
  const maxCut = durs.length ? Math.max(...durs) : 0;
  let retSkor = 0;
  const retCatatan: string[] = [];

  if (avgCut <= 1.8) {
    retSkor += 30;
  } else if (avgCut <= 2.3) {
    retSkor += 24;
  } else if (avgCut <= 2.9) {
    retSkor += 16;
    retCatatan.push(`Rata-rata durasi klip ${avgCut.toFixed(1)}d; lebih cepat (< 2.2d) lebih menjaga atensi.`);
  } else {
    retSkor += 8;
    retCatatan.push(`Tempo cut terlalu lambat (${avgCut.toFixed(1)}d/klip); pertimbangkan micro-cut.`);
  }

  if (maxCut <= 2.6) {
    retSkor += 20;
  } else if (maxCut <= 3.3) {
    retSkor += 14;
  } else {
    retSkor += 6;
    retCatatan.push(`Ada klip statis terlalu lama (${maxCut.toFixed(1)}d).`);
  }

  let samePairs = 0;
  for (let i = 1; i < slots.length; i++) {
    if (
      slots[i].video_id === slots[i - 1].video_id &&
      slots[i].jenis_bidikan === slots[i - 1].jenis_bidikan
    ) {
      samePairs++;
    }
  }
  if (samePairs === 0) {
    retSkor += 20;
  } else if (samePairs === 1) {
    retSkor += 14;
  } else {
    retSkor += 6;
    retCatatan.push(`${samePairs} transisi memakai video & tipe bidikan yang sama berturut-turut.`);
  }

  if (ov?.subtitle_aktif) {
    retSkor += 7;
  } else {
    retCatatan.push("Subtitle karaoke nonaktif; penonton tanpa suara bisa kehilangan konteks.");
  }
  if (ov?.progress_bar_aktif) retSkor += 4;
  if (ov?.proof_callout_aktif) retSkor += 4;

  if (outro <= 0.1) {
    retSkor += 15;
  } else if (outro <= 0.6) {
    retSkor += 10;
  } else {
    retSkor += 4;
    retCatatan.push(`Frame beku di akhir ${outro.toFixed(1)}d rawan drop-off sebelum CTA.`);
  }

  const retStatus: "sangat_tinggi" | "tinggi" | "cukup" | "rendah" =
    retSkor >= 85 ? "sangat_tinggi" : retSkor >= 70 ? "tinggi" : retSkor >= 50 ? "cukup" : "rendah";

  // CTA Quality & Relevance Audit (0-100)
  let ctaSkor = 0;
  const ctaCatatan: string[] = [];
  const ctaSlots = slots.filter((s) => s.peran_alur === "CTA");
  const lastSlot = ctaSlots[ctaSlots.length - 1] || slots[slots.length - 1];
  const ctaGabung = [
    String(ov?.cta_text || ""),
    String(ov?.cta_instruksi_text || ""),
    ...ctaSlots.map((s) => String(s.teks_asli || "")),
  ]
    .join(" ")
    .toLowerCase();
  const instruksiJelas =
    Boolean(ov?.cta_aktif) &&
    /\b(cek|klik|tap|pencet|pilih|checkout|follow|ikuti|simpan|keranjang|kiri|bawah|tautan|link|produk|komen|komentar|promo|ambil|lihat)\b/i.test(
      ctaGabung
    );
  const alasanTerdeteksi = Boolean(
    ov?.cta_aktif &&
      ov?.cta_alasan_aktif !== false &&
      String(ov?.cta_alasan_text || "").trim().length >= 6
  );
  const plat = String(rencana.pengaturan?.platform_target || "universal");
  const jenisCta = String(ov?.cta_jenis || "produk");
  const selarasPlatform =
    !ov?.cta_aktif ||
    plat === "universal" ||
    plat === "tiktok" ||
    plat === "shopee" ||
    ((plat === "reels" || plat === "shorts") && jenisCta !== "keranjang");

  if (!ov?.cta_aktif) {
    ctaCatatan.push("Ajakan akhir (CTA) sedang nonaktif.");
  } else {
    ctaSkor += instruksiJelas ? 25 : 10;
    if (!instruksiJelas) ctaCatatan.push("Instruksi aksi CTA kurang spesifik (cantumkan cek/tap tautan, promo, komen, atau follow).");

    ctaSkor += alasanTerdeteksi ? 25 : 8;
    if (!alasanTerdeteksi) ctaCatatan.push("Tambahkan alasan/manfaat agar penonton merasa ajakan relevan bagi mereka.");

    const durCta = Math.max(0, Number(ov.cta_akhir || 0) - Number(ov.cta_mulai || 0));
    if (durCta >= 1.6 && durCta <= 4.2 && outro <= 0.6) {
      ctaSkor += 20;
    } else if (durCta >= 1.1) {
      ctaSkor += 12;
      ctaCatatan.push(`Durasi CTA ${durCta.toFixed(1)}d kurang ideal; targetkan 1.8d-3.5d tanpa frame beku.`);
    } else {
      ctaSkor += 5;
      ctaCatatan.push("Durasi CTA terlalu singkat untuk terbaca nyaman.");
    }

    const focusY = lastSlot?.focus_y;
    const kejelasanCta = Number(lastSlot?.skor?.kejelasan ?? 0.6);
    const posCta = String(ov.cta_posisi || "auto");
    const posAman =
      posCta === "atas" || posCta === "tengah" || focusY == null || focusY <= 0.66;
    if (posAman && kejelasanCta >= 0.45) {
      ctaSkor += 15;
    } else {
      ctaSkor += 6;
      ctaCatatan.push("Fokus visual slot CTA kurang ideal; pertimbangkan pindah posisi CTA ke Atas/Tengah.");
    }

    const firstCtaIdx = ctaSlots.length ? slots.indexOf(ctaSlots[0]) : slots.length - 1;
    const prevSlot = firstCtaIdx > 0 ? slots[firstCtaIdx - 1] : null;
    const freshCtaCut = !prevSlot || !lastSlot || prevSlot.video_id !== lastSlot.video_id;
    if (selarasPlatform && freshCtaCut) {
      ctaSkor += 15;
    } else {
      ctaSkor += selarasPlatform ? 9 : 6;
      if (!selarasPlatform) ctaCatatan.push(`Jenis CTA '${ov.cta_jenis}' kurang cocok untuk mirroring ke '${plat}' (gunakan Produk/Promo/Follow).`);
    }
  }
  const ctaStatus: "kuat" | "cukup" | "lemah" =
    ctaSkor >= 80 ? "kuat" : ctaSkor >= 55 ? "cukup" : "lemah";

  return {
    sinkron,
    selisih_detik: Number(selisih.toFixed(4)),
    durasi_slot_total: Number(totalSlot.toFixed(4)),
    durasi_audio: Number(durAudio.toFixed(4)),
    outro_detik: Number(outro.toFixed(4)),
    durasi_video_total: Number(durTotalOv.toFixed(4)),
    peringatan_alur: peringatan,
    hook_audit: {
      skor: hookSkor,
      status: hookStatus,
      catatan: hookCatatan,
      strategi: strategiHook,
    },
    retensi_audit: {
      skor: retSkor,
      status: retStatus,
      rata_durasi_cut: Number(avgCut.toFixed(2)),
      maks_durasi_cut: Number(maxCut.toFixed(2)),
      catatan: retCatatan,
    },
    cta_audit: {
      skor: ctaSkor,
      status: ctaStatus,
      alasan_terdeteksi: alasanTerdeteksi,
      instruksi_jelas: instruksiJelas,
      selaras_platform: selarasPlatform,
      catatan: ctaCatatan,
    },
    transkrip_status: ringkasan.transkrip_status || undefined,
    transkrip_sumber: ringkasan.transkrip_sumber || undefined,
    transkrip_peringatan: ringkasan.transkrip_peringatan ?? null,
    transkrip_kemiripan_skrip:
      typeof ringkasan.transkrip_kemiripan_skrip === "number"
        ? ringkasan.transkrip_kemiripan_skrip
        : null,
  };
}

export function gantiKlipSlot(
  rencana: Rencana,
  params: {
    slotIdx: number;
    videoId: number;
    sumberMulai: number;
    sumberDurasi?: number | null;
    arahZoom?: "in" | "out" | null;
    kekuatanZoom?: number | null;
    alasan?: string | null;
  }
): Rencana {
  const { slotIdx, videoId, sumberMulai, sumberDurasi, arahZoom, kekuatanZoom, alasan } = params;
  const slots = rencana.slot;
  if (slotIdx < 0 || slotIdx >= slots.length) {
    throw new Error(`Indeks slot tidak valid: ${slotIdx}`);
  }
  const cfgAktif = cfgDariRencana(rencana);
  const sumber = (rencana.video_sumber || []).find((v) => Number(v.id) === Number(videoId));
  if (!sumber) {
    throw new Error(`video_id tidak ditemukan di rencana.json: ${videoId}`);
  }

  const s = slots[slotIdx];
  const durSlot = Number(s.durasi);
  const durVid = Number(sumber.durasi || durSlot);
  const mulaiBersih = Math.max(0, Math.min(Number(sumberMulai), Math.max(0, durVid - 0.3)));
  const sumberDur =
    sumberDurasi == null
      ? Math.min(durSlot, Math.max(0.3, durVid - mulaiBersih))
      : Math.max(0.3, Math.min(Number(sumberDurasi), Math.max(0.3, durVid - mulaiBersih)));

  s.video_id = Number(sumber.id);
  s.video_file = sumber.file;
  s.video_path = sumber.path;
  if (sumber.role) s.kategori_media = sumber.role;
  s.sumber_mulai = Number(mulaiBersih.toFixed(6));
  s.sumber_durasi = Number(sumberDur.toFixed(6));
  s.faktor_slowmo = Number(
    Math.min(cfgAktif.slowmo_maks, Math.max(1.0, durSlot / Math.max(0.1, sumberDur))).toFixed(6)
  );
  if (arahZoom === "in" || arahZoom === "out") s.arah_zoom = arahZoom;
  if (kekuatanZoom != null) {
    s.kekuatan_zoom = Number(Math.max(0, Math.min(0.4, Number(kekuatanZoom))).toFixed(4));
  }
  s.frame_tengah = Math.round((mulaiBersih + sumberDur * 0.5) / Math.max(0.1, cfgAktif.step_sampel));
  s.alasan = alasan || `Dipilih manual (${s.video_file} [${mulaiBersih.toFixed(1)}s])`;

  rehitungTimelineSlot(rencana, cfgAktif);
  return rencana;
}

export function ubahMulaiDanDurasiSlot(
  rencana: Rencana,
  params: {
    slotIdx: number;
    sumberMulai?: number | null;
    durasiSlot?: number | null;
    peranAlur?: string | null;
  }
): Rencana {
  const { slotIdx, sumberMulai, durasiSlot, peranAlur } = params;
  const slots = rencana.slot;
  if (slotIdx < 0 || slotIdx >= slots.length) {
    throw new Error(`Indeks slot tidak valid: ${slotIdx}`);
  }
  const cfgAktif = cfgDariRencana(rencana);
  const s = slots[slotIdx];
  const sumber = (rencana.video_sumber || []).find((v) => Number(v.id) === Number(s.video_id));
  const durVid = sumber ? Number(sumber.durasi) : 999.0;

  if (sumberMulai != null && Number.isFinite(sumberMulai)) {
    const m = Math.max(0, Math.min(Number(sumberMulai), Math.max(0, durVid - 0.3)));
    s.sumber_mulai = Number(m.toFixed(6));
    s.frame_tengah = Math.round((m + Number(s.durasi) * 0.5) / Math.max(0.1, cfgAktif.step_sampel));
  }
  if (durasiSlot != null && Number.isFinite(durasiSlot) && slots.length > 1) {
    const tetanggaIdx = slotIdx + 1 < slots.length ? slotIdx + 1 : slotIdx - 1;
    const tetangga = slots[tetanggaIdx];
    const gabung = Number(s.durasi) + Number(tetangga.durasi);
    const durMin = 0.6;
    const durBaru = Math.max(durMin, Math.min(Number(durasiSlot), gabung - durMin));
    s.durasi = Number(durBaru.toFixed(6));
    tetangga.durasi = Number((gabung - durBaru).toFixed(6));
    s.sumber_durasi = Number(
      Math.min(durBaru, Math.max(0.3, durVid - Number(s.sumber_mulai))).toFixed(6)
    );
  }
  if (
    peranAlur &&
    ["Hook", "Masalah", "Solusi", "Bukti", "Keinginan", "CTA"].includes(peranAlur)
  ) {
    s.peran_alur = peranAlur;
    s.metode_peran = "manual";
  }

  rehitungTimelineSlot(rencana, cfgAktif);
  return rencana;
}

export function hapusSlot(rencana: Rencana, slotIdx: number): Rencana {
  const slots = rencana.slot;
  if (slots.length <= 1) {
    throw new Error("Tidak dapat menghapus slot terakhir.");
  }
  if (slotIdx < 0 || slotIdx >= slots.length) {
    throw new Error(`Indeks slot tidak valid: ${slotIdx}`);
  }
  const cfgAktif = cfgDariRencana(rencana);
  const [dibuang] = slots.splice(slotIdx, 1);
  const targetIdx = slotIdx > 0 ? slotIdx - 1 : 0;
  const tujuan = slots[targetIdx];

  tujuan.durasi = Number((Number(tujuan.durasi) + Number(dibuang.durasi)).toFixed(6));
  const teksA = String(tujuan.teks_asli || "").trim();
  const teksB = String(dibuang.teks_asli || "").trim();
  if (slotIdx > 0) {
    tujuan.teks_asli = `${teksA} ${teksB}`.trim();
    tujuan.kata = [...(tujuan.kata || []), ...(dibuang.kata || [])];
  } else {
    tujuan.teks_asli = `${teksB} ${teksA}`.trim();
    tujuan.kata = [...(dibuang.kata || []), ...(tujuan.kata || [])];
  }
  const buktiGabung = [...(tujuan.label_bukti || [])];
  for (const b of dibuang.label_bukti || []) {
    if (!buktiGabung.includes(b)) buktiGabung.push(b);
  }
  tujuan.label_bukti = buktiGabung;

  rehitungTimelineSlot(rencana, cfgAktif);
  return rencana;
}

export function pindahSlot(rencana: Rencana, dariIdx: number, keIdx: number): Rencana {
  const slots = rencana.slot;
  const n = slots.length;
  if (dariIdx < 0 || dariIdx >= n || keIdx < 0 || keIdx >= n) {
    throw new Error(`Indeks pindah tidak valid: ${dariIdx} -> ${keIdx}`);
  }
  if (dariIdx === keIdx) return rencana;
  const cfgAktif = cfgDariRencana(rencana);
  const [item] = slots.splice(dariIdx, 1);
  slots.splice(keIdx, 0, item);
  rehitungTimelineSlot(rencana, cfgAktif);
  return rencana;
}

export function kunciSlot(rencana: Rencana, slotIdx: number, terkunci: boolean): Rencana {
  const slots = rencana.slot;
  if (slotIdx < 0 || slotIdx >= slots.length) {
    throw new Error(`Indeks slot tidak valid: ${slotIdx}`);
  }
  slots[slotIdx].terkunci = Boolean(terkunci);
  return rencana;
}

export function perbaruiOverlayRencana(
  rencana: Rencana,
  params: {
    hookText?: string | null;
    ctaText?: string | null;
    ctaAlasan?: string | null;
    ctaAlasanAktif?: boolean | null;
    strategiCta?: string | null;
    ctaGayaVisual?: string | null;
    ctaJenis?: string | null;
    ctaPosisi?: string | null;
    ctaWarnaTema?: string | null;
    ctaIkon?: string | null;
    ctaAnimasi?: string | null;
    ctaSfxPreset?: string | null;
    platformTarget?: string | null;
    hookAktif?: boolean | null;
    ctaAktif?: boolean | null;
    subtitleAktif?: boolean | null;
    subtitleUkuranFont?: number | null;
    subtitlePosisi?: string | null;
    fontGaya?: string | null;
    watermarkText?: string | null;
    watermarkPosisi?: string | null;
    bgmAktif?: boolean | null;
    bgmVolume?: number | null;
    sfxAktif?: boolean | null;
    progressBarAktif?: boolean | null;
    proofCalloutAktif?: boolean | null;
    hookWarnaTekanan?: string | null;
    hookAnimasiMode?: string | null;
    hookGayaTeks?: string | null;
    strategiHook?: string | null;
    modeBingkai?: string | null;
    gayaEdit?: string | null;
    profilWarna?: string | null;
    transisiGaya?: string | null;
    efekVignette?: boolean | null;
    voMastering?: boolean | null;
    promoBadgeText?: string | null;
    variasiAntiDuplikat?: boolean | null;
    seamlessLoop?: boolean | null;
    subtitleHighlightBukti?: boolean | null;
    efekLayoutBukti?: string | null;
    efekSpotlightBukti?: boolean | null;
    autoTrimEdgeBlur?: boolean | null;
  }
): Rencana {
  const cfgAktif = cfgDariRencana(rencana);
  rencana.produk = rencana.produk || ({} as any);
  rencana.overlay = rencana.overlay || ({} as any);
  rencana.pengaturan = rencana.pengaturan || {};

  if (
    params.gayaEdit === "custom" ||
    params.gayaEdit === "flash_promo" ||
    params.gayaEdit === "review_jujur" ||
    params.gayaEdit === "problem_solusi" ||
    params.gayaEdit === "ugc_natural" ||
    params.gayaEdit === "estetik_premium"
  ) {
    const presetVal = params.gayaEdit as EditStylePreset;
    if (presetVal !== "custom") {
      terapkanPresetGayaEdit(cfgAktif, presetVal);
      rencana.pengaturan.ritme_editing = cfgAktif.ritme_editing;
      rencana.pengaturan.pacing_speed_lift = cfgAktif.pacing_speed_lift;
      rencana.pengaturan.zoom_halus = cfgAktif.zoom_halus;
      rencana.pengaturan.zoom_hook = cfgAktif.zoom_hook;
      rencana.pengaturan.hook_gaya_teks = cfgAktif.hook_gaya_teks;
      rencana.pengaturan.hook_animasi_mode = cfgAktif.hook_animasi_mode;
      rencana.pengaturan.hook_warna_tekanan = cfgAktif.hook_warna_tekanan;
      rencana.pengaturan.subtitle_ukuran_font = cfgAktif.subtitle_ukuran_font;
      rencana.pengaturan.font_gaya = cfgAktif.font_gaya;
      rencana.pengaturan.cta_gaya_visual = cfgAktif.cta_gaya_visual;
      rencana.pengaturan.cta_warna_tema = cfgAktif.cta_warna_tema;
      rencana.pengaturan.cta_animasi = cfgAktif.cta_animasi;
      rencana.pengaturan.cta_sfx_preset = cfgAktif.cta_sfx_preset;
      rencana.pengaturan.profil_warna = cfgAktif.profil_warna;
      rencana.pengaturan.transisi_gaya = cfgAktif.transisi_gaya;
      rencana.pengaturan.efek_vignette = cfgAktif.efek_vignette;
      rencana.pengaturan.bgm_aktif = cfgAktif.bgm_aktif;
      rencana.pengaturan.bgm_volume = cfgAktif.bgm_volume;
      rencana.pengaturan.vo_mastering = cfgAktif.vo_mastering;
      rencana.overlay!.hook_gaya_teks = cfgAktif.hook_gaya_teks;
      rencana.overlay!.hook_animasi_mode = cfgAktif.hook_animasi_mode;
      rencana.overlay!.hook_warna_tekanan = cfgAktif.hook_warna_tekanan;
      rencana.overlay!.subtitle_ukuran_font = cfgAktif.subtitle_ukuran_font;
      rencana.overlay!.font_gaya = cfgAktif.font_gaya;
      rencana.overlay!.cta_gaya_visual = cfgAktif.cta_gaya_visual;
      rencana.overlay!.cta_warna_tema = cfgAktif.cta_warna_tema;
      rencana.overlay!.cta_animasi = cfgAktif.cta_animasi;
      rencana.overlay!.cta_sfx_preset = cfgAktif.cta_sfx_preset;
      rencana.overlay!.profil_warna = cfgAktif.profil_warna;
      rencana.overlay!.transisi_gaya = cfgAktif.transisi_gaya;
      rencana.overlay!.efek_vignette = cfgAktif.efek_vignette;
      rencana.overlay!.vo_mastering = cfgAktif.vo_mastering;
    } else {
      cfgAktif.gaya_edit = "custom";
    }
    rencana.pengaturan.gaya_edit = presetVal;
    rencana.overlay!.gaya_edit = presetVal;
  }

  if (params.hookText !== undefined && params.hookText !== null) {
    const bersihH = params.hookText.trim();
    rencana.produk.hook_text = bersihH || null;
  }
  if (params.ctaText !== undefined && params.ctaText !== null) {
    const bersihC = params.ctaText.trim();
    rencana.produk.cta_text = bersihC || null;
  }
  if (params.ctaAlasan !== undefined && params.ctaAlasan !== null) {
    const bersihA = params.ctaAlasan.trim();
    rencana.produk.cta_alasan = bersihA || null;
    rencana.pengaturan.cta_alasan_default = bersihA;
    cfgAktif.cta_alasan_default = bersihA;
  }
  if (params.ctaAlasanAktif !== undefined && params.ctaAlasanAktif !== null) {
    rencana.overlay!.cta_alasan_aktif = Boolean(params.ctaAlasanAktif);
    rencana.pengaturan.cta_alasan_aktif = Boolean(params.ctaAlasanAktif);
    cfgAktif.cta_alasan_aktif = Boolean(params.ctaAlasanAktif);
  }
  if (
    params.platformTarget === "universal" ||
    params.platformTarget === "tiktok" ||
    params.platformTarget === "shopee" ||
    params.platformTarget === "reels" ||
    params.platformTarget === "shorts"
  ) {
    rencana.pengaturan.platform_target = params.platformTarget as PlatformTarget;
    cfgAktif.platform_target = params.platformTarget as PlatformTarget;
  }
  if (
    params.strategiCta === "auto" ||
    params.strategiCta === "urgensi_promo" ||
    params.strategiCta === "manfaat_langsung" ||
    params.strategiCta === "jaminan_kualitas" ||
    params.strategiCta === "sosial_follow"
  ) {
    rencana.overlay!.strategi_cta = params.strategiCta as StrategiCta;
    rencana.pengaturan.strategi_cta = params.strategiCta;
    (rencana.produk as any).strategi_cta = params.strategiCta;
    cfgAktif.strategi_cta = params.strategiCta as StrategiCta;
  }
  if (
    params.ctaGayaVisual === "floating_pill" ||
    params.ctaGayaVisual === "dual_card" ||
    params.ctaGayaVisual === "center_spotlight" ||
    params.ctaGayaVisual === "glass_banner" ||
    params.ctaGayaVisual === "promo_ribbon" ||
    params.ctaGayaVisual === "cursor_tap" ||
    params.ctaGayaVisual === "pill_minimal"
  ) {
    rencana.overlay!.cta_gaya_visual = params.ctaGayaVisual as CtaGayaVisual;
    rencana.pengaturan.cta_gaya_visual = params.ctaGayaVisual;
    cfgAktif.cta_gaya_visual = params.ctaGayaVisual as CtaGayaVisual;
  }
  if (
    params.ctaPosisi === "auto" ||
    params.ctaPosisi === "atas" ||
    params.ctaPosisi === "tengah" ||
    params.ctaPosisi === "bawah"
  ) {
    rencana.overlay!.cta_posisi = params.ctaPosisi as CtaPosisi;
    rencana.pengaturan.cta_posisi = params.ctaPosisi;
    cfgAktif.cta_posisi = params.ctaPosisi as CtaPosisi;
  }
  if (
    params.ctaWarnaTema === "neutral_contrast" ||
    params.ctaWarnaTema === "dark_glass" ||
    params.ctaWarnaTema === "emerald_trust" ||
    params.ctaWarnaTema === "coral_amber" ||
    params.ctaWarnaTema === "gold_accent"
  ) {
    rencana.overlay!.cta_warna_tema = params.ctaWarnaTema as CtaWarnaTema;
    rencana.pengaturan.cta_warna_tema = params.ctaWarnaTema;
    cfgAktif.cta_warna_tema = params.ctaWarnaTema as CtaWarnaTema;
  }
  if (
    params.ctaIkon === "auto" ||
    params.ctaIkon === "bag" ||
    params.ctaIkon === "link" ||
    params.ctaIkon === "tag" ||
    params.ctaIkon === "tap" ||
    params.ctaIkon === "follow" ||
    params.ctaIkon === "comment" ||
    params.ctaIkon === "cart" ||
    params.ctaIkon === "none"
  ) {
    rencana.overlay!.cta_ikon = params.ctaIkon as CtaIkon;
    rencana.pengaturan.cta_ikon = params.ctaIkon;
    cfgAktif.cta_ikon = params.ctaIkon as CtaIkon;
  }
  if (
    params.ctaAnimasi === "shimmer_pop" ||
    params.ctaAnimasi === "tap_pulse" ||
    params.ctaAnimasi === "slide_arrow" ||
    params.ctaAnimasi === "halo_pulse" ||
    params.ctaAnimasi === "statis"
  ) {
    rencana.overlay!.cta_animasi = params.ctaAnimasi as CtaAnimasi;
    rencana.pengaturan.cta_animasi = params.ctaAnimasi;
    cfgAktif.cta_animasi = params.ctaAnimasi as CtaAnimasi;
  }
  if (
    params.ctaSfxPreset === "whoosh_click" ||
    params.ctaSfxPreset === "ting_pop" ||
    params.ctaSfxPreset === "promo_sparkle" ||
    params.ctaSfxPreset === "silent"
  ) {
    rencana.overlay!.cta_sfx_preset = params.ctaSfxPreset as CtaSfxPreset;
    rencana.pengaturan.cta_sfx_preset = params.ctaSfxPreset;
    cfgAktif.cta_sfx_preset = params.ctaSfxPreset as CtaSfxPreset;
  }
  if (params.hookAktif !== undefined && params.hookAktif !== null) {
    rencana.overlay!.hook_aktif = Boolean(params.hookAktif);
    rencana.pengaturan.hook_text_aktif = Boolean(params.hookAktif);
  }
  if (params.ctaAktif !== undefined && params.ctaAktif !== null) {
    rencana.overlay!.cta_aktif = Boolean(params.ctaAktif);
    rencana.pengaturan.cta_aktif = Boolean(params.ctaAktif);
  }
  if (params.subtitleAktif !== undefined && params.subtitleAktif !== null) {
    rencana.overlay!.subtitle_aktif = Boolean(params.subtitleAktif);
    rencana.pengaturan.subtitle_aktif = Boolean(params.subtitleAktif);
  }
  if (params.subtitleUkuranFont !== undefined && params.subtitleUkuranFont !== null) {
    const sz = Math.max(36, Math.min(80, Math.round(Number(params.subtitleUkuranFont))));
    if (Number.isFinite(sz)) {
      rencana.overlay!.subtitle_ukuran_font = sz;
      rencana.pengaturan.subtitle_ukuran_font = sz;
      cfgAktif.subtitle_ukuran_font = sz;
    }
  }
  if (
    params.subtitlePosisi === "bawah" ||
    params.subtitlePosisi === "standar" ||
    params.subtitlePosisi === "agak_atas"
  ) {
    rencana.overlay!.subtitle_posisi = params.subtitlePosisi;
    rencana.pengaturan.subtitle_posisi = params.subtitlePosisi;
    cfgAktif.subtitle_posisi = params.subtitlePosisi;
  }
  if (
    params.fontGaya === "tebal_modern" ||
    params.fontGaya === "rounded" ||
    params.fontGaya === "minimalis"
  ) {
    rencana.overlay!.font_gaya = params.fontGaya;
    rencana.pengaturan.font_gaya = params.fontGaya;
    cfgAktif.font_gaya = params.fontGaya;
  }
  if (params.watermarkText !== undefined && params.watermarkText !== null) {
    const cleanWm = String(params.watermarkText)
      .replace(/[\r\n\t\0<>]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 32);
    rencana.overlay!.watermark_text = cleanWm;
    rencana.pengaturan.watermark_text = cleanWm;
    cfgAktif.watermark_text = cleanWm;
  }
  if (
    params.watermarkPosisi === "kiri_atas" ||
    params.watermarkPosisi === "kanan_atas" ||
    params.watermarkPosisi === "bawah_kanan"
  ) {
    rencana.overlay!.watermark_posisi = params.watermarkPosisi;
    rencana.pengaturan.watermark_posisi = params.watermarkPosisi;
    cfgAktif.watermark_posisi = params.watermarkPosisi;
  }
  if (params.bgmAktif !== undefined && params.bgmAktif !== null) {
    rencana.pengaturan.bgm_aktif = Boolean(params.bgmAktif);
    cfgAktif.bgm_aktif = Boolean(params.bgmAktif);
  }
  if (params.bgmVolume !== undefined && params.bgmVolume !== null) {
    const bv = Number(params.bgmVolume);
    if (Number.isFinite(bv)) {
      const clamped = Math.max(0.05, Math.min(0.6, bv));
      rencana.pengaturan.bgm_volume = clamped;
      cfgAktif.bgm_volume = clamped;
    }
  }
  if (params.sfxAktif !== undefined && params.sfxAktif !== null) {
    rencana.pengaturan.sfx_aktif = Boolean(params.sfxAktif);
    cfgAktif.sfx_aktif = Boolean(params.sfxAktif);
  }
  if (params.progressBarAktif !== undefined && params.progressBarAktif !== null) {
    rencana.overlay!.progress_bar_aktif = Boolean(params.progressBarAktif);
    rencana.pengaturan.retention_progress_bar = Boolean(params.progressBarAktif);
    cfgAktif.retention_progress_bar = Boolean(params.progressBarAktif);
  }
  if (params.proofCalloutAktif !== undefined && params.proofCalloutAktif !== null) {
    rencana.overlay!.proof_callout_aktif = Boolean(params.proofCalloutAktif);
    rencana.pengaturan.retention_proof_callout = Boolean(params.proofCalloutAktif);
    cfgAktif.retention_proof_callout = Boolean(params.proofCalloutAktif);
  }
  if (params.hookWarnaTekanan === "kuning" || params.hookWarnaTekanan === "merah") {
    rencana.overlay!.hook_warna_tekanan = params.hookWarnaTekanan;
    rencana.pengaturan.hook_warna_tekanan = params.hookWarnaTekanan;
  }
  if (
    params.hookAnimasiMode === "instant_pop" ||
    params.hookAnimasiMode === "ketik_cepat" ||
    params.hookAnimasiMode === "statis"
  ) {
    rencana.overlay!.hook_animasi_mode = params.hookAnimasiMode;
    rencana.pengaturan.hook_animasi_mode = params.hookAnimasiMode;
    cfgAktif.hook_animasi_mode = params.hookAnimasiMode;
  }
  if (params.hookGayaTeks === "box_kontras" || params.hookGayaTeks === "outline") {
    rencana.overlay!.hook_gaya_teks = params.hookGayaTeks;
    rencana.pengaturan.hook_gaya_teks = params.hookGayaTeks;
    cfgAktif.hook_gaya_teks = params.hookGayaTeks;
  }
  if (
    params.strategiHook === "auto" ||
    params.strategiHook === "pain_callout" ||
    params.strategiHook === "larangan" ||
    params.strategiHook === "bukti_ekstrem" ||
    params.strategiHook === "curiosity_gap" ||
    params.strategiHook === "before_after" ||
    params.strategiHook === "value_anchor"
  ) {
    rencana.overlay!.strategi_hook = params.strategiHook;
    rencana.pengaturan.strategi_hook = params.strategiHook;
    (rencana.produk as any).strategi_hook = params.strategiHook;
    cfgAktif.strategi_hook = params.strategiHook;
  }
  if (
    params.ctaJenis === "produk" ||
    params.ctaJenis === "promo" ||
    params.ctaJenis === "follow" ||
    params.ctaJenis === "komentar" ||
    params.ctaJenis === "keranjang"
  ) {
    rencana.overlay!.cta_jenis = params.ctaJenis as CtaJenis;
    rencana.pengaturan.cta_jenis = params.ctaJenis;
    cfgAktif.cta_jenis = params.ctaJenis as CtaJenis;
    rencana.overlay!.cta_sumber = "manual";
    rencana.overlay!.cta_posisi_kiri = params.ctaJenis === "keranjang";
  }
  if (params.modeBingkai === "crop" || params.modeBingkai === "blur") {
    rencana.pengaturan.mode_bingkai = params.modeBingkai;
    cfgAktif.mode_bingkai = params.modeBingkai;
  }
  if (
    params.profilWarna === "natural_crisp" ||
    params.profilWarna === "clean_bright" ||
    params.profilWarna === "warm_cozy" ||
    params.profilWarna === "vivid_promo"
  ) {
    rencana.pengaturan.profil_warna = params.profilWarna;
    rencana.overlay!.profil_warna = params.profilWarna as ColorLookPreset;
    cfgAktif.profil_warna = params.profilWarna as ColorLookPreset;
  }
  if (
    params.transisiGaya === "none" ||
    params.transisiGaya === "key_flash" ||
    params.transisiGaya === "soft_dissolve"
  ) {
    rencana.pengaturan.transisi_gaya = params.transisiGaya;
    rencana.overlay!.transisi_gaya = params.transisiGaya as TransisiGaya;
    cfgAktif.transisi_gaya = params.transisiGaya as TransisiGaya;
  }
  if (params.efekVignette !== undefined && params.efekVignette !== null) {
    rencana.pengaturan.efek_vignette = Boolean(params.efekVignette);
    rencana.overlay!.efek_vignette = Boolean(params.efekVignette);
    cfgAktif.efek_vignette = Boolean(params.efekVignette);
  }
  if (params.voMastering !== undefined && params.voMastering !== null) {
    rencana.pengaturan.vo_mastering = Boolean(params.voMastering);
    rencana.overlay!.vo_mastering = Boolean(params.voMastering);
    cfgAktif.vo_mastering = Boolean(params.voMastering);
  }
  if (params.promoBadgeText !== undefined && params.promoBadgeText !== null) {
    const cleanBadge = String(params.promoBadgeText)
      .replace(/[\r\n\t\0<>]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 28);
    rencana.pengaturan.promo_badge_text = cleanBadge;
    rencana.overlay!.promo_badge_text = cleanBadge;
    cfgAktif.promo_badge_text = cleanBadge;
  }
  if (params.variasiAntiDuplikat !== undefined && params.variasiAntiDuplikat !== null) {
    rencana.pengaturan.variasi_anti_duplikat = Boolean(params.variasiAntiDuplikat);
    rencana.overlay!.variasi_anti_duplikat = Boolean(params.variasiAntiDuplikat);
    cfgAktif.variasi_anti_duplikat = Boolean(params.variasiAntiDuplikat);
  }
  if (params.seamlessLoop !== undefined && params.seamlessLoop !== null) {
    rencana.pengaturan.seamless_loop = Boolean(params.seamlessLoop);
    rencana.overlay!.seamless_loop = Boolean(params.seamlessLoop);
    cfgAktif.seamless_loop = Boolean(params.seamlessLoop);
  }
  if (params.subtitleHighlightBukti !== undefined && params.subtitleHighlightBukti !== null) {
    rencana.pengaturan.subtitle_highlight_bukti = Boolean(params.subtitleHighlightBukti);
    rencana.overlay!.subtitle_highlight_bukti = Boolean(params.subtitleHighlightBukti);
    cfgAktif.subtitle_highlight_bukti = Boolean(params.subtitleHighlightBukti);
  }
  if (
    params.efekLayoutBukti === "normal" ||
    params.efekLayoutBukti === "pip_bukti" ||
    params.efekLayoutBukti === "split_before_after"
  ) {
    rencana.pengaturan.efek_layout_bukti = params.efekLayoutBukti;
    rencana.overlay!.efek_layout_bukti = params.efekLayoutBukti as EfekLayoutBukti;
    cfgAktif.efek_layout_bukti = params.efekLayoutBukti as EfekLayoutBukti;
  }
  if (params.efekSpotlightBukti !== undefined && params.efekSpotlightBukti !== null) {
    rencana.pengaturan.efek_spotlight_bukti = Boolean(params.efekSpotlightBukti);
    rencana.overlay!.efek_spotlight_bukti = Boolean(params.efekSpotlightBukti);
    cfgAktif.efek_spotlight_bukti = Boolean(params.efekSpotlightBukti);
  }
  if (params.autoTrimEdgeBlur !== undefined && params.autoTrimEdgeBlur !== null) {
    rencana.pengaturan.auto_trim_edge_blur = Boolean(params.autoTrimEdgeBlur);
    cfgAktif.auto_trim_edge_blur = Boolean(params.autoTrimEdgeBlur);
  }

  rehitungTimelineSlot(rencana, cfgAktif);
  return rencana;
}

export function daftarKandidatSlot(
  rencana: Rencana,
  slotIdx: number
): {
  slot_indeks: number;
  alternatif: KandidatAlternatif[];
  semua_kandidat: KandidatAlternatif[];
  peta_video: any[];
} {
  const slots = rencana.slot;
  if (slotIdx < 0 || slotIdx >= slots.length) {
    throw new Error(`Indeks slot tidak valid: ${slotIdx}`);
  }
  const s = slots[slotIdx];
  const durSlot = Math.max(0.5, Number(s.durasi || 1.5));
  const aktifVid = Number(s.video_id);
  const aktifMulai = Number(s.sumber_mulai || 0);
  const isCurrentActive = (vid: number, mulai: number) =>
    vid === aktifVid && Math.abs(mulai - aktifMulai) < 0.45;

  const alternatif = (s.kandidat_alternatif || []).filter(
    (alt) => !isCurrentActive(Number(alt.video_id), Number(alt.sumber_mulai))
  );

  const semua: KandidatAlternatif[] = [];
  const terlihat = new Set<string>();
  const tambahKandidat = (item: KandidatAlternatif, asal: string) => {
    const vid = Number(item.video_id);
    const mulai = Number(item.sumber_mulai);
    if (isCurrentActive(vid, mulai)) return;
    const bucket = `${vid}:${Math.round(mulai / 0.75)}`;
    if (terlihat.has(bucket)) return;
    terlihat.add(bucket);
    semua.push({ ...item, asal });
  };

  for (const alt of alternatif) {
    tambahKandidat(alt, "alternatif_slot");
  }

  const sumberList = rencana.video_sumber || [];
  for (const vInfo of sumberList) {
    const durV = Number(vInfo.durasi || 0);
    if (durV <= 0.3) continue;
    const langkah = Math.max(1.2, Math.min(2.4, durSlot));
    let tCur = 0;
    while (tCur < Math.max(0.5, durV - 0.5)) {
      tambahKandidat(
        {
          video_id: Number(vInfo.id),
          video_file: vInfo.file,
          video_path: vInfo.path,
          sumber_mulai: Number(tCur.toFixed(4)),
          sumber_durasi: Number(Math.min(durSlot, Math.max(0.5, durV - tCur)).toFixed(4)),
          jenis_bidikan: "-",
          isi_utama: vInfo.role === "demo" ? "produk_demonstrasi" : "detail_produk",
          ...(vInfo.role ? { kategori_media: vInfo.role } : {}),
          kategori_bukti: [],
          alasan: `${vInfo.file} @ ${tCur.toFixed(1)}s`,
        },
        "garis_waktu"
      );
      tCur += langkah;
    }
  }

  // Fallback: if slot had no stored alternatives (e.g. after manual swaps), promote distinct source candidates
  const alternatifFinal =
    alternatif.length > 0 ? alternatif : semua.slice(0, 6);

  return {
    slot_indeks: slotIdx,
    alternatif: alternatifFinal,
    semua_kandidat: semua,
    peta_video: sumberList,
  };
}

function seedByte(seed: string, slotIdx: number, byteIdx = 0): number {
  const h = crypto.createHash("sha256").update(`${seed}:${slotIdx}`).digest();
  return h[byteIdx % h.length];
}

function kunciCachePotongan(params: {
  videoPath: string;
  sumberMulai: number;
  butuhDetik: number;
  faktorSlowmo: number;
  focusX: number;
  focusY: number;
  kecemerlangan: number;
  variasiUlang: string;
  slotIdx: number;
  peranAlur: string | null;
  arahZoom: "in" | "out";
  kekuatanZoom: number;
  cfg: KonfigurasiData;
  useVideoToolbox: boolean;
  jumlahFrame?: number;
  transIn?: TransisiGaya;
  efekLayoutAktif?: EfekLayoutBukti;
  pipVideoPath?: string | null;
  pipStart?: number;
}): string {
  const st = fs.existsSync(params.videoPath) ? fs.statSync(params.videoPath) : null;
  const isHook = params.peranAlur === "Hook";
  const payload = JSON.stringify({
    vp: path.resolve(params.videoPath),
    size: st?.size || 0,
    mtime: st?.mtimeMs || 0,
    m: Number(params.sumberMulai.toFixed(3)),
    b: Number(params.butuhDetik.toFixed(3)),
    jf: params.jumlahFrame ?? Math.max(1, Math.round(params.butuhDetik * params.cfg.fps)),
    f: Number(params.faktorSlowmo.toFixed(4)),
    fx: Number(params.focusX.toFixed(2)),
    fy: Number(params.focusY.toFixed(2)),
    br: Number(params.kecemerlangan.toFixed(2)),
    vu: params.variasiUlang,
    pa: params.peranAlur || "",
    s0: isHook && params.slotIdx === 0 ? 1 : 0,
    az: params.arahZoom,
    kz: isHook
      ? Number(params.kekuatanZoom.toFixed(3))
      : params.cfg.zoom_halus
        ? Number((params.kekuatanZoom || params.cfg.zoom_maks || 0.1).toFixed(3))
        : 0,
    zh: Boolean(params.cfg.zoom_halus),
    psl: Number((params.cfg.pacing_speed_lift || 1).toFixed(2)),
    hsb: isHook && params.slotIdx === 0 ? Number(params.cfg.hook_speed_boost.toFixed(2)) : 1,
    hvp: isHook ? Boolean(params.cfg.hook_visual_pop) : false,
    w: params.cfg.lebar,
    h: params.cfg.tinggi,
    fps: params.cfg.fps,
    rq: params.cfg.render_quality_preset || "standar_1080p",
    mb: params.cfg.mode_bingkai,
    hdr: params.cfg.hdr_ke_sdr,
    wc: params.cfg.warna_konsisten,
    pw: params.cfg.profil_warna || "natural_crisp",
    ti: params.transIn || "none",
    vg: Boolean(params.cfg.efek_vignette),
    elb: params.efekLayoutAktif || "normal",
    esb: Boolean(params.cfg.efek_spotlight_bukti),
    pvp: params.pipVideoPath ? path.resolve(params.pipVideoPath) : "",
    pm: Number((params.pipStart || 0).toFixed(2)),
    vad: Boolean(params.cfg.variasi_anti_duplikat),
    ads: params.cfg.variasi_anti_duplikat ? String(params.cfg.anti_duplikat_seed || "") : "",
    si: params.cfg.variasi_anti_duplikat ? params.slotIdx : -1,
    asm: params.butuhDetik >= 2.2 ? 1 : 0,
    vt: params.useVideoToolbox,
  });
  return crypto.createHash("sha256").update(payload).digest("hex").slice(0, 24);
}

function rantaiSlowmo(
  faktor: number,
  variasiUlang: string,
  slotIdx: number,
  peranAlur: string | null,
  cfg: KonfigurasiData
): string {
  if (variasiUlang === "speed_115" && faktor <= 1.05) {
    return "setpts=PTS/1.15,";
  }
  if (peranAlur === "Hook" && slotIdx === 0 && faktor <= 1.05 && cfg.hook_speed_boost > 1.01) {
    return `setpts=PTS/${cfg.hook_speed_boost.toFixed(2)},`;
  }
  if (
    (peranAlur === "Masalah" || peranAlur === "Solusi") &&
    faktor <= 1.01 &&
    (cfg.pacing_speed_lift || 1) > 1.01
  ) {
    return `setpts=PTS/${cfg.pacing_speed_lift.toFixed(2)},`;
  }
  if (faktor <= 1.001) {
    if (cfg.variasi_anti_duplikat) {
      const seed = String(cfg.anti_duplikat_seed || "default");
      const micro = 1.02 + (seedByte(seed, slotIdx, 0) % 4) * 0.01;
      return `setpts=PTS/${micro.toFixed(2)},`;
    }
    return "";
  }
  if (cfg.mode_slowmo === "interpolasi") {
    return `setpts=PTS*${faktor.toFixed(4)},minterpolate=fps=${cfg.fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,`;
  }
  if (cfg.mode_slowmo === "hold") return "";
  return `setpts=PTS*${faktor.toFixed(4)},`;
}

async function jalankanParalelTerbatas<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
): Promise<void> {
  const limit = Math.max(1, concurrency);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

function bangunColorFilter(params: {
  kecemerlangan: number;
  peranAlur: string | null;
  slotIdx: number;
  cfg: KonfigurasiData;
}): string {
  const { kecemerlangan, peranAlur, slotIdx, cfg } = params;
  const isHook = peranAlur === "Hook";
  const isSpotlightBukti = Boolean(cfg.efek_spotlight_bukti && peranAlur === "Bukti");
  const look: ColorLookPreset = cfg.profil_warna || "natural_crisp";
  const baseBright = kecemerlangan < 0.44 ? 0.04 : kecemerlangan > 0.82 ? -0.02 : 0.01;

  let contrast = 1.04;
  let sat = 1.06;
  let bright = baseBright;
  let extra = "";

  if (look === "clean_bright") {
    contrast = 1.03;
    sat = 1.04;
    bright = Math.min(0.08, baseBright + 0.035);
    extra = ",colorbalance=rs=-0.02:gs=0.01:bs=0.03";
  } else if (look === "warm_cozy") {
    contrast = 1.05;
    sat = 1.08;
    bright = baseBright + 0.01;
    extra = ",colorbalance=rs=0.04:gs=0.01:bs=-0.04";
  } else if (look === "vivid_promo") {
    contrast = 1.1;
    sat = 1.15;
    bright = baseBright + 0.01;
    extra = ",unsharp=5:5:0.65:5:5:0.0";
  }

  if (isHook && cfg.hook_visual_pop) {
    contrast = Math.max(contrast, 1.08);
    sat = Math.max(sat, 1.1);
    bright += 0.01;
    if (!extra.includes("unsharp")) extra += ",unsharp=5:5:0.75:5:5:0.0";
  } else if (peranAlur === "CTA" && cfg.warna_konsisten) {
    contrast = Math.max(contrast, 1.05);
    sat = Math.max(sat, 1.07);
    if (!extra.includes("unsharp")) extra += ",unsharp=5:5:0.45:5:5:0.0";
  } else if (isSpotlightBukti) {
    if (!extra.includes("unsharp")) extra += ",unsharp=5:5:0.70:5:5:0.0";
  } else if (!cfg.warna_konsisten && look === "natural_crisp") {
    if (cfg.efek_vignette && (peranAlur === "Hook" || peranAlur === "CTA")) {
      return ",vignette=angle=PI/5";
    }
    return "";
  }

  if (cfg.variasi_anti_duplikat) {
    const seed = String(cfg.anti_duplikat_seed || "default");
    const bJit = ((seedByte(seed, slotIdx, 1) % 3) - 1) * 0.012;
    const cJit = ((seedByte(seed, slotIdx, 2) % 3) - 1) * 0.018;
    bright = Math.max(-0.08, Math.min(0.1, bright + bJit));
    contrast = Math.max(0.95, Math.min(1.22, contrast + cJit));
  }

  let out = `,eq=contrast=${contrast.toFixed(3)}:saturation=${sat.toFixed(3)}:brightness=${bright.toFixed(3)}${extra}`;
  if (isSpotlightBukti) {
    out += ",vignette=angle=PI/5.2";
  } else if (cfg.efek_vignette && (peranAlur === "Hook" || peranAlur === "CTA")) {
    out += ",vignette=angle=PI/5";
  }
  return out;
}

async function renderPotongan(params: {
  fileVideo: string;
  mulaiSumber: number;
  butuhDetik: number;
  faktor: number;
  focusX: number;
  focusY: number;
  kecemerlangan: number;
  variasiUlang: string;
  slotIdx: number;
  peranAlur: string | null;
  arahZoom: "in" | "out";
  kekuatanZoom: number;
  outPath: string;
  cfg: KonfigurasiData;
  infoVideo: InfoVideo;
  jumlahFrameOverride?: number;
  transIn?: TransisiGaya;
  efekLayoutAktif?: EfekLayoutBukti;
  pipVideoPath?: string | null;
  pipStart?: number;
}): Promise<void> {
  const {
    fileVideo,
    mulaiSumber,
    butuhDetik,
    faktor,
    focusX,
    focusY,
    kecemerlangan,
    variasiUlang,
    slotIdx,
    peranAlur,
    arahZoom,
    kekuatanZoom,
    outPath,
    cfg,
    infoVideo,
    jumlahFrameOverride,
    transIn = "none",
    efekLayoutAktif = "normal",
    pipVideoPath = null,
    pipStart = 0,
  } = params;

  const caps = await deteksiKapabilitasFfmpeg();
  const enc = await pilihEncoderVideo(cfg);
  const jumlahFrame = Math.max(1, jumlahFrameOverride ?? Math.round(butuhDetik * cfg.fps));
  const stopDur = Math.max(10, Math.floor(butuhDetik) + 5);
  const slowmo = rantaiSlowmo(faktor, variasiUlang, slotIdx, peranAlur, cfg);
  const modeBingkai = String(cfg.mode_bingkai || "crop").toLowerCase();
  const isHook = peranAlur === "Hook";

  const effArahZoom: "in" | "out" =
    cfg.variasi_anti_duplikat &&
    seedByte(String(cfg.anti_duplikat_seed || "default"), slotIdx, 3) % 2 === 1
      ? arahZoom === "in"
        ? "out"
        : "in"
      : arahZoom;

  // Real HDR-to-SDR tone mapping when iPhone/HDR footage is detected (with macOS Homebrew colorspace fallback)
  const hdrPrefix =
    infoVideo.is_hdr && cfg.hdr_ke_sdr
      ? caps.hasZscale && caps.hasTonemap
        ? "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,"
        : caps.hasColorspace
          ? "colorspace=all=bt709:iall=bt2020:fast=1,format=yuv420p,"
          : ""
      : "";

  const runEncodeWithFallback = async (
    buildArgs: (encoder: Awaited<ReturnType<typeof pilihEncoderVideo>>) => string[]
  ) => {
    try {
      await jalankanPerintah("ffmpeg", buildArgs(enc));
    } catch (err) {
      if (!enc.useVideoToolbox) throw err;
      markVideoToolboxUnavailable();
      const swEnc = buildLibx264EncoderConfig(cfg);
      await jalankanPerintah("ffmpeg", buildArgs(swEnc));
    }
  };

  const colorFilter = bangunColorFilter({ kecemerlangan, peranAlur, slotIdx, cfg });
  const transFilter =
    transIn === "key_flash"
      ? ",fade=t=in:st=0:d=0.12:color=white"
      : transIn === "soft_dissolve"
        ? ",fade=t=in:st=0:d=0.16:color=black"
        : "";

  const hasSecondaryClip = Boolean(
    (efekLayoutAktif === "pip_bukti" || efekLayoutAktif === "split_before_after") &&
      pipVideoPath &&
      fs.existsSync(pipVideoPath)
  );

  if (hasSecondaryClip && pipVideoPath) {
    if (efekLayoutAktif === "split_before_after") {
      const halfH = Math.round(cfg.tinggi / 2 / 2) * 2;
      const botH = cfg.tinggi - halfH;
      const filterSplit =
        `[0:v]${hdrPrefix}${slowmo}fps=${cfg.fps},tpad=stop_mode=clone:stop_duration=${stopDur},` +
        `scale=${cfg.lebar}:${halfH}:force_original_aspect_ratio=increase,crop=${cfg.lebar}:${halfH}${colorFilter}[top_v];` +
        `[1:v]fps=${cfg.fps},tpad=stop_mode=clone:stop_duration=${stopDur},` +
        `scale=${cfg.lebar}:${botH}:force_original_aspect_ratio=increase,crop=${cfg.lebar}:${botH}${colorFilter}[bot_v];` +
        `[top_v][bot_v]vstack=inputs=2,` +
        `drawbox=x=0:y=${halfH - 2}:w=${cfg.lebar}:h=4:color=white@0.92:t=fill${transFilter},` +
        `setsar=1,format=yuv420p[vout]`;

      await runEncodeWithFallback((e) => [
        "-y",
        ...e.hwaccelInputArgs,
        "-ss",
        mulaiSumber.toFixed(3),
        "-i",
        fileVideo,
        "-ss",
        Math.max(0, pipStart).toFixed(3),
        "-i",
        pipVideoPath,
        "-an",
        "-filter_complex",
        filterSplit,
        "-map",
        "[vout]",
        "-frames:v",
        String(jumlahFrame),
        ...e.videoCodecArgs,
        outPath,
      ]);
      return;
    }

    // Picture-in-Picture Proof Inset ("pip_bukti")
    const pipW = Math.max(120, Math.round((cfg.lebar * 0.34) / 2) * 2);
    const pipH = Math.max(160, Math.round((pipW * 1.42) / 2) * 2);
    const padPx = Math.max(2, Math.round(4 * (cfg.lebar / 1080)));
    const marginR = Math.round(cfg.lebar * 0.05);
    const topY = Math.round(cfg.tinggi * 0.24);
    const filterPip =
      `[0:v]${hdrPrefix}${slowmo}fps=${cfg.fps},tpad=stop_mode=clone:stop_duration=${stopDur},` +
      `scale=${cfg.lebar}:${cfg.tinggi}:force_original_aspect_ratio=increase,crop=${cfg.lebar}:${cfg.tinggi}${colorFilter}[main_v];` +
      `[1:v]fps=${cfg.fps},tpad=stop_mode=clone:stop_duration=${stopDur},` +
      `scale=${pipW}:${pipH}:force_original_aspect_ratio=increase,crop=${pipW}:${pipH},` +
      `pad=iw+${padPx * 2}:ih+${padPx * 2}:${padPx}:${padPx}:color=white@0.95[pip_v];` +
      `[main_v][pip_v]overlay=x=W-w-${marginR}:y=${topY}:shortest=1${transFilter},` +
      `setsar=1,format=yuv420p[vout]`;

    await runEncodeWithFallback((e) => [
      "-y",
      ...e.hwaccelInputArgs,
      "-ss",
      mulaiSumber.toFixed(3),
      "-i",
      fileVideo,
      "-ss",
      Math.max(0, pipStart).toFixed(3),
      "-i",
      pipVideoPath,
      "-an",
      "-filter_complex",
      filterPip,
      "-map",
      "[vout]",
      "-frames:v",
      String(jumlahFrame),
      ...e.videoCodecArgs,
      outPath,
    ]);
    return;
  }

  if (modeBingkai === "blur") {
    const skala = Math.min(cfg.lebar / Math.max(1, infoVideo.lebar), cfg.tinggi / Math.max(1, infoVideo.tinggi));
    const fgW = Math.min(cfg.lebar, Math.max(2, Math.round((infoVideo.lebar * skala) / 2) * 2));
    const fgH = Math.min(cfg.tinggi, Math.max(2, Math.round((infoVideo.tinggi * skala) / 2) * 2));
    const antiStaticMotion = butuhDetik >= 2.2;
    let fgChain: string;
    if (antiStaticMotion) {
      const fgWZoom = Math.round((fgW * 1.05) / 2) * 2;
      const fgHZoom = Math.round((fgH * 1.05) / 2) * 2;
      const durSeg = Math.max(0.5, butuhDetik).toFixed(2);
      const linT = `min(t/${durSeg}\\,1)`;
      const fExpr = effArahZoom === "out" ? `(${linT})` : `(1-(${linT}))`;
      fgChain =
        `[vfg]scale=${fgWZoom}:${fgHZoom}:flags=bilinear,` +
        `crop='w=${fgW}+(${fgWZoom}-${fgW})*${fExpr}:h=${fgH}+(${fgHZoom}-${fgH})*${fExpr}:x=(iw-ow)/2:y=(ih-oh)/2',` +
        `scale=${fgW}:${fgH}:flags=bilinear${colorFilter}[fg];`;
    } else {
      fgChain = `[vfg]scale=${fgW}:${fgH}:flags=bilinear${colorFilter}[fg];`;
    }
    const filterCmp =
      `[0:v]${hdrPrefix}${slowmo}fps=${cfg.fps},tpad=stop_mode=clone:stop_duration=${stopDur},split=2[vbg][vfg];` +
      `[vbg]scale=${cfg.lebar}:${cfg.tinggi}:force_original_aspect_ratio=increase,crop=${cfg.lebar}:${cfg.tinggi},boxblur=26:2,eq=brightness=-0.06[bg];` +
      fgChain +
      `[bg][fg]overlay=(W-w)/2:(H-h)/2:shortest=1${transFilter},setsar=1,format=yuv420p[vout]`;

    await runEncodeWithFallback((e) => [
      "-y",
      ...e.hwaccelInputArgs,
      "-ss",
      mulaiSumber.toFixed(3),
      "-i",
      fileVideo,
      "-an",
      "-filter_complex",
      filterCmp,
      "-map",
      "[vout]",
      "-frames:v",
      String(jumlahFrame),
      ...e.videoCodecArgs,
      outPath,
    ]);
    return;
  }

  const hookZoom = isHook
    ? Math.max(0.08, Math.min(0.24, kekuatanZoom || cfg.zoom_hook || 0.18))
    : 0;
  const smoothZoom =
    !isHook && cfg.zoom_halus
      ? Math.max(0.06, Math.min(0.14, kekuatanZoom || cfg.zoom_maks || 0.1))
      : !isHook && butuhDetik >= 2.2
        ? 0.04
        : 0;
  const effZoom =
    hookZoom > 0 ? hookZoom : variasiUlang === "zoom_ketat" ? 0.14 : smoothZoom;
  const w0 = effZoom > 0 ? Math.round((cfg.lebar * (1 + effZoom)) / 2) * 2 : cfg.lebar;
  const h0 = effZoom > 0 ? Math.round((cfg.tinggi * (1 + effZoom)) / 2) * 2 : cfg.tinggi;

  const useSmartFocal = Math.abs(focusX - 0.5) > 0.06;
  const cropX = useSmartFocal
    ? `max(0,min(iw-ow,iw*${focusX.toFixed(3)}-ow/2))`
    : `(iw-ow)/2`;
  const cropY = useSmartFocal
    ? `max(0,min(ih-oh,ih*${focusY.toFixed(3)}-oh/2))`
    : `(ih-oh)/2`;

  const vfParts = [
    `${hdrPrefix}${slowmo}fps=${cfg.fps}`,
    `scale=${w0}:${h0}:force_original_aspect_ratio=increase`,
    `crop=${w0}:${h0}:'${cropX}':'${cropY}'`,
    "setsar=1",
    `tpad=stop_mode=clone:stop_duration=${stopDur}`,
  ];
  if (isHook && effZoom > 0) {
    const durSnap = Math.min(0.45, Math.max(0.25, butuhDetik * 0.55));
    const easeOut = `1-pow(1-min(t/${durSnap.toFixed(2)}\\,1)\\,3)`;
    const factorExpr = slotIdx === 0 || effArahZoom === "out" ? `(${easeOut})` : `(1-(${easeOut}))`;
    vfParts.push(
      `crop='w=${cfg.lebar}+(${w0}-${cfg.lebar})*${factorExpr}:h=${cfg.tinggi}+(${h0}-${cfg.tinggi})*${factorExpr}:x=(iw-ow)/2:y=(ih-oh)/2'`,
      `scale=${cfg.lebar}:${cfg.tinggi}:flags=bilinear`
    );
  } else if (smoothZoom > 0) {
    const durSeg = Math.max(0.5, butuhDetik).toFixed(2);
    const linT = `min(t/${durSeg}\\,1)`;
    const factorExpr = effArahZoom === "out" ? `(${linT})` : `(1-(${linT}))`;
    vfParts.push(
      `crop='w=${cfg.lebar}+(${w0}-${cfg.lebar})*${factorExpr}:h=${cfg.tinggi}+(${h0}-${cfg.tinggi})*${factorExpr}:x=(iw-ow)/2:y=(ih-oh)/2'`,
      `scale=${cfg.lebar}:${cfg.tinggi}:flags=bilinear`
    );
  } else if (effZoom > 0) {
    vfParts.push(`crop=${cfg.lebar}:${cfg.tinggi}`);
  }
  if (colorFilter) vfParts.push(colorFilter.replace(/^,/, ""));
  if (transFilter) vfParts.push(transFilter.replace(/^,/, ""));
  vfParts.push("setsar=1", "format=yuv420p");
  const vf = vfParts.join(",");

  await runEncodeWithFallback((e) => [
    "-y",
    ...e.hwaccelInputArgs,
    "-ss",
    mulaiSumber.toFixed(3),
    "-i",
    fileVideo,
    "-an",
    "-vf",
    vf,
    "-frames:v",
    String(jumlahFrame),
    ...e.videoCodecArgs,
    outPath,
  ]);
}

function pilihTitikSfxTransisi(
  slots: Rencana["slot"],
  jumlahVariasi: number,
  cfg: KonfigurasiData
): Array<{ waktu: number; sfxIdx: number; volume: number }> {
  const titik: Array<{ waktu: number; sfxIdx: number; volume: number }> = [];
  let hitungPadat = 0;
  for (let i = 1; i < slots.length; i++) {
    const sCur = slots[i];
    const sPrev = slots[i - 1];
    const roleShift = Boolean(sCur.peran_alur && sPrev.peran_alur && sCur.peran_alur !== sPrev.peran_alur);
    const isPadat = Boolean(sCur.padat || sPrev.padat || Number(sCur.durasi) < 1.8);
    let vol: number;
    if (roleShift) {
      hitungPadat = 0;
      vol = Math.min(0.65, cfg.volume_sfx_transisi * 1.05);
    } else if (isPadat) {
      hitungPadat++;
      if (!(i === 1 && sCur.peran_alur === "Hook") && cfg.sfx_padat_interval > 1 && hitungPadat % cfg.sfx_padat_interval === 1) {
        continue;
      }
      vol = cfg.volume_sfx_transisi * cfg.sfx_padat_skala_volume;
    } else {
      hitungPadat = 0;
      vol = cfg.volume_sfx_transisi;
    }
    if (i === 1 && sCur.peran_alur === "Hook") {
      vol = Math.min(0.65, vol * 1.25);
    }
    titik.push({
      waktu: Number(sCur.mulai),
      sfxIdx: titik.length % Math.max(1, jumlahVariasi),
      volume: Number(vol.toFixed(4)),
    });
  }
  return titik;
}

export async function rakitDariRencana(params: {
  rencana: Rencana;
  folderProyek: string;
  cfg: KonfigurasiData;
  output?: string | null;
  bgmOverride?: string | null;
}): Promise<{ outputPath: string; cacheHit: number; totalPotongan: number }> {
  const { rencana, folderProyek, cfg, output, bgmOverride } = params;
  const namaProyek = rencana.proyek || path.basename(path.resolve(folderProyek));
  const outputAbs = pathOutputProyek(namaProyek, folderProyek, cfg.folder_output, output);

  const folderTemp = path.join(folderProyek, "_temp");
  fs.rmSync(folderTemp, { recursive: true, force: true });
  fs.mkdirSync(folderTemp, { recursive: true });

  const slots = rencana.slot;
  const durAudio = Number(rencana.durasi_audio);
  const fileAudio = path.resolve(rencana.audio);
  const overlayInfo = rencana.overlay || hitungRencanaOverlay(null, slots, durAudio, cfg);
  const outroDetik = Number(overlayInfo.outro_detik || 0);
  const durTotalTarget = Math.max(
    durAudio + outroDetik,
    Number(overlayInfo.durasi_video_total || durAudio + outroDetik)
  );
  const targetTotalFrames = Math.max(
    slots.length,
    Math.ceil((durTotalTarget - 1e-6) * cfg.fps)
  );
  const durTotalVideo = Number((targetTotalFrames / cfg.fps).toFixed(6));

  const slotFrameTargets: number[] = [];
  let prevCumFrames = 0;
  for (let i = 0; i < slots.length; i++) {
    const cumFrames =
      i === slots.length - 1
        ? targetTotalFrames
        : Math.max(
            prevCumFrames + 1,
            Math.min(
              targetTotalFrames - (slots.length - 1 - i),
              Math.round(Number(slots[i].akhir) * cfg.fps)
            )
          );
    slotFrameTargets.push(cumFrames - prevCumFrames);
    prevCumFrames = cumFrames;
  }

  try {
    const infoCache = new Map<string, InfoVideo>();
    for (const s of slots) {
      const vp = path.resolve(s.video_path);
      if (!infoCache.has(vp)) {
        infoCache.set(vp, await deteksiInfoVideo(vp));
      }
    }

    const folderCachePotongan = path.join(folderProyek, "_cache", "potongan");
    if (cfg.gunakan_cache && cfg.cache_potongan) {
      fs.mkdirSync(folderCachePotongan, { recursive: true });
    }

    const caps = await deteksiKapabilitasFfmpeg();
    const enc = await pilihEncoderVideo(cfg);

    const daftar: string[] = new Array(slots.length).fill("");
    let cacheHit = 0;

    await jalankanParalelTerbatas(
      slots,
      cfg.jumlah_worker_render || 2,
      async (s, i) => {
        const slotFrames = slotFrameTargets[i];
        const butuh = Number((slotFrames / cfg.fps).toFixed(6));
        const vp = path.resolve(s.video_path);
        const iv = infoCache.get(vp)!;
        const focusX = Number(s.focus_x ?? 0.5);
        const focusY = Number(s.focus_y ?? 0.5);
        const kecemerlangan = Number(s.kecemerlangan ?? 0.65);
        const variasiUlang = String(s.variasi_ulang || "normal");

        const prevRole = i > 0 ? slots[i - 1]?.peran_alur : null;
        const curRole = s.peran_alur ?? null;
        const transMode: TransisiGaya = cfg.transisi_gaya || "none";
        const isKeyBoundary =
          i > 0 &&
          transMode !== "none" &&
          Boolean(
            curRole &&
              prevRole &&
              prevRole !== curRole &&
              (prevRole === "Hook" || curRole === "Solusi" || curRole === "CTA")
          );
        const transIn: TransisiGaya = isKeyBoundary ? transMode : "none";

        const layoutCfg: EfekLayoutBukti =
          overlayInfo.efek_layout_bukti || cfg.efek_layout_bukti || "normal";
        const isLayoutSlot =
          layoutCfg !== "normal" &&
          (curRole === "Bukti" || (layoutCfg === "pip_bukti" && (curRole === "Solusi" || curRole === "Keinginan")));
        let pipVideoPath: string | null = null;
        let pipStart = 0;
        let efekLayoutAktif: EfekLayoutBukti = "normal";
        if (isLayoutSlot) {
          const altDiff = (s.kandidat_alternatif || []).find(
            (a) => Number(a.video_id) !== Number(s.video_id) && fs.existsSync(path.resolve(a.video_path))
          );
          if (altDiff) {
            pipVideoPath = path.resolve(altDiff.video_path);
            pipStart = Number(altDiff.sumber_mulai || 0);
            efekLayoutAktif = layoutCfg;
          } else {
            const sumberList = rencana.video_sumber || [];
            const targetRole = s.kategori_media === "demo" ? "detail" : "demo";
            const srcDiff =
              sumberList.find(
                (v) =>
                  Number(v.id) !== Number(s.video_id) &&
                  v.role === targetRole &&
                  fs.existsSync(path.resolve(v.path))
              ) ||
              sumberList.find(
                (v) => Number(v.id) !== Number(s.video_id) && fs.existsSync(path.resolve(v.path))
              );
            if (srcDiff) {
              pipVideoPath = path.resolve(srcDiff.path);
              pipStart = 0;
              efekLayoutAktif = layoutCfg;
            }
          }
        }

        const key = kunciCachePotongan({
          videoPath: vp,
          sumberMulai: Number(s.sumber_mulai),
          butuhDetik: butuh,
          jumlahFrame: slotFrames,
          faktorSlowmo: Number(s.faktor_slowmo),
          focusX,
          focusY,
          kecemerlangan,
          variasiUlang,
          slotIdx: i,
          peranAlur: s.peran_alur ?? null,
          arahZoom: s.arah_zoom || (i % 2 === 0 ? "out" : "in"),
          kekuatanZoom: Number(s.kekuatan_zoom || 0),
          cfg,
          useVideoToolbox: enc.useVideoToolbox,
          transIn,
          efekLayoutAktif,
          pipVideoPath,
          pipStart,
        });
        const cachedPath = path.join(folderCachePotongan, `${key}.mp4`);
        if (
          cfg.gunakan_cache &&
          cfg.cache_potongan &&
          fs.existsSync(cachedPath) &&
          fs.statSync(cachedPath).size > 1000
        ) {
          daftar[i] = path.resolve(cachedPath);
          cacheHit++;
        } else {
          const outP = path.join(folderTemp, `p${String(i).padStart(3, "0")}.mp4`);
          await renderPotongan({
            fileVideo: vp,
            mulaiSumber: Number(s.sumber_mulai),
            butuhDetik: butuh,
            jumlahFrameOverride: slotFrames,
            faktor: Number(s.faktor_slowmo),
            focusX,
            focusY,
            kecemerlangan,
            variasiUlang,
            slotIdx: i,
            peranAlur: s.peran_alur ?? null,
            arahZoom: s.arah_zoom || (i % 2 === 0 ? "out" : "in"),
            kekuatanZoom: Number(s.kekuatan_zoom || 0),
            outPath: outP,
            cfg,
            infoVideo: iv,
            transIn,
            efekLayoutAktif,
            pipVideoPath,
            pipStart,
          });
          if (cfg.gunakan_cache && cfg.cache_potongan) {
            fs.copyFileSync(outP, cachedPath);
            daftar[i] = path.resolve(cachedPath);
          } else {
            daftar[i] = path.resolve(outP);
          }
        }
      }
    );

    const fileDaftar = path.join(folderTemp, "daftar.txt");
    fs.writeFileSync(
      fileDaftar,
      daftar.map((d) => `file '${d.replace(/'/g, "'\\''")}'`).join("\n") + "\n",
      "utf8"
    );

    const sfxAktif = cfg.sfx_aktif !== false;
    const { sfxAwal } = await buatSfx(folderProyek, FOLDER_UTAMA);
    const sfxTransAll = await kumpulkanSfxTransisi(folderProyek, FOLDER_UTAMA);
    const { sfxKetik, sfxTing, sfxHookPop, sfxCtaWhoosh, sfxCtaClick, sfxCtaSparkle } =
      await siapkanSfxOverlay(folderProyek, FOLDER_UTAMA);

    let bgmPath =
      cfg.bgm_aktif === false
        ? null
        : bgmOverride ||
          overlayInfo.bgm_file ||
          cariBgm(folderProyek, cfg, null, {
            seed: cfg.anti_duplikat_seed || namaProyek,
          });
    if (bgmPath && !fs.existsSync(bgmPath)) bgmPath = null;

    const ctaAssets = overlayInfo.cta_aktif
      ? await renderCtaOverlayAssets({ overlayInfo, cfg, folderTemp })
      : null;

    let assFilename: string | null = null;
    const hasProofAss = Boolean(
      overlayInfo.proof_callout_aktif && (overlayInfo.proof_callouts || []).length > 0
    );
    const hasCtaReasonAss = Boolean(
      !ctaAssets &&
        overlayInfo.cta_aktif &&
        overlayInfo.cta_alasan_aktif !== false &&
        overlayInfo.cta_alasan_text &&
        (overlayInfo.cta_gaya_visual || cfg.cta_gaya_visual) !== "pill_minimal"
    );
    if (
      overlayInfo.subtitle_aktif ||
      hasProofAss ||
      hasCtaReasonAss ||
      (overlayInfo.hook_aktif && overlayInfo.hook_text && cfg.hook_animasi_ketik)
    ) {
      const assPath = path.join(folderTemp, "subtitles.ass");
      const extraKeywords = [
        String(rencana.produk?.nama_produk || ""),
        ...(Array.isArray(rencana.produk?.daftar_bukti) ? rencana.produk.daftar_bukti : []),
        String(overlayInfo.promo_badge_text || ""),
      ].filter(Boolean);
      if (bangunFileAss(slots, cfg, assPath, overlayInfo, Boolean(ctaAssets), extraKeywords)) {
        assFilename = "subtitles.ass";
      }
    }

    const titik = sfxAktif ? pilihTitikSfxTransisi(slots, sfxTransAll.length, cfg) : [];
    const ketikTimings =
      sfxAktif && overlayInfo.hook_aktif && (overlayInfo.hook_ketik_timings || []).length
        ? overlayInfo.hook_ketik_timings.slice(0, 12)
        : [];
    const ctaSfxPreset = overlayInfo.cta_sfx_preset || cfg.cta_sfx_preset || "whoosh_click";
    const ctaTingWaktu =
      sfxAktif && overlayInfo.cta_aktif && ctaSfxPreset !== "silent"
        ? Number(overlayInfo.cta_mulai || 0)
        : null;
    const ctaTapWaktu =
      sfxAktif && overlayInfo.cta_aktif && ctaSfxPreset !== "silent"
        ? Number(overlayInfo.cta_tap_timing ?? Number(overlayInfo.cta_mulai || 0) + 0.38)
        : null;

    const cmd: string[] = [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      "daftar.txt",
      "-i",
      fileAudio,
    ];
    if (sfxAktif) {
      cmd.push("-i", path.resolve(sfxAwal));
    }

    const audioParts: string[] = [];
    const tailPadSec = Math.max(0.2, durTotalVideo - durAudio + outroDetik + 0.15);
    const apad = `,apad=pad_dur=${tailPadSec.toFixed(3)}`;
    const voMasterChain = cfg.vo_mastering
      ? `,highpass=f=85${caps.hasAfftdn ? ",afftdn=nf=-25" : ""},acompressor=threshold=-18dB:ratio=3:attack=15:release=180:makeup=2,equalizer=f=3000:width_type=h:width=1200:g=2.0`
      : "";

    audioParts.push(
      `[1:a]aformat=sample_rates=44100:channel_layouts=stereo${voMasterChain}${apad},atrim=0:${durTotalVideo.toFixed(3)},asetpts=PTS-STARTPTS[voice_base]`
    );
    if (bgmPath) {
      audioParts.push("[voice_base]asplit=2[voice][voice_sc]");
    } else {
      audioParts.push("[voice_base]anull[voice]");
    }
    const labelMix = ["[voice]"];
    let nextInp = 2;

    if (sfxAktif) {
      nextInp = 3;
      audioParts.push(
        `[2:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${cfg.volume_sfx_awal}[sa]`
      );
      labelMix.push("[sa]");

      const perSfxIdx = new Map<number, Array<{ ti: number; waktu: number; volume: number }>>();
      titik.forEach((item, ti) => {
        const list = perSfxIdx.get(item.sfxIdx) || [];
        list.push({ ti, waktu: item.waktu, volume: item.volume });
        perSfxIdx.set(item.sfxIdx, list);
      });
      for (const [sfxI, list] of perSfxIdx.entries()) {
        const inpIdx = nextInp++;
        cmd.push("-i", path.resolve(sfxTransAll[sfxI]));
        if (list.length > 1) {
          const splitLbls = list.map((_, k) => `[ts_${sfxI}_${k}]`).join("");
          audioParts.push(
            `[${inpIdx}:a]aformat=sample_rates=44100:channel_layouts=stereo,asplit=${list.length}${splitLbls}`
          );
          list.forEach((it, k) => {
            const ms = Math.max(0, Math.round((it.waktu - cfg.sfx_maju) * 1000));
            audioParts.push(`[ts_${sfxI}_${k}]volume=${it.volume},adelay=${ms}|${ms}[dt_${it.ti}]`);
            labelMix.push(`[dt_${it.ti}]`);
          });
        } else {
          const it = list[0];
          const ms = Math.max(0, Math.round((it.waktu - cfg.sfx_maju) * 1000));
          audioParts.push(
            `[${inpIdx}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${it.volume},adelay=${ms}|${ms}[dt_${it.ti}]`
          );
          labelMix.push(`[dt_${it.ti}]`);
        }
      }

      const hookAnimMode = overlayInfo.hook_animasi_mode || cfg.hook_animasi_mode || "instant_pop";
      if (hookAnimMode === "instant_pop" && ketikTimings.length && fs.existsSync(sfxHookPop)) {
        const popInp = nextInp++;
        cmd.push("-i", path.resolve(sfxHookPop));
        const msPop = Math.max(0, Math.round(ketikTimings[0] * 1000));
        const volPop = Math.max(cfg.volume_sfx_ketik, 0.42);
        audioParts.push(
          `[${popInp}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${volPop},adelay=${msPop}|${msPop}[d_hpop]`
        );
        labelMix.push("[d_hpop]");
      } else if (ketikTimings.length && fs.existsSync(sfxKetik)) {
        const ketikInp = nextInp++;
        cmd.push("-i", path.resolve(sfxKetik));
        if (ketikTimings.length > 1) {
          const splitK = ketikTimings.map((_, i) => `[sk_${i}]`).join("");
          audioParts.push(
            `[${ketikInp}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${cfg.volume_sfx_ketik},asplit=${ketikTimings.length}${splitK}`
          );
          ketikTimings.forEach((tk, i) => {
            const ms = Math.max(0, Math.round(tk * 1000));
            audioParts.push(`[sk_${i}]adelay=${ms}|${ms}[dk_${i}]`);
            labelMix.push(`[dk_${i}]`);
          });
        } else {
          const ms = Math.max(0, Math.round(ketikTimings[0] * 1000));
          audioParts.push(
            `[${ketikInp}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${cfg.volume_sfx_ketik},adelay=${ms}|${ms}[dk_0]`
          );
          labelMix.push("[dk_0]");
        }
      }

      if (ctaTingWaktu !== null) {
        const entrySfx =
          ctaSfxPreset === "promo_sparkle"
            ? { file: sfxCtaSparkle, vol: Math.min(0.45, cfg.volume_sfx_ting * 1.05), lead: 0.05 }
            : ctaSfxPreset === "ting_pop"
              ? { file: sfxTing, vol: cfg.volume_sfx_ting, lead: 0.04 }
              : { file: sfxCtaWhoosh, vol: Math.min(0.48, cfg.volume_sfx_ting * 1.12), lead: 0.08 };
        if (fs.existsSync(entrySfx.file)) {
          const ctaEntryInp = nextInp++;
          cmd.push("-i", path.resolve(entrySfx.file));
          const msEntry = Math.max(0, Math.round((ctaTingWaktu - entrySfx.lead) * 1000));
          audioParts.push(
            `[${ctaEntryInp}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${entrySfx.vol.toFixed(3)},adelay=${msEntry}|${msEntry}[d_cta_in]`
          );
          labelMix.push("[d_cta_in]");
        }
        if (ctaTapWaktu !== null && fs.existsSync(sfxCtaClick)) {
          const ctaTapInp = nextInp++;
          cmd.push("-i", path.resolve(sfxCtaClick));
          const msTap = Math.max(0, Math.round(ctaTapWaktu * 1000));
          const volTap =
            ctaSfxPreset === "whoosh_click"
              ? Math.min(0.42, cfg.volume_sfx_ting * 0.96)
              : Math.min(0.35, cfg.volume_sfx_ting * 0.78);
          audioParts.push(
            `[${ctaTapInp}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${volTap.toFixed(3)},adelay=${msTap}|${msTap}[d_cta_tap]`
          );
          labelMix.push("[d_cta_tap]");
        }
      }
    }

    if (bgmPath) {
      const bgmInp = nextInp++;
      const bgmOffset = Math.max(0, Number(overlayInfo.bgm_start_offset || 0));
      if (cfg.bgm_auto_energy_start && bgmOffset > 0.2) {
        cmd.push("-ss", bgmOffset.toFixed(2), "-stream_loop", "-1", "-i", path.resolve(bgmPath));
      } else {
        cmd.push("-stream_loop", "-1", "-i", path.resolve(bgmPath));
      }
      const fadeIn = Math.min(cfg.bgm_fade_in, durTotalVideo * 0.25);
      const fadeOutCap = overlayInfo.cta_aktif ? 0.45 : cfg.bgm_fade_out;
      const fadeOut = Math.min(fadeOutCap, cfg.bgm_fade_out, durTotalVideo * 0.35);
      const stOut = Math.max(0, durTotalVideo - fadeOut);
      let preCtaDip = "";
      if (overlayInfo.cta_aktif) {
        const dipStart = Math.max(0, Number(overlayInfo.cta_mulai || 0) - 0.18);
        const dipEnd = Math.min(durTotalVideo, Number(overlayInfo.cta_mulai || 0) + 0.08);
        if (dipEnd > dipStart + 0.05 && dipStart > 0.2) {
          preCtaDip = `,volume=0.55:enable='between(t,${dipStart.toFixed(3)},${dipEnd.toFixed(3)})'`;
        }
      }
      audioParts.push(
        `[${bgmInp}:a]aformat=sample_rates=44100:channel_layouts=stereo,atrim=0:${durTotalVideo.toFixed(3)},asetpts=PTS-STARTPTS,volume=${cfg.bgm_volume}${preCtaDip},afade=t=in:st=0:d=${fadeIn.toFixed(3)},afade=t=out:st=${stOut.toFixed(3)}:d=${fadeOut.toFixed(3)}[bgm_prep]`
      );
      audioParts.push(
        "[bgm_prep][voice_sc]sidechaincompress=threshold=0.018:ratio=6:attack=25:release=280:makeup=1[bgm_duck]"
      );
      labelMix.push("[bgm_duck]");
    }

    const mixPrefix = `${audioParts.join(";")};${labelMix.join("")}amix=inputs=${labelMix.length}:duration=first:dropout_transition=0:normalize=0`;

    // Two-pass loudnorm when enabled and output target is full resolution
    let loudnormStage = `loudnorm=I=${cfg.target_lufs.toFixed(1)}:TP=-1.5:LRA=11`;
    if (cfg.loudnorm_two_pass && cfg.lebar >= 720) {
      const measured = await ukurLoudnessTwoPass(
        cmd.slice(1), // exclude "-y"
        mixPrefix,
        cfg.target_lufs,
        folderTemp
      );
      if (measured) {
        loudnormStage =
          `loudnorm=I=${cfg.target_lufs.toFixed(1)}:TP=-1.5:LRA=11:` +
          `measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:` +
          `measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:` +
          `offset=${measured.offset}:linear=true`;
      }
    }

    let ctaCardInpIdx: number | null = null;
    let ctaShimmerInpIdx: number | null = null;
    let ctaCursorInpIdx: number | null = null;
    if (ctaAssets) {
      ctaCardInpIdx = nextInp++;
      cmd.push("-loop", "1", "-t", durTotalVideo.toFixed(3), "-i", ctaAssets.cardPngPath);
      if (ctaAssets.shimmerPngPath) {
        ctaShimmerInpIdx = nextInp++;
        cmd.push("-loop", "1", "-t", durTotalVideo.toFixed(3), "-i", ctaAssets.shimmerPngPath);
      }
      if (ctaAssets.cursorPngPath) {
        ctaCursorInpIdx = nextInp++;
        cmd.push("-loop", "1", "-t", durTotalVideo.toFixed(3), "-i", ctaAssets.cursorPngPath);
      }
    }

    const isSeamlessLoop = Boolean(cfg.seamless_loop || overlayInfo.seamless_loop);
    const audioLoopFade = isSeamlessLoop
      ? `,afade=t=in:st=0:d=0.06,afade=t=out:st=${Math.max(0.2, durTotalVideo - 0.12).toFixed(3)}:d=0.12`
      : "";
    const filterAudio = `${mixPrefix},${loudnormStage}${audioLoopFade},alimiter=limit=0.95[aout]`;

    const { filterChain: overlayVf, outputLabel: vOutLbl } = bangunFilterOverlayVideo({
      overlayInfo,
      assFilename,
      cfg,
      ctaAssets,
      ctaCardInpIdx,
      ctaShimmerInpIdx,
      ctaCursorInpIdx,
    });

    const loopOutStart = Math.max(0.2, durTotalVideo - 0.12).toFixed(3);
    let finalOverlayVf = overlayVf;
    let finalVOutLbl = vOutLbl;
    if (isSeamlessLoop) {
      if (finalOverlayVf && finalVOutLbl) {
        finalOverlayVf = `${finalOverlayVf};${finalVOutLbl}fade=t=in:st=0:d=0.08,fade=t=out:st=${loopOutStart}:d=0.12[v_loop]`;
        finalVOutLbl = "[v_loop]";
      } else {
        finalOverlayVf = `[0:v]fade=t=in:st=0:d=0.08,fade=t=out:st=${loopOutStart}:d=0.12[v_loop]`;
        finalVOutLbl = "[v_loop]";
      }
    }

    const tailArgs = [
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-t",
      durTotalVideo.toFixed(3),
      "-movflags",
      "+faststart",
      outputAbs,
    ];

    if (finalOverlayVf && finalVOutLbl) {
      const baseCmd = [
        ...cmd,
        "-filter_complex",
        `${finalOverlayVf};${filterAudio}`,
        "-map",
        finalVOutLbl,
        "-map",
        "[aout]",
      ];
      try {
        await jalankanPerintah("ffmpeg", [...baseCmd, ...enc.videoCodecArgs, ...tailArgs], folderTemp);
      } catch (err) {
        if (!enc.useVideoToolbox) throw err;
        markVideoToolboxUnavailable();
        const swEnc = buildLibx264EncoderConfig(cfg);
        await jalankanPerintah("ffmpeg", [...baseCmd, ...swEnc.videoCodecArgs, ...tailArgs], folderTemp);
      }
    } else {
      await jalankanPerintah(
        "ffmpeg",
        [
          ...cmd,
          "-filter_complex",
          filterAudio,
          "-map",
          "0:v",
          "-map",
          "[aout]",
          "-c:v",
          "copy",
          ...tailArgs,
        ],
        folderTemp
      );
    }

    return { outputPath: outputAbs, cacheHit, totalPotongan: slots.length };
  } finally {
    fs.rmSync(folderTemp, { recursive: true, force: true });
  }
}

export async function eksporPreviewCepat(
  rencana: Rencana,
  folderProyek: string
): Promise<{
  output_path: string;
  waktu_detik: number;
  cache_hit: number;
  total_potongan: number;
  resolusi: string;
  log_kualitas: string;
}> {
  const t0 = Date.now();
  const cfgPrev = cfgDariRencana(rencana);
  cfgPrev.lebar = 360;
  cfgPrev.tinggi = 640;
  cfgPrev.fps = 24;
  cfgPrev.zoom_halus = false;
  cfgPrev.cache_potongan = true;
  cfgPrev.gunakan_cache = true;

  const folderLap = path.join(folderProyek, "_laporan");
  fs.mkdirSync(folderLap, { recursive: true });
  const outPrev = path.join(folderLap, "preview_cepat.mp4");

  const rencanaPrev: Rencana = JSON.parse(JSON.stringify(rencana));
  rehitungTimelineSlot(rencanaPrev, cfgPrev);
  cfgPrev.cta_ikon_y_bawah = Math.round(640 * 0.77);

  const res = await rakitDariRencana({
    rencana: rencanaPrev,
    folderProyek,
    cfg: cfgPrev,
    output: outPrev,
  });

  return {
    output_path: res.outputPath,
    waktu_detik: Number(((Date.now() - t0) / 1000).toFixed(2)),
    cache_hit: res.cacheHit,
    total_potongan: res.totalPotongan,
    resolusi: "360x640",
    log_kualitas: `cache_potongan=${res.cacheHit}/${res.totalPotongan}`,
  };
}

export async function eksporFinal(
  rencana: Rencana,
  folderProyek: string,
  rencanaPath?: string | null,
  output?: string | null
): Promise<{
  output_path: string;
  waktu_detik: number;
  cache_hit: number;
  total_potongan: number;
  loudness: LoudnessInfo | null;
  resolusi: string;
  log_kualitas: string;
}> {
  const t0 = Date.now();
  const cfgFinal = cfgDariRencana(rencana);
  rehitungTimelineSlot(rencana, cfgFinal);
  if (rencanaPath) {
    simpanRencana(rencana, rencanaPath);
  }

  const res = await rakitDariRencana({
    rencana,
    folderProyek,
    cfg: cfgFinal,
    output,
  });
  const loudness =
    rencana.algoritma !== "lama" ? await ukurLoudnessEbur128(res.outputPath) : null;

  return {
    output_path: res.outputPath,
    waktu_detik: Number(((Date.now() - t0) / 1000).toFixed(2)),
    cache_hit: res.cacheHit,
    total_potongan: res.totalPotongan,
    loudness,
    resolusi: `${cfgFinal.lebar}x${cfgFinal.tinggi}`,
    log_kualitas: `cache_potongan=${res.cacheHit}/${res.totalPotongan}`,
  };
}

export { muatRencana, simpanRencana };
