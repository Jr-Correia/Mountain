import { test, expect, beforeEach } from "bun:test";
import { resetContracts, resetAmendments, resetAnnouncements } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/signals-sample.json";
import { app } from "../src/app";
import { MAVEN_CONTRACT_VERSION } from "../src/maven/contract-version";

beforeEach(async () => {
  await resetContracts();
  await resetAmendments();
  await resetAnnouncements();
  await upsertContracts(sample.map(parseBaseContract));
});

test("GET /queue devolve items ordenados com meta.contractVersion", async () => {
  const res = await app.request("/queue?limit=5");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(Array.isArray(body.items)).toBe(true);
  expect(body.items.length).toBeGreaterThan(0);
  expect(body.items.length).toBeLessThanOrEqual(5);
  expect(body.meta.contractVersion).toBe(MAVEN_CONTRACT_VERSION);
  expect(body.meta.total).toBeGreaterThanOrEqual(body.items.length);
  expect(body.items[0].score).toBeGreaterThanOrEqual(body.items[body.items.length - 1].score);
});

test("GET /queue?kind=signal filtra sinais", async () => {
  const res = await app.request("/queue?kind=signal&limit=50");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.items.length).toBeGreaterThan(0);
  expect(body.items.every((i: { kind: string }) => i.kind === "signal")).toBe(true);
});

test("GET /queue/summary devolve agregados", async () => {
  const res = await app.request("/queue/summary");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.total).toBeGreaterThan(0);
  expect(body.byKind.signal).toBeGreaterThan(0);
  expect(typeof body.topScore).toBe("number");
});

test("GET /queue/geo devolve array de buckets", async () => {
  const res = await app.request("/queue/geo");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(Array.isArray(body)).toBe(true);
});

test("GET /queue?dateFrom=&dateTo= filtra por data com meta parcial", async () => {
  const res = await app.request("/queue?dateFrom=2024-01-01&dateTo=2024-12-31&limit=50");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.meta.dateFilterPartial).toBe(true);
  expect(body.meta.dateFrom).toBe("2024-01-01");
  expect(body.meta.dateTo).toBe("2024-12-31");
  expect(Array.isArray(body.items)).toBe(true);
});

test("GET /queue/:id devolve item ou 404", async () => {
  const listRes = await app.request("/queue?limit=1");
  const list = await listRes.json();
  const id = encodeURIComponent(list.items[0].id);
  const hit = await app.request(`/queue/${id}`);
  expect(hit.status).toBe(200);
  const item = await hit.json();
  expect(item.id).toBe(list.items[0].id);

  const miss = await app.request("/queue/missing:item");
  expect(miss.status).toBe(404);
});
