import { test, expect } from "bun:test";
import { DISTRICT_GRID, GRID_COLS, GRID_ROWS } from "../src/components/viz/pt-district-grid";
import { DISTRICT_CENTROIDS } from "../src/components/viz/pt-districts";

test("cobre exatamente os 20 distritos/regiões dos centróides", () => {
  const grid = Object.keys(DISTRICT_GRID).sort();
  const cent = Object.keys(DISTRICT_CENTROIDS).sort();
  expect(grid).toEqual(cent);
});

test("todas as células são únicas e dentro de GRID_COLS×GRID_ROWS", () => {
  const seen = new Set<string>();
  for (const [name, p] of Object.entries(DISTRICT_GRID)) {
    expect(p.col, name).toBeGreaterThanOrEqual(0);
    expect(p.col, name).toBeLessThan(GRID_COLS);
    expect(p.row, name).toBeGreaterThanOrEqual(0);
    expect(p.row, name).toBeLessThan(GRID_ROWS);
    const key = `${p.col},${p.row}`;
    expect(seen.has(key), `célula duplicada ${key} (${name})`).toBe(false);
    seen.add(key);
  }
});

test("códigos curtos são únicos", () => {
  const codes = Object.values(DISTRICT_GRID).map((p) => p.code);
  expect(new Set(codes).size).toBe(codes.length);
});
