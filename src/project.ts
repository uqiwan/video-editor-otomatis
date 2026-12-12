import fs from "node:fs";
import path from "node:path";
import {
  EKSTENSI_AUDIO,
  EKSTENSI_SKRIP,
  EKSTENSI_VIDEO,
  FOLDER_UTAMA,
  PRESET_KATEGORI_PRODUK,
  VERSI_SKEMA_RENCANA,
  resolusiOutputDefault,
  resolusiWorkspaceDefault,
} from "./config.js";
import { durasiFile } from "./ffmpeg.js";
import type {
  InfoProyek,
  KonfigurasiData,
  OverlayInfo,
  Rencana,
  SlotRencana,
} from "./types.js";

const ABAIKAN_FOLDER = new Set([
  "env",
  "venv",
  "__pycache__",
  "editor",
  "bgm",
  "node_modules",
  "tests",
  "frames",
  "src",
  "dist",
  "public",
  "workspace",
  "output",
]);

export function daftarFolderProyek(folderUtama?: string | null): string[] {
  const akar = path.resolve(folderUtama || resolusiWorkspaceDefault());
  if (!fs.existsSync(akar)) return [];
  return fs
    .readdirSync(akar)
    .filter((d) => {
      if (d.startsWith(".") || d.startsWith("_") || ABAIKAN_FOLDER.has(d)) return false;
      const full = path.join(akar, d);
      return fs.existsSync(full) && fs.statSync(full).isDirectory();
    })
    .sort((a, b) => a.localeCompare(b));
}

export function namaProyekBerikutnya(folderWorkspace?: string | null): string {
  const daftar = daftarFolderProyek(folderWorkspace);
  let maks = 0;
  for (const d of daftar) {
    const m = d.trim().match(/^projek_(\d+)$/i);
    if (m) {
      maks = Math.max(maks, parseInt(m[1], 10));
    }
  }
  return `projek_${String(maks + 1).padStart(3, "0")}`;
}

export function pastikanProyekAwal(
  folderWorkspace?: string | null,
  proyekAwal?: string | null
): string {
  const akar = path.resolve(folderWorkspace || resolusiWorkspaceDefault());
  fs.mkdirSync(akar, { recursive: true });
  const daftar = daftarFolderProyek(akar);
  if (proyekAwal && daftar.includes(proyekAwal)) return proyekAwal;
  if (!daftar.length) {
    const awal = "projek_001";
    fs.mkdirSync(path.join(akar, awal), { recursive: true });
    return awal;
  }
  return daftar[0];
}

export function selesaikanFolderProyek(
  namaAtauPath: string,
  folderUtama?: string | null
): string {
  const kandidat = namaAtauPath.trim();
  const akarWs = path.resolve(folderUtama || resolusiWorkspaceDefault());
  const paths = [kandidat, path.join(akarWs, kandidat)];
  if (path.resolve(FOLDER_UTAMA) !== akarWs) {
    paths.push(path.join(FOLDER_UTAMA, kandidat));
  }
  for (const p of paths) {
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
      return path.resolve(p);
    }
  }
  throw new Error(`Folder proyek '${namaAtauPath}' tidak ditemukan.`);
}

export function pathOutputProyek(
  namaProyek: string,
  folderProyek: string,
  outputDir?: string | null,
  outputKustom?: string | null,
  campaignSubdir?: string | null
): string {
  if (outputKustom) {
    const outAbs = path.resolve(outputKustom);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    return outAbs;
  }
  const targetDir = outputDir !== undefined && outputDir !== null ? outputDir : resolusiOutputDefault();
  if (targetDir) {
    const dirAbs = campaignSubdir
      ? path.resolve(targetDir, campaignSubdir)
      : path.resolve(targetDir);
    fs.mkdirSync(dirAbs, { recursive: true });
    const fileName = campaignSubdir ? `${namaProyek}.mp4` : `hasil_${namaProyek}.mp4`;
    return path.join(dirAbs, fileName);
  }
  return path.join(path.resolve(folderProyek), `hasil_${namaProyek}.mp4`);
}

export function bacaNamaProdukTxt(folder: string): string | null {
  const p = path.join(folder, "produk.txt");
  if (fs.existsSync(p)) {
    const first = fs.readFileSync(p, "utf8").split(/\r?\n/)[0]?.trim();
    if (first) return first;
  }
  return null;
}

export function bacaSkripNarasi(folder: string): { path: string | null; teks: string } {
  const prioritas = ["skrip.txt", "narasi.txt", "script.txt"];
  for (const nama of prioritas) {
    const p = path.join(folder, nama);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      try {
        return { path: path.resolve(p), teks: fs.readFileSync(p, "utf8").trim() };
      } catch {
        return { path: path.resolve(p), teks: "" };
      }
    }
  }
  const abaikanTxt = new Set(["produk.txt", "requirements.txt", "laporan_lingkungan.txt"]);
  for (const nama of fs.readdirSync(folder).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))) {
    if (nama.startsWith(".") || abaikanTxt.has(nama.toLowerCase())) continue;
    if (EKSTENSI_SKRIP.has(path.extname(nama.toLowerCase()))) {
      const p = path.join(folder, nama);
      if (fs.statSync(p).isFile()) {
        try {
          return { path: path.resolve(p), teks: fs.readFileSync(p, "utf8").trim() };
        } catch {
          return { path: path.resolve(p), teks: "" };
        }
      }
    }
  }
  return { path: null, teks: "" };
}

export function muatInfoProyek(folderProyek: string): InfoProyek {
  const absFolder = path.resolve(folderProyek);
  const nama = path.basename(absFolder);
  const proyekJson = path.join(absFolder, "proyek.json");
  let data: Record<string, any> = {};
  let sumber: string | null = null;

  if (fs.existsSync(proyekJson)) {
    data = JSON.parse(fs.readFileSync(proyekJson, "utf8"));
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
      throw new Error("Isi proyek.json harus berupa objek JSON.");
    }
    sumber = proyekJson;
  }

  let namaProduk: string | null =
    typeof data.nama_produk === "string" ? data.nama_produk.trim() || null : null;
  if (!namaProduk) {
    namaProduk = bacaNamaProdukTxt(absFolder);
  }

  const pengaturan: Record<string, any> = { ...(data.pengaturan || {}) };
  if (data.bahasa && !pengaturan.bahasa) {
    pengaturan.bahasa = data.bahasa;
  }

  const kunciMeta = new Set([
    "nama_produk",
    "kategori_produk",
    "daftar_bukti",
    "hook_text",
    "hook_text_override",
    "cta_text",
    "cta_alasan",
    "bahasa",
    "pengaturan",
    "preset",
    "hook_varian",
    "strategi_hook",
    "strategi_cta",
    "media_roles",
    "larang_pakai_ulang_ketat",
  ]);
  for (const [k, v] of Object.entries(data)) {
    if (!kunciMeta.has(k)) {
      pengaturan[k] = v;
    }
  }

  const daftarBukti = Array.isArray(data.daftar_bukti) ? data.daftar_bukti.map(String) : [];
  const hookVarianRaw = Array.isArray(data.hook_varian)
    ? data.hook_varian
    : data.hook_varian
      ? [String(data.hook_varian)]
      : [];
  const hookVarian = hookVarianRaw.map((x) => String(x).trim()).filter(Boolean);

  const presetNama = String(data.preset || "").trim().toLowerCase() || null;
  let kategori = data.kategori_produk || null;
  let daftarBuktiFinal = [...daftarBukti];

  if (presetNama && PRESET_KATEGORI_PRODUK[presetNama]) {
    const pDef = PRESET_KATEGORI_PRODUK[presetNama];
    if (!kategori) kategori = pDef.kategori_produk;
    if (!daftarBuktiFinal.length) daftarBuktiFinal = [...pDef.daftar_bukti];
  }

  const mediaRoles: Record<string, "detail" | "demo" | "umum"> = {};
  if (data.media_roles && typeof data.media_roles === "object" && !Array.isArray(data.media_roles)) {
    for (const [fName, roleVal] of Object.entries(data.media_roles)) {
      const r = String(roleVal).toLowerCase();
      if (r === "detail" || r === "demo" || r === "umum") {
        mediaRoles[fName] = r;
      }
    }
  }

  const hookOverride =
    typeof data.hook_text_override === "string" && data.hook_text_override.trim()
      ? data.hook_text_override.trim()
      : null;

  return {
    folder: absFolder,
    nama,
    nama_produk: namaProduk,
    kategori_produk: kategori,
    daftar_bukti: daftarBuktiFinal,
    hook_text: hookOverride || data.hook_text || null,
    cta_text: data.cta_text || null,
    cta_alasan: data.cta_alasan || null,
    bahasa: data.bahasa || null,
    pengaturan,
    sumber_config: sumber,
    preset: presetNama,
    hook_varian: hookVarian,
    strategi_hook: data.strategi_hook || null,
    strategi_cta: data.strategi_cta || null,
    media_roles: mediaRoles,
    larang_pakai_ulang_ketat: Boolean(data.larang_pakai_ulang_ketat),
  };
}

export function terapkanPresetProyek(infoProyek: InfoProyek, preset?: string | null): InfoProyek {
  if (!preset) return infoProyek;
  const k = preset.trim().toLowerCase();
  if (!PRESET_KATEGORI_PRODUK[k]) {
    throw new Error(`Preset '${preset}' tidak dikenal.`);
  }
  const pDef = PRESET_KATEGORI_PRODUK[k];
  infoProyek.preset = k;
  if (!infoProyek.kategori_produk) infoProyek.kategori_produk = pDef.kategori_produk;
  if (!infoProyek.daftar_bukti.length) infoProyek.daftar_bukti = [...pDef.daftar_bukti];
  return infoProyek;
}

export function cariFileMedia(folderProyek: string): { audio: string[]; video: string[] } {
  const audio: string[] = [];
  const video: string[] = [];
  if (!fs.existsSync(folderProyek)) return { audio, video };

  for (const nama of fs
    .readdirSync(folderProyek)
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))) {
    if (nama.startsWith(".") || nama.toLowerCase().startsWith("hasil") || nama.toLowerCase().startsWith("sfx_")) {
      continue;
    }
    const p = path.join(folderProyek, nama);
    if (!fs.statSync(p).isFile()) continue;
    const ext = path.extname(nama).toLowerCase();
    if (EKSTENSI_AUDIO.has(ext)) {
      audio.push(p);
    } else if (EKSTENSI_VIDEO.has(ext)) {
      video.push(p);
    }
  }
  return { audio, video };
}

export function selesaikanAudio(
  audioList: string[],
  folderProyek: string,
  pilihanAudio?: string | null
): string {
  if (!audioList.length) {
    throw new Error("Tidak ada file audio (mp3/wav/m4a/aac/ogg/flac) di folder proyek.");
  }
  if (pilihanAudio) {
    for (const p of [pilihanAudio, path.join(folderProyek, pilihanAudio)]) {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return path.resolve(p);
    }
    const match = audioList.find((a) => path.basename(a) === pilihanAudio);
    if (match) return match;
    throw new Error(`File audio '${pilihanAudio}' tidak ditemukan di proyek.`);
  }
  if (audioList.length === 1) return audioList[0];
  return audioList[0];
}

export async function validasiVideo(
  videoList: string[]
): Promise<{ videoSah: string[]; durasiVideo: number[]; peringatan: string[] }> {
  const videoSah: string[] = [];
  const durasiVideo: number[] = [];
  const peringatan: string[] = [];
  for (const v of videoList) {
    try {
      const d = await durasiFile(v);
      videoSah.push(v);
      durasiVideo.push(d);
    } catch {
      peringatan.push(`${path.basename(v)} tidak bisa dibaca, dilewati`);
    }
  }
  if (!videoSah.length) {
    throw new Error("Tidak ada file video yang valid (mp4/mov/mkv/avi/webm/m4v) di folder proyek.");
  }
  return { videoSah, durasiVideo, peringatan };
}

export function simpanRencana(rencana: Rencana, rencanaPath: string): string {
  fs.writeFileSync(rencanaPath, JSON.stringify(rencana, null, 2), "utf8");
  return rencanaPath;
}

export function muatRencana(rencanaPath: string): Rencana {
  if (!fs.existsSync(rencanaPath)) {
    throw new Error(`File rencana tidak ditemukan: ${rencanaPath}`);
  }
  const data = JSON.parse(fs.readFileSync(rencanaPath, "utf8")) as Rencana;
  if (!data || !Array.isArray(data.slot) || !data.slot.length) {
    throw new Error("Format rencana.json tidak valid atau slot kosong.");
  }
  if (!data.audio || !fs.existsSync(data.audio)) {
    throw new Error(`File audio pada rencana.json tidak ditemukan: ${data.audio}`);
  }
  for (const item of data.slot) {
    if (!item.video_path || !fs.existsSync(item.video_path)) {
      throw new Error(`Video sumber pada slot ${item.indeks} tidak ditemukan: ${item.video_path}`);
    }
  }
  return data;
}

export function susunRencana(params: {
  infoProyek: InfoProyek;
  cfg: KonfigurasiData;
  fileAudio: string;
  durAudio: number;
  videoSah: string[];
  durasiVideo: number[];
  slots: any[];
  pilihan: any[];
  pakaiUlang: number;
  catatanTambahan?: Record<string, any>;
  overlayInfo?: OverlayInfo;
}): Rencana {
  const {
    infoProyek,
    cfg,
    fileAudio,
    durAudio,
    videoSah,
    durasiVideo,
    slots,
    pilihan,
    pakaiUlang,
    catatanTambahan,
    overlayInfo,
  } = params;

  const daftarSlot: SlotRencana[] = slots.map((s, i) => {
    const p = pilihan[i];
    const butuh = Number((s.akhir - s.mulai).toFixed(6));
    const arahZoom: "in" | "out" = i % 2 === 0 ? "in" : "out";
    const kekuatanZoom = i === 0 ? cfg.zoom_hook : cfg.zoom_maks;

    const slotOverlay = {
      hook_text: null as string | null,
      cta_text: null as string | null,
      subtitle: null as string | null,
    };
    if (overlayInfo) {
      if (overlayInfo.hook_aktif && s.mulai < overlayInfo.hook_akhir) {
        slotOverlay.hook_text = overlayInfo.hook_text;
      }
      if (overlayInfo.cta_aktif && (i === slots.length - 1 || s.peran_alur === "CTA")) {
        slotOverlay.cta_text = overlayInfo.cta_text;
      }
      if (overlayInfo.subtitle_aktif) {
        slotOverlay.subtitle = s.teks_asli || null;
      }
    }

    return {
      indeks: i,
      mulai: Number(s.mulai.toFixed(6)),
      akhir: Number(s.akhir.toFixed(6)),
      durasi: butuh,
      teks_asli: s.teks_asli ?? null,
      teks_terjemahan: s.teks_terjemahan || s.teks || "",
      padat: Boolean(s.padat),
      kepadatan_kata: s.kepadatan_kata ?? null,
      kata: s.kata || [],
      video_id: Number(p.video),
      video_file: path.basename(videoSah[p.video]),
      video_path: videoSah[p.video],
      sumber_mulai: Number(Number(p.mulai).toFixed(6)),
      sumber_durasi: Number(Number(p.panjang).toFixed(6)),
      faktor_slowmo: Number(Number(p.faktor).toFixed(6)),
      arah_zoom: arahZoom,
      kekuatan_zoom: kekuatanZoom,
      level: Number(p.level),
      unit: Number(p.unit),
      bin: Number(p.bin),
      frame_tengah: p.frame_tengah ?? null,
      jenis_bidikan: p.jenis_bidikan ?? null,
      isi_utama: p.isi_utama ?? null,
      kategori_bukti_klip: [...(p.kategori_bukti || [])],
      skor: { ...(p.skor_detail || {}) },
      alasan: p.alasan || "",
      peran_alur: s.peran_alur ?? null,
      metode_peran: s.metode_peran ?? null,
      label_bukti: [...(s.label_bukti || [])],
      kandidat_alternatif: [...(p.kandidat_alternatif || [])],
      overlay: slotOverlay,
      terkunci: false,
      pakai_ulang_slot: Boolean(p.pakai_ulang_slot),
      ...(p.focus_x != null ? { focus_x: Number(p.focus_x) } : {}),
      ...(p.focus_y != null ? { focus_y: Number(p.focus_y) } : {}),
      ...(p.kecemerlangan != null ? { kecemerlangan: Number(p.kecemerlangan) } : {}),
      ...(p.variasi_ulang ? { variasi_ulang: p.variasi_ulang } : {}),
      ...(p.kategori_media ? { kategori_media: p.kategori_media } : {}),
    };
  });

  const pengaturan = { ...cfg } as Record<string, any>;
  return {
    versi_skema: VERSI_SKEMA_RENCANA,
    proyek: infoProyek.nama,
    dibuat_pada: new Date().toISOString().slice(0, 19),
    algoritma: cfg.algoritma,
    audio: fileAudio,
    durasi_audio: Number(durAudio.toFixed(6)),
    produk: {
      nama_produk: infoProyek.nama_produk,
      kategori_produk: infoProyek.kategori_produk,
      daftar_bukti: infoProyek.daftar_bukti,
      hook_text: infoProyek.hook_text,
      cta_text: infoProyek.cta_text,
      cta_alasan: infoProyek.cta_alasan || null,
      preset: infoProyek.preset,
      hook_varian: [...infoProyek.hook_varian],
      ...(infoProyek.strategi_hook ? { strategi_hook: infoProyek.strategi_hook } : {}),
      ...(infoProyek.strategi_cta ? { strategi_cta: infoProyek.strategi_cta } : {}),
    },
    pengaturan,
    ringkasan: {
      jumlah_slot: daftarSlot.length,
      potongan_adegan_dipakai_ulang: pakaiUlang,
      durasi_total: Number(daftarSlot.reduce((acc, x) => acc + x.durasi, 0).toFixed(6)),
      ...(catatanTambahan || {}),
    },
    video_sumber: videoSah.map((v, vi) => ({
      id: vi,
      file: path.basename(v),
      path: v,
      durasi: Number(durasiVideo[vi].toFixed(6)),
      ...(infoProyek.media_roles?.[path.basename(v)]
        ? { role: infoProyek.media_roles[path.basename(v)] }
        : {}),
    })),
    slot: daftarSlot,
    ...(overlayInfo ? { overlay: overlayInfo } : {}),
  };
}

export function bersihkanNamaFile(nama: string, fallback: string): string {
  const dasar = path.basename(nama.trim().replace(/\\/g, "/"));
  const bersih = dasar.replace(/[^A-Za-z0-9._ -]/g, "_").replace(/^[ .]+|[ .]+$/g, "");
  return bersih || fallback;
}
