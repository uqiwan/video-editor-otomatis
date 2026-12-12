import fs from "node:fs";
import path from "node:path";
import { jalankanPerintah } from "./ffmpeg.js";
import type { CtaJenis, PlatformTarget, Rencana } from "./types.js";

const PLATFORM_LABELS: Record<Exclude<PlatformTarget, "universal">, string> = {
  tiktok: "TikTok",
  shopee: "Shopee Video",
  reels: "Instagram Reels",
  shorts: "YouTube Shorts",
};

export function labelPlatform(platform: PlatformTarget): string {
  if (platform === "universal") return "Universal";
  return PLATFORM_LABELS[platform] || platform;
}

export function adaptCtaForPlatform(params: {
  ctaText: string;
  ctaJenis?: CtaJenis | string | null;
  platform: PlatformTarget;
}): { ctaText: string; ctaJenis: CtaJenis } {
  const { ctaText, ctaJenis, platform } = params;
  const rawText = String(ctaText || "").trim();
  const baseJenis = (ctaJenis as CtaJenis) || "produk";

  if (platform === "reels") {
    const hasKeranjang = /keranjang|kranjang|kuning/i.test(rawText) || baseJenis === "keranjang";
    const rewritten = hasKeranjang
      ? rawText
          .replace(/di\s+keranjang(\s+kiri|\s+bawah|\s+kuning)?/gi, "di tautan bio atau komentar")
          .replace(/keranjang(\s+kiri|\s+bawah|\s+kuning)?/gi, "tautan bio")
          .trim() || "Cek produknya di tautan bio atau kolom komentar!"
      : rawText || "Cek produknya di tautan bio atau kolom komentar!";
    return {
      ctaText: rewritten,
      ctaJenis: baseJenis === "keranjang" ? "produk" : baseJenis,
    };
  }

  if (platform === "shorts") {
    const hasKeranjang = /keranjang|kranjang|kuning/i.test(rawText) || baseJenis === "keranjang";
    const rewritten = hasKeranjang
      ? rawText
          .replace(/di\s+keranjang(\s+kiri|\s+bawah|\s+kuning)?/gi, "di link deskripsi atau komentar pin")
          .replace(/keranjang(\s+kiri|\s+bawah|\s+kuning)?/gi, "link deskripsi")
          .trim() || "Cek produknya di link komentar pin!"
      : rawText || "Cek produknya di link komentar pin!";
    return {
      ctaText: rewritten,
      ctaJenis: baseJenis === "keranjang" ? "produk" : baseJenis,
    };
  }

  // TikTok & Shopee Video support basket/keranjang CTA directly
  if (platform === "tiktok" || platform === "shopee") {
    if (!rawText) {
      return {
        ctaText: "Cek produknya di keranjang kiri sekarang!",
        ctaJenis: "keranjang",
      };
    }
    return { ctaText: rawText, ctaJenis: baseJenis };
  }

  return {
    ctaText: rawText || "Cek produknya di tautan sekarang!",
    ctaJenis: baseJenis,
  };
}

function slugHashtag(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

export function buatPaketCaptionUpload(
  rencana: Rencana,
  platformOverride?: PlatformTarget | null
): {
  platform_target: PlatformTarget;
  title_hook: string;
  caption: string;
  hashtags: string[];
  caption_txt: string;
  cta_text: string;
} {
  const platform: PlatformTarget =
    platformOverride || (rencana.pengaturan?.platform_target as PlatformTarget) || "universal";
  const namaProduk = String(rencana.produk?.nama_produk || rencana.proyek || "Produk Pilihan").trim();
  const presetKategori = String(rencana.produk?.preset || rencana.produk?.kategori_produk || "umum")
    .trim()
    .toLowerCase();
  const hookRaw = String(rencana.overlay?.hook_text || rencana.produk?.hook_text || "").trim();
  const ctaRaw = String(rencana.overlay?.cta_text || rencana.produk?.cta_text || "").trim();
  const promoBadge = String(rencana.overlay?.promo_badge_text || rencana.pengaturan?.promo_badge_text || "").trim();
  const { ctaText } = adaptCtaForPlatform({
    ctaText: ctaRaw,
    ctaJenis: rencana.overlay?.cta_jenis,
    platform,
  });

  const titleHook = hookRaw
    ? hookRaw.slice(0, 72)
    : `${namaProduk} — Review Singkat & Bukti Pakai`;

  // Gather highlights directly from existing spoken slots (no AI/script generation)
  const poinUtama = (rencana.slot || [])
    .filter((s) => s.peran_alur === "Solusi" || s.peran_alur === "Bukti" || s.peran_alur === "Keinginan")
    .map((s) => String(s.teks_asli || "").replace(/\s+/g, " ").trim())
    .filter((t) => t.length >= 8)
    .slice(0, 2);

  const lines: string[] = [];
  if (hookRaw) {
    lines.push(hookRaw);
  }
  const prodLine = promoBadge
    ? `${namaProduk} [${promoBadge}]`
    : namaProduk;
  lines.push(prodLine);
  if (poinUtama.length) {
    lines.push(poinUtama.join(" ").slice(0, 180));
  }
  lines.push(ctaText);

  const tagSet = new Set<string>();
  const tambahTag = (t: string) => {
    const clean = slugHashtag(t);
    if (clean.length >= 3 && clean.length <= 28) {
      tagSet.add(`#${clean}`);
    }
  };

  for (const word of namaProduk.split(/\s+/).slice(0, 3)) {
    if (word.length >= 3) tambahTag(word);
  }
  tambahTag(namaProduk);

  if (presetKategori.includes("fashion")) {
    ["outfitrekomendasi", "fashionfinds", "racunoutfit", "ootd"].forEach(tambahTag);
  } else if (presetKategori.includes("skincare") || presetKategori.includes("kecantikan")) {
    ["skincarereview", "racunskincare", "beautytips", "glowup"].forEach(tambahTag);
  } else if (presetKategori.includes("elektronik") || presetKategori.includes("gadget")) {
    ["gadgetreview", "racungadget", "teknologi", "barangunik"].forEach(tambahTag);
  } else if (presetKategori.includes("rumah")) {
    ["perlengkapanrumah", "homedecor", "racunbelanja", "barangbermanfaat"].forEach(tambahTag);
  } else {
    ["rekomendasiproduk", "reviewjujur", "racunbelanja", "belanjadirumah"].forEach(tambahTag);
  }

  if (platform === "tiktok") ["tiktokaffiliate", "fyp"].forEach(tambahTag);
  else if (platform === "shopee") ["shopeevideo", "racunshopee"].forEach(tambahTag);
  else if (platform === "reels") ["reelsindonesia", "rekomendasi"].forEach(tambahTag);
  else if (platform === "shorts") ["youtubeshorts", "shorts"].forEach(tambahTag);
  else ["affiliateindonesia", "reviewproduk"].forEach(tambahTag);

  const hashtags = Array.from(tagSet).slice(0, 8);
  const caption = `${lines.join("\n\n")}\n\n${hashtags.join(" ")}`.trim();
  const captionTxt =
    `Platform: ${labelPlatform(platform)}\n` +
    `Judul Hook: ${titleHook}\n\n` +
    `${caption}\n`;

  return {
    platform_target: platform,
    title_hook: titleHook,
    caption,
    hashtags,
    caption_txt: captionTxt,
    cta_text: ctaText,
  };
}

export async function ekstrakCoverThumbnail(params: {
  videoPath: string;
  rencana: Rencana;
  outJpgPath: string;
}): Promise<string> {
  const { videoPath, rencana, outJpgPath } = params;
  fs.mkdirSync(path.dirname(outJpgPath), { recursive: true });
  const slots = rencana.slot || [];
  const hookSlot = slots.find((s) => s.peran_alur === "Hook") || slots[0];
  const durVid = Math.max(0.5, Number(rencana.overlay?.durasi_video_total || rencana.durasi_audio || 3));
  let targetSec = 0.25;
  if (hookSlot) {
    const mid = Number(hookSlot.mulai || 0) + Math.min(0.45, Number(hookSlot.durasi || 1) * 0.45);
    targetSec = Math.max(0.08, Math.min(durVid - 0.15, mid));
  }

  await jalankanPerintah("ffmpeg", [
    "-y",
    "-ss",
    targetSec.toFixed(3),
    "-i",
    path.resolve(videoPath),
    "-frames:v",
    "1",
    "-q:v",
    "2",
    outJpgPath,
  ]);

  if (!fs.existsSync(outJpgPath)) {
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-ss",
      "0.05",
      "-i",
      path.resolve(videoPath),
      "-frames:v",
      "1",
      "-q:v",
      "2",
      outJpgPath,
    ]);
  }

  return outJpgPath;
}

export async function buatDanSimpanPaketUpload(params: {
  rencana: Rencana;
  videoPath: string | null;
  folderProyek: string;
  platformOverride?: PlatformTarget | null;
}): Promise<{
  platform_target: PlatformTarget;
  title_hook: string;
  caption: string;
  hashtags: string[];
  caption_txt: string;
  cta_text: string;
  cover_path: string | null;
  caption_path: string;
}> {
  const { rencana, videoPath, folderProyek, platformOverride } = params;
  const meta = buatPaketCaptionUpload(rencana, platformOverride);
  const pkgDir = path.join(folderProyek, "_exports_paket", meta.platform_target);
  fs.mkdirSync(pkgDir, { recursive: true });

  const captionPath = path.join(pkgDir, "caption.txt");
  fs.writeFileSync(captionPath, meta.caption_txt, "utf8");

  let coverPath: string | null = null;
  if (videoPath && fs.existsSync(videoPath)) {
    const outCover = path.join(pkgDir, "cover.jpg");
    await ekstrakCoverThumbnail({ videoPath, rencana, outJpgPath: outCover });
    if (fs.existsSync(outCover)) {
      coverPath = outCover;
    }
  }

  return {
    ...meta,
    cover_path: coverPath,
    caption_path: captionPath,
  };
}
