import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { buatKonfigurasiDefault } from "../src/config.js";
import {
  daftarKandidatSlot,
  kunciSlot,
  rehitungTimelineSlot,
  validasiSinkronDanAlur,
} from "../src/edl.js";
import { ekstrakKataVisualNarasi, selaraskanKlausaKeJeda } from "../src/narration.js";
import { buatHookText } from "../src/overlay.js";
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
