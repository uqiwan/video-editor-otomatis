import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  clearFinishedJobs,
  enqueueCampaignVideos,
  enqueueQueueJobs,
  getQueueState,
  moveQueueJob,
  pauseQueueAfterCurrent,
  removeOrSkipQueueJob,
  retryFailedJobs,
  setAntiSleepEnabled,
  startOrResumeQueue,
  subscribeQueue,
} from "../queue_worker.js";
import type { QueueMode } from "../types.js";
import { asyncHandler, kirimJson, parseWithSchema } from "../utils/http.js";

const enqueueSchema = z.object({
  mode: z.enum(["full_auto", "auto_draft", "render_only"]).optional(),
  auto_start: z.boolean().optional(),
  campaign_id: z.string().optional(),
  video_ids: z.array(z.string()).nullable().optional(),
  items: z
    .array(
      z.object({
        proyek_key: z.string().min(1),
        campaign_id: z.string().optional(),
        campaign_title: z.string().optional(),
        video_id: z.string().optional(),
        video_title: z.string().optional(),
        mode: z.enum(["full_auto", "auto_draft", "render_only"]).optional(),
      })
    )
    .optional(),
});

const antiSleepSchema = z.object({
  enabled: z.boolean(),
});

const moveSchema = z.object({
  direction: z.enum(["up", "down", "top"]).default("down"),
});

export function createQueueRouter(): Router {
  const router = Router();

  router.get("/api/queue", (_req: Request, res: Response) => {
    kirimJson(res, 200, getQueueState());
  });

  router.get("/api/queue/stream", (req: Request, res: Response) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    const send = (payload: unknown) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };
    send(getQueueState());
    const unsub = subscribeQueue((st) => send(st));
    const hb = setInterval(() => {
      if (!res.writableEnded) {
        res.write(": ping\n\n");
      }
    }, 15000);
    req.on("close", () => {
      clearInterval(hb);
      unsub();
    });
  });

  router.post(
    "/api/queue/enqueue",
    asyncHandler((req: Request, res: Response) => {
      const body = parseWithSchema(enqueueSchema, req.body || {});
      const mode: QueueMode = body.mode || "full_auto";
      const autoStart = body.auto_start !== false;

      if (body.campaign_id) {
        const videoIds = body.video_ids ?? null;
        const r = enqueueCampaignVideos(body.campaign_id, mode, videoIds, autoStart);
        kirimJson(res, 202, r);
        return;
      }

      const items = body.items || [];
      const r = enqueueQueueJobs(
        items.map((x) => ({
          proyek_key: x.proyek_key,
          campaign_id: x.campaign_id,
          campaign_title: x.campaign_title,
          video_id: x.video_id,
          video_title: x.video_title,
          mode: x.mode || mode,
        })),
        autoStart
      );
      kirimJson(res, 202, r);
    })
  );

  router.post("/api/queue/start", (_req: Request, res: Response) => {
    kirimJson(res, 200, startOrResumeQueue());
  });

  router.post("/api/queue/pause", (_req: Request, res: Response) => {
    kirimJson(res, 200, pauseQueueAfterCurrent());
  });

  router.post("/api/queue/retry", (_req: Request, res: Response) => {
    kirimJson(res, 200, retryFailedJobs(true));
  });

  router.post("/api/queue/clear", (_req: Request, res: Response) => {
    kirimJson(res, 200, clearFinishedJobs());
  });

  router.post(
    "/api/queue/anti-sleep",
    asyncHandler((req: Request, res: Response) => {
      const body = parseWithSchema(antiSleepSchema, req.body || {});
      kirimJson(res, 200, setAntiSleepEnabled(body.enabled));
    })
  );

  router.post(
    "/api/queue/jobs/:jobId/move",
    asyncHandler((req: Request, res: Response) => {
      const jobId = String(req.params.jobId || "");
      const body = parseWithSchema(moveSchema, req.body || {});
      kirimJson(res, 200, moveQueueJob(jobId, body.direction));
    })
  );

  router.delete(
    "/api/queue/jobs/:jobId",
    asyncHandler((req: Request, res: Response) => {
      const jobId = String(req.params.jobId || "");
      kirimJson(res, 200, removeOrSkipQueueJob(jobId));
    })
  );

  return router;
}
