import { test, expect, beforeEach } from "bun:test";
import { resetContracts } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/signals-sample.json";
import {
  detectFracionamento, detectConcentracao, detectPredominanciaAjuste, detectPertoLimite, getSignals,
} from "../src/analysis/signals";

beforeEach(async () => {
  await resetContracts();
  await upsertContracts(sample.map(parseBaseContract));
});

test("fracionamento: deteta o esquema Vale Verde / Beta", async () => {
  const r = await detectFracionamento();
  expect(r.length).toBe(1);
  expect(r[0].contractCount).toBe(4);
  expect(r[0].contractIds.length).toBe(4);
  expect(r[0].contractor).toContain("Beta");
});

test("concentracao: Beta concentra >=60% de Vale Verde", async () => {
  const r = await detectConcentracao();
  expect(r.length).toBe(1);
  expect(r[0].contractor).toContain("Beta");
  expect(r[0].score).toBeGreaterThanOrEqual(60);
});

test("predominancia: Vale Verde é maioritariamente ajuste direto", async () => {
  const r = await detectPredominanciaAjuste();
  expect(r.length).toBe(1);
  expect(r[0].authority).toContain("Vale Verde");
});

test("perto do limite: 4 ajustes da Beta junto aos 30k", async () => {
  const r = await detectPertoLimite();
  expect(r.length).toBe(4);
});

test("getSignals devolve tudo ordenado por score", async () => {
  const r = await getSignals();
  expect(r.length).toBe(7);
  for (let i = 1; i < r.length; i++) expect(r[i - 1].score).toBeGreaterThanOrEqual(r[i].score);
});
