import { test, expect } from "bun:test";
import { parseTweaks, DEFAULT_TWEAKS } from "../src/components/system/tweaks";

test("parseTweaks: null devolve defaults", () => {
  expect(parseTweaks(null)).toEqual(DEFAULT_TWEAKS);
});

test("parseTweaks: JSON inválido devolve defaults", () => {
  expect(parseTweaks("{nope")).toEqual(DEFAULT_TWEAKS);
});

test("parseTweaks: faz merge de chaves conhecidas e ignora desconhecidas", () => {
  const r = parseTweaks(JSON.stringify({ accent: "#e0a23a", lixo: 1 }));
  expect(r.accent).toBe("#e0a23a");
  expect(r.density).toBe(DEFAULT_TWEAKS.density);
  expect((r as Record<string, unknown>).lixo).toBeUndefined();
});

test("parseTweaks: valida density contra a lista permitida", () => {
  expect(parseTweaks(JSON.stringify({ density: "comfy" })).density).toBe("comfy");
  expect(parseTweaks(JSON.stringify({ density: "xpto" })).density).toBe(DEFAULT_TWEAKS.density);
});
