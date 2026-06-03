import { test, expect, beforeEach } from "bun:test";
import { resetContracts } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/base-sample.json";
import { app } from "../src/app";

beforeEach(async () => {
  await resetContracts();
  await upsertContracts(sample.map(parseBaseContract));
});

test("GET /health -> ok", async () => {
  const res = await app.request("/health");
  expect(res.status).toBe(200);
  expect((await res.json()).ok).toBe(true);
});

test("GET /contracts filtra (critério de sucesso)", async () => {
  const qs = new URLSearchParams({
    procedure: "Ajuste Direto",
    authority: "Município de Exemplo",
    minValue: "50000",
    dateFrom: "2024-01-01",
    dateTo: "2024-12-31",
  }).toString();
  const res = await app.request("/contracts?" + qs);
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.total).toBe(1);
  expect(body.items[0].id).toBe("1");
});

test("GET /contracts/:id", async () => {
  const res = await app.request("/contracts/1");
  expect(res.status).toBe(200);
  expect((await res.json()).objectDescription).toBe("Manutenção de jardins");
});

test("GET /contracts/:id inexistente -> 404", async () => {
  const res = await app.request("/contracts/999");
  expect(res.status).toBe(404);
});

test("GET /contracts/stats agrega", async () => {
  const res = await app.request("/contracts/stats");
  const body = await res.json();
  expect(body.find((s: any) => s.procedure_type === "Ajuste Direto").count).toBe(4);
});
