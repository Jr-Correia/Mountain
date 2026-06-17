import { test, expect } from "bun:test";
import { filterActions, DEFAULT_ACTIONS } from "../src/components/system/command-actions";

test("query vazia devolve todas as ações", () => {
  expect(filterActions(DEFAULT_ACTIONS, "")).toHaveLength(DEFAULT_ACTIONS.length);
  expect(filterActions(DEFAULT_ACTIONS, "   ")).toHaveLength(DEFAULT_ACTIONS.length);
});

test("filtra por rótulo (case-insensitive)", () => {
  const r = filterActions(DEFAULT_ACTIONS, "REDE");
  expect(r.some((a) => a.to === "/rede")).toBe(true);
  expect(r.every((a) => a.label.toLowerCase().includes("rede") || (a.keywords ?? []).some((k) => k.includes("rede")))).toBe(true);
});

test("filtra por keyword (ex.: 'grafo' → Rede)", () => {
  const r = filterActions(DEFAULT_ACTIONS, "grafo");
  expect(r.some((a) => a.to === "/rede")).toBe(true);
});

test("filtra por keyword Maven (ex.: 'bancada')", () => {
  const r = filterActions(DEFAULT_ACTIONS, "bancada");
  expect(r.some((a) => a.to === "/bancada")).toBe(true);
});

test("go-sinais aponta para /sinais (não /)", () => {
  const sinais = DEFAULT_ACTIONS.find((a) => a.id === "go-sinais");
  expect(sinais?.to).toBe("/sinais");
});

test("query sem correspondência devolve vazio", () => {
  expect(filterActions(DEFAULT_ACTIONS, "zzzznada")).toHaveLength(0);
});
