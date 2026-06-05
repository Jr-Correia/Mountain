/**
 * Testes para o parser puro do conector SICO-eVM (mortalidade por concelho e semana).
 * Cobre mapSicoEvmConcelhos() — 100% pura (sem rede, sem BD).
 *
 * Fonte: https://github.com/dssg-pt/dados-SICOeVM (branch master)
 *   mortalidade_concelhos.csv — matriz larga: coluna "Semana" (WW-YYYY) + 1 coluna por concelho.
 *
 * Fixture: cabeçalho real + 5 linhas reais (subset de 5 concelhos) tiradas do CSV ao vivo.
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mapSicoEvmConcelhos } from "../src/sources/sico-evm/parse";

const FIXTURE_PATH = join(import.meta.dir, "fixtures", "sico-evm-concelhos-sample.csv");
const csv = readFileSync(FIXTURE_PATH, "utf-8");

describe("mapSicoEvmConcelhos", () => {
  const { indicator, values } = mapSicoEvmConcelhos(csv);

  it("devolve 1 indicador com metadados corretos", () => {
    expect(indicator.id).toBe("sico-evm:mortalidade-concelhos");
    expect(indicator.source).toBe("SICO-eVM");
    expect(indicator.code).toBe("mortalidade-concelhos");
    expect(indicator.theme).toBe("saúde");
    expect(indicator.unit).toBe("óbitos");
    expect(indicator.geoLevel).toBe("concelho");
    expect(indicator.periodicity).toBe("semanal");
    expect(indicator.sourceUrl).toContain("dados-SICOeVM");
  });

  it("gera 1 valor por célula (5 semanas × 5 concelhos = 25)", () => {
    expect(values.length).toBe(25);
  });

  it("period é normalizado para YYYY-WNN e periodYear derivado", () => {
    const v = values.find((r) => r.regionCode === "lisboa" && r.period === "2014-W01");
    expect(v).toBeDefined();
    expect(v!.periodYear).toBe(2014);
  });

  it("region/regionCode = concelho; category vazio", () => {
    const v = values.find((r) => r.regionCode === "porto" && r.period === "2014-W01");
    expect(v).toBeDefined();
    expect(v!.region).toBe("porto");
    expect(v!.category).toBe("");
  });

  it("valor de óbitos correto: lisboa 2014-W01 = 133", () => {
    const v = values.find((r) => r.regionCode === "lisboa" && r.period === "2014-W01");
    expect(v!.value).toBe(133);
  });

  it("valor de óbitos correto: almada 2014-W04 = 47", () => {
    const v = values.find((r) => r.regionCode === "almada" && r.period === "2014-W04");
    expect(v!.value).toBe(47);
  });

  it("valor zero é preservado (não tratado como null): porto última semana", () => {
    const v = values.find((r) => r.regionCode === "porto" && r.period === "2024-W09");
    expect(v!.value).toBe(23);
  });

  it("dims preserva o nome do concelho e a semana original", () => {
    const v = values.find((r) => r.regionCode === "abrantes" && r.period === "2014-W01");
    expect(v!.dims).toBeDefined();
    expect(v!.dims!["concelho"]).toBe("abrantes");
    expect(v!.dims!["semana"]).toBe("01-2014");
  });

  it("indicatorId correto em todos os valores", () => {
    expect(values.every((v) => v.indicatorId === "sico-evm:mortalidade-concelhos")).toBe(true);
  });

  it("lastPeriod é a semana mais recente (2024-W09)", () => {
    expect(indicator.lastPeriod).toBe("2024-W09");
  });

  it("tolera BOM UTF-8", () => {
    const r2 = mapSicoEvmConcelhos("﻿" + csv);
    expect(r2.values.length).toBe(25);
  });

  it("linha de cabeçalho vazia ou só com whitespace → devolve 0 valores", () => {
    const r = mapSicoEvmConcelhos("Semana\n");
    expect(r.values.length).toBe(0);
  });
});
