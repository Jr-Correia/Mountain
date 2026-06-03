import { test, expect } from "bun:test";
import { cartoScore } from "../src/components/viz/Cartogram";
import type { DistrictRisk } from "../src/components/viz/geo-aggregate";

const d = (over: Partial<DistrictRisk>): DistrictRisk => ({ district: "X", lng: 0, lat: 0, spending: 0, signals: 0, count: 0, tension: 0, ...over });

test("tensão: passthrough com clamp 0..100", () => {
  expect(cartoScore(d({ tension: 73 }), "tension", 999)).toBe(73);
  expect(cartoScore(d({ tension: 140 }), "tension", 999)).toBe(100);
});

test("gasto/sinais: normaliza pelo máximo para 0..100", () => {
  expect(cartoScore(d({ spending: 50 }), "spending", 200)).toBe(25);
  expect(cartoScore(d({ signals: 4 }), "signals", 8)).toBe(50);
});

test("máximo 0 → 0 (sem divisão por zero)", () => {
  expect(cartoScore(d({ spending: 10 }), "spending", 0)).toBe(0);
});
