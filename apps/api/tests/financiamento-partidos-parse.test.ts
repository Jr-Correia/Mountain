/**
 * Testes do parser PURO de "Financiamento dos Partidos" (ECFP / Tribunal
 * Constitucional). Sem IO.
 *
 * Fonte: www.tribunalconstitucional.pt/tc → ECFP → "Financiamento Partidário"
 *        → contas_eleicoes-partidos-YYYY.html → PDF por partido
 *        "<n>_CA<ano>_<sigla>_Balanco_DResultados.pdf" (Balanço + Demonstração
 *        de Resultados). O conetor converte o PDF em texto com layout preservado
 *        (`pdftotext -layout -enc UTF-8`); este parser opera sobre esse texto.
 *
 * Fixture REAL (capturada em 2026-06-05):
 *   CA2024_CHEGA_Balanco_DResultados.layout.txt — contas anuais 2024 do CHEGA
 *   (um dos poucos PDFs com camada de texto; muitos são digitalizados).
 *   Contém o NIF do partido ("Contribuinte: 515 540 420") e as rubricas de
 *   financiamento agregadas (751 Subvenção pública anual, 7531 Donativos,
 *   72/7532 Quotas, 7533 Contribuições, Subvenções regionais).
 *
 * ⚠️ A fonte NÃO publica donor_name/donor_nif (decisão CADA + RGPD, abr/2026):
 *    estes campos ficam NULL; o parser captura rubricas AGREGADAS por partido/ano.
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseFinanciamentoPartidos } from "../src/sources/financiamento-partidos/parse";

const FIX = (name: string) =>
  readFileSync(
    join(import.meta.dir, "..", "src", "sources", "financiamento-partidos", "__fixtures__", name),
    "utf-8",
  );

const chegaText = FIX("CA2024_CHEGA_Balanco_DResultados.layout.txt");

describe("parseFinanciamentoPartidos — contas anuais CHEGA 2024 (fixture real)", () => {
  const rows = parseFinanciamentoPartidos(chegaText, {
    party: "CH",
    year: 2024,
    sourceDoc: "21_CA2024_CHEGA_Balanco_DResultados.pdf",
    url: "https://www.tribunalconstitucional.pt/tc/file/21_CA2024_CHEGA_Balanco_DResultados.pdf",
  });

  it("extrai rubricas de financiamento", () => {
    expect(rows.length).toBeGreaterThanOrEqual(3);
  });

  it("deteta o NIF do partido e propaga party/year a todas as linhas", () => {
    for (const r of rows) {
      expect(r.party).toBe("CH");
      expect(r.year).toBe(2024);
      // NIF do partido vai para raw (não é donor_nif — donor fica NULL nesta fonte)
      expect(r.raw.partyNif).toBe("515540420");
    }
  });

  it("não preenche donor_name/donor_nif (fonte agregada)", () => {
    for (const r of rows) {
      expect(r.donorName).toBeNull();
      expect(r.donorNif).toBeNull();
    }
  });

  it("classifica a subvenção pública anual e extrai um montante inline válido", () => {
    const sub = rows.find(
      (r) => r.kind === "subvencao-publica" && /pública anual/i.test(String(r.raw.label)),
    );
    expect(sub).toBeDefined();
    // O PDF agrega vários sub-extratos (Grupo Parlamentar AR / ALRAM …); o
    // parser apanha o 1.º montante inline VÁLIDO da rubrica. Aqui: -1.453,95.
    expect(sub!.amount).toBe(-1453.95);
  });

  it("classifica donativos (kind = 'donativo') com montante inline", () => {
    const don = rows.find((r) => r.kind === "donativo");
    expect(don).toBeDefined();
    expect(don!.amount).toBe(-10026.26);
  });

  it("classifica quotas/contribuições de filiados como 'contribuicao'", () => {
    const c = rows.find((r) => r.kind === "contribuicao" && /Quotas/i.test(String(r.raw.label)));
    expect(c).toBeDefined();
  });

  it("ids são estáveis, únicos e contêm partido+ano", () => {
    const ids = rows.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toContain("ch-2024-");
  });

  it("preserva source_doc e url", () => {
    for (const r of rows) {
      expect(r.sourceDoc).toBe("21_CA2024_CHEGA_Balanco_DResultados.pdf");
      expect(r.url).toContain("21_CA2024_CHEGA");
    }
  });
});

describe("parseFinanciamentoPartidos — tolerância", () => {
  it("texto vazio → []", () => {
    expect(parseFinanciamentoPartidos("", { party: "X", year: 2024 })).toEqual([]);
  });

  it("texto sem rubricas conhecidas → []", () => {
    const t = "Página 1\nQualquer texto irrelevante\nsem rubricas de financiamento.";
    expect(parseFinanciamentoPartidos(t, { party: "X", year: 2024 })).toEqual([]);
  });
});
