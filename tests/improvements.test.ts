import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import {
  PRESET_GAYA_EDIT,
  buatKonfigurasiDefault,
  terapkanPresetGayaEdit,
} from "../src/config.js";
import { perbaruiOverlayRencana, rakitDariRencana, rehitungTimelineSlot } from "../src/edl.js";
import {
  cariBgm,
  jalankanPerintah,
  klasifikasiMoodBgm,
  moodBgmUntukGayaEdit,
} from "../src/ffmpeg.js";
import { bangunFileAss, hitungRencanaOverlay } from "../src/overlay.js";
import {
  autoPairVideos,
  commitPreparedUploadToBankBahan,
  createCampaign,
  createHookVariants,
  listCampaignVideos,
  prepareUploadToBankBahan,
  releaseOrDeleteVideoUnit,
} from "../src/studio_manager.js";
import type { Rencana } from "../src/types.js";

describe("Edit Style Presets (Preset Gaya Edit)", () => {
  it("applies all 5 curated presets and keeps custom untouched", () => {
    const flash = buatKonfigurasiDefault();
    terapkanPresetGayaEdit(flash, "flash_promo");
    assert.equal(flash.gaya_edit, "flash_promo");
    assert.equal(flash.ritme_editing, "cepat");
    assert.equal(flash.profil_warna, "vivid_promo");
    assert.equal(flash.transisi_gaya, "key_flash");
    assert.equal(flash.efek_vignette, true);
    assert.equal(flash.cta_gaya_visual, "floating_pill");
    assert.equal(flash.cta_sfx_preset, "promo_sparkle");
    assert.equal(flash.vo_mastering, true);

    const estetik = buatKonfigurasiDefault();
    terapkanPresetGayaEdit(estetik, "estetik_premium");
    assert.equal(estetik.gaya_edit, "estetik_premium");
    assert.equal(estetik.ritme_editing, "santai");
    assert.equal(estetik.profil_warna, "clean_bright");
    assert.equal(estetik.transisi_gaya, "soft_dissolve");
    assert.equal(estetik.font_gaya, "minimalis");
    assert.equal(estetik.cta_gaya_visual, "glass_banner");

    const custom = buatKonfigurasiDefault();
    custom.profil_warna = "warm_cozy";
    terapkanPresetGayaEdit(custom, "custom");
    assert.equal(custom.gaya_edit, "custom");
    assert.equal(custom.profil_warna, "warm_cozy");

    assert.deepEqual(
      Object.keys(PRESET_GAYA_EDIT).sort(),
      ["estetik_premium", "flash_promo", "problem_solusi", "review_jujur", "ugc_natural"]
    );
  });
});

describe("Categorized BGM Library & Mood Auto-Match", () => {
  let tmpDir: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_bgm_mood_"));
    const bgmDir = path.join(tmpDir, "bgm");
    fs.mkdirSync(bgmDir, { recursive: true });
    fs.writeFileSync(path.join(bgmDir, "01_flash_upbeat_promo.mp3"), "fake-mp3-1");
    fs.writeFileSync(path.join(bgmDir, "02_hype_trap_beat.mp3"), "fake-mp3-2");
    fs.writeFileSync(path.join(bgmDir, "03_casual_acoustic.mp3"), "fake-mp3-3");
    fs.writeFileSync(path.join(bgmDir, "04_lofi_aesthetic_piano.mp3"), "fake-mp3-4");
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("classifies BGM moods automatically, honors manual overrides, and matches gaya_edit", () => {
    assert.equal(moodBgmUntukGayaEdit("flash_promo"), "enerjik");
    assert.equal(moodBgmUntukGayaEdit("problem_solusi"), "enerjik");
    assert.equal(moodBgmUntukGayaEdit("review_jujur"), "santai");
    assert.equal(moodBgmUntukGayaEdit("ugc_natural"), "santai");
    assert.equal(moodBgmUntukGayaEdit("estetik_premium"), "estetik");

    assert.deepEqual(klasifikasiMoodBgm("flash_promo_beat.mp3"), {
      mood: "enerjik",
      manual: false,
    });
    assert.deepEqual(klasifikasiMoodBgm("lofi_cinema_warm.mp3"), {
      mood: "estetik",
      manual: false,
    });
    assert.deepEqual(klasifikasiMoodBgm("daily_vlog_loop.mp3"), {
      mood: "santai",
      manual: false,
    });

    assert.deepEqual(
      klasifikasiMoodBgm("daily_vlog_loop.mp3", { "daily_vlog_loop.mp3": "enerjik" }),
      { mood: "enerjik", manual: true }
    );

    const cfgEstetik = buatKonfigurasiDefault();
    cfgEstetik.bgm_aktif = true;
    terapkanPresetGayaEdit(cfgEstetik, "estetik_premium");
    const pickedEstetik = cariBgm(tmpDir, cfgEstetik);
    assert.ok(pickedEstetik?.endsWith("04_lofi_aesthetic_piano.mp3"));

    // Manual override redirects 03_casual_acoustic.mp3 to estetik + anti-dup picks deterministically
    const cfgAntiDup = buatKonfigurasiDefault();
    cfgAntiDup.bgm_aktif = true;
    terapkanPresetGayaEdit(cfgAntiDup, "flash_promo");
    cfgAntiDup.variasi_anti_duplikat = true;
    const pickA1 = cariBgm(tmpDir, cfgAntiDup, null, { seed: "seed_alpha" });
    const pickA2 = cariBgm(tmpDir, cfgAntiDup, null, { seed: "seed_alpha" });
    assert.equal(pickA1, pickA2);
    assert.ok(
      pickA1?.endsWith("01_flash_upbeat_promo.mp3") || pickA1?.endsWith("02_hype_trap_beat.mp3")
    );
  });
});

describe("Mid-Roll Trust/Promo Badge, Anti-Duplication & EDL Updates", () => {
  it("injects promo_badge_text into mid-roll callouts and varies CTA safely with anti-dup seed", () => {
    const cfg = buatKonfigurasiDefault();
    cfg.promo_badge_text = "Bahan Adem & Jatuh";
    cfg.retention_proof_callout = true;
    cfg.variasi_anti_duplikat = true;
    cfg.anti_duplikat_seed = "akun_mirror_01";

    const slots = [
      {
        indeks: 0,
        mulai: 0,
        akhir: 2.0,
        durasi: 2.0,
        peran_alur: "Hook",
        teks_asli: "Jangan salah pilih gamis lebaran!",
      },
      {
        indeks: 1,
        mulai: 2.0,
        akhir: 4.5,
        durasi: 2.5,
        peran_alur: "Bukti",
        teks_asli: "Lihat jahitan rapi dan seratnya halus banget.",
      },
      {
        indeks: 2,
        mulai: 4.5,
        akhir: 7.0,
        durasi: 2.5,
        peran_alur: "CTA",
        teks_asli: "Klik link promo sekarang juga!",
      },
    ];

    const ov = hitungRencanaOverlay({ nama_produk: "Gamis Silk" }, slots, 7.0, cfg);
    assert.equal(ov.promo_badge_text, "Bahan Adem & Jatuh");
    assert.equal(ov.proof_callout_aktif, true);
    assert.ok((ov.proof_callouts || []).some((c) => c.teks === "BAHAN ADEM & JATUH"));

    const tmpAssDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_ass_badge_"));
    try {
      const assPath = path.join(tmpAssDir, "sub.ass");
      const written = bangunFileAss(
        slots.map((s) => ({
          ...s,
          teks_terjemahan: s.teks_asli,
          padat: false,
          kepadatan_kata: 3,
          kata: [],
          video_id: 0,
          video_file: "a.mp4",
          video_path: "/tmp/a.mp4",
          sumber_mulai: 0,
          sumber_durasi: s.durasi,
          faktor_slowmo: 1,
          arah_zoom: "in",
          kekuatan_zoom: 1.04,
          level: 1,
          unit: 1,
          bin: 0,
          frame_tengah: 1,
          jenis_bidikan: "medium",
          isi_utama: "produk",
          kategori_bukti_klip: [],
          skor: {},
          alasan: "test",
          metode_peran: "manual",
          label_bukti: [],
          kandidat_alternatif: [],
          overlay: { hook_text: null, cta_text: null, subtitle: s.teks_asli },
          terkunci: false,
        })),
        cfg,
        assPath,
        ov,
        true
      );
      assert.ok(written && fs.existsSync(written));
      const assBody = fs.readFileSync(written, "utf8");
      assert.ok(assBody.includes("BAHAN ADEM & JATUH"));
    } finally {
      fs.rmSync(tmpAssDir, { recursive: true, force: true });
    }
  });

  it("updates rencana overlay & settings via perbaruiOverlayRencana for all new controls", () => {
    const cfg = buatKonfigurasiDefault();
    const rencana: Rencana = {
      versi_skema: 1,
      proyek: "overlay_sync",
      dibuat_pada: new Date().toISOString(),
      algoritma: "test",
      audio: "/tmp/vo.wav",
      durasi_audio: 8.0,
      produk: {
        nama_produk: "Serum Gold",
        kategori_produk: "Skincare",
        daftar_bukti: [],
        hook_text: "Cek ini!",
        cta_text: "Klik promo!",
        preset: "skincare",
        hook_varian: [],
      },
      pengaturan: { ...cfg },
      ringkasan: {},
      video_sumber: [{ id: 0, file: "clip.mp4", path: "/tmp/clip.mp4", durasi: 10 }],
      slot: [
        {
          indeks: 0,
          mulai: 0,
          akhir: 1.8,
          durasi: 1.8,
          teks_asli: "Masalah kulit kusam?",
          teks_terjemahan: "Masalah kulit kusam?",
          padat: false,
          kepadatan_kata: 3,
          kata: [],
          video_id: 0,
          video_file: "clip.mp4",
          video_path: "/tmp/clip.mp4",
          sumber_mulai: 0,
          sumber_durasi: 1.8,
          faktor_slowmo: 1,
          arah_zoom: "in",
          kekuatan_zoom: 1.04,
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
          overlay: { hook_text: "KULIT KUSAM?", cta_text: null, subtitle: "Masalah kulit kusam?" },
          terkunci: false,
        },
        {
          indeks: 1,
          mulai: 1.8,
          akhir: 5.5,
          durasi: 3.7,
          teks_asli: "Sudah teruji aman dan cepat meresap.",
          teks_terjemahan: "Sudah teruji aman dan cepat meresap.",
          padat: false,
          kepadatan_kata: 5,
          kata: [],
          video_id: 0,
          video_file: "clip.mp4",
          video_path: "/tmp/clip.mp4",
          sumber_mulai: 1.8,
          sumber_durasi: 3.7,
          faktor_slowmo: 1,
          arah_zoom: "out",
          kekuatan_zoom: 1.04,
          level: 1,
          unit: 2,
          bin: 1,
          frame_tengah: 3.5,
          jenis_bidikan: "closeup",
          isi_utama: "bukti",
          kategori_bukti_klip: [],
          skor: {},
          alasan: "Bukti",
          peran_alur: "Bukti",
          metode_peran: "manual",
          label_bukti: [],
          kandidat_alternatif: [],
          overlay: { hook_text: null, cta_text: null, subtitle: "Sudah teruji aman dan cepat meresap." },
          terkunci: false,
        },
        {
          indeks: 2,
          mulai: 5.5,
          akhir: 8.0,
          durasi: 2.5,
          teks_asli: "Buktikan glowingnya sekarang!",
          teks_terjemahan: "Buktikan glowingnya sekarang!",
          padat: false,
          kepadatan_kata: 3,
          kata: [],
          video_id: 0,
          video_file: "clip.mp4",
          video_path: "/tmp/clip.mp4",
          sumber_mulai: 5.5,
          sumber_durasi: 2.5,
          faktor_slowmo: 1,
          arah_zoom: "in",
          kekuatan_zoom: 1.04,
          level: 1,
          unit: 3,
          bin: 2,
          frame_tengah: 6.5,
          jenis_bidikan: "closeup",
          isi_utama: "cta",
          kategori_bukti_klip: [],
          skor: {},
          alasan: "CTA",
          peran_alur: "CTA",
          metode_peran: "manual",
          label_bukti: [],
          kandidat_alternatif: [],
          overlay: { hook_text: null, cta_text: "Klik promo!", subtitle: "Buktikan glowingnya sekarang!" },
          terkunci: false,
        },
      ],
    };

    perbaruiOverlayRencana(rencana, {
      gayaEdit: "problem_solusi",
      profilWarna: "vivid_promo",
      transisiGaya: "soft_dissolve",
      efekVignette: true,
      voMastering: true,
      promoBadgeText: "Teruji BPOM",
      variasiAntiDuplikat: true,
    });

    assert.equal(rencana.pengaturan.gaya_edit, "problem_solusi");
    assert.equal(rencana.overlay?.gaya_edit, "problem_solusi");
    assert.equal(rencana.pengaturan.profil_warna, "vivid_promo");
    assert.equal(rencana.overlay?.profil_warna, "vivid_promo");
    assert.equal(rencana.pengaturan.transisi_gaya, "soft_dissolve");
    assert.equal(rencana.overlay?.transisi_gaya, "soft_dissolve");
    assert.equal(rencana.pengaturan.efek_vignette, true);
    assert.equal(rencana.overlay?.efek_vignette, true);
    assert.equal(rencana.pengaturan.vo_mastering, true);
    assert.equal(rencana.overlay?.vo_mastering, true);
    assert.equal(rencana.overlay?.promo_badge_text, "Teruji BPOM");
    assert.equal(rencana.overlay?.variasi_anti_duplikat, true);
    assert.ok((rencana.overlay?.proof_callouts || []).some((c) => c.teks === "TERUJI BPOM"));
  });
});

describe("Curated Effects, Transitions & VO Mastering FFmpeg Render", () => {
  it("renders a complete MP4 with color look, vignette, key_flash transition, anti-static motion, and VO mastering", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_fx_render_"));
    try {
      const cfg = buatKonfigurasiDefault();
      terapkanPresetGayaEdit(cfg, "flash_promo");
      cfg.lebar = 360;
      cfg.tinggi = 640;
      cfg.fps = 15;
      cfg.gunakan_cache = false;
      cfg.profil_warna = "vivid_promo";
      cfg.transisi_gaya = "key_flash";
      cfg.efek_vignette = true;
      cfg.vo_mastering = true;
      cfg.variasi_anti_duplikat = true;
      cfg.anti_duplikat_seed = "render_fx_seed";
      cfg.promo_badge_text = "Best Seller";

      const vidPath = path.join(tmpDir, "clip.mp4");
      const voPath = path.join(tmpDir, "vo.wav");
      await jalankanPerintah("ffmpeg", [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc=size=360x640:rate=15:duration=8",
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
        "sine=frequency=520:duration=6.8",
        "-ar",
        "44100",
        "-ac",
        "2",
        voPath,
      ]);

      const projDir = path.join(tmpDir, "proj");
      const outPath = path.join(tmpDir, "final_fx.mp4");
      fs.mkdirSync(projDir, { recursive: true });

      const rencana: Rencana = {
        versi_skema: 1,
        proyek: "fx_smoke",
        dibuat_pada: new Date().toISOString(),
        algoritma: "test",
        audio: voPath,
        durasi_audio: 6.8,
        produk: {
          nama_produk: "Kipas Portable",
          kategori_produk: "Elektronik",
          daftar_bukti: [],
          hook_text: "DINGIN SEKETIKA!",
          cta_text: "Cek promo sekarang!",
          preset: "elektronik",
          hook_varian: [],
        },
        pengaturan: { ...cfg },
        ringkasan: {},
        video_sumber: [{ id: 0, file: "clip.mp4", path: vidPath, durasi: 8.0 }],
        slot: [
          {
            indeks: 0,
            mulai: 0,
            akhir: 2.0,
            durasi: 2.0,
            teks_asli: "Gerah pas jalan siang?",
            teks_terjemahan: "Gerah pas jalan siang?",
            padat: false,
            kepadatan_kata: 4,
            kata: [],
            video_id: 0,
            video_file: "clip.mp4",
            video_path: vidPath,
            sumber_mulai: 0,
            sumber_durasi: 2.0,
            faktor_slowmo: 1,
            arah_zoom: "in",
            kekuatan_zoom: 1.05,
            level: 1,
            unit: 1,
            bin: 0,
            frame_tengah: 1,
            jenis_bidikan: "medium",
            isi_utama: "masalah",
            kategori_bukti_klip: [],
            skor: {},
            alasan: "Hook",
            peran_alur: "Hook",
            metode_peran: "manual",
            label_bukti: [],
            kandidat_alternatif: [],
            overlay: { hook_text: "DINGIN SEKETIKA!", cta_text: null, subtitle: "Gerah pas jalan siang?" },
            terkunci: false,
          },
          {
            indeks: 1,
            mulai: 2.0,
            akhir: 4.5,
            durasi: 2.5,
            teks_asli: "Anginnya kenceng dan baterai awet seharian.",
            teks_terjemahan: "Anginnya kenceng dan baterai awet seharian.",
            padat: false,
            kepadatan_kata: 5,
            kata: [],
            video_id: 0,
            video_file: "clip.mp4",
            video_path: vidPath,
            sumber_mulai: 2.0,
            sumber_durasi: 2.5,
            faktor_slowmo: 1,
            arah_zoom: "out",
            kekuatan_zoom: 1.04,
            level: 1,
            unit: 2,
            bin: 1,
            frame_tengah: 3.2,
            jenis_bidikan: "closeup",
            isi_utama: "bukti",
            kategori_bukti_klip: [],
            skor: {},
            alasan: "Bukti",
            peran_alur: "Bukti",
            metode_peran: "manual",
            label_bukti: [],
            kandidat_alternatif: [],
            overlay: { hook_text: null, cta_text: null, subtitle: "Anginnya kenceng dan baterai awet seharian." },
            terkunci: false,
          },
          {
            indeks: 2,
            mulai: 4.5,
            akhir: 6.8,
            durasi: 2.3,
            teks_asli: "Klik tautan mumpung diskon!",
            teks_terjemahan: "Klik tautan mumpung diskon!",
            padat: false,
            kepadatan_kata: 4,
            kata: [],
            video_id: 0,
            video_file: "clip.mp4",
            video_path: vidPath,
            sumber_mulai: 4.5,
            sumber_durasi: 2.3,
            faktor_slowmo: 1,
            arah_zoom: "in",
            kekuatan_zoom: 1.04,
            level: 1,
            unit: 3,
            bin: 2,
            frame_tengah: 5.5,
            jenis_bidikan: "medium",
            isi_utama: "cta",
            kategori_bukti_klip: [],
            skor: {},
            alasan: "CTA",
            peran_alur: "CTA",
            metode_peran: "manual",
            label_bukti: [],
            kandidat_alternatif: [],
            overlay: { hook_text: null, cta_text: "Cek promo sekarang!", subtitle: "Klik tautan mumpung diskon!" },
            terkunci: false,
          },
        ],
      };
      rehitungTimelineSlot(rencana, cfg);
      perbaruiOverlayRencana(rencana, { promoBadgeText: "Best Seller" });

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

describe("A/B Hook Variant Generator & Ledger Integrity", () => {
  let tmpWs: string;
  let tmpOut: string;

  before(() => {
    tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_variant_ws_"));
    tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_variant_out_"));
  });

  after(() => {
    fs.rmSync(tmpWs, { recursive: true, force: true });
    fs.rmSync(tmpOut, { recursive: true, force: true });
  });

  it("creates A/B Hook variants sharing assets cleanly and deletes variants without touching parent ledger", async () => {
    const camp = createCampaign(
      {
        title: "Batch Hook AB",
        gaya_edit: "flash_promo",
        promo_badge_text: "Best Seller",
        variasi_anti_duplikat: true,
      },
      tmpWs
    );
    assert.equal(camp.gaya_edit, "flash_promo");
    assert.equal(camp.promo_badge_text, "Best Seller");
    assert.equal(camp.variasi_anti_duplikat, true);

    const voPrep = await prepareUploadToBankBahan({
      campaignId: camp.id,
      bucket: "vo",
      originalName: "vo_01.mp3",
      buffer: Buffer.from("vo-parent-content-unique"),
      wsRoot: tmpWs,
    });
    commitPreparedUploadToBankBahan(voPrep, { wsRoot: tmpWs });

    const detPrep = await prepareUploadToBankBahan({
      campaignId: camp.id,
      bucket: "detail",
      originalName: "det_01.mp4",
      buffer: Buffer.from("detail-parent-content-unique"),
      wsRoot: tmpWs,
    });
    commitPreparedUploadToBankBahan(detPrep, { wsRoot: tmpWs });

    const paired = autoPairVideos({ campaignId: camp.id }, tmpWs, tmpOut);
    assert.equal(paired.created.length, 1);
    const parent = paired.created[0];

    const variants = createHookVariants(
      {
        campaignId: camp.id,
        sourceVideoId: parent.id,
        variants: [
          {
            title: `${parent.title} [Hook Larangan]`,
            strategi_hook: "larangan",
            hook_text_override: "STOP BELI SEBELUM TONTON INI!",
            gaya_edit: "problem_solusi",
          },
          {
            title: `${parent.title} [Hook Angka]`,
            strategi_hook: "value_anchor",
            hook_text_override: "CUMA 30 RIBUAN SEAWET INI?",
          },
        ],
      },
      tmpWs,
      tmpOut
    );

    assert.equal(variants.length, 2);
    assert.equal(variants[0].is_variant, true);
    assert.equal(variants[0].variant_of, parent.id);
    assert.equal(variants[0].strategi_hook, "larangan");
    assert.equal(variants[0].gaya_edit, "problem_solusi");
    assert.equal(variants[0].hook_text_override, "STOP BELI SEBELUM TONTON INI!");
    assert.equal(variants[1].gaya_edit, undefined);

    const v0Proyek = JSON.parse(
      fs.readFileSync(
        path.join(tmpWs, "_campaigns", camp.id, "videos", variants[0].id, "proyek.json"),
        "utf8"
      )
    );
    const v1Proyek = JSON.parse(
      fs.readFileSync(
        path.join(tmpWs, "_campaigns", camp.id, "videos", variants[1].id, "proyek.json"),
        "utf8"
      )
    );
    assert.equal(v0Proyek.hook_text, "STOP BELI SEBELUM TONTON INI!");
    assert.equal(v0Proyek.pengaturan.gaya_edit, "problem_solusi");
    assert.equal(v1Proyek.pengaturan.gaya_edit, "flash_promo");
    assert.ok(v0Proyek.pengaturan.anti_duplikat_seed);

    const allBefore = listCampaignVideos(camp.id, tmpWs, tmpOut);
    assert.equal(allBefore.length, 3);

    // Deleting a variant must NOT release parent's reserved assets back to bank
    const delRes = releaseOrDeleteVideoUnit(camp.id, variants[0].id, tmpWs);
    assert.equal(delRes.released_to_bank, 0);
    assert.equal(delRes.permanently_consumed, false);

    const allAfter = listCampaignVideos(camp.id, tmpWs, tmpOut);
    assert.equal(allAfter.length, 2);
    assert.ok(allAfter.some((v) => v.id === parent.id && v.has_vo && v.has_detail));
  });
});
