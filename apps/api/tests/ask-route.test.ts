import { test, expect, beforeEach } from "bun:test";
import { resetAskJobs } from "./helpers/db";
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
