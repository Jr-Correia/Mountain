import { test, expect } from "bun:test";
import { sparkPath, gaugeArc, clampPct } from "../src/components/system/charts";

test("sparkPath: gera um path 'M…L…' com o nº certo de pontos", () => {
  const d = sparkPath([0, 10, 5], 100, 36);
  expect(d.startsWith("M")).toBe(true);
  expect((d.match(/[ML]/g) || []).length).toBe(3);
});

test("sparkPath: série vazia devolve string vazia", () => {
  expect(sparkPath([], 100, 36)).toBe("");
});

test("clampPct: limita a 0..100", () => {
  expect(clampPct(1.5)).toBe(100);
  expect(clampPct(-0.2)).toBe(0);
  expect(clampPct(0.5)).toBe(50);
});

test("gaugeArc: v=0 fica à esquerda, v=1 à direita (cx±r)", () => {
  const a0 = gaugeArc(0, 70, 64, 52);
  const a1 = gaugeArc(1, 70, 64, 52);
  expect(Math.round(a0.x)).toBe(18);  // 70 - 52
  expect(Math.round(a1.x)).toBe(122); // 70 + 52
});
