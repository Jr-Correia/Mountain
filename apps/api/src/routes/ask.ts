import { Hono } from "hono";
import { normalizeQuestion } from "../ask/normalize";
import { createJob, getJob, findFreshByNorm } from "../repo/ask-jobs";
import { enqueue } from "../ask/queue";
import { getRegistry } from "../ask/runtime";

export const ask = new Hono();
const CACHE_TTL = 3600; // 1h: perguntas iguais reusam o resultado

ask.post("/", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question) return c.json({ error: "pergunta vazia" }, 400);
  if (question.length > 500) return c.json({ error: "pergunta demasiado longa" }, 400);

  const norm = normalizeQuestion(question);
  const noCache = body.noCache === true;
  if (!noCache) {
    const fresh = await findFreshByNorm(norm, CACHE_TTL);
    if (fresh) return c.json({ jobId: fresh.id, status: "done", cached: true, result: fresh.result });
  }

  const id = crypto.randomUUID();
  await createJob(id, question, norm);
  await enqueue(id);
  return c.json({ jobId: id, status: "pending", cached: false });
});

// IMPORTANTE: /capabilities tem de vir ANTES de /:id (senão :id apanha "capabilities").
ask.get("/capabilities", (c) =>
  c.json(getRegistry().list().map((cap) => ({ id: cap.id, description: cap.description, examples: cap.examples ?? [] }))));

ask.get("/:id", async (c) => {
  const job = await getJob(c.req.param("id"));
  if (!job) return c.json({ error: "não encontrado" }, 404);
  return c.json({ jobId: job.id, status: job.status, result: job.result, error: job.error });
});
