import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { scoreAudioFromPathAndDuration } from "../src/services/audio_classifier.js";
import { deriveBucketFromVisionAttributes } from "../src/services/gemini_client.js";
import { inspectScriptFile, pairScriptsToVos } from "../src/services/script_matcher.js";
import {
  commitSmartImportBatch,
  getSmartImportJob,
  startLocalFolderSmartScan,
} from "../src/services/smart_classifier.js";
import {
  classifyVideoFile,
  scoreVideoFromPath,
  scoreVisualSignals,
} from "../src/services/video_classifier.js";
import {
  createCampaign,
  loadCampaignConfig,
  loadLedger,
  moveBankBahanAssetBucket,
} from "../src/studio_manager.js";
import type { SmartClassifiedItem } from "../src/types.js";

describe("Smart Auto-Intake heuristics & script pairing", () => {
  it("distinguishes VO vs BGM via path, duration, and learned hints", () => {
    const vo = scoreAudioFromPathAndDuration({
      relativePath: "VO/rekaman_01.mp3",
      durasi: 22,
    });
    assert.ok(vo.voScore > vo.bgmScore);

    const bgm = scoreAudioFromPathAndDuration({
      relativePath: "BackSound/lofi_chill_120s.mp3",
      durasi: 120,
    });
    assert.ok(bgm.bgmScore > bgm.voScore);

    const hinted = scoreAudioFromPathAndDuration({
      relativePath: "Mentahan/aud_99.mp3",
      durasi: 30,
      hints: { folder_tokens: { mentahan: "bgm" } },
    });
    assert.ok(hinted.bgmScore > hinted.voScore);
  });

  it("distinguishes Detail vs Demo video via updated body/hand keywords and learned hints", () => {
    const det = scoreVideoFromPath({ relativePath: "Video/closeup_kemasan_01.mp4" });
    assert.ok(det.detailScore > det.demoScore);

    // Close-up hands showing fabric texture & stitching should stay Detail Produk
    const handDetail = scoreVideoFromPath({ relativePath: "Clips/tangan_tekstur_jahitan.mp4" });
    assert.ok(handDetail.detailScore > handDetail.demoScore);

    const dem = scoreVideoFromPath({ relativePath: "Footage/demo_pemakaian_wajah.mp4" });
    assert.ok(dem.demoScore > dem.detailScore);

    // Full-body / shaking / modeling keywords should score Demo Pemakaian
    const pantsDemo = scoreVideoFromPath({ relativePath: "Clips/peragaan_celana_fullbody.mp4" });
    assert.ok(pantsDemo.demoScore > pantsDemo.detailScore);

    const hinted = scoreVideoFromPath({
      relativePath: "StudioA/IMG_1024.MOV",
      hints: { folder_tokens: { studioa: "demo" } },
    });
    assert.ok(hinted.demoScore > hinted.detailScore);

    // Explicit SHA-256 manual override wins cleanly
    const shaOverridden = scoreVideoFromPath({
      relativePath: "Detail/clip_salah.mp4",
      sha256: "deadbeef123",
      hints: { sha256_overrides: { deadbeef123: "demo" } },
    });
    assert.equal(shaOverridden.shaOverrideBucket, "demo");
    assert.ok(shaOverridden.demoScore > shaOverridden.detailScore);
  });

  it("enforces body-scale attribute rules in Vision AI classification", () => {
    // Half-body person shaking/holding pants in front of torso MUST be Demo even if rawBucket was detail
    const halfBodyPants = deriveBucketFromVisionAttributes({
      rawBucket: "detail",
      rawConfidence: 76,
      rawReason: "Orang memegang celana",
      human_presence: "half_body",
      camera_framing: "medium_shot",
      product_action: "active_movement_or_wearing",
    });
    assert.equal(halfBodyPants.bucket, "demo");
    assert.ok(halfBodyPants.confidence >= 86);

    const fullBody = deriveBucketFromVisionAttributes({
      rawBucket: "detail",
      rawConfidence: 72,
      rawReason: "Menunjukkan celana dari jauh",
      human_presence: "full_body",
      camera_framing: "wide_full_shot",
      product_action: "static_showcase",
    });
    assert.equal(fullBody.bucket, "demo");

    // Close-up fingers touching fabric/stitching MUST stay Detail Produk
    const handCloseup = deriveBucketFromVisionAttributes({
      rawBucket: "demo",
      rawConfidence: 70,
      rawReason: "Tangan menyentuh kain",
      human_presence: "hands_or_fingers_only",
      camera_framing: "macro_closeup",
      product_action: "hand_touch_detail",
    });
    assert.equal(handCloseup.bucket, "detail");
  });

  it("parses SRT scripts cleanly and pairs them to matching VOs", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_script_"));
    try {
      const srtPath = path.join(tmpDir, "skrip_01.srt");
      fs.writeFileSync(
        srtPath,
        "1\n00:00:00,000 --> 00:00:02,500\nKulit kusam bikin kurang percaya diri?\n\n2\n00:00:02,600 --> 00:00:05,000\nCobain serum ini setiap pagi!\n",
        "utf8"
      );
      const parsed = inspectScriptFile(srtPath, "skrip_01.srt");
      assert.equal(parsed.valid, true);
      assert.ok(parsed.cleanText.includes("Kulit kusam"));
      assert.ok(!parsed.cleanText.includes("00:00:00"));

      const readmePath = path.join(tmpDir, "README.md");
      fs.writeFileSync(readmePath, "# Info folder\nCatatan saja", "utf8");
      assert.equal(inspectScriptFile(readmePath, "README.md").valid, false);

      const scriptItem: SmartClassifiedItem = {
        item_id: "sc_1",
        original_name: "skrip_01.srt",
        relative_path: "skrip_01.srt",
        media_kind: "script",
        detected_bucket: "script",
        confidence: 90,
        needs_review: false,
        reasons: ["Skrip subtitle"],
        durasi: null,
        size_bytes: 100,
        sha256: "abc",
        duplicate_of: null,
        preview_thumb_ready: false,
        preview_audio_ready: false,
      };
      const voItem: SmartClassifiedItem = {
        item_id: "vo_1",
        original_name: "vo_1.mp3",
        relative_path: "vo_1.mp3",
        media_kind: "audio",
        detected_bucket: "vo",
        confidence: 92,
        needs_review: false,
        reasons: ["VO"],
        durasi: 18,
        size_bytes: 5000,
        sha256: "def",
        duplicate_of: null,
        preview_thumb_ready: false,
        preview_audio_ready: true,
      };
      pairScriptsToVos({
        scriptItems: [scriptItem],
        scriptCleanTexts: new Map([["sc_1", parsed.tokens]]),
        voItems: [voItem],
        existingLedgerVos: [],
      });
      assert.equal(scriptItem.paired_vo_item_id, "vo_1");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Smart Auto-Intake local scan & commit workflow", () => {
  let tmpWs: string;
  let mixedDir: string;

  before(() => {
    tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_smart_ws_"));
    mixedDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_smart_src_"));

    fs.mkdirSync(path.join(mixedDir, "Rekaman_VO"), { recursive: true });
    fs.mkdirSync(path.join(mixedDir, "Clip_Random"), { recursive: true });
    fs.mkdirSync(path.join(mixedDir, "Musik_BGM"), { recursive: true });

    fs.writeFileSync(path.join(mixedDir, "Rekaman_VO", "vo_produk_01.mp3"), "dummy-vo-01-bytes");
    fs.writeFileSync(
      path.join(mixedDir, "Rekaman_VO", "vo_produk_01.txt"),
      "Ini adalah skrip narasi produk skincare terbaik untuk kulit sehat.",
      "utf8"
    );
    fs.writeFileSync(path.join(mixedDir, "Clip_Random", "closeup_botol.mp4"), "dummy-detail-video");
    fs.writeFileSync(path.join(mixedDir, "Clip_Random", "clip_a.mp4"), "dummy-generic-video");
    fs.writeFileSync(path.join(mixedDir, "Musik_BGM", "lofi_beat.mp3"), "dummy-bgm-bytes");
  });

  after(() => {
    fs.rmSync(tmpWs, { recursive: true, force: true });
    fs.rmSync(mixedDir, { recursive: true, force: true });
  });

  it("scans mixed folder, pairs VO+script, commits to bank, and learns corrections", async () => {
    const camp = createCampaign({ title: "Smart Scan Demo" }, tmpWs);

    const initial = await startLocalFolderSmartScan({
      campaignId: camp.id,
      folderPath: mixedDir,
      skipDuplicate: true,
      useAiVision: false,
      wsRoot: tmpWs,
    });

    let job = initial;
    for (let i = 0; i < 40 && job.status === "scanning"; i++) {
      await new Promise((r) => setTimeout(r, 50));
      job = getSmartImportJob(camp.id, initial.batch_id);
    }

    assert.equal(job.status, "ready");
    assert.equal(job.items.length, 5);

    const voItem = job.items.find((x) => x.original_name === "vo_produk_01.mp3")!;
    const scriptItem = job.items.find((x) => x.original_name === "vo_produk_01.txt")!;
    const detailItem = job.items.find((x) => x.original_name === "closeup_botol.mp4")!;
    const genericClip = job.items.find((x) => x.original_name === "clip_a.mp4")!;
    const bgmItem = job.items.find((x) => x.original_name === "lofi_beat.mp3")!;

    assert.equal(voItem.detected_bucket, "vo");
    assert.equal(scriptItem.detected_bucket, "script");
    assert.equal(scriptItem.paired_vo_item_id, voItem.item_id);
    assert.equal(detailItem.detected_bucket, "detail");
    assert.equal(bgmItem.detected_bucket, "bgm");

    // User corrects clip_a.mp4 inside Clip_Random to 'demo' so system learns hint
    const commitRes = commitSmartImportBatch({
      campaignId: camp.id,
      batchId: job.batch_id,
      skipDuplicate: true,
      decisions: job.items.map((it) => ({
        item_id: it.item_id,
        final_bucket: it.item_id === genericClip.item_id ? "demo" : it.detected_bucket,
        paired_vo_item_id: it.paired_vo_item_id ?? null,
        paired_vo_existing_filename: it.paired_vo_existing_filename ?? null,
      })),
      wsRoot: tmpWs,
    });

    assert.equal(commitRes.committed_count, 5);
    assert.equal(commitRes.scripts_linked, 1);
    assert.ok(commitRes.learned_hints_count >= 1);

    const ledger = loadLedger(camp.id, tmpWs);
    const committedVo = ledger.entries.find((e) => e.bucket === "vo");
    assert.ok(committedVo);
    assert.equal(committedVo.script_file, "vo_produk_01.txt");
    assert.equal(ledger.entries.filter((e) => e.bucket === "detail").length, 1);
    assert.equal(ledger.entries.filter((e) => e.bucket === "demo").length, 1);

    const updatedCfg = loadCampaignConfig(camp.id, tmpWs);
    assert.equal(updatedCfg.smart_classifier_hints?.folder_tokens?.clip_random, "demo");
    assert.equal(
      updatedCfg.smart_classifier_hints?.sha256_overrides?.[genericClip.sha256],
      "demo"
    );

    // Moving asset between Detail / Demo in Bank Bahan updates physical path, ledger, & sha256_overrides
    const detailEntry = ledger.entries.find((e) => e.bucket === "detail")!;
    const moved = moveBankBahanAssetBucket({
      campaignId: camp.id,
      entryId: detailEntry.id,
      targetBucket: "demo",
      wsRoot: tmpWs,
    });
    assert.equal(moved.bucket, "demo");
    const afterLedger = loadLedger(camp.id, tmpWs);
    assert.equal(afterLedger.entries.filter((e) => e.bucket === "detail").length, 0);
    assert.equal(afterLedger.entries.filter((e) => e.bucket === "demo").length, 2);
    const afterCfg = loadCampaignConfig(camp.id, tmpWs);
    assert.equal(afterCfg.smart_classifier_hints?.sha256_overrides?.[detailEntry.sha256], "demo");
  });

  it("classifies synthetic tripod body-motion clip as Demo and macro static detail as Detail", async () => {
    const tmpVidDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipcut_spatial_vid_"));
    try {
      const tripodBodyVid = path.join(tmpVidDir, "2026-12-12 03.41.27.mp4");
      const staticDetailVid = path.join(tmpVidDir, "VID_9999.mp4");

      // Synthetic 9:16 video: static background + centered tall vertical upper-body skin + lower pants sway across frames
      execFileSync("ffmpeg", [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x2c3440:s=180x320:d=3:r=10",
        "-f",
        "lavfi",
        "-i",
        "color=c=0xd89c7a:s=50x82:d=3:r=10",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x1e3a5f:s=96x175:d=3:r=10",
        "-filter_complex",
        "[0:v][1:v]overlay=x='65+22*sin(t*5)':y=26[bg1];[bg1][2:v]overlay=x='42+36*sin(t*6)':y=115[out]",
        "-map",
        "[out]",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        tripodBodyVid,
      ]);

      // Synthetic static close-up product showcase
      execFileSync("ffmpeg", [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0xe8e4dc:s=180x320:d=3:r=10",
        "-vf",
        "drawbox=x=40:y=110:w=100:h=90:color=0x334155:t=fill",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        staticDetailVid,
      ]);

      const demoRes = await classifyVideoFile({
        filePath: tripodBodyVid,
        relativePath: "2026-12-12 03.41.27.mp4",
        durasi: 3,
        outThumbPath: path.join(tmpVidDir, "thumb_demo.jpg"),
      });
      assert.equal(demoRes.bucket, "demo");
      assert.equal(demoRes.thumb_ready, true);
      assert.ok(demoRes.visual_signals && demoRes.visual_signals.tripodRatio >= 1.8);
      assert.ok(demoRes.visual_signals && demoRes.visual_signals.activeRowSpan >= 0.45);

      const detailRes = await classifyVideoFile({
        filePath: staticDetailVid,
        relativePath: "VID_9999.mp4",
        durasi: 3,
        outThumbPath: path.join(tmpVidDir, "thumb_detail.jpg"),
      });
      assert.equal(detailRes.bucket, "detail");
      assert.equal(detailRes.thumb_ready, true);

      // Score unit test verifying edge/center contrast prevents tripod mislabeling
      const scoredTripod = scoreVisualSignals({
        globalMotion: 0.034,
        edgeMotion: 0.015,
        centerMotion: 0.048,
        upperMotion: 0.05,
        lowerMotion: 0.044,
        activeRowSpan: 0.72,
        upperSkinRatio: 0.06,
        tripodRatio: 3.2,
        framesAnalyzed: 8,
      });
      assert.ok(scoredTripod.demoBonus >= 44);
      assert.equal(scoredTripod.detailBonus, 0);
    } finally {
      fs.rmSync(tmpVidDir, { recursive: true, force: true });
    }
  });
});
