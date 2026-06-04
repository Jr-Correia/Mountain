import { describe, expect, it } from "bun:test";
import { INE_INDICATORS } from "../src/sources/ine/connector";
describe("INE_INDICATORS", () => {
  it("não tem varcd duplicados", () => {
    const codes = INE_INDICATORS.map((e) => e.varcd);
    expect(new Set(codes).size).toBe(codes.length);
  });
  it("todos têm theme e unit não vazios", () => {
    expect(INE_INDICATORS.every((e) => e.theme.trim() && e.unit.trim())).toBe(true);
  });
  it("cobre mais indicadores do que a baseline (>25)", () => {
    expect(INE_INDICATORS.length).toBeGreaterThan(25);
  });
});
