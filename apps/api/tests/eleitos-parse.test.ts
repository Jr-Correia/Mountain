/**
 * Testes do parser PURO de Eleitos Locais (sem IO).
 *
 * Fonte:  SGMAI / SIREL — "Registo de Eleitos Locais" (sg.mai.gov.pt).
 *         Os ficheiros publicados são PDF; o conetor converte-os para TEXTO
 *         com layout preservado (`pdftotext -layout -enc UTF-8`). O parser puro
 *         opera sobre esse texto de layout (uma coluna por campo).
 *
 * Fixtures REAIS (head do ficheiro, capturado em 2026-06-05):
 *   - eleitos-jf-sample.txt → ListaPresidentesJF.pdf (Presidentes de Junta de
 *     Freguesia 2025) — cabeçalho "DISTRITO DE X / Concelho de Y", 1 linha/row.
 *   - eleitos-cm-sample.txt → ListaPresidentesCM.pdf (Presidentes de Câmara
 *     Municipal 2025) — cabeçalho "DISTRITO DE X", inclui placeholder "a)" e
 *     linhas-fantasma de coligação (indentadas) que devem ser ignoradas.
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEleitos } from "../src/sources/eleitos/parse";

const FIX = (name: string) =>
  readFileSync(join(import.meta.dir, "fixtures", name), "utf-8");

const jfText = FIX("eleitos-jf-sample.txt");
const cmText = FIX("eleitos-cm-sample.txt");

describe("parseEleitos — Juntas de Freguesia (fixture real)", () => {
  const rows = parseEleitos(jfText, {
    office: "presidente_junta_freguesia",
    electionType: "autarquicas",
    sourceUrl: "https://www.sg.mai.gov.pt/.../ListaPresidentesJF.pdf",
  });

  it("extrai várias linhas", () => {
    expect(rows.length).toBeGreaterThanOrEqual(18);
  });

  it("a primeira linha é Borralha / Águeda / Aveiro", () => {
    const r = rows[0];
    expect(r.personName).toBe("JORGE DA SILVA MENDES");
    expect(r.parish).toBe("Borralha");
    expect(r.municipality).toBe("ÁGUEDA");
    expect(r.district).toBe("AVEIRO");
    expect(r.party).toBe("PPD/PSD.MPT");
    expect(r.office).toBe("presidente_junta_freguesia");
  });

  it("apanha freguesias de nome composto (União das freguesias …)", () => {
    const uniao = rows.find(
      (r) => r.personName === "RICARDO ANTÓNIO MARTINS FERREIRA",
    );
    expect(uniao).toBeDefined();
    expect(uniao!.parish).toBe("União das freguesias de Recardães e Espinhel");
    expect(uniao!.municipality).toBe("ÁGUEDA");
    expect(uniao!.party).toBe("PPD/PSD.MPT");
  });

  it("muda de concelho ao encontrar novo cabeçalho 'Concelho de'", () => {
    const albergaria = rows.filter((r) => r.municipality === "ALBERGARIA-A-VELHA");
    expect(albergaria.length).toBeGreaterThanOrEqual(2);
    const angeja = albergaria.find((r) => r.parish === "Angeja");
    expect(angeja).toBeDefined();
    expect(angeja!.personName).toBe("HÉLDER ANTÓNIO DE ALMEIDA BRANDÃO");
    expect(angeja!.party).toBe("PPD/PSD.IL");
  });

  it("tolera linha sem força política (party = null)", () => {
    const alquerubim = rows.find((r) => r.parish === "Alquerubim");
    expect(alquerubim).toBeDefined();
    expect(alquerubim!.personName).toBe("JORGE MIGUEL FERREIRA SOUSA");
    expect(alquerubim!.party).toBeNull();
  });

  it("não inclui linhas de cabeçalho/rodapé como dados", () => {
    const names = rows.map((r) => r.personName);
    expect(names).not.toContain("Presidente");
    expect(rows.some((r) => /SIREL|Dados à data|Página/.test(r.parish ?? ""))).toBe(false);
  });

  it("gera id determinístico e estável", () => {
    const rows2 = parseEleitos(jfText, {
      office: "presidente_junta_freguesia",
      electionType: "autarquicas",
      sourceUrl: "https://www.sg.mai.gov.pt/.../ListaPresidentesJF.pdf",
    });
    expect(rows[0].id).toBe(rows2[0].id);
    // ids únicos dentro do lote
    const ids = new Set(rows.map((r) => r.id));
    expect(ids.size).toBe(rows.length);
  });
});

describe("parseEleitos — Câmaras Municipais (fixture real)", () => {
  const rows = parseEleitos(cmText, {
    office: "presidente_camara_municipal",
    electionType: "autarquicas",
    sourceUrl: "https://www.sg.mai.gov.pt/.../ListaPresidentesCM.pdf",
  });

  it("extrai presidentes de câmara do distrito de Aveiro", () => {
    const agueda = rows.find((r) => r.municipality === "ÁGUEDA");
    expect(agueda).toBeDefined();
    expect(agueda!.personName).toBe("JORGE HENRIQUE FERNANDES DE ALMEIDA");
    expect(agueda!.district).toBe("AVEIRO");
    expect(agueda!.office).toBe("presidente_camara_municipal");
    // No formato CM não há freguesia
    expect(agueda!.parish).toBeNull();
  });

  it("apanha o partido na linha do município (CDS-PP para Águeda)", () => {
    const agueda = rows.find((r) => r.municipality === "ÁGUEDA");
    expect(agueda!.party).toBe("CDS-PP");
  });

  it("IGNORA as linhas-fantasma de coligação (indentadas, só partido)", () => {
    // 'PPD/PSD.MPT' aparece sozinho e indentado na linha 4 — não é um row
    const ghost = rows.find((r) => r.municipality === "PPD/PSD.MPT");
    expect(ghost).toBeUndefined();
    // E nenhuma pessoa deve chamar-se como um partido
    expect(rows.some((r) => r.personName === "PPD/PSD.MPT")).toBe(false);
  });

  it("trata 'a)' (informação não comunicada) como sem nome", () => {
    const mealhada = rows.find((r) => r.municipality === "MEALHADA");
    expect(mealhada).toBeDefined();
    expect(mealhada!.personName).toBeNull();
    expect(mealhada!.party).toBeNull();
  });

  it("apanha município sem força política (party = null)", () => {
    const murtosa = rows.find((r) => r.municipality === "MURTOSA");
    expect(murtosa).toBeDefined();
    expect(murtosa!.personName).toBe("JANUÁRIO VIEIRA DA CUNHA");
    expect(murtosa!.party).toBeNull();
  });

  it("não confunde o rodapé 'a) Informação não comunicada…' com um row", () => {
    expect(rows.some((r) => /Informação não comunicada/i.test(r.personName ?? ""))).toBe(false);
  });
});

describe("parseEleitos — robustez", () => {
  it("texto vazio → []", () => {
    expect(parseEleitos("", { office: "x", electionType: "autarquicas", sourceUrl: "u" })).toEqual([]);
  });

  it("texto sem dados úteis → []", () => {
    const out = parseEleitos("apenas\nlixo\nsem colunas", {
      office: "x",
      electionType: "autarquicas",
      sourceUrl: "u",
    });
    expect(out).toEqual([]);
  });
});
