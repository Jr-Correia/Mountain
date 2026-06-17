import { Hono } from "hono";
import { getQueue, getQueueGeo, getQueueItem, getQueueSummary } from "../maven/queue";
import { startCoaJob, formatCoaJobResponse } from "../maven/coa";
import { getJob } from "../repo/ask-jobs";

export const queueRoutes = new Hono();

queueRoutes.get("/summary", async (c) => c.json(await getQueueSummary()));

queueRoutes.get("/geo", async (c) => c.json(await getQueueGeo()));

queueRoutes.get("/", async (c) => {
  const kind = c.req.query("kind");
  const severity = c.req.query("severity");
  const geocod = c.req.query("geocod");
  const dateFrom = c.req.query("dateFrom") ?? undefined;
  const dateTo = c.req.query("dateTo") ?? undefined;
  const limit = Number(c.req.query("limit")) || undefined;
  const cursor = c.req.query("cursor") ?? undefined;

  return c.json(
    await getQueue({
      kind: kind || undefined,
      severity: severity || undefined,
      geocod: geocod || undefined,
      dateFrom,
      dateTo,
      limit,
      cursor,
    }),
  );
});

queueRoutes.post("/:id/coa", async (c) => {
  const id = decodeURIComponent(c.req.param("id"));
  try {
    const { jobId } = await startCoaJob(id);
    return c.json({ jobId, status: "pending" as const });
  } catch (err) {
    const msg = (err as Error).message;
    if (msg.includes("não encontrado")) return c.json({ error: msg }, 404);
    throw err;
  }
});

queueRoutes.get("/:id/coa/:jobId", async (c) => {
  const itemId = decodeURIComponent(c.req.param("id"));
  const jobId = c.req.param("jobId");
  const job = await getJob(jobId);
  if (!job) return c.json({ error: "job não encontrado" }, 404);
  if (!job.question.startsWith("COA:") || job.question !== `COA:${itemId}`) {
    return c.json({ error: "job não corresponde ao item" }, 404);
  }
  return c.json(formatCoaJobResponse(job));
});

queueRoutes.get("/:id", async (c) => {
  const id = decodeURIComponent(c.req.param("id"));
  const item = await getQueueItem(id);
  if (!item) return c.json({ error: "not found" }, 404);
  return c.json(item);
});

export default queueRoutes;
