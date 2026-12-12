import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { buatKonfigurasiDefault, snapWaktuAtas } from "../src/config.js";
import { rakitDariRencana } from "../src/edl.js";
import {
  cekAudioStreamsVideo,
  durasiFile,
  jalankanPerintah,
  rapikanAudioVoOtomatis,
  remapTimestampAfterTrim,
  stripAudioFromVideoLossless,
} from "../src/ffmpeg.js";
import {
  analisisNarasi,
  bagiKataBerdasarkanWaktu,
  kesamaanTeksNarasi,
  klasifikasiPeranAturan,
  muatKataKunci,
} from "../src/narration.js";
import { hitungRencanaOverlay } from "../src/overlay.js";
import type { Rencana } from "../src/types.js";

describe("VO alignment, trim remapping, and similarity checks", () => {
  it("kesamaanTeksNarasi distinguishes aligned vs mismatched VO/script text", () => {
    const simMatch = kesamaanTeksNarasi(
      "Stop scroll dulu, lihat serum vitamin C ini langsung bikin wajah cerah dalam 7 hari!",
      "Stop scroll dulu lihat serum vitamin C ini bikin wajah cerah 7 hari"
    );
    assert.ok(simMatch >= 0.75, `Expected high similarity, got ${simMatch}`);

    const simMismatch = kesamaanTeksNarasi(
      "Kemeja flanel katun premium adem dipakai seharian ke kantor.",
      "Charger fast charging 65 watt bisa isi laptop dan hp sekaligus!"
    );
    assert.ok(simMismatch < 0.25, `Expected low similarity, got ${simMismatch}`);
    assert.equal(kesamaanTeksNarasi("", "halo"), 0);
  });

  it("remapTimestampAfterTrim shifts timestamps across trimmed silence gaps", () => {
    // Keep [0.5, 2.5] (2.0s) and [3.2, 6.2] (3.0s) => effective timeline 0..5s
    const keep: Array<[number, number]> = [
      [0.5, 2.5],
      [3.2, 6.2],
    ];
    assert.equal(remapTimestampAfterTrim(0.2, keep), 0);
    assert.ok(Math.abs(remapTimestampAfterTrim(1.5, keep) - 1.0) < 0.001);
    assert.ok(Math.abs(remapTimestampAfterTrim(2.9, keep) - 2.0) < 0.001);
    assert.ok(Math.abs(remapTimestampAfterTrim(4.2, keep) - 3.0) < 0.001);
    assert.ok(Math.abs(remapTimestampAfterTrim(7.0, keep) - 5.0) < 0.001);
  });

  it("bagiKataBerdasarkanWaktu splits clauses along real word timestamps", () => {
    const words = [
      "Jangan",
      "skip",
      "lihat",
      "serum",
      "ini",
      "langsung",
      "meresap",
    ];
    const timings = [
      { kata: "Jangan", mulai: 0.0, akhir: 0.45 },
      { kata: "skip", mulai: 0.45, akhir: 0.9 },
      { kata: "lihat", mulai: 0.95, akhir: 1.3 },
      { kata: "serum", mulai: 1.3, akhir: 1.75 },
      { kata: "ini", mulai: 1.75, akhir: 2.05 },
      { kata: "langsung", mulai: 2.1, akhir: 2.6 },
      { kata: "meresap", mulai: 2.6, akhir: 3.1 },
    ];
    const split = bagiKataBerdasarkanWaktu(timings, words, 1.32, 0.5, 1, words.length - 1);
    assert.equal(split, 3);
    assert.deepEqual(words.slice(0, split), ["Jangan", "skip", "lihat"]);
    assert.deepEqual(words.slice(split), ["serum", "ini", "langsung", "meresap"]);

    const fallback = bagiKataBerdasarkanWaktu([], words, 1.5, 0.4, 2, words.length - 1);
    assert.equal(fallback, 3);
  });
});

describe("VO soft-ending duration preservation & Masalah-vs-Solusi flow classification", () => {
  let tmpDir: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_dur_flow_"));
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("preserves soft-spoken VO endings (-35dB) and exact >= durAudio video/audio duration", async () => {
    const cfg = buatKonfigurasiDefault({
      fps: 30,
      lebar: 360,
      tinggi: 640,
      sfx_aktif: false,
      bgm_aktif: false,
      loudnorm_two_pass: false,
      retention_progress_bar: true,
      cta_aktif: false,
      subtitle_aktif: false,
      hook_text_aktif: false,
      zoom_halus: false,
    });

    // Build a 19.016s VO audio with soft -35dBFS speech ending at 17.5s-19.016s (sine base is -18dBFS, so -17dB = -35dBFS) and short 0.3s internal pause
    const voWav = path.join(tmpDir, "vo_soft_tail.wav");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=8.0",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=44100:cl=mono:d=0.30",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=520:duration=9.2",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=480:duration=1.516,volume=-17dB",
      "-filter_complex",
      "[0:a][1:a][2:a][3:a]concat=n=4:v=0:a=1[aout]",
      "-map",
      "[aout]",
      voWav,
    ]);

    const rawDur = await durasiFile(voWav);
    assert.ok(rawDur >= 18.98, `Expected ~19.016s raw WAV, got ${rawDur}`);

    const trimRes = await rapikanAudioVoOtomatis({
      fileAudio: voWav,
      durAudio: rawDur,
      folderCache: path.join(tmpDir, "_cache"),
      cfg,
    });

    // Neither the 0.30s natural pause nor the -35dB soft ending should be chopped off!
    assert.equal(trimRes.diTrim, false);
    assert.ok(
      trimRes.durasiEfektif >= rawDur - 0.02,
      `Expected preserved VO >= ${rawDur}, got ${trimRes.durasiEfektif}`
    );

    // Check snapWaktuAtas never rounds down below durAudio
    const totalSec = snapWaktuAtas(trimRes.durasiEfektif, 30);
    assert.ok(totalSec >= trimRes.durasiEfektif, `Expected ${totalSec} >= ${trimRes.durasiEfektif}`);

    // Render full EDL with multiple odd-duration slots & progress bar to ensure zero tail truncation
    const vidSrc = path.join(tmpDir, "src.mp4");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=navy:s=360x640:r=30:d=5.0",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      vidSrc,
    ]);

    const slots = [
      { mulai: 0, akhir: 2.312 },
      { mulai: 2.312, akhir: 4.544 },
      { mulai: 4.544, akhir: 6.776 },
      { mulai: 6.776, akhir: 9.012 },
      { mulai: 9.012, akhir: 12.144 },
      { mulai: 12.144, akhir: 15.576 },
      { mulai: 15.576, akhir: trimRes.durasiEfektif },
    ].map((s, i) => ({
      indeks: i,
      mulai: s.mulai,
      akhir: s.akhir,
      durasi: Number((s.akhir - s.mulai).toFixed(6)),
      teks_asli: "",
      teks_terjemahan: "",
      padat: false,
      kepadatan_kata: 0,
      kata: [],
      video_id: 0,
      video_file: "src.mp4",
      video_path: vidSrc,
      sumber_mulai: 0,
      sumber_durasi: Math.min(4.0, s.akhir - s.mulai),
      faktor_slowmo: 1,
      arah_zoom: "in" as const,
      kekuatan_zoom: 0,
      level: 1,
      unit: i,
      bin: 0,
      frame_tengah: 1,
      jenis_bidikan: "medium",
      isi_utama: "demo",
      kategori_bukti_klip: [],
      skor: {},
      alasan: "test",
      peran_alur: i === 0 ? "Hook" : i < 3 ? "Masalah" : "Solusi",
      metode_peran: "test",
      label_bukti: [],
      kandidat_alternatif: [],
      overlay: { hook_text: null, cta_text: null, subtitle: null },
      terkunci: false,
    }));

    const overlay = hitungRencanaOverlay(null, slots, trimRes.durasiEfektif, cfg);
    const rencana: Rencana = {
      versi_skema: 2,
      proyek: "test_dur",
      dibuat_pada: new Date().toISOString(),
      algoritma: "lama",
      audio: trimRes.audioEfektif,
      durasi_audio: trimRes.durasiEfektif,
      produk: {
        nama_produk: "Tes",
        kategori_produk: "Umum",
        daftar_bukti: [],
        hook_text: null,
        cta_text: null,
        preset: "umum",
        hook_varian: [],
      },
      pengaturan: cfg,
      ringkasan: {},
      video_sumber: [{ id: 0, file: "src.mp4", path: vidSrc, durasi: 5.0, role: "demo" }],
      slot: slots,
      overlay,
    };

    const outMp4 = path.join(tmpDir, "out_full.mp4");
    await rakitDariRencana({
      rencana,
      folderProyek: tmpDir,
      cfg,
      output: outMp4,
    });

    const outDur = await durasiFile(outMp4);
    assert.ok(
      outDur >= trimRes.durasiEfektif - 0.005,
      `Output MP4 duration ${outDur}s truncated below VO ${trimRes.durasiEfektif}s`
    );
  });

  it("classifies Solusi accurately across negated problem copy, pivot cues, empty fallback, and micro-cuts", async () => {
    const kataKunci = muatKataKunci(path.resolve("kata_kunci.json"));

    // Case 1: Negated problem phrases + product pivot in Indonesian affiliate script
    const slotsText = [
      { mulai: 0.0, akhir: 2.4, teks_asli: "Capek baju sering kusut pas buru-buru?", label_bukti: [] },
      { mulai: 2.4, akhir: 5.0, teks_asli: "Setrika lama bikin ribet dan panas banget.", label_bukti: [] },
      { mulai: 5.0, akhir: 7.8, teks_asli: "Tenang, sekarang ada Setrika Uap Aero biar nggak ribet dan bebas kusut.", label_bukti: [] },
      { mulai: 7.8, akhir: 11.2, teks_asli: "Bahannya tebal dan uapnya cepat merata dalam 10 detik.", label_bukti: ["bahan"] },
      { mulai: 11.2, akhir: 14.5, teks_asli: "Baju kelihatan lebih rapi dan bikin percaya diri ke kantor.", label_bukti: [] },
      { mulai: 14.5, akhir: 18.0, teks_asli: "Cek keranjang kiri bawah mumpung lagi promo!", label_bukti: ["ajakan_pembelian"] },
    ];
    const roles1 = klasifikasiPeranAturan(slotsText, 18.0, kataKunci, "Setrika Uap Aero");
    assert.deepEqual(roles1, ["Hook", "Masalah", "Solusi", "Bukti", "Keinginan", "CTA"]);

    // Case 2: No STT / empty transcript fallback on 19s timeline should NOT keep Masalah past ~33%
    const emptySlots = [
      { mulai: 0.0, akhir: 2.5, teks_asli: "", label_bukti: [] },
      { mulai: 2.5, akhir: 4.1, teks_asli: "", label_bukti: [] },
      { mulai: 4.1, akhir: 5.6, teks_asli: "", label_bukti: [] },
      { mulai: 5.6, akhir: 7.9, teks_asli: "", label_bukti: [] },
      { mulai: 7.9, akhir: 10.3, teks_asli: "", label_bukti: [] },
      { mulai: 10.3, akhir: 13.0, teks_asli: "", label_bukti: [] },
      { mulai: 13.0, akhir: 15.8, teks_asli: "", label_bukti: [] },
      { mulai: 15.8, akhir: 19.0, teks_asli: "", label_bukti: [] },
    ];
    const rolesEmpty = klasifikasiPeranAturan(emptySlots, 19.0, kataKunci);
    assert.equal(rolesEmpty[0], "Hook");
    assert.equal(rolesEmpty[3], "Solusi", `Expected slot 3 (5.6-7.9s) to switch to Solusi, got ${rolesEmpty.join(", ")}`);
    assert.equal(rolesEmpty[rolesEmpty.length - 1], "CTA");

    // Case 3: retention_micro_cuts splitting a long combined Masalah+Solusi segment
    const wavTest = path.join(tmpDir, "vo_split_role.wav");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=12.0,volume=-18dB",
      wavTest,
    ]);
    const cfgSplit = buatKonfigurasiDefault({
      retention_micro_cuts: true,
      hook_micro_cuts: false,
      beat_sync_bgm: false,
      whisper_lokal: false,
    });
    const skripGabung =
      "Jangan salah pilih celana kerja.\n" +
      "Sering banget celana biasa bikin sesak dan gampang robek, makanya sekarang ada Celana Aero biar nggak sesak lagi.\n" +
      "Bahannya stretch melar dan adem seharian.\n" +
      "Cek keranjang kiri bawah sekarang.";
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const analyzed = await analisisNarasi({
        fileAudio: wavTest,
        durAudio: 12.0,
        cfg: cfgSplit,
        infoProyek: { nama_produk: "Celana Aero", daftar_bukti: [] },
        skripTeks: skripGabung,
        folderCache: path.join(tmpDir, "_cache_nar"),
      });
      const rolesAnalyzed = analyzed.map((s) => s.peran_alur);
      assert.ok(rolesAnalyzed.includes("Masalah"), `Expected Masalah in ${rolesAnalyzed.join(", ")}`);
      assert.ok(rolesAnalyzed.includes("Solusi"), `Expected Solusi after split in ${rolesAnalyzed.join(", ")}`);
      const idxSol = rolesAnalyzed.indexOf("Solusi");
      const solTxt = String(analyzed[idxSol].teks_asli).toLowerCase();
      assert.ok(
        solTxt.includes("sekarang ada") ||
          solTxt.includes("celana") ||
          solTxt.includes("nggak sesak"),
        `Expected Solusi slot text to hold solution clause, got '${analyzed[idxSol].teks_asli}'`
      );
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });
});

describe("Lossless footage audio muting", () => {
  let tmpDir: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_mute_test_"));
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("strips audio stream losslessly from real mp4 while preserving video track and skipping dummy buffers", async () => {
    const dummyPath = path.join(tmpDir, "dummy.mp4");
    fs.writeFileSync(dummyPath, "not-a-real-mp4");
    const dummyRes = await stripAudioFromVideoLossless(dummyPath);
    assert.equal(dummyRes.stripped, false);

    const realMp4 = path.join(tmpDir, "with_audio.mp4");
    await jalankanPerintah("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=blue:s=360x640:d=1.0",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=880:duration=1.0",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      realMp4,
    ]);

    assert.equal(await cekAudioStreamsVideo(realMp4), 1);
    const stripRes = await stripAudioFromVideoLossless(realMp4);
    assert.equal(stripRes.stripped, true);
    assert.equal(await cekAudioStreamsVideo(realMp4), 0);

    const durAfter = await durasiFile(realMp4);
    assert.ok(durAfter >= 0.8 && durAfter <= 1.2, `Expected ~1.0s video duration, got ${durAfter}`);

    // Idempotent second run on already-muted video
    const secondRun = await stripAudioFromVideoLossless(realMp4);
    assert.equal(secondRun.stripped, false);
  });
});
