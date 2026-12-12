import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { buatKonfigurasiDefault } from "../src/config.js";
import { renderCtaOverlayAssets, resolveCtaPositionCoords } from "../src/cta_renderer.js";
import {
  daftarKandidatSlot,
  kunciSlot,
  perbaruiOverlayRencana,
  rakitDariRencana,
  rehitungTimelineSlot,
  validasiSinkronDanAlur,
} from "../src/edl.js";
import {
  buildLibx264EncoderConfig,
  clearMediaBinaryCache,
  deteksiKapabilitasFfmpeg,
  jalankanPerintah,
  resolveMediaBinary,
  siapkanSfxOverlay,
} from "../src/ffmpeg.js";
import { ekstrakKataVisualNarasi, selaraskanKlausaKeJeda } from "../src/narration.js";
import { buatHookText, hitungRencanaOverlay } from "../src/overlay.js";
import {
  autoPairVideos,
  commitPreparedUploadToBankBahan,
  createCampaign,
  prepareUploadToBankBahan,
} from "../src/studio_manager.js";
import type { Rencana } from "../src/types.js";
import {
  KeyedMutex,
  LruCache,
  assertPathInside,
  atomicWriteJsonSync,
} from "../src/utils/fs_safe.js";

describe("fs_safe utilities", () => {
  it("LruCache evicts least recently used key when full", () => {
    const cache = new LruCache<string, number>(10);
    for (let i = 1; i <= 10; i++) cache.set(`k${i}`, i);
    // Touch k1 so k2 becomes oldest
    assert.equal(cache.get("k1"), 1);
    cache.set("k11", 11);
    assert.equal(cache.size, 10);
    assert.equal(cache.has("k1"), true);
    assert.equal(cache.has("k2"), false);
    assert.equal(cache.get("k11"), 11);
  });

  it("KeyedMutex runs different keys concurrently and serializes same key", async () => {
    const mutex = new KeyedMutex();
    const events: string[] = [];

    const p1 = mutex.run("campA", async () => {
      events.push("A1-start");
      await new Promise((r) => setTimeout(r, 30));
      events.push("A1-end");
    });

    const p2 = mutex.run("campB", async () => {
      events.push("B1-start");
      await new Promise((r) => setTimeout(r, 5));
      events.push("B1-end");
    });

    const p3 = mutex.run("campA", async () => {
      events.push("A2-start");
      events.push("A2-end");
    });

    await Promise.all([p1, p2, p3]);
    assert.ok(events.indexOf("B1-end") < events.indexOf("A1-end"));
    assert.ok(events.indexOf("A1-end") < events.indexOf("A2-start"));
    assert.equal(mutex.activeKeyCount, 0);
  });

  it("assertPathInside blocks directory traversal", () => {
    const base = "/tmp/clipcut_safe_base";
    const ok = assertPathInside(path.join(base, "video.mp4"), base);
    assert.ok(ok.startsWith(path.resolve(base) + path.sep));
    assert.throws(() => assertPathInside(path.join(base, "..", "etc", "passwd"), base));
  });

  it("atomicWriteJsonSync writes valid JSON without leaving temp artifacts", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_atomic_"));
    try {
      const target = path.join(tmpDir, "data.json");
      atomicWriteJsonSync(target, { app: "ClipCut", ok: true });
      const parsed = JSON.parse(fs.readFileSync(target, "utf8"));
      assert.deepEqual(parsed, { app: "ClipCut", ok: true });
      const files = fs.readdirSync(tmpDir);
      assert.deepEqual(files, ["data.json"]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("EDL timeline, swap candidates, Hook copy, & narration alignment", () => {
  it("recalculates slot timings, validates audio sync, and provides diverse swap candidates", () => {
    const cfg = buatKonfigurasiDefault();
    const rencana: Rencana = {
      versi_skema: 1,
      proyek: "test_video",
      dibuat_pada: new Date().toISOString(),
      algoritma: "test",
      audio: "/tmp/vo.mp3",
      durasi_audio: 6,
      produk: {
        nama_produk: "Produk Uji",
        kategori_produk: "Umum",
        daftar_bukti: [],
        hook_text: "Coba sekarang",
        cta_text: "Cek keranjang",
        preset: "umum",
        hook_varian: [],
      },
      pengaturan: {},
      ringkasan: {},
      video_sumber: [
        { id: 0, file: "detail_botol.mp4", path: "/tmp/detail_botol.mp4", durasi: 10, role: "detail" },
        { id: 1, file: "demo_oles.mp4", path: "/tmp/demo_oles.mp4", durasi: 10, role: "demo" },
      ],
      slot: [
        {
          indeks: 0,
          mulai: 0,
          akhir: 2,
          durasi: 2,
          teks_asli: "Hook",
          teks_terjemahan: "Jangan skip!",
          padat: false,
          kepadatan_kata: 2,
          kata: [{ kata: "Jangan", mulai: 0, akhir: 0.4 }],
          video_id: 0,
          video_file: "detail_botol.mp4",
          video_path: "/tmp/detail_botol.mp4",
          sumber_mulai: 0,
          sumber_durasi: 2,
          faktor_slowmo: 1,
          arah_zoom: "in",
          kekuatan_zoom: 1.05,
          level: 1,
          unit: 1,
          bin: 0,
          frame_tengah: 1,
          jenis_bidikan: "medium",
          isi_utama: "produk",
          kategori_bukti_klip: [],
          skor: {},
          alasan: "Hook",
          peran_alur: "Hook",
          metode_peran: "manual",
          label_bukti: [],
          kandidat_alternatif: [
            {
              video_id: 0,
              video_file: "detail_botol.mp4",
              video_path: "/tmp/detail_botol.mp4",
              sumber_mulai: 0.05,
              sumber_durasi: 2,
              alasan: "Near identical start (should be excluded)",
            },
            {
              video_id: 1,
              video_file: "demo_oles.mp4",
              video_path: "/tmp/demo_oles.mp4",
              sumber_mulai: 3.0,
              sumber_durasi: 2,
              alasan: "Demo action cut",
            },
          ],
          overlay: { hook_text: "Jangan skip!", cta_text: null, subtitle: "Jangan skip!" },
          terkunci: false,
        },
        {
          indeks: 1,
          mulai: 2,
          akhir: 6,
          durasi: 4,
          teks_asli: "CTA",
          teks_terjemahan: "Cek keranjang sekarang",
          padat: false,
          kepadatan_kata: 3,
          kata: [],
          video_id: 1,
          video_file: "demo_oles.mp4",
          video_path: "/tmp/demo_oles.mp4",
          sumber_mulai: 2,
          sumber_durasi: 4,
          faktor_slowmo: 1,
          arah_zoom: "out",
          kekuatan_zoom: 1.05,
          level: 1,
          unit: 2,
          bin: 1,
          frame_tengah: 4,
          jenis_bidikan: "closeup",
          isi_utama: "cta",
          kategori_bukti_klip: [],
          skor: {},
          alasan: "CTA",
          peran_alur: "CTA",
          metode_peran: "manual",
          label_bukti: [],
          kandidat_alternatif: [],
          overlay: { hook_text: null, cta_text: "Cek keranjang", subtitle: "Cek keranjang sekarang" },
          terkunci: false,
        },
      ],
    };

    rehitungTimelineSlot(rencana, cfg);
    kunciSlot(rencana, 0, true);
    assert.equal(rencana.slot[0].terkunci, true);
    assert.equal(rencana.slot[1].akhir, 6);

    const val = validasiSinkronDanAlur(rencana);
    assert.equal(val.sinkron, true);
    assert.equal(val.durasi_slot_total, 6);

    // Slot 0 excludes near-identical active start & returns distinct alternatives + full timeline cuts
    const cand0 = daftarKandidatSlot(rencana, 0);
    assert.equal(cand0.alternatif.length, 1);
    assert.equal(cand0.alternatif[0].video_id, 1);
    assert.ok(cand0.semua_kandidat.length >= 6);

    // Slot 1 had empty kandidat_alternatif -> must fall back cleanly instead of returning empty
    const cand1 = daftarKandidatSlot(rencana, 1);
    assert.ok(cand1.alternatif.length >= 2);
    assert.ok(cand1.semua_kandidat.every((k) => !(k.video_id === 1 && Math.abs(k.sumber_mulai - 2) < 0.45)));
  });

  it("strips multi-word filler phrases cleanly without dangling words in Hook text", () => {
    const cfg = buatKonfigurasiDefault();
    const res = buatHookText(
      { nama_produk: "Serum Glow", strategi_hook: "pain_callout" },
      [
        {
          peran_alur: "Masalah",
          teks_asli: "Sering banget produk biasa cepat rusak dan kurang nyaman.",
        },
      ],
      cfg
    );
    assert.equal(res.hookText.startsWith("BANGET "), false);
    assert.equal(/\b(DAN|KURANG)\?$/.test(res.hookText), false);
    assert.equal(res.hookText, "PRODUK BIASA CEPAT RUSAK DAN KURANG NYAMAN?");
  });

  it("aligns script clauses monotonically to speech silences and extracts visual keywords", () => {
    const aligned = selaraskanKlausaKeJeda({
      clauses: [
        "Kulit masih kusam padahal udah pakai skincare?",
        "Coba lihat tekstur serum ini pas dioles ke wajah.",
        "Langsung meresap dan kelihatan lebih cerah, cek keranjang!",
      ],
      durAudio: 10.0,
      silences: [
        { start: 2.3, end: 2.6 },
        { start: 6.1, end: 6.4 },
      ],
      hookMin: 1.0,
      hookMax: 3.0,
    });
    assert.equal(aligned.length, 3);
    assert.equal(aligned[0].mulai, 0);
    assert.equal(aligned[2].akhir, 10.0);
    assert.ok(Math.abs(aligned[0].akhir - 2.45) < 0.05);
    assert.ok(Math.abs(aligned[1].akhir - 6.25) < 0.05);

    const visualKeys = ekstrakKataVisualNarasi(
      "Lihat teksturnya langsung meresap pas dioles!",
      "close up tetes serum di tangan"
    );
    assert.ok(visualKeys.includes("teksturnya") || visualKeys.includes("tekstur"));
    assert.ok(visualKeys.includes("serum"));
    assert.ok(visualKeys.includes("tangan"));
  });
});

describe("Studio Manager duplicate prevention & auto-pair", () => {
  let tmpWs: string;
  let tmpOut: string;

  before(() => {
    tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_ws_"));
    tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_out_"));
  });

  after(() => {
    fs.rmSync(tmpWs, { recursive: true, force: true });
    fs.rmSync(tmpOut, { recursive: true, force: true });
  });

  it("rejects duplicate SHA-256 uploads and pairs unique VO + clips automatically", async () => {
    const camp = createCampaign({ title: "ClipCut Test Batch" }, tmpWs);

    const voPrep = await prepareUploadToBankBahan({
      campaignId: camp.id,
      bucket: "vo",
      originalName: "vo_01.mp3",
      buffer: Buffer.from("fake-mp3-content-unique-vo-01"),
      wsRoot: tmpWs,
    });
    commitPreparedUploadToBankBahan(voPrep, { wsRoot: tmpWs });

    const clipContent = Buffer.from("fake-mp4-content-unique-clip-01");
    const clipPrep = await prepareUploadToBankBahan({
      campaignId: camp.id,
      bucket: "detail",
      originalName: "clip_01.mp4",
      buffer: clipContent,
      wsRoot: tmpWs,
    });
    commitPreparedUploadToBankBahan(clipPrep, { wsRoot: tmpWs });

    // Duplicate upload with different filename but identical content must be rejected
    const dupPrep = await prepareUploadToBankBahan({
      campaignId: camp.id,
      bucket: "demo",
      originalName: "clip_01_copy.mp4",
      buffer: clipContent,
      wsRoot: tmpWs,
    });
    assert.throws(
      () => commitPreparedUploadToBankBahan(dupPrep, { wsRoot: tmpWs, skipDuplicate: false }),
      /Duplikasi ditolak/
    );

    const paired = autoPairVideos({ campaignId: camp.id }, tmpWs, tmpOut);
    assert.equal(paired.created.length, 1);
    assert.equal(paired.created[0].has_vo, true);
    assert.equal(paired.created[0].has_detail, true);
  });
});

describe("Universal multi-style & multi-position CTA system", () => {
  it("defaults to platform-neutral CTA, syncs tap timing to VO CTA verbs, and supports cross-platform audit", () => {
    const cfg = buatKonfigurasiDefault();
    assert.equal(cfg.platform_target, "universal");
    assert.equal(cfg.cta_gaya_visual, "floating_pill");
    assert.equal(cfg.cta_posisi, "auto");
    assert.equal(cfg.cta_warna_tema, "neutral_contrast");
    assert.equal(cfg.cta_sfx_preset, "whoosh_click");

    const slots = [
      {
        indeks: 0,
        mulai: 0,
        akhir: 2.5,
        durasi: 2.5,
        peran_alur: "Hook",
        teks_asli: "Jangan salah pilih bahan!",
        kata: [
          { kata: "Jangan", mulai: 0, akhir: 0.4 },
          { kata: "salah", mulai: 0.4, akhir: 0.8 },
          { kata: "pilih", mulai: 0.8, akhir: 1.2 },
          { kata: "bahan!", mulai: 1.2, akhir: 1.8 },
        ],
      },
      {
        indeks: 1,
        mulai: 2.5,
        akhir: 5.5,
        durasi: 3.0,
        peran_alur: "CTA",
        teks_asli: "Yuk klik tautannya mumpung promo!",
        kata: [
          { kata: "Yuk", mulai: 2.5, akhir: 2.8 },
          { kata: "klik", mulai: 2.85, akhir: 3.3 },
          { kata: "tautannya", mulai: 3.35, akhir: 4.1 },
          { kata: "mumpung", mulai: 4.15, akhir: 4.7 },
          { kata: "promo!", mulai: 4.75, akhir: 5.3 },
        ],
      },
    ];

    const ov = hitungRencanaOverlay({ nama_produk: "Jaket Parasut" }, slots, 5.5, cfg);
    assert.equal(ov.cta_jenis, "promo");
    assert.equal(ov.cta_gaya_visual, "floating_pill");
    assert.equal(ov.cta_posisi, "auto");
    assert.ok(ov.cta_instruksi_text?.includes("PROMO"));
    assert.ok(ov.cta_tap_timing && Math.abs(ov.cta_tap_timing - 2.89) < 0.01);

    // Universal platform accepts neutral CTA without single-platform 'keranjang' warning
    const rencanaNeutral: Rencana = {
      versi_skema: 1,
      proyek: "cta_neutral_check",
      dibuat_pada: new Date().toISOString(),
      algoritma: "test",
      audio: "/tmp/vo.wav",
      durasi_audio: 5.5,
      produk: {
        nama_produk: "Jaket Parasut",
        kategori_produk: "Fashion",
        daftar_bukti: [],
        hook_text: ov.hook_text,
        cta_text: ov.cta_text,
        preset: "umum",
        hook_varian: [],
      },
      pengaturan: { platform_target: "universal", fps: 30 },
      ringkasan: {},
      video_sumber: [{ id: 0, file: "a.mp4", path: "/tmp/a.mp4", durasi: 10 }],
      slot: slots.map((s, idx) => ({
        ...s,
        teks_terjemahan: s.teks_asli,
        padat: false,
        kepadatan_kata: 2,
        video_id: 0,
        video_file: "a.mp4",
        video_path: "/tmp/a.mp4",
        sumber_mulai: idx * 2,
        sumber_durasi: s.durasi,
        faktor_slowmo: 1,
        arah_zoom: "in",
        kekuatan_zoom: 1.04,
        level: 1,
        unit: idx + 1,
        bin: idx,
        frame_tengah: idx * 2 + 1,
        jenis_bidikan: "medium",
        isi_utama: "produk",
        kategori_bukti_klip: [],
        skor: {},
        alasan: "test",
        metode_peran: "manual",
        label_bukti: [],
        kandidat_alternatif: [],
        overlay: { hook_text: null, cta_text: idx === 1 ? ov.cta_text : null, subtitle: s.teks_asli },
        terkunci: false,
      })),
      overlay: ov,
    };

    const valUniversal = validasiSinkronDanAlur(rencanaNeutral);
    assert.equal(valUniversal.sinkron, true);
    assert.equal(
      (valUniversal.cta_audit?.catatan || []).some((c) => c.toLowerCase().includes("kurang cocok")),
      false
    );

    // Targeting IG Reels with 'keranjang' triggers platform compatibility warning
    rencanaNeutral.pengaturan.platform_target = "reels";
    rencanaNeutral.overlay!.cta_jenis = "keranjang";
    rencanaNeutral.overlay!.cta_instruksi_text = "CEK KERANJANG SEKARANG";
    const valReels = validasiSinkronDanAlur(rencanaNeutral);
    assert.equal(
      (valReels.cta_audit?.catatan || []).some((c) => c.toLowerCase().includes("kurang cocok")),
      true
    );
  });

  it("places CTA across atas, tengah, bawah and avoids subtitle collision in auto mode", () => {
    const autoUniversal = resolveCtaPositionCoords({
      posisi: "auto",
      gaya: "floating_pill",
      platform: "universal",
      subAktif: true,
      subPosisi: "bawah",
      frameW: 1080,
      frameH: 1920,
      cardW: 840,
      cardH: 164,
    });
    assert.equal(autoUniversal.resolvedPos, "atas");
    assert.ok(autoUniversal.y >= 170 && autoUniversal.y <= 350);

    const centerSpot = resolveCtaPositionCoords({
      posisi: "auto",
      gaya: "center_spotlight",
      platform: "tiktok",
      subAktif: true,
      subPosisi: "standar",
      frameW: 1080,
      frameH: 1920,
      cardW: 860,
      cardH: 310,
    });
    assert.equal(centerSpot.resolvedPos, "tengah");
    assert.ok(centerSpot.y > 600 && centerSpot.y < 1000);

    const bottomExplicit = resolveCtaPositionCoords({
      posisi: "bawah",
      gaya: "glass_banner",
      platform: "universal",
      subAktif: false,
      subPosisi: "standar",
      frameW: 1080,
      frameH: 1920,
      cardW: 900,
      cardH: 168,
    });
    assert.equal(bottomExplicit.resolvedPos, "bawah");
    assert.ok(bottomExplicit.y >= 1200 && bottomExplicit.y <= 1920 - 175 - 168);
  });

  it("rasterizes multi-style CTA PNG overlays, generates SFX assets, and renders complete video via FFmpeg", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_cta_render_"));
    try {
      const cfg = buatKonfigurasiDefault();
      cfg.lebar = 360;
      cfg.tinggi = 640;
      cfg.fps = 15;
      cfg.gunakan_cache = false;
      cfg.cta_gaya_visual = "cursor_tap";
      cfg.cta_posisi = "atas";
      cfg.cta_warna_tema = "emerald_trust";
      cfg.cta_animasi = "shimmer_pop";
      cfg.cta_sfx_preset = "promo_sparkle";

      const vidPath = path.join(tmpDir, "clip.mp4");
      const voPath = path.join(tmpDir, "vo.wav");
      await jalankanPerintah("ffmpeg", [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x1e293b:s=360x640:d=5:r=15",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        vidPath,
      ]);
      await jalankanPerintah("ffmpeg", [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:duration=4.2",
        "-ar",
        "44100",
        "-ac",
        "2",
        voPath,
      ]);

      const projDir = path.join(tmpDir, "proj");
      const outPath = path.join(tmpDir, "final_cta.mp4");
      fs.mkdirSync(projDir, { recursive: true });

      const sfx = await siapkanSfxOverlay(projDir, tmpDir);
      assert.ok(fs.existsSync(sfx.sfxCtaWhoosh));
      assert.ok(fs.existsSync(sfx.sfxCtaClick));
      assert.ok(fs.existsSync(sfx.sfxCtaSparkle));

      const slots = [
        {
          indeks: 0,
          mulai: 0,
          akhir: 2.0,
          durasi: 2.0,
          teks_asli: "Produk ini bantu kerja lebih cepat.",
          teks_terjemahan: "Produk ini bantu kerja lebih cepat.",
          padat: false,
          kepadatan_kata: 3,
          kata: [
            { kata: "Produk", mulai: 0.1, akhir: 0.5 },
            { kata: "lebih", mulai: 0.6, akhir: 1.0 },
            { kata: "cepat", mulai: 1.1, akhir: 1.8 },
          ],
          video_id: 0,
          video_file: "clip.mp4",
          video_path: vidPath,
          sumber_mulai: 0,
          sumber_durasi: 2.0,
          faktor_slowmo: 1,
          arah_zoom: "in",
          kekuatan_zoom: 1.03,
          level: 1,
          unit: 1,
          bin: 0,
          frame_tengah: 1,
          jenis_bidikan: "medium",
          isi_utama: "produk",
          kategori_bukti_klip: [],
          skor: {},
          alasan: "Hook",
          peran_alur: "Hook",
          metode_peran: "manual",
          label_bukti: [],
          kandidat_alternatif: [],
          overlay: { hook_text: "KERJA LEBIH CEPAT!", cta_text: null, subtitle: "Produk ini bantu kerja lebih cepat." },
          terkunci: false,
        },
        {
          indeks: 1,
          mulai: 2.0,
          akhir: 4.2,
          durasi: 2.2,
          teks_asli: "Klik tautan produknya sekarang!",
          teks_terjemahan: "Klik tautan produknya sekarang!",
          padat: false,
          kepadatan_kata: 3,
          kata: [
            { kata: "Klik", mulai: 2.1, akhir: 2.5 },
            { kata: "tautan", mulai: 2.55, akhir: 3.1 },
            { kata: "sekarang!", mulai: 3.15, akhir: 4.0 },
          ],
          video_id: 0,
          video_file: "clip.mp4",
          video_path: vidPath,
          sumber_mulai: 2.0,
          sumber_durasi: 2.2,
          faktor_slowmo: 1,
          arah_zoom: "out",
          kekuatan_zoom: 1.03,
          level: 1,
          unit: 2,
          bin: 1,
          frame_tengah: 3,
          jenis_bidikan: "closeup",
          isi_utama: "cta",
          kategori_bukti_klip: [],
          skor: {},
          alasan: "CTA",
          peran_alur: "CTA",
          metode_peran: "manual",
          label_bukti: [],
          kandidat_alternatif: [],
          overlay: { hook_text: null, cta_text: "Klik tautan produknya sekarang!", subtitle: "Klik tautan produknya sekarang!" },
          terkunci: false,
        },
      ];

      const rencana: Rencana = {
        versi_skema: 1,
        proyek: "cta_smoke",
        dibuat_pada: new Date().toISOString(),
        algoritma: "test",
        audio: voPath,
        durasi_audio: 4.2,
        produk: {
          nama_produk: "Tripod Ringkas",
          kategori_produk: "Gadget",
          daftar_bukti: [],
          hook_text: "KERJA LEBIH CEPAT!",
          cta_text: "Klik tautan produknya sekarang!",
          preset: "umum",
          hook_varian: [],
        },
        pengaturan: { ...cfg },
        ringkasan: {},
        video_sumber: [{ id: 0, file: "clip.mp4", path: vidPath, durasi: 5.0 }],
        slot: slots,
      };
      rehitungTimelineSlot(rencana, cfg);
      perbaruiOverlayRencana(
        rencana,
        {
          ctaGayaVisual: "cursor_tap",
          ctaPosisi: "atas",
          ctaWarnaTema: "emerald_trust",
          ctaIkon: "tap",
          ctaAnimasi: "shimmer_pop",
          ctaSfxPreset: "promo_sparkle",
          ctaJenis: "promo",
          ctaAlasan: "STOK PROMO TERBATAS",
        },
        cfg
      );

      const assetsDir = path.join(tmpDir, "assets_check");
      fs.mkdirSync(assetsDir, { recursive: true });
      const ctaAssets = await renderCtaOverlayAssets({
        overlayInfo: rencana.overlay!,
        cfg,
        folderTemp: assetsDir,
      });
      assert.ok(ctaAssets);
      assert.ok(fs.existsSync(ctaAssets.cardPngPath));
      assert.ok(ctaAssets.shimmerPngPath && fs.existsSync(ctaAssets.shimmerPngPath));
      assert.ok(ctaAssets.cursorPngPath && fs.existsSync(ctaAssets.cursorPngPath));
      assert.equal(ctaAssets.resolvedPos, "atas");

      const res = await rakitDariRencana({
        rencana,
        folderProyek: projDir,
        cfg,
        output: outPath,
      });
      assert.equal(res.outputPath, path.resolve(outPath));
      assert.ok(fs.existsSync(outPath));
      assert.ok(fs.statSync(outPath).size > 5000);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Cross-platform & MacBook M1 FFmpeg binary resolution and encoder fallback", () => {
  it("resolves ffmpeg/ffprobe binaries cleanly, honors FFMPEG_PATH override, and reports capabilities", async () => {
    const resolvedFfmpeg = resolveMediaBinary("ffmpeg");
    const resolvedFfprobe = resolveMediaBinary("ffprobe");
    assert.ok(resolvedFfmpeg.length > 0);
    assert.ok(resolvedFfprobe.length > 0);

    const tmpBinDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_bin_override_"));
    const fakeBin = path.join(tmpBinDir, "ffmpeg");
    const prevEnv = process.env.FFMPEG_PATH;
    try {
      fs.writeFileSync(fakeBin, "#!/bin/sh\nexit 0\n");
      clearMediaBinaryCache();
      process.env.FFMPEG_PATH = fakeBin;
      assert.equal(resolveMediaBinary("ffmpeg"), fakeBin);
    } finally {
      if (prevEnv === undefined) delete process.env.FFMPEG_PATH;
      else process.env.FFMPEG_PATH = prevEnv;
      clearMediaBinaryCache();
      fs.rmSync(tmpBinDir, { recursive: true, force: true });
    }

    const caps = await deteksiKapabilitasFfmpeg();
    assert.equal(typeof caps.hasVideoToolbox, "boolean");
    assert.equal(typeof caps.hasZscale, "boolean");
    assert.equal(typeof caps.hasTonemap, "boolean");
    assert.equal(typeof caps.hasColorspace, "boolean");
    assert.equal(typeof caps.hasLibrsvg, "boolean");

    const swCfg = buildLibx264EncoderConfig(buatKonfigurasiDefault());
    assert.equal(swCfg.useVideoToolbox, false);
    assert.ok(swCfg.videoCodecArgs.includes("libx264"));
    assert.ok(swCfg.videoCodecArgs.includes("yuv420p"));
  });
});


