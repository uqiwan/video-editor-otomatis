import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { buatKonfigurasiDefault, rekomendasikanPresetGayaEdit } from "../src/config.js";
import { eksporFinal, muatRencana, perbaruiOverlayRencana, simpanRencana } from "../src/edl.js";
import { adaptCtaForPlatform, buatPaketCaptionUpload } from "../src/export_package.js";
import { analisisSinyalUnitVideo, deteksiInfoVideo, durasiFile, jalankanPerintah } from "../src/ffmpeg.js";
import { bangunFileAss, hitungRencanaOverlay } from "../src/overlay.js";
import {
  createCampaign,
  deleteCustomEditPreset,
  exportVideoMultiPlatform,
  exportVideoPaketSiapUpload,
  listCustomEditPresets,
  resolveMultiPlatformZipEntries,
  resolveVideoPaketZipEntries,
  saveCustomEditPreset,
  summarizeVideoUnit,
  loadLedger,
} from "../src/studio_manager.js";
import type { Rencana } from "../src/types.js";

describe("Workflow enhancements & conversion effects", () => {
  let tmpRoot = "";
  let wsRoot = "";
  let outRoot = "";
  let voWav = "";
  let clipMain = "";
  let clipAlt = "";
  let clipBlurEdge = "";

  before(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_wf_enh_"));
    wsRoot = path.join(tmpRoot, "workspace");
    outRoot = path.join(tmpRoot, "output");
    fs.mkdirSync(wsRoot, { recursive: true });
    fs.mkdirSync(outRoot, { recursive: true });

    voWav = path.join(tmpRoot, "vo_test.wav");
    clipMain = path.join(tmpRoot, "clip_main.mp4");
    clipAlt = path.join(tmpRoot, "clip_alt.mp4");
    clipBlurEdge = path.join(tmpRoot, "clip_blur_edge.mp4");

    // 4s VO sine audio with speech-like amplitude
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=4.0",
      "-af",
      "volume=0.35",
      "-ar",
      "44100",
      "-ac",
      "2",
      voWav,
    ]);

    // 5s sharp textured clipMain
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=360x640:rate=24:duration=5.0",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      clipMain,
    ]);

    // 5s secondary clipAlt for PiP / Split-screen tests
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "smptebars=size=360x640:rate=24:duration=5.0",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      clipAlt,
    ]);

    // Clip with 0.6s solid dark frames at start, 2.0s crisp testsrc2 in middle, 0.6s dark at end (total 3.2s)
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:size=360x640:rate=24:duration=0.6",
      "-f",
      "lavfi",
      "-i",
      "testsrc2=size=360x640:rate=24:duration=2.0",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:size=360x640:rate=24:duration=0.6",
      "-filter_complex",
      "[0:v][1:v][2:v]concat=n=3:v=1:a=0,format=yuv420p[v]",
      "-map",
      "[v]",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      clipBlurEdge,
    ]);
  });

  after(() => {
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  function buatRencanaUji(proyekDir: string): Rencana {
    const cfg = buatKonfigurasiDefault();
    cfg.lebar = 360;
    cfg.tinggi = 640;
    cfg.fps = 24;
    cfg.zoom_halus = false;
    cfg.loudnorm_two_pass = false;
    cfg.sfx_aktif = false;
    cfg.bgm_aktif = false;
    cfg.vo_mastering = false;
    cfg.folder_output = outRoot;

    const slots: Rencana["slot"] = [
      {
        indeks: 0,
        mulai: 0,
        akhir: 1.5,
        durasi: 1.5,
        teks_asli: "Jangan salah pilih serum harian!",
        teks_terjemahan: "Jangan salah pilih serum harian!",
        padat: false,
        kepadatan_kata: 3.3,
        kata: [
          { kata: "Jangan", mulai: 0.05, akhir: 0.4 },
          { kata: "salah", mulai: 0.4, akhir: 0.8 },
          { kata: "pilih", mulai: 0.8, akhir: 1.15 },
          { kata: "serum", mulai: 1.15, akhir: 1.48 },
        ],
        video_id: 0,
        video_file: "clip_main.mp4",
        video_path: clipMain,
        sumber_mulai: 0,
        sumber_durasi: 1.5,
        faktor_slowmo: 1,
        arah_zoom: "in",
        kekuatan_zoom: 0,
        level: 1,
        unit: 1,
        bin: 0,
        frame_tengah: 0.75,
        jenis_bidikan: "action",
        isi_utama: "produk",
        kategori_bukti_klip: ["demo"],
        skor: {},
        alasan: "Hook",
        peran_alur: "Hook",
        metode_peran: "manual",
        label_bukti: [],
        kandidat_alternatif: [],
        terkunci: false,
      },
      {
        indeks: 1,
        mulai: 1.5,
        akhir: 3.0,
        durasi: 1.5,
        teks_asli: "Serum Niacinamide 10% ini bahan adem dan cepat meresap",
        teks_terjemahan: "Serum Niacinamide 10% ini bahan adem dan cepat meresap",
        padat: false,
        kepadatan_kata: 4.5,
        kata: [
          { kata: "Serum", mulai: 1.52, akhir: 1.78 },
          { kata: "Niacinamide", mulai: 1.78, akhir: 2.1 },
          { kata: "10%", mulai: 2.1, akhir: 2.38 },
          { kata: "bahan", mulai: 2.38, akhir: 2.68 },
          { kata: "adem", mulai: 2.68, akhir: 2.98 },
        ],
        video_id: 0,
        video_file: "clip_main.mp4",
        video_path: clipMain,
        sumber_mulai: 1.5,
        sumber_durasi: 1.5,
        faktor_slowmo: 1,
        arah_zoom: "out",
        kekuatan_zoom: 0,
        level: 1,
        unit: 2,
        bin: 0,
        frame_tengah: 2.25,
        jenis_bidikan: "close-up",
        isi_utama: "detail bahan",
        kategori_bukti_klip: ["detail"],
        skor: {},
        alasan: "Bukti",
        peran_alur: "Bukti",
        metode_peran: "manual",
        label_bukti: ["bahan adem"],
        kandidat_alternatif: [
          {
            video_id: 1,
            video_file: "clip_alt.mp4",
            video_path: clipAlt,
            sumber_mulai: 0.5,
            sumber_durasi: 1.5,
            jenis_bidikan: "close-up",
            isi_utama: "demo tekstur",
            alasan: "Alternatif bukti",
          },
        ],
        terkunci: false,
      },
      {
        indeks: 2,
        mulai: 3.0,
        akhir: 4.0,
        durasi: 1.0,
        teks_asli: "Cek keranjang kiri sekarang mumpung promo!",
        teks_terjemahan: "Cek keranjang kiri sekarang mumpung promo!",
        padat: false,
        kepadatan_kata: 5,
        kata: [
          { kata: "Cek", mulai: 3.05, akhir: 3.28 },
          { kata: "keranjang", mulai: 3.28, akhir: 3.6 },
          { kata: "kiri", mulai: 3.6, akhir: 3.82 },
          { kata: "promo!", mulai: 3.82, akhir: 3.98 },
        ],
        video_id: 1,
        video_file: "clip_alt.mp4",
        video_path: clipAlt,
        sumber_mulai: 1.0,
        sumber_durasi: 1.0,
        faktor_slowmo: 1,
        arah_zoom: "none",
        kekuatan_zoom: 0,
        level: 1,
        unit: 3,
        bin: 0,
        frame_tengah: 1.5,
        jenis_bidikan: "medium",
        isi_utama: "produk",
        kategori_bukti_klip: ["detail"],
        skor: {},
        alasan: "CTA",
        peran_alur: "CTA",
        metode_peran: "manual",
        label_bukti: [],
        kandidat_alternatif: [],
        terkunci: false,
      },
    ];

    const produk = {
      nama_produk: "Serum Niacinamide 10%",
      kategori_produk: "Skincare",
      daftar_bukti: ["bahan adem", "cepat meresap"],
      hook_text: "JANGAN SALAH PILIH SERUM!",
      cta_text: "Cek produknya di keranjang kiri sekarang!",
      preset: "skincare",
      hook_varian: [],
    };
    const overlay = hitungRencanaOverlay(produk, slots, 4.0, cfg);

    return {
      versi_skema: 1,
      proyek: path.basename(proyekDir),
      dibuat_pada: new Date().toISOString(),
      algoritma: "test",
      audio: voWav,
      durasi_audio: 4.0,
      produk,
      pengaturan: {
        lebar: 360,
        tinggi: 640,
        fps: 24,
        zoom_halus: false,
        loudnorm_two_pass: false,
        sfx_aktif: false,
        bgm_aktif: false,
        vo_mastering: false,
        platform_target: "tiktok",
        folder_output: outRoot,
      },
      ringkasan: {},
      video_sumber: [
        { id: 0, file: "clip_main.mp4", path: clipMain, durasi: 5.0, role: "demo" },
        { id: 1, file: "clip_alt.mp4", path: clipAlt, durasi: 5.0, role: "detail" },
      ],
      slot: slots,
      overlay,
    };
  }

  it("1. Auto-Trim trims leading and trailing dark/blur edges when enabled while keeping >= 0.85s", async () => {
    const cacheDir = path.join(tmpRoot, "cache_trim");
    const cfgOn = buatKonfigurasiDefault();
    cfgOn.auto_trim_edge_blur = true;
    cfgOn.gunakan_cache = false;

    const [resOn] = await analisisSinyalUnitVideo({
      videoPath: clipBlurEdge,
      videoIndex: 0,
      units: [{ unit: 1, video: 0, a: 0, b: 3.2, durasi: 3.2 }],
      folderCache: cacheDir,
      cfg: cfgOn,
    });

    assert.ok(resOn.a > 0.15, `expected start edge trimmed > 0.15s, got ${resOn.a}`);
    assert.ok(resOn.b < 3.05, `expected end edge trimmed < 3.05s, got ${resOn.b}`);
    assert.ok(resOn.durasi >= 0.85, `expected trimmed duration >= 0.85s, got ${resOn.durasi}`);

    const cfgOff = buatKonfigurasiDefault();
    cfgOff.auto_trim_edge_blur = false;
    cfgOff.gunakan_cache = false;
    const [resOff] = await analisisSinyalUnitVideo({
      videoPath: clipBlurEdge,
      videoIndex: 0,
      units: [{ unit: 1, video: 0, a: 0, b: 3.2, durasi: 3.2 }],
      folderCache: cacheDir,
      cfg: cfgOff,
    });

    assert.equal(resOff.a, 0);
    assert.equal(resOff.b, 3.2);
  });

  it("2. Subtitle highlight marks proof, numbers, and product keywords in ASS when enabled", () => {
    const pDir = path.join(tmpRoot, "sub_hl_proj");
    fs.mkdirSync(pDir, { recursive: true });
    const rencana = buatRencanaUji(pDir);
    const cfg = buatKonfigurasiDefault();
    cfg.subtitle_highlight_bukti = true;

    const assOn = path.join(pDir, "on.ass");
    bangunFileAss(
      rencana.slot,
      cfg,
      assOn,
      rencana.overlay,
      true,
      [rencana.produk.nama_produk, ...rencana.produk.daftar_bukti]
    );
    const isiOn = fs.readFileSync(assOn, "utf8");
    assert.ok(isiOn.includes("{\\c&H0000E6FF&}10%{\\c&H00FFFFFF&}"), "expected 10% highlighted");
    assert.ok(isiOn.includes("{\\c&H0000E6FF&}adem{\\c&H00FFFFFF&}"), "expected 'adem' highlighted");

    const assOff = path.join(pDir, "off.ass");
    const cfgOff = buatKonfigurasiDefault();
    cfgOff.subtitle_highlight_bukti = false;
    const overlayOff = { ...rencana.overlay!, subtitle_highlight_bukti: false };
    bangunFileAss(
      rencana.slot,
      cfgOff,
      assOff,
      overlayOff,
      true,
      [rencana.produk.nama_produk, ...rencana.produk.daftar_bukti]
    );
    const isiOff = fs.readFileSync(assOff, "utf8");
    assert.ok(!isiOff.includes("{\\c&H0000E6FF&}10%"), "expected no highlight color when disabled");
  });

  it("3. Seamless Loop eliminates frozen outro tail and renders matching duration MP4", async () => {
    const pDir = path.join(tmpRoot, "loop_proj");
    fs.mkdirSync(pDir, { recursive: true });
    const rencana = buatRencanaUji(pDir);
    const cfg = buatKonfigurasiDefault();
    cfg.cta_durasi_min = 2.5;
    cfg.seamless_loop = true;

    const ovLoop = hitungRencanaOverlay(rencana.produk, rencana.slot, 4.0, cfg);
    assert.equal(ovLoop.outro_detik, 0);
    assert.equal(ovLoop.seamless_loop, true);
    assert.ok(Math.abs(ovLoop.durasi_video_total - 4.0) <= 0.05);

    perbaruiOverlayRencana(rencana, { seamlessLoop: true });
    assert.equal(rencana.overlay?.outro_detik, 0);
    assert.equal(rencana.overlay?.seamless_loop, true);

    const outMp4 = path.join(pDir, "loop_out.mp4");
    const res = await eksporFinal(rencana, pDir, null, outMp4);
    assert.ok(fs.existsSync(res.output_path));
    const durOut = await durasiFile(res.output_path);
    assert.ok(durOut >= 3.85 && durOut <= 4.2, `unexpected loop duration: ${durOut}`);
  });

  it("4. Conversion visual effects (pip_bukti, split_before_after, spotlight_bukti) render valid MP4", async () => {
    const pPip = path.join(tmpRoot, "pip_proj");
    fs.mkdirSync(pPip, { recursive: true });
    const renPip = buatRencanaUji(pPip);
    perbaruiOverlayRencana(renPip, {
      efekLayoutBukti: "pip_bukti",
      efekSpotlightBukti: true,
    });
    const outPip = path.join(pPip, "pip_out.mp4");
    await eksporFinal(renPip, pPip, null, outPip);
    assert.ok(fs.existsSync(outPip));
    const infoPip = await deteksiInfoVideo(outPip);
    assert.equal(infoPip.lebar, 360);
    assert.equal(infoPip.tinggi, 640);

    const pSplit = path.join(tmpRoot, "split_proj");
    fs.mkdirSync(pSplit, { recursive: true });
    const renSplit = buatRencanaUji(pSplit);
    perbaruiOverlayRencana(renSplit, {
      efekLayoutBukti: "split_before_after",
      efekSpotlightBukti: false,
    });
    const outSplit = path.join(pSplit, "split_out.mp4");
    await eksporFinal(renSplit, pSplit, null, outSplit);
    assert.ok(fs.existsSync(outSplit));
    const infoSplit = await deteksiInfoVideo(outSplit);
    assert.equal(infoSplit.lebar, 360);
    assert.equal(infoSplit.tinggi, 640);
  });

  it("5 & 6. Upload package (cover.jpg + caption.txt) & Multi-platform adaptive CTA export", async () => {
    const tikTokCta = adaptCtaForPlatform({
      ctaText: "Cek produknya di keranjang kiri sekarang!",
      ctaJenis: "keranjang",
      platform: "tiktok",
    });
    assert.equal(tikTokCta.ctaJenis, "keranjang");
    assert.ok(/keranjang/i.test(tikTokCta.ctaText));

    const reelsCta = adaptCtaForPlatform({
      ctaText: "Cek produknya di keranjang kiri sekarang!",
      ctaJenis: "keranjang",
      platform: "reels",
    });
    assert.notEqual(reelsCta.ctaJenis, "keranjang");
    assert.ok(!/keranjang/i.test(reelsCta.ctaText));
    assert.ok(/bio|komentar/i.test(reelsCta.ctaText));

    const shortsCta = adaptCtaForPlatform({
      ctaText: "Cek produknya di keranjang kiri sekarang!",
      ctaJenis: "keranjang",
      platform: "shorts",
    });
    assert.notEqual(shortsCta.ctaJenis, "keranjang");
    assert.ok(!/keranjang/i.test(shortsCta.ctaText));
    assert.ok(/link|deskripsi|pin/i.test(shortsCta.ctaText));

    const camp = createCampaign(
      {
        title: "Campaign Uji Ekspor",
        nama_produk: "Serum Niacinamide 10%",
        preset: "skincare",
        platform_target: "tiktok",
        lebar: 360,
        tinggi: 640,
        fps: 24,
        vo_mastering: false,
        sfx_aktif: false,
        bgm_aktif: false,
      },
      wsRoot
    );

    const videoId = "v001_uji";
    const vDir = path.join(wsRoot, "_campaigns", camp.id, "videos", videoId);
    fs.mkdirSync(vDir, { recursive: true });
    const voCopy = path.join(vDir, "vo.wav");
    fs.copyFileSync(voWav, voCopy);
    const clipMainCopy = path.join(vDir, "clip_main.mp4");
    const clipAltCopy = path.join(vDir, "clip_alt.mp4");
    fs.copyFileSync(clipMain, clipMainCopy);
    fs.copyFileSync(clipAlt, clipAltCopy);

    const nowIso = new Date().toISOString();
    fs.writeFileSync(
      path.join(vDir, "_video_meta.json"),
      JSON.stringify(
        {
          id: videoId,
          title: "Video Uji Paket",
          order: 1,
          vo_file: "vo.wav",
          skrip_file: null,
          detail_files: ["clip_alt.mp4"],
          demo_files: ["clip_main.mp4"],
          umum_files: [],
          marked_ready: true,
          created_at: nowIso,
          updated_at: nowIso,
          rendered_at: nowIso,
          output_file: "v001_out.mp4",
          output_path: path.join(outRoot, `${camp.id}_${videoId}.mp4`),
          notes: "",
        },
        null,
        2
      ),
      "utf8"
    );

    const rencana = buatRencanaUji(vDir);
    rencana.audio = voCopy;
    rencana.video_sumber = [
      { id: 0, file: "clip_main.mp4", path: clipMainCopy, durasi: 5.0, role: "demo" },
      { id: 1, file: "clip_alt.mp4", path: clipAltCopy, durasi: 5.0, role: "detail" },
    ];
    rencana.slot[0].video_path = clipMainCopy;
    rencana.slot[1].video_path = clipMainCopy;
    rencana.slot[1].kandidat_alternatif[0].video_path = clipAltCopy;
    rencana.slot[2].video_path = clipAltCopy;
    const rencanaPath = path.join(vDir, "rencana.json");
    simpanRencana(rencana, rencanaPath);

    // Render base video so summary.has_output is true
    const ledger = loadLedger(camp.id, wsRoot);
    const baseSummary = summarizeVideoUnit(camp.id, videoId, ledger, wsRoot, outRoot);
    await eksporFinal(muatRencana(rencanaPath), vDir, rencanaPath, baseSummary.output_path || undefined);

    const pkg = await exportVideoPaketSiapUpload({
      campaignId: camp.id,
      videoId,
      platformOverride: "tiktok",
      wsRoot,
      outputDir: outRoot,
    });
    assert.ok(pkg.title_hook.length > 0);
    assert.ok(pkg.hashtags.length > 0);
    assert.ok(pkg.cover_file === "cover.jpg");

    const capPreview = buatPaketCaptionUpload(rencana, "reels");
    assert.ok(!/keranjang/i.test(capPreview.cta_text));

    const pkgZip = resolveVideoPaketZipEntries(camp.id, videoId, "tiktok", wsRoot, outRoot);
    assert.ok(pkgZip.some((e) => e.archiveName === "cover.jpg"));
    assert.ok(pkgZip.some((e) => e.archiveName === "caption.txt"));
    assert.ok(pkgZip.some((e) => e.archiveName.endsWith(".mp4")));

    const multi = await exportVideoMultiPlatform({
      campaignId: camp.id,
      videoId,
      platforms: ["tiktok", "reels"],
      wsRoot,
      outputDir: outRoot,
    });
    assert.equal(multi.items.length, 2);
    const tiktokItem = multi.items.find((x) => x.platform === "tiktok")!;
    const reelsItem = multi.items.find((x) => x.platform === "reels")!;
    assert.ok(/keranjang/i.test(tiktokItem.cta_text));
    assert.ok(!/keranjang/i.test(reelsItem.cta_text));

    const multiZip = resolveMultiPlatformZipEntries(camp.id, videoId, wsRoot);
    assert.ok(multiZip.some((e) => e.archiveName.startsWith("tiktok/") && e.archiveName.endsWith(".mp4")));
    assert.ok(multiZip.some((e) => e.archiveName === "tiktok/cover.jpg"));
    assert.ok(multiZip.some((e) => e.archiveName === "reels/caption.txt"));
  });

  it("7. Custom presets CRUD & deterministic preset recommendation work properly", () => {
    const saved = saveCustomEditPreset(
      {
        name: "Preset Glowing Pagi",
        deskripsi: "Racikan sendiri untuk skincare pagi",
        settings: {
          ritme_editing: "cepat",
          profil_warna: "clean_bright",
          efek_layout_bukti: "pip_bukti",
          efek_spotlight_bukti: true,
          seamless_loop: true,
          subtitle_highlight_bukti: true,
        },
      },
      wsRoot
    );
    assert.equal(saved.name, "Preset Glowing Pagi");
    assert.equal(saved.settings.efek_layout_bukti, "pip_bukti");
    assert.equal(saved.settings.seamless_loop, true);

    const list1 = listCustomEditPresets(wsRoot);
    assert.equal(list1.length, 1);
    assert.equal(list1[0].id, saved.id);

    deleteCustomEditPreset(saved.id, wsRoot);
    const list2 = listCustomEditPresets(wsRoot);
    assert.equal(list2.length, 0);

    const recShort = rekomendasikanPresetGayaEdit({ preset: "umum", voDurasi: 13 });
    assert.equal(recShort.preset_id, "flash_promo");

    const recGadget = rekomendasikanPresetGayaEdit({ preset: "elektronik", voDurasi: 25 });
    assert.equal(recGadget.preset_id, "problem_solusi");

    const recSkincare = rekomendasikanPresetGayaEdit({
      preset: "skincare",
      voDurasi: 22,
      namaProduk: "Glow Serum",
    });
    assert.equal(recSkincare.preset_id, "estetik_premium");
  });
});
