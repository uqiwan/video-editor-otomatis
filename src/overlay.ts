import fs from "node:fs";
import { snapWaktu } from "./config.js";
import type { InfoProyek, KonfigurasiData, OverlayInfo, SlotRencana } from "./types.js";

const KATA_TUGAS_HOOK = new Set([
  "YANG", "BUAT", "UNTUK", "DARI", "DAN", "TAPI", "KALAU", "KALO", "ATAU",
  "DI", "KE", "INI", "ITU", "NGGAK", "NGGA", "GA", "GAK", "TIDAK",
  "SIH", "YA", "DONG", "DEH", "NIH", "TUH", "BIAR", "AGAR", "SAAT", "PAS",
  "LAGI", "MAU", "BISA", "SUDAH", "UDAH", "MASIH", "KARENA", "SOALNYA",
]);

const KATA_PRIORITAS_PENEKANAN = new Set([
  "SESAK", "SEMPIT", "ROBIK", "ROBEK", "JUMBO", "KUSUT", "PANAS", "LECEK",
  "MAHAL", "GAGAL", "SALAH", "AWET", "KUAT", "NYAMAN", "SOLUSI", "HEMAT",
  "DISKON", "PROMO", "MURAH", "WAJIB", "JANGAN", "ANTI", "SUPER", "TERBAIK",
  "MELAR", "TEBAL", "ADEM", "RAPUH", "LONGGAR", "MEWAH", "ORIGINAL",
]);

export function cariFontTebal(fontKustom = ""): string | null {
  const kandidat = [
    fontKustom,
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/Library/Fonts/Arial Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
  ].filter(Boolean);
  for (const k of kandidat) {
    if (fs.existsSync(k)) return k;
  }
  return null;
}

export function hitungSafeZonePlatform(cfg: KonfigurasiData): {
  hookY: number;
  subMarginBawah: number;
  subMarginKanan: number;
  ctaYKeranjang: number;
  ctaYFollow: number;
} {
  const sy = cfg.tinggi / 1920;
  const sx = cfg.lebar / 1080;
  const p = cfg.platform_target || "tiktok";

  if (p === "reels" || p === "shorts") {
    return {
      hookY: Math.max(36, Math.round(230 * sy)),
      subMarginBawah: Math.max(120, Math.round(480 * sy)),
      subMarginKanan: Math.max(60, Math.round(165 * sx)),
      ctaYKeranjang: Math.round(cfg.tinggi * 0.78),
      ctaYFollow: Math.round(cfg.tinggi * 0.50),
    };
  }

  // TikTok & Shopee Video
  return {
    hookY: Math.max(36, Math.round(215 * sy)),
    subMarginBawah: Math.max(110, Math.round(Math.max(cfg.subtitle_margin_bawah, 445) * sy)),
    subMarginKanan: Math.max(60, Math.round(160 * sx)),
    ctaYKeranjang: Math.round(cfg.tinggi * 0.80),
    ctaYFollow: Math.round(cfg.tinggi * 0.52),
  };
}

function rapikanKalimatMaksKata(teks: string, maksKata: number): string {
  const kata = teks.trim().split(/\s+/).filter(Boolean).slice(0, maksKata);
  if (!kata.length) return "";
  return kata.join(" ").replace(/^[ ,;:-]+|[ ,;:-]+$/g, "").toUpperCase();
}

export function pilihKataPenekanan(
  teksKapital: string,
  infoProyek?: Partial<InfoProyek> | null
): string[] {
  const kataProduk = new Set<string>();
  const namaProduk = String(infoProyek?.nama_produk || "").toUpperCase();
  for (const kp of namaProduk.match(/[A-Z0-9]+/g) || []) {
    if (kp.length >= 3 && !KATA_TUGAS_HOOK.has(kp)) {
      kataProduk.add(kp);
    }
  }

  const kandidat: Array<[number, number, string]> = [];
  const tokens = teksKapital.split(/\s+/).filter(Boolean);
  tokens.forEach((tok, idx) => {
    const bersih = tok.toUpperCase().replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, "");
    if (!bersih || KATA_TUGAS_HOOK.has(bersih)) return;
    let skor = 0;
    if (KATA_PRIORITAS_PENEKANAN.has(bersih)) skor += 10;
    if (kataProduk.has(bersih)) skor += 8;
    if (tok.endsWith("?") || tok.endsWith("!")) skor += 5;
    if (idx >= tokens.length - 2) skor += 2;
    if (bersih.length >= 5) skor += 2;
    kandidat.push([skor, bersih.length, bersih]);
  });

  if (!kandidat.length) return [];
  kandidat.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const hasil: string[] = [];
  for (const [, , kata] of kandidat) {
    if (!hasil.includes(kata)) hasil.push(kata);
    if (hasil.length >= 2) break;
  }
  return hasil;
}

export function buatHookText(
  infoProyek: Partial<InfoProyek> | null | undefined,
  slots: Array<Record<string, any>>,
  cfg: KonfigurasiData
): { hookText: string; sumber: string } {
  const manual = infoProyek?.hook_text;
  if (typeof manual === "string" && manual.trim()) {
    return {
      hookText: rapikanKalimatMaksKata(manual, cfg.hook_text_kata_maks),
      sumber: "manual",
    };
  }

  const masalahTeks = slots
    .filter((s) => s.peran_alur === "Masalah" && String(s.teks_asli || "").trim())
    .map((s) => String(s.teks_asli).trim());
  if (masalahTeks.length) {
    const gabung = masalahTeks
      .join(" ")
      .replace(/^(cari|masih|sering|tapi|kalau)\s+/i, "");
    let teksAuto = rapikanKalimatMaksKata(gabung, cfg.hook_text_kata_maks);
    if (teksAuto) {
      if (!teksAuto.endsWith("?") && !teksAuto.endsWith("!")) teksAuto += "?";
      return { hookText: teksAuto, sumber: "otomatis_masalah" };
    }
  }

  if (slots.length) {
    const awal = String(slots[0].teks_asli || "").trim();
    if (awal) {
      return {
        hookText: rapikanKalimatMaksKata(awal, cfg.hook_text_kata_maks),
        sumber: "otomatis_hook",
      };
    }
  }
  return { hookText: "WAJIB CEK PRODUK INI!", sumber: "default" };
}

export function buatCtaText(
  infoProyek: Partial<InfoProyek> | null | undefined,
  slots: Array<Record<string, any>>,
  cfg: KonfigurasiData
): { ctaText: string; sumber: string } {
  const manual = infoProyek?.cta_text;
  if (typeof manual === "string" && manual.trim()) {
    return { ctaText: manual.trim().split(/\s+/).slice(0, 8).join(" "), sumber: "manual" };
  }

  const ctaTeks = slots
    .filter((s) => s.peran_alur === "CTA" && String(s.teks_asli || "").trim())
    .map((s) => String(s.teks_asli).trim());
  if (ctaTeks.length) {
    const gabung = ctaTeks.join(" ");
    const low = gabung.toLowerCase();
    if (/\b(follow|ikuti|ikutan|subscribe|subrek)\b/.test(low)) {
      return { ctaText: gabung, sumber: "otomatis_follow" };
    }
    return { ctaText: gabung, sumber: "otomatis_cta" };
  }

  return { ctaText: cfg.cta_text_default, sumber: "default" };
}

export function deteksiJenisCta(
  infoProyek: Partial<InfoProyek> | null | undefined,
  slots: Array<Record<string, any>>,
  ctaText = "",
  platformTarget: KonfigurasiData["platform_target"] = "tiktok"
): { jenis: "keranjang" | "follow"; posisiKiri: boolean } {
  const teksCtaVo = slots
    .filter((s) => s.peran_alur === "CTA")
    .map((s) => String(s.teks_asli || ""))
    .join(" ");
  const gabung = [String(infoProyek?.cta_text || ""), ctaText, teksCtaVo]
    .join(" ")
    .toLowerCase();

  if (/\b(follow|ikuti|ikutan|subscribe|subrek|akun|profil)\b/.test(gabung)) {
    return { jenis: "follow", posisiKiri: false };
  }
  if ((platformTarget === "reels" || platformTarget === "shorts") && !gabung.includes("keranjang")) {
    return { jenis: "follow", posisiKiri: false };
  }
  return { jenis: "keranjang", posisiKiri: gabung.includes("kiri") || !gabung.includes("tengah") };
}

function timingsSfxKetik(karTimings: number[], minInterval: number): number[] {
  const hasil: number[] = [];
  let terakhir = -999;
  for (const t of karTimings) {
    if (t - terakhir >= minInterval) {
      hasil.push(Number(t.toFixed(4)));
      terakhir = t;
    }
  }
  return hasil;
}

export function hitungRencanaOverlay(
  infoProyek: Partial<InfoProyek> | null | undefined,
  slots: Array<Record<string, any>>,
  durAudio: number,
  cfg: KonfigurasiData
): OverlayInfo {
  const { hookText: rawHook, sumber: hookSumber } = buatHookText(infoProyek, slots, cfg);
  const hookText = rawHook.toUpperCase();
  const kataPenekanan = pilihKataPenekanan(hookText, infoProyek);
  const { ctaText, sumber: ctaSumber } = buatCtaText(infoProyek, slots, cfg);
  const { jenis: ctaJenis, posisiKiri: ctaPosisiKiri } = deteksiJenisCta(
    infoProyek,
    slots,
    ctaText,
    cfg.platform_target
  );

  const ctaSlots = slots.filter((s) => s.peran_alur === "CTA");
  let ctaMulai: number;
  if (ctaSlots.length) {
    ctaMulai = Number(ctaSlots[0].mulai);
  } else if (slots.length) {
    ctaMulai = Number(slots[slots.length - 1].mulai);
  } else {
    ctaMulai = Math.max(0, durAudio - cfg.cta_durasi_min);
  }

  const hookMulai = 0;
  const solusiSlots = slots.filter((s) => s.peran_alur === "Solusi");
  const masalahSlots = slots.filter((s) => s.peran_alur === "Masalah");
  let batasSolusi = Math.min(cfg.hook_text_durasi_maks, durAudio);
  if (solusiSlots.length) {
    batasSolusi = Number(solusiSlots[0].mulai);
  } else if (masalahSlots.length) {
    batasSolusi = Number(masalahSlots[masalahSlots.length - 1].akhir);
  }

  const lantaiHook = Math.min(cfg.hook_text_durasi_maks, durAudio);
  let hookAkhirVal = Math.max(batasSolusi, lantaiHook);
  if (ctaMulai > 1.0) hookAkhirVal = Math.min(hookAkhirVal, ctaMulai);
  const hookAkhir = Number(Math.min(hookAkhirVal, durAudio).toFixed(6));

  const karNonSpasi = hookText.replace(/\s+/g, "").split("");
  const durKetikEfektif = Math.min(
    cfg.hook_ketik_durasi,
    Math.max(0.35, (hookAkhir - hookMulai) * 0.52)
  );
  const karTimings: number[] = [];
  if (karNonSpasi.length) {
    const step = durKetikEfektif / karNonSpasi.length;
    for (let idx = 0; idx < karNonSpasi.length; idx++) {
      karTimings.push(hookMulai + idx * step);
    }
  }
  const ketikTimings = timingsSfxKetik(karTimings, cfg.hook_ketik_interval_sfx);

  const durSisa = durAudio - ctaMulai;
  let outroDetik = 0;
  if (cfg.cta_aktif && durSisa < cfg.cta_durasi_min) {
    outroDetik = Math.max(0, snapWaktu(cfg.cta_durasi_min - durSisa, cfg.fps));
  }
  const durTotalVideo = snapWaktu(durAudio + outroDetik, cfg.fps);
  const ctaAkhir = durTotalVideo;

  return {
    hook_aktif: Boolean(cfg.hook_text_aktif),
    hook_text: hookText,
    hook_sumber: hookSumber,
    hook_kata_penekanan: kataPenekanan,
    hook_warna_tekanan: cfg.hook_warna_tekanan || "kuning",
    hook_mulai: hookMulai,
    hook_akhir: hookAkhir,
    hook_ketik_timings: ketikTimings,
    cta_aktif: Boolean(cfg.cta_aktif),
    cta_text: ctaText,
    cta_sumber: ctaSumber,
    cta_jenis: ctaJenis,
    cta_posisi_kiri: ctaPosisiKiri,
    cta_mulai: Number(ctaMulai.toFixed(6)),
    cta_akhir: Number(ctaAkhir.toFixed(6)),
    outro_detik: Number(outroDetik.toFixed(6)),
    durasi_video_total: Number(durTotalVideo.toFixed(6)),
    subtitle_aktif: Boolean(cfg.subtitle_aktif),
  };
}

function formatWaktuAss(detik: number): string {
  const d = Math.max(0, detik);
  let cs = Math.round(d * 100);
  const jam = Math.floor(cs / 360000);
  cs %= 360000;
  const menit = Math.floor(cs / 6000);
  cs %= 6000;
  const dtk = Math.floor(cs / 100);
  cs %= 100;
  return `${jam}:${String(menit).padStart(2, "0")}:${String(dtk).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function escapeAssText(teks: string): string {
  return teks.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}");
}

function bungkusDuaBaris(teks: string): [string, string | null] {
  const words = teks.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (words.length <= 3) return [words.join(" "), null];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
}

export function bangunFileAss(
  slots: SlotRencana[],
  cfg: KonfigurasiData,
  outAssPath: string,
  overlayInfo?: OverlayInfo | null
): string | null {
  const safe = hitungSafeZonePlatform(cfg);
  const includeSub = Boolean(overlayInfo ? overlayInfo.subtitle_aktif : cfg.subtitle_aktif);
  const includeHook = Boolean(
    overlayInfo && overlayInfo.hook_aktif && overlayInfo.hook_text && cfg.hook_animasi_ketik
  );

  const kataAll: Array<{ kata: string; mulai: number; akhir: number }> = [];
  if (includeSub) {
    for (const s of slots) {
      if (s.kata && s.kata.length) {
        for (const w of s.kata) {
          const t = String(w.kata || "").trim();
          if (!t) continue;
          kataAll.push({
            kata: t,
            mulai: Number(w.mulai),
            akhir: Math.max(Number(w.akhir), Number(w.mulai) + 0.05),
          });
        }
      } else {
        const teks = String(s.teks_asli || s.teks_terjemahan || "").trim();
        const tokens = teks.split(/\s+/).filter(Boolean);
        if (!tokens.length) continue;
        const lebar = Math.max(s.akhir - s.mulai, 0.1) / tokens.length;
        tokens.forEach((tok, idx) => {
          kataAll.push({
            kata: tok,
            mulai: s.mulai + idx * lebar,
            akhir: s.mulai + (idx + 1) * lebar,
          });
        });
      }
    }
  }

  if (!kataAll.length && !includeHook) return null;

  const hookFontSize = Math.max(18, Math.round(54 * (cfg.lebar / 1080)));
  const subFontSize = Math.max(18, Math.round(cfg.subtitle_ukuran_font * (cfg.lebar / 1080)));
  const fontName = fs.existsSync("/System/Library/Fonts/Supplemental/Arial Bold.ttf")
    ? "Arial"
    : "DejaVu Sans";

  const header =
    `[Script Info]\nScriptType: v4.00+\nPlayResX: ${cfg.lebar}\nPlayResY: ${cfg.tinggi}\nWrapStyle: 2\nScaledBorderAndShadow: yes\n\n` +
    `[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n` +
    `Style: Sub,${fontName},${subFontSize},&H00FFFFFF,&H0000D7FF,&H00000000,&H96000000,-1,0,0,0,100,100,0,0,1,5,2,2,${Math.round(80 * (cfg.lebar / 1080))},${safe.subMarginKanan},${safe.subMarginBawah},1\n` +
    `Style: Hook,${fontName},${hookFontSize},&H00FFFFFF,&H0000E6FF,&H00000000,&HB0000000,-1,0,0,0,100,100,0,0,1,5,3,8,60,60,${safe.hookY},1\n\n` +
    `[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;

  const events: string[] = [];

  // Progressive Hook typing / word-pop synced with hook_ketik_timings
  if (includeHook && overlayInfo) {
    const [b1, b2] = bungkusDuaBaris(overlayInfo.hook_text);
    const allWords = [
      ...b1.split(/\s+/).filter(Boolean).map((w) => ({ w, line: 1 })),
      ...(b2 ? b2.split(/\s+/).filter(Boolean).map((w) => ({ w, line: 2 })) : []),
    ];
    const hMulai = Number(overlayInfo.hook_mulai || 0);
    const hAkhir = Math.max(hMulai + 0.5, Number(overlayInfo.hook_akhir || cfg.hook_text_durasi_maks));
    const accentBgr =
      overlayInfo.hook_warna_tekanan === "merah" ? "&H003232FF&" : "&H0000E6FF&";
    const penekananSet = new Set((overlayInfo.hook_kata_penekanan || []).map((k) => k.toUpperCase()));

    const renderWordTag = (item: { w: string; line: number }, isNew: boolean) => {
      const clean = item.w.replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, "");
      const isAccent = item.line === 2 || penekananSet.has(clean);
      const col = isAccent ? accentBgr : "&H00FFFFFF&";
      const esc = escapeAssText(item.w);
      if (isNew) {
        return `{\\c${col}\\fscx114\\fscy114\\t(0,90,\\fscx100\\fscy100)}${esc}{\\c&H00FFFFFF&}`;
      }
      return `{\\c${col}}${esc}{\\c&H00FFFFFF&}`;
    };

    if (allWords.length) {
      const ketikDur = Math.min(cfg.hook_ketik_durasi, (hAkhir - hMulai) * 0.55);
      const stepDur = ketikDur / allWords.length;

      allWords.forEach((_, stepIdx) => {
        const tStart = hMulai + stepIdx * stepDur;
        const tEnd = stepIdx === allWords.length - 1 ? hAkhir : hMulai + (stepIdx + 1) * stepDur;
        if (tEnd <= tStart) return;
        const vis = allWords.slice(0, stepIdx + 1).map((item, gIdx) => ({
          ...item,
          isNew: gIdx === stepIdx,
        }));
        const l1 = vis
          .filter((x) => x.line === 1)
          .map((x) => renderWordTag(x, x.isNew))
          .join(" ");
        const l2 = vis
          .filter((x) => x.line === 2)
          .map((x) => renderWordTag(x, x.isNew))
          .join(" ");
        const textAss = l2 ? `${l1}\\N${l2}` : l1;
        events.push(
          `Dialogue: 1,${formatWaktuAss(tStart)},${formatWaktuAss(tEnd)},Hook,,0,0,0,,${textAss}`
        );
      });
    }
  }

  // Word-by-word karaoke subtitle
  if (kataAll.length) {
    const barisGrup: Array<Array<{ kata: string; mulai: number; akhir: number }>> = [];
    let buf: Array<{ kata: string; mulai: number; akhir: number }> = [];
    const maksKata = Math.max(2, cfg.subtitle_maks_kata_baris);

    kataAll.forEach((w, i) => {
      buf.push(w);
      const akhirKal = /[.?!]$/.test(w.kata);
      const jedaBesar = i + 1 < kataAll.length && kataAll[i + 1].mulai - w.akhir >= 0.45;
      if (buf.length >= maksKata || akhirKal || jedaBesar || i === kataAll.length - 1) {
        barisGrup.push(buf);
        buf = [];
      }
    });

    barisGrup.forEach((grup, gIdx) => {
      const nextGrupStart = gIdx + 1 < barisGrup.length ? barisGrup[gIdx + 1][0].mulai : null;
      grup.forEach((w, k) => {
        const tStart = w.mulai;
        let tEnd =
          k + 1 < grup.length
            ? Math.max(w.akhir, grup[k + 1].mulai)
            : nextGrupStart !== null && nextGrupStart - w.akhir < 0.25
              ? Math.max(w.akhir, nextGrupStart)
              : w.akhir + 0.08;
        if (tEnd <= tStart) tEnd = tStart + 0.05;

        const potongan = grup.map((item, j) => {
          const esc = escapeAssText(item.kata);
          return j === k
            ? `{\\c&H0000D7FF&\\fscx108\\fscy108}${esc}{\\c&H00FFFFFF&\\fscx100\\fscy100}`
            : esc;
        });
        events.push(
          `Dialogue: 0,${formatWaktuAss(tStart)},${formatWaktuAss(tEnd)},Sub,,0,0,0,,${potongan.join(" ")}`
        );
      });
    });
  }

  fs.writeFileSync(outAssPath, header + events.join("\n") + "\n", "utf8");
  return outAssPath;
}

function escapeDrawtext(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/%/g, "\\%")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]");
}

export function bangunFilterOverlayVideo(params: {
  overlayInfo: OverlayInfo;
  assFilename: string | null;
  cfg: KonfigurasiData;
}): { filterChain: string; outputLabel: string } {
  const { overlayInfo, assFilename, cfg } = params;
  const safe = hitungSafeZonePlatform(cfg);
  const bagian: string[] = [];
  let cur = "[0:v]";
  const skala = cfg.lebar / 1080;
  const fontPath = cariFontTebal(cfg.font_overlay);
  const fontArg = fontPath ? `fontfile='${escapeDrawtext(fontPath)}':` : "";

  const needAss = Boolean(
    assFilename &&
      (overlayInfo.subtitle_aktif || (overlayInfo.hook_aktif && overlayInfo.hook_text && cfg.hook_animasi_ketik))
  );

  const hookViaAss = Boolean(assFilename && overlayInfo.hook_aktif && overlayInfo.hook_text && cfg.hook_animasi_ketik);

  if (needAss && assFilename) {
    const amanAss = assFilename.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
    const nxt = "[v_sub]";
    bagian.push(`${cur}ass='${amanAss}'${nxt}`);
    cur = nxt;
  }
  if (!hookViaAss && overlayInfo.hook_aktif && overlayInfo.hook_text) {
    // Fallback static drawtext if ASS Hook animation disabled
    const [b1, b2] = bungkusDuaBaris(overlayInfo.hook_text);
    const hMulai = Number(overlayInfo.hook_mulai || 0).toFixed(3);
    const hAkhir = Number(overlayInfo.hook_akhir || cfg.hook_text_durasi_maks).toFixed(3);
    const fontSize = Math.max(18, Math.round(54 * skala));
    const borderW = Math.max(2, Math.round(5 * skala));
    const y1 = safe.hookY;
    const accentColor =
      overlayInfo.hook_warna_tekanan === "merah" ? "#FF3232" : "#FFE600";

    const nxt1 = "[v_hk1]";
    bagian.push(
      `${cur}drawtext=${fontArg}text='${escapeDrawtext(b1)}':` +
        `fontsize=${fontSize}:fontcolor=white:borderw=${borderW}:bordercolor=black:` +
        `shadowcolor=black@0.75:shadowx=3:shadowy=4:` +
        `x=(w-text_w)/2:y=${y1}:enable='between(t,${hMulai},${hAkhir})'${nxt1}`
    );
    cur = nxt1;

    if (b2) {
      const y2 = y1 + Math.round(fontSize * 1.26);
      const nxt2 = "[v_hk2]";
      bagian.push(
        `${cur}drawtext=${fontArg}text='${escapeDrawtext(b2)}':` +
          `fontsize=${fontSize}:fontcolor=${accentColor}:borderw=${borderW}:bordercolor=black:` +
          `shadowcolor=black@0.75:shadowx=3:shadowy=4:` +
          `x=(w-text_w)/2:y=${y2}:enable='between(t,${hMulai},${hAkhir})'${nxt2}`
      );
      cur = nxt2;
    }
  }

  if (overlayInfo.cta_aktif) {
    const cMulai = Math.max(0, Number(overlayInfo.cta_mulai || 0)).toFixed(3);
    const cAkhir = Math.max(Number(cMulai) + 0.5, Number(overlayInfo.cta_akhir || 0)).toFixed(3);
    const jenis = overlayInfo.cta_jenis === "follow" ? "FOLLOW AKUN" : "CEK KERANJANG";
    const fontSize = Math.max(14, Math.round(34 * skala));
    const padBox = Math.max(6, Math.round(14 * skala));
    const yTarget =
      overlayInfo.cta_jenis === "follow" ? safe.ctaYFollow : safe.ctaYKeranjang;
    const xExpr =
      overlayInfo.cta_jenis === "follow"
        ? `w-text_w-${Math.round(38 * skala)}`
        : overlayInfo.cta_posisi_kiri
          ? `${Math.round(42 * skala)}`
          : `(w-text_w)/2`;
    const boxColor = overlayInfo.cta_jenis === "follow" ? "#FF3A3A@0.92" : "#FFE600@0.95";
    const textColor = overlayInfo.cta_jenis === "follow" ? "white" : "black";

    const nxtCta = "[v_cta]";
    bagian.push(
      `${cur}drawtext=${fontArg}text='${escapeDrawtext(jenis + " v")}':` +
        `fontsize=${fontSize}:fontcolor=${textColor}:` +
        `box=1:boxcolor=${boxColor}:boxborderw=${padBox}:` +
        `x=${xExpr}:y=${yTarget}+8*sin(2*PI*t):enable='between(t,${cMulai},${cAkhir})'${nxtCta}`
    );
    cur = nxtCta;
  }

  if (!bagian.length) return { filterChain: "", outputLabel: "" };
  return { filterChain: bagian.join(";"), outputLabel: cur };
}
