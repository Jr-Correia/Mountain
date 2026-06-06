import { test, expect, beforeEach } from "bun:test";
import { resetAskJobs } from "./helpers/db";
import { sql } from "../src/db/client";
import { normalizeQuestion } from "../src/ask/normalize";
import { app } from "../src/app";

const post = (question: string) =>
  app.request("/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }) });

beforeEach(async () => { await resetAskJobs(); });

test("POST /ask cria um job pending e GET /ask/:id devolve-o", async () => {
  const res = await post("gasto por governo");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.status).toBe("pending");
  expect(body.jobId).toBeTruthy();

  const job = await (await app.request(`/ask/${body.jobId}`)).json();
  expect(job.status).toBe("pending");
});

test("POST /ask rejeita pergunta vazia", async () => {
  expect((await post("")).status).toBe(400);
});

test("GET /ask/capabilities lista as capacidades (inclui a política)", async () => {
  const caps = await (await app.request("/ask/capabilities")).json();
  expect(caps.some((c: any) => c.id === "redes_decisor_beneficiario")).toBe(true);
});

test("GET /ask/:id inexistente devolve 404", async () => {
  expect((await app.request("/ask/nao-existe")).status).toBe(404);
});

test("noCache=true ignora a cache e cria novo job", async () => {
  const norm = normalizeQuestion("pergunta de cache");
  await sql`INSERT INTO ask_jobs (id, question, question_norm, status, result, created_at)
            VALUES ('cached-1','pergunta de cache',${norm},'done', ${sql.json({ ok: true } as any)}, now())`;
  const res = await app.request("/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: "pergunta de cache", noCache: true }),
  });
  const body = await res.json();
  expect(body.cached).toBe(false);
  expect(body.status).toBe("pending");
  expect(body.jobId).not.toBe("cached-1");
});
