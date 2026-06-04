/**
 * Testes para o parser puro de emprego público (Portal Transparência / DGAEP).
 * Cobre mapTransparencia() que é 100% pura (sem rede, sem BD).
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mapTransparencia } from "../src/sources/transparencia/parse";

const FIXTURE_PATH = join(import.meta.dir, "fixtures", "transparencia-sample.csv");

describe("mapTransparencia", () => {
  const csv = readFileSync(FIXTURE_PATH, "utf-8");
  const results = mapTransparencia(csv);

  it("devolve exactamente 2 indicadores", () => {
    expect(results).toHaveLength(2);
  });

  it("indicador pop-empregada-nacional tem metadados corretos", () => {
    const ind = results.find((r) => r.indicator.id === "transparencia:pop-empregada-nacional");
    expect(ind).toBeDefined();
    expect(ind!.indicator.source).toBe("Transparência");
    expect(ind!.indicator.theme).toBe("emprego público");
    expect(ind!.indicator.unit).toBe("N.º");
    expect(ind!.indicator.periodicity).toBe("trimestral");
    expect(ind!.indicator.geoLevel).toBe("país");
    expect(ind!.indicator.code).toBe("pop-empregada-nacional");
  });

  it("indicador trabalhadores-ap tem metadados corretos", () => {
    const ind = results.find((r) => r.indicator.id === "transparencia:trabalhadores-ap");
    expect(ind).toBeDefined();
    expect(ind!.indicator.source).toBe("Transparência");
    expect(ind!.indicator.theme).toBe("emprego público");
    expect(ind!.indicator.unit).toBe("N.º");
    expect(ind!.indicator.periodicity).toBe("trimestral");
    expect(ind!.indicator.geoLevel).toBe("país");
    expect(ind!.indicator.code).toBe("trabalhadores-ap");
  });

  it("pop-empregada-nacional tem 5 valores (1 por linha de dados)", () => {
    const ind = results.find((r) => r.indicator.id === "transparencia:pop-empregada-nacional");
    expect(ind!.values).toHaveLength(5);
  });

  it("trabalhadores-ap tem 5 valores (1 por linha de dados)", () => {
    const ind = results.find((r) => r.indicator.id === "transparencia:trabalhadores-ap");
    expect(ind!.values).toHaveLength(5);
  });

  it("values têm regionCode=PT e period correto", () => {
    const ind = results.find((r) => r.indicator.id === "transparencia:trabalhadores-ap");
    const v = ind!.values.find((v) => v.period === "2025-Q4");
    expect(v).toBeDefined();
    expect(v!.regionCode).toBe("PT");
    expect(v!.region).toBe("Portugal");
    expect(v!.category).toBe("");
    expect(v!.periodYear).toBe(2025);
  });

  it("trabalhadores-ap 2025-Q4 = 766278", () => {
    const ind = results.find((r) => r.indicator.id === "transparencia:trabalhadores-ap");
    const v = ind!.values.find((v) => v.period === "2025-Q4");
    expect(v!.value).toBe(766278);
  });

  it("pop-empregada-nacional 2022-Q4 = 4971500", () => {
    const ind = results.find((r) => r.indicator.id === "transparencia:pop-empregada-nacional");
    const v = ind!.values.find((v) => v.period === "2022-Q4");
    expect(v!.value).toBe(4971500);
  });

  it("dims contém data_atualizacao e observacoes", () => {
    const ind = results.find((r) => r.indicator.id === "transparencia:trabalhadores-ap");
    const v = ind!.values.find((v) => v.period === "2025-Q4");
    expect(v!.dims).toBeDefined();
    expect(v!.dims!["data_atualizacao"]).toBe("2026-Q1");
    expect(v!.dims!["observacoes"]).toBe("Data de referência com dados provisórios");
  });

  it("dims observacoes é null/vazio para linhas sem observação", () => {
    const ind = results.find((r) => r.indicator.id === "transparencia:trabalhadores-ap");
    const v = ind!.values.find((v) => v.period === "2025-Q3");
    // row sem observação — dims.observacoes deve ser ausente ou string vazia
    expect(!v!.dims!["observacoes"] || v!.dims!["observacoes"] === "").toBe(true);
  });

  it("tolera separador ; e lida com BOM UTF-8", () => {
    const csvWithBom = "﻿" + csv;
    const r2 = mapTransparencia(csvWithBom);
    expect(r2).toHaveLength(2);
    expect(r2[0].values).toHaveLength(5);
  });
});
