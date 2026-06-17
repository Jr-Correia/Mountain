import { test, expect, beforeEach } from "bun:test";
import { resetContracts, resetAmendments, resetAnnouncements } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/signals-sample.json";
import { app } from "../src/app";

beforeEach(async () => {
  await resetContracts();
  await resetAmendments();
  await resetAnnouncements();
  await upsertContracts(sample.map(parseBaseContract));
});

test("GET /signals devolve sinais ordenados", async () => {
  const res = await app.request("/signals");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(Array.isArray(body)).toBe(true);
  // inclui o novo detetor perto-do-limite por-entidade (ver signals.test.ts)
  expect(body.length).toBe(8);
  expect(body[0].score).toBeGreaterThanOrEqual(body[body.length - 1].score);
  expect(body.some((s: any) => s.type === "fracionamento")).toBe(true);
  expect(body.some((s: any) => s.id.startsWith("lim_ent:"))).toBe(true);
});

test("GET /signals/strategies devolve catálogo completo (17 detetores)", async () => {
  const res = await app.request("/signals/strategies");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(Array.isArray(body)).toBe(true);
  expect(body.length).toBe(17);
  expect(body.some((s: { label: string }) => s.label.includes("Concorrente único"))).toBe(true);
  expect(body.some((s: { label: string }) => s.label.includes("Monopólio"))).toBe(true);
});
