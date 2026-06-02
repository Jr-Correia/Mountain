import { test, expect } from "bun:test";
import { colorOfSector, riskColor } from "../src/components/viz/colors";

test("setor conhecido devolve a cor mapeada; desconhecido cai no fallback", () => {
  expect(colorOfSector("Saúde")).toBe("#4ec5b8");
  expect(colorOfSector("Inexistente")).toBe("#6a7180");
});

test("riskColor sobe de teal para vermelho com o score", () => {
  expect(riskColor(0)).not.toBe(riskColor(100));
  expect(Array.isArray(riskColor(50))).toBe(true);
  expect(riskColor(50).length).toBe(4); // [r,g,b,a] para deck.gl
});
