import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  FOLDER_UTAMA,
  buatKonfigurasiDefault,
} from "./config.js";
import {
  buatSfx,
  cariBgm,
  deteksiInfoVideo,
  deteksiKapabilitasFfmpeg,
  jalankanPerintah,
  kumpulkanSfxTransisi,
  pilihEncoderVideo,
  siapkanSfxOverlay,
  ukurLoudnessEbur128,
  ukurLoudnessTwoPass,
} from "./ffmpeg.js";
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
  InfoProyek,
  InfoVideo,
  KandidatAlternatif,
  KonfigurasiData,
  LoudnessInfo,
  Rencana,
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
    bahasa: null,
    pengaturan: { ...(rencana.pengaturan || {}) },
    sumber_config: null,
    preset: prod.preset || null,
    hook_varian: Array.isArray(prod.hook_varian) ? [...prod.hook_varian] : [],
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
  if (ovLama.hook_warna_tekanan) cfgLokal.hook_warna_tekanan = ovLama.hook_warna_tekanan;

  const ovBaru = hitungRencanaOverlay(info, slots, durAudio, cfgLokal);
  if (ovLama.bgm_file) ovBaru.bgm_file = ovLama.bgm_file;
  if (
    (ovLama.cta_jenis === "keranjang" || ovLama.cta_jenis === "follow") &&
    ovLama.cta_sumber === "manual"
  ) {
    ovBaru.cta_jenis = ovLama.cta_jenis;
    ovBaru.cta_sumber = "manual";
    if (ovBaru.cta_jenis === "follow") ovBaru.cta_posisi_kiri = false;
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
  const durTotalOv = Number(ov?.durasi_video_total || durAudio + outro);
  const sinkronOutro = Math.abs(durTotalOv - (durAudio + outro)) <= 0.03;
  const sinkron = Boolean(slots.length) && selisih <= 0.03 && kontinu && sinkronOutro;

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

  return {
    sinkron,
    selisih_detik: Number(selisih.toFixed(4)),
    durasi_slot_total: Number(totalSlot.toFixed(4)),
    durasi_audio: Number(durAudio.toFixed(4)),
    outro_detik: Number(outro.toFixed(4)),
    durasi_video_total: Number(durTotalOv.toFixed(4)),
    peringatan_alur: peringatan,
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
  }
): Rencana {
  const { slotIdx, sumberMulai, durasiSlot } = params;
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
    ctaJenis?: string | null;
    hookAktif?: boolean | null;
    ctaAktif?: boolean | null;
    subtitleAktif?: boolean | null;
    hookWarnaTekanan?: string | null;
    modeBingkai?: string | null;
  }
): Rencana {
  const cfgAktif = cfgDariRencana(rencana);
  rencana.produk = rencana.produk || ({} as any);
  rencana.overlay = rencana.overlay || ({} as any);
  rencana.pengaturan = rencana.pengaturan || {};

  if (params.hookText !== undefined && params.hookText !== null) {
    const bersihH = params.hookText.trim();
    rencana.produk.hook_text = bersihH || null;
  }
  if (params.ctaText !== undefined && params.ctaText !== null) {
    const bersihC = params.ctaText.trim();
    rencana.produk.cta_text = bersihC || null;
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
  if (params.hookWarnaTekanan === "kuning" || params.hookWarnaTekanan === "merah") {
    rencana.overlay!.hook_warna_tekanan = params.hookWarnaTekanan;
    rencana.pengaturan.hook_warna_tekanan = params.hookWarnaTekanan;
  }
  if (params.ctaJenis === "keranjang" || params.ctaJenis === "follow") {
    rencana.overlay!.cta_jenis = params.ctaJenis;
    rencana.overlay!.cta_sumber = "manual";
    rencana.overlay!.cta_posisi_kiri = params.ctaJenis === "keranjang";
  }
  if (params.modeBingkai === "crop" || params.modeBingkai === "blur") {
    rencana.pengaturan.mode_bingkai = params.modeBingkai;
    cfgAktif.mode_bingkai = params.modeBingkai;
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
  const durSlot = Number(s.durasi);
  const alternatif = [...(s.kandidat_alternatif || [])];

  const semua: KandidatAlternatif[] = [];
  const terlihat = new Set<string>();
  const tambahKandidat = (item: KandidatAlternatif, asal: string) => {
    const vid = Number(item.video_id);
    const mulai = Number(item.sumber_mulai);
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
    const langkah = Math.max(1.5, Math.min(3.0, durSlot));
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
          isi_utama: "segmen_video",
          kategori_bukti: [],
          alasan: `${vInfo.file} @ ${tCur.toFixed(1)}s`,
        },
        "garis_waktu"
      );
      tCur += langkah;
    }
  }

  return {
    slot_indeks: slotIdx,
    alternatif,
    semua_kandidat: semua,
    peta_video: sumberList,
  };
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
  cfg: KonfigurasiData;
  useVideoToolbox: boolean;
}): string {
  const st = fs.existsSync(params.videoPath) ? fs.statSync(params.videoPath) : null;
  const payload = JSON.stringify({
    vp: path.resolve(params.videoPath),
    size: st?.size || 0,
    mtime: st?.mtimeMs || 0,
    m: Number(params.sumberMulai.toFixed(3)),
    b: Number(params.butuhDetik.toFixed(3)),
    f: Number(params.faktorSlowmo.toFixed(4)),
    fx: Number(params.focusX.toFixed(2)),
    fy: Number(params.focusY.toFixed(2)),
    br: Number(params.kecemerlangan.toFixed(2)),
    vu: params.variasiUlang,
    w: params.cfg.lebar,
    h: params.cfg.tinggi,
    fps: params.cfg.fps,
    mb: params.cfg.mode_bingkai,
    hdr: params.cfg.hdr_ke_sdr,
    wc: params.cfg.warna_konsisten,
    vt: params.useVideoToolbox,
  });
  return crypto.createHash("sha256").update(payload).digest("hex").slice(0, 24);
}

function rantaiSlowmo(
  faktor: number,
  variasiUlang: string,
  cfg: KonfigurasiData
): string {
  if (variasiUlang === "speed_115" && faktor <= 1.05) {
    return "setpts=PTS/1.15,";
  }
  if (faktor <= 1.001) return "";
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

async function renderPotongan(params: {
  fileVideo: string;
  mulaiSumber: number;
  butuhDetik: number;
  faktor: number;
  focusX: number;
  focusY: number;
  kecemerlangan: number;
  variasiUlang: string;
  outPath: string;
  cfg: KonfigurasiData;
  infoVideo: InfoVideo;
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
    outPath,
    cfg,
    infoVideo,
  } = params;

  const caps = await deteksiKapabilitasFfmpeg();
  const enc = await pilihEncoderVideo(cfg);
  const jumlahFrame = Math.max(1, Math.round(butuhDetik * cfg.fps));
  const stopDur = Math.max(10, Math.floor(butuhDetik) + 5);
  const slowmo = rantaiSlowmo(faktor, variasiUlang, cfg);
  const modeBingkai = String(cfg.mode_bingkai || "crop").toLowerCase();

  // Real HDR-to-SDR tone mapping when iPhone/HDR footage is detected
  const hdrPrefix =
    infoVideo.is_hdr && cfg.hdr_ke_sdr && caps.hasZscale && caps.hasTonemap
      ? "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,"
      : "";

  // Subtle affiliate color harmonization
  let colorFilter = "";
  if (cfg.warna_konsisten) {
    const brightAdj = kecemerlangan < 0.44 ? 0.04 : kecemerlangan > 0.82 ? -0.03 : 0.01;
    colorFilter = `,eq=contrast=1.04:saturation=1.06:brightness=${brightAdj.toFixed(2)}`;
  }

  if (modeBingkai === "blur") {
    const skala = Math.min(cfg.lebar / Math.max(1, infoVideo.lebar), cfg.tinggi / Math.max(1, infoVideo.tinggi));
    const fgW = Math.min(cfg.lebar, Math.max(2, Math.round((infoVideo.lebar * skala) / 2) * 2));
    const fgH = Math.min(cfg.tinggi, Math.max(2, Math.round((infoVideo.tinggi * skala) / 2) * 2));
    const filterCmp =
      `[0:v]${hdrPrefix}${slowmo}fps=${cfg.fps},tpad=stop_mode=clone:stop_duration=${stopDur},split=2[vbg][vfg];` +
      `[vbg]scale=${cfg.lebar}:${cfg.tinggi}:force_original_aspect_ratio=increase,crop=${cfg.lebar}:${cfg.tinggi},boxblur=26:2,eq=brightness=-0.06[bg];` +
      `[vfg]scale=${fgW}:${fgH}:flags=bilinear${colorFilter}[fg];` +
      `[bg][fg]overlay=(W-w)/2:(H-h)/2:shortest=1,setsar=1,format=yuv420p[vout]`;

    await jalankanPerintah("ffmpeg", [
      "-y",
      ...enc.hwaccelInputArgs,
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
      ...enc.videoCodecArgs,
      outPath,
    ]);
    return;
  }

  const effZoom = variasiUlang === "zoom_ketat" ? 0.14 : 0;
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
  if (effZoom > 0) vfParts.push(`crop=${cfg.lebar}:${cfg.tinggi}`);
  if (colorFilter) vfParts.push(colorFilter.replace(/^,/, ""));
  vfParts.push("setsar=1", "format=yuv420p");
  const vf = vfParts.join(",");

  await jalankanPerintah("ffmpeg", [
    "-y",
    ...enc.hwaccelInputArgs,
    "-ss",
    mulaiSumber.toFixed(3),
    "-i",
    fileVideo,
    "-an",
    "-vf",
    vf,
    "-frames:v",
    String(jumlahFrame),
    ...enc.videoCodecArgs,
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
    const isPadat = Boolean(sCur.padat || sPrev.padat || Number(sCur.durasi) < 1.8);
    let vol: number;
    if (isPadat) {
      hitungPadat++;
      if (cfg.sfx_padat_interval > 1 && hitungPadat % cfg.sfx_padat_interval === 1) {
        continue;
      }
      vol = cfg.volume_sfx_transisi * cfg.sfx_padat_skala_volume;
    } else {
      hitungPadat = 0;
      vol = cfg.volume_sfx_transisi;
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
  const durTotalVideo = Number(overlayInfo.durasi_video_total || durAudio + outroDetik);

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
        let butuh = Number(s.akhir) - Number(s.mulai);
        if (i === slots.length - 1 && outroDetik > 0) {
          butuh += outroDetik;
        }
        const vp = path.resolve(s.video_path);
        const iv = infoCache.get(vp)!;
        const focusX = Number(s.focus_x ?? 0.5);
        const focusY = Number(s.focus_y ?? 0.5);
        const kecemerlangan = Number(s.kecemerlangan ?? 0.65);
        const variasiUlang = String(s.variasi_ulang || "normal");

        const key = kunciCachePotongan({
          videoPath: vp,
          sumberMulai: Number(s.sumber_mulai),
          butuhDetik: butuh,
          faktorSlowmo: Number(s.faktor_slowmo),
          focusX,
          focusY,
          kecemerlangan,
          variasiUlang,
          cfg,
          useVideoToolbox: enc.useVideoToolbox,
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
            faktor: Number(s.faktor_slowmo),
            focusX,
            focusY,
            kecemerlangan,
            variasiUlang,
            outPath: outP,
            cfg,
            infoVideo: iv,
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

    const { sfxAwal } = await buatSfx(folderProyek, FOLDER_UTAMA);
    const sfxTransAll = await kumpulkanSfxTransisi(folderProyek, FOLDER_UTAMA);
    const { sfxKetik, sfxTing } = await siapkanSfxOverlay(folderProyek, FOLDER_UTAMA);

    let bgmPath = bgmOverride || overlayInfo.bgm_file || cariBgm(folderProyek, cfg);
    if (bgmPath && !fs.existsSync(bgmPath)) bgmPath = null;

    let assFilename: string | null = null;
    if (overlayInfo.subtitle_aktif || (overlayInfo.hook_aktif && overlayInfo.hook_text && cfg.hook_animasi_ketik)) {
      const assPath = path.join(folderTemp, "subtitles.ass");
      if (bangunFileAss(slots, cfg, assPath, overlayInfo)) {
        assFilename = "subtitles.ass";
      }
    }

    const titik = pilihTitikSfxTransisi(slots, sfxTransAll.length, cfg);
    const ketikTimings =
      overlayInfo.hook_aktif && (overlayInfo.hook_ketik_timings || []).length
        ? overlayInfo.hook_ketik_timings.slice(0, 12)
        : [];
    const ctaTingWaktu = overlayInfo.cta_aktif ? Number(overlayInfo.cta_mulai || 0) : null;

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
      "-i",
      path.resolve(sfxAwal),
    ];

    const audioParts: string[] = [];
    const apad = outroDetik > 0.01 ? `,apad=pad_dur=${(outroDetik + 0.05).toFixed(3)}` : "";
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
    audioParts.push(
      `[2:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${cfg.volume_sfx_awal}[sa]`
    );
    labelMix.push("[sa]");

    let nextInp = 3;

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

    if (ketikTimings.length && fs.existsSync(sfxKetik)) {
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

    if (ctaTingWaktu !== null && fs.existsSync(sfxTing)) {
      const tingInp = nextInp++;
      cmd.push("-i", path.resolve(sfxTing));
      const msTing = Math.max(0, Math.round(ctaTingWaktu * 1000));
      audioParts.push(
        `[${tingInp}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${cfg.volume_sfx_ting},adelay=${msTing}|${msTing}[d_ting]`
      );
      labelMix.push("[d_ting]");
    }

    if (bgmPath) {
      const bgmInp = nextInp++;
      cmd.push("-stream_loop", "-1", "-i", path.resolve(bgmPath));
      const fadeIn = Math.min(cfg.bgm_fade_in, durTotalVideo * 0.25);
      const fadeOut = Math.min(cfg.bgm_fade_out, durTotalVideo * 0.4);
      const stOut = Math.max(0, durTotalVideo - fadeOut);
      audioParts.push(
        `[${bgmInp}:a]aformat=sample_rates=44100:channel_layouts=stereo,atrim=0:${durTotalVideo.toFixed(3)},asetpts=PTS-STARTPTS,volume=${cfg.bgm_volume},afade=t=in:st=0:d=${fadeIn.toFixed(3)},afade=t=out:st=${stOut.toFixed(3)}:d=${fadeOut.toFixed(3)}[bgm_prep]`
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

    const filterAudio = `${mixPrefix},${loudnormStage},alimiter=limit=0.95[aout]`;

    const { filterChain: overlayVf, outputLabel: vOutLbl } = bangunFilterOverlayVideo({
      overlayInfo,
      assFilename,
      cfg,
    });

    if (overlayVf && vOutLbl) {
      cmd.push(
        "-filter_complex",
        `${overlayVf};${filterAudio}`,
        "-map",
        vOutLbl,
        "-map",
        "[aout]",
        ...enc.videoCodecArgs
      );
    } else {
      cmd.push(
        "-filter_complex",
        filterAudio,
        "-map",
        "0:v",
        "-map",
        "[aout]",
        "-c:v",
        "copy"
      );
    }

    cmd.push(
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-t",
      durTotalVideo.toFixed(3),
      "-movflags",
      "+faststart",
      outputAbs
    );

    await jalankanPerintah("ffmpeg", cmd, folderTemp);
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
