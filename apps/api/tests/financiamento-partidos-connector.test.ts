/**
 * Teste do conector "Financiamento dos Partidos" (ECFP) com fetch + pdfToText
 * injetados (sem rede real, sem pdftotext). Valida o fluxo:
 *   year HTML → descobre PDFs → fetch bytes → (pdfToText) → parse → upsert.
 * Round-trip à BD de testes (mountain_test).
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetPartyFinancing } from "./helpers/db";
import {
  ingestFinanciamentoPartidos,
  extractTargetsFromYearHtml,
} from "../src/sources/financiamento-partidos/connector";
import { countPartyFinancing, byParty } from "../src/repo/party-financing";

const chegaText = readFileSync(
  join(
    import.meta.dir,
    "..",
    "src",
    "sources",
    "financiamento-partidos",
    "__fixtures__",
    "CA2024_CHEGA_Balanco_DResultados.layout.txt",
  ),
  "utf-8",
);

// Página anual mínima com UM href de PDF (formato real da ECFP).
const yearHtml = `<html><body>
  <a href="file/3_CA2024_PSD_ListaAcoesMeios.pdf?src=1&mid=8790">PSD lista</a>
  <a href="file/21_CA2024_CHEGA_Balanco_DResultados.pdf?src=1&mid=8784&bid=7542">CHEGA contas</a>
</body></html>`;

// fetch falso: página do ano → HTML; o PDF → bytes (conteúdo é ignorado porque
// pdfToText também é injetado e devolve o texto da fixture real).
function makeFetch(): typeof fetch {
  return (async (input: any) => {
    const url = String(input);
    if (url.includes("contas_eleicoes-partidos-2024.html")) {
      return new Response(yearHtml, {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    }
    if (url.includes("CHEGA_Balanco_DResultados.pdf")) {
      return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
        status: 200,
        headers: { "content-type": "application/pdf" },
      });
    }
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
}

describe("extractTargetsFromYearHtml", () => {
  test("apanha só os PDFs Balanco_DResultados e infere sigla", () => {
    const targets = extractTargetsFromYearHtml(yearHtml, 2024);
    expect(targets.length).toBe(1);
    expect(targets[0].party).toBe("CH");
    expect(targets[0].year).toBe(2024);
    expect(targets[0].fileName).toBe("21_CA2024_CHEGA_Balanco_DResultados.pdf");
    expect(targets[0].url).toContain("tribunalconstitucional.pt");
  });
});

describe("ingestFinanciamentoPartidos — fluxo com fetch/pdfToText injetados", () => {
  beforeEach(async () => {
    await resetPartyFinancing();
  });

  test("descobre, converte, faz parse e grava na BD", async () => {
    const res = await ingestFinanciamentoPartidos({
      years: [2024],
      fetchImpl: makeFetch(),
      pdfToTextImpl: async () => chegaText,
      skipArchive: true,
      delayMs: 0,
    });

    expect(res.pdfsSeen).toBe(1);
    expect(res.pdfsWithText).toBe(1);
    expect(res.rowsUpserted).toBeGreaterThanOrEqual(3);

    const total = await countPartyFinancing();
    expect(total).toBe(res.rowsUpserted);

    const rows = await byParty("CH");
    expect(rows.length).toBeGreaterThanOrEqual(3);
    for (const r of rows) {
      expect(r.year).toBe(2024);
      expect(r.donorName).toBeNull();
      expect(r.donorNif).toBeNull();
      expect(r.sourceDoc).toBe("21_CA2024_CHEGA_Balanco_DResultados.pdf");
    }
    // tem pelo menos uma subvenção pública e um donativo
    expect(rows.some((r) => r.kind === "subvencao-publica")).toBe(true);
    expect(rows.some((r) => r.kind === "donativo")).toBe(true);
  });

  test("idempotente: correr 2× não duplica linhas", async () => {
    const opts = {
      years: [2024],
      fetchImpl: makeFetch(),
      pdfToTextImpl: async () => chegaText,
      skipArchive: true,
      delayMs: 0,
    };
    const a = await ingestFinanciamentoPartidos(opts);
    const after1 = await countPartyFinancing();
    const b = await ingestFinanciamentoPartidos(opts);
    const after2 = await countPartyFinancing();
    expect(after2).toBe(after1);
    expect(b.rowsUpserted).toBe(a.rowsUpserted);
  });

  test("PDF sem texto (digitalizado) → gap, sem erro", async () => {
    const res = await ingestFinanciamentoPartidos({
      years: [2024],
      fetchImpl: makeFetch(),
      pdfToTextImpl: async () => "", // simula PDF digitalizado
      skipArchive: true,
      delayMs: 0,
    });
    expect(res.pdfsSeen).toBe(1);
    expect(res.pdfsWithText).toBe(0);
    expect(res.rowsUpserted).toBe(0);
    expect(res.gaps.some((g) => /sem texto/i.test(g))).toBe(true);
  });

  test("ano sem página → gap tolerado", async () => {
    const res = await ingestFinanciamentoPartidos({
      years: [1999],
      fetchImpl: makeFetch(), // devolve 404 para 1999
      pdfToTextImpl: async () => chegaText,
      skipArchive: true,
      delayMs: 0,
    });
    expect(res.pdfsSeen).toBe(0);
    expect(res.rowsUpserted).toBe(0);
    expect(res.gaps.length).toBeGreaterThanOrEqual(1);
  });
});
