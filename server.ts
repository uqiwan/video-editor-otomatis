import express, { type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { appState } from "./src/app_state.js";
import { setFfmpegMaxConcurrency } from "./src/ffmpeg.js";
import { initQueueWorker } from "./src/queue_worker.js";
import { createCampaignsRouter, createRawBankUploadRouter } from "./src/routes/campaigns.js";
import { createEditorMediaRouter, createRawMediaUploadRouter } from "./src/routes/media.js";
import { createQueueRouter } from "./src/routes/queue.js";
import { createSettingsRouter } from "./src/routes/settings.js";
import { getStudioSettings } from "./src/studio_manager.js";
import { cleanupStaleStagingBatches } from "./src/services/smart_classifier.js";
import { cleanupStaleTempFiles } from "./src/utils/fs_safe.js";
import { apiErrorHandler, kirimJson } from "./src/utils/http.js";

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";

async function startServer(): Promise<void> {
  const app = express();

  // Raw binary upload streams must be registered before express.json()
  app.use(createRawMediaUploadRouter());
  app.use(createRawBankUploadRouter());

  app.use(express.json({ limit: "20mb" }));

  // Modular API routers
  app.use(createEditorMediaRouter());
  app.use(createCampaignsRouter());
  app.use(createSettingsRouter());
  app.use(createQueueRouter());

  // API 404 handler
  app.use("/api", (_req: Request, res: Response) => {
    kirimJson(res, 404, { error: "Endpoint tidak ditemukan" });
  });

  // Centralized API error handler
  app.use(apiErrorHandler);

  // Serve static branding & public assets (including /assets/aistudio/ClipCut_004e4c2a.png)
  const publicAssetsDir = path.resolve("public", "assets");
  if (fs.existsSync(publicAssetsDir)) {
    app.use("/assets", express.static(publicAssetsDir, { maxAge: "7d" }));
  }

  const isProd = process.env.NODE_ENV === "production";
  const clientDistDir = path.resolve("dist", "client");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: path.resolve("client", "vite.config.ts"),
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.use((req: Request, res: Response, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, "index.html"));
    });
  } else {
    app.get("/", (_req: Request, res: Response) => {
      res.sendFile(path.resolve("public", "index.html"));
    });
  }

  // Startup housekeeping & worker initialization
  cleanupStaleTempFiles(appState.folderUtama);
  cleanupStaleStagingBatches(appState.folderUtama);
  const studioCfg = getStudioSettings(appState.folderUtama);
  setFfmpegMaxConcurrency(Math.max(2, studioCfg.jumlah_worker_render + 1));
  initQueueWorker(appState.folderUtama, appState.folderOutput);

  const server = app.listen(PORT, HOST, () => {
    console.log(`ClipCut Studio server running on http://${HOST}:${PORT}`);
    console.log(`Workspace Proyek : ${appState.folderUtama}`);
    console.log(`Folder Output    : ${appState.folderOutput}`);
  });
  server.requestTimeout = 0;
  server.headersTimeout = 120_000;
}

startServer().catch((err) => {
  console.error("Gagal menjalankan ClipCut Studio server:", err);
  process.exit(1);
});
