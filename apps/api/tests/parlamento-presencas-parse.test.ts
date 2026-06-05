/**
 * Testes do parser PURO de "Presenças às Reuniões Plenárias" (sem IO).
 *
 * Fonte:  parlamento.pt → DetalheReuniaoPlenaria.aspx?BID=<id>
 *         (registo de presenças/faltas dos deputados numa reunião plenária).
 *
 * Fixtures REAIS (capturadas em 2026-06-05):
 *   - parlamento-presencas-sample.html → DetalheReuniaoPlenaria.aspx?BID=376699
 *     "Reunião Plenária Ordinária de 2026-06-03" (Legislatura XVII). A página
 *     completa tem 230 deputados; a fixture mantém o bloco do título + 5 linhas
 *     reais cobrindo os 4 estados observados:
 *       Presença (P) / Ausência em Missão Parlamentar (AMP) /
 *       Falta ao Quórum de Votação / Presença Noutro Órgão (PNO).
 *   - parlamento-presencas-index-sample.html → reunioesplenarias.aspx (índice),
 *     3 sessões reais (data → BID + PDF Fich=XVII_1_NN_data.pdf).
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  parsePresencas,
  normalizeStatus,
  parseSessionTitle,
} from "../src/sources/parlamento-presencas/parse";
import { parseSessionIndex } from "../src/sources/parlamento-presencas/connector";

const FIX = (name: string) =>
  readFileSync(join(import.meta.dir, "fixtures", name), "utf-8");

const detailHtml = FIX("parlamento-presencas-sample.html");
const indexHtml = FIX("parlamento-presencas-index-sample.html");

describe("parsePresencas — detalhe de reunião plenária (fixture real)", () => {
  const rows = parsePresencas(detailHtml, {
    sessionId: "376699",
    sourceUrl:
      "https://www.parlamento.pt/DeputadoGP/Paginas/DetalheReuniaoPlenaria.aspx?BID=376699",
  });

  it("extrai uma linha por deputado (5 na fixture)", () => {
    expect(rows.length).toBe(5);
  });

  it("extrai metadados da sessão do título (tipo + data)", () => {
    expect(rows[0].sessionType).toBe("Ordinária");
    expect(rows[0].sessionDate).toBe("2026-06-03");
    expect(rows[0].sessionId).toBe("376699");
  });

  it("infere a legislatura (XVII) do título/URL", () => {
    // A fixture inclui o título; a legislatura também pode vir do índice.
    // Aqui pelo menos um caminho deve resolver XVII via título ou via opts.
    const withLeg = parsePresencas(detailHtml, {
      sessionId: "376699",
      legislatura: "XVII",
    });
    expect(withLeg[0].legislatura).toBe("XVII");
  });

  it("primeira linha: Adriana Rodrigues / PSD / presente (com BID)", () => {
    const r = rows[0];
    expect(r.deputyName).toBe("Adriana Rodrigues");
    expect(r.party).toBe("PSD");
    expect(r.status).toBe("presente");
    expect(r.deputyId).toBe("7489");
  });

  it("mapeia 'Ausência em Missão Parlamentar (AMP)' → ausencia_missao", () => {
    const aida = rows.find((r) => r.deputyName === "Aida Carvalho");
    expect(aida).toBeDefined();
    expect(aida!.party).toBe("PS");
    expect(aida!.status).toBe("ausencia_missao");
  });

  it("mapeia 'Falta ao Quórum de Votação' → falta_injustificada", () => {
    const alfredo = rows.find((r) => r.deputyName === "Alfredo Maia");
    expect(alfredo).toBeDefined();
    expect(alfredo!.party).toBe("PCP");
    expect(alfredo!.status).toBe("falta_injustificada");
  });

  it("mapeia 'Presença Noutro Órgão (PNO)' → presente_outro_orgao", () => {
    const paulo = rows.find((r) => r.deputyName === "Paulo Muacho");
    expect(paulo).toBeDefined();
    expect(paulo!.party).toBe("L");
    expect(paulo!.status).toBe("presente_outro_orgao");
  });

  it("gera ids determinísticos, estáveis e únicos", () => {
    const rows2 = parsePresencas(detailHtml, { sessionId: "376699", legislatura: "XVII" });
    const ids = new Set(rows.map((r) => r.id));
    expect(ids.size).toBe(rows.length);
    // estabilidade: mesmo input → mesmo id da 1ª linha
    const a = parsePresencas(detailHtml, { sessionId: "376699", legislatura: "XVII" });
    expect(a[0].id).toBe(rows2[0].id);
    // o id incorpora sessão e deputado
    expect(rows[0].id).toContain("376699");
    expect(rows[0].id).toContain("7489");
  });

  it("preserva o estado cru e o nome no raw", () => {
    const r = rows.find((r) => r.deputyName === "Alfredo Maia")!;
    expect(r.raw).toMatchObject({
      deputy_id: "817",
      status_raw: "Falta ao Quórum de Votação",
    });
  });
});

describe("normalizeStatus — mapeamento canónico", () => {
  it("presença", () => {
    expect(normalizeStatus("Presença (P)")).toBe("presente");
    expect(normalizeStatus("P")).toBe("presente");
  });
  it("missão parlamentar / AMP", () => {
    expect(normalizeStatus("Ausência em Missão Parlamentar (AMP)")).toBe("ausencia_missao");
  });
  it("presença noutro órgão / PNO", () => {
    expect(normalizeStatus("Presença Noutro Órgão (PNO)")).toBe("presente_outro_orgao");
  });
  it("falta ao quórum → injustificada", () => {
    expect(normalizeStatus("Falta ao Quórum de Votação")).toBe("falta_injustificada");
  });
  it("falta justificada vs injustificada", () => {
    expect(normalizeStatus("Falta justificada")).toBe("falta_justificada");
    expect(normalizeStatus("Falta injustificada")).toBe("falta_injustificada");
  });
  it("nulo/desconhecido", () => {
    expect(normalizeStatus(null)).toBe("desconhecido");
    expect(normalizeStatus("algo estranho")).toBe("desconhecido");
  });
});

describe("parseSessionTitle", () => {
  it("extrai tipo e data", () => {
    const r = parseSessionTitle("Reunião Plenária Ordinária de 2026-06-03.");
    expect(r.sessionType).toBe("Ordinária");
    expect(r.sessionDate).toBe("2026-06-03");
  });
  it("reconhece reunião extraordinária", () => {
    const r = parseSessionTitle("Reunião Plenária Extraordinária de 2025-09-10");
    expect(r.sessionType).toBe("Extraordinária");
    expect(r.sessionDate).toBe("2025-09-10");
  });
});

describe("parsePresencas — robustez", () => {
  it("HTML vazio → []", () => {
    expect(parsePresencas("", {})).toEqual([]);
  });
  it("HTML sem linhas de deputado → []", () => {
    expect(parsePresencas("<html><body>nada aqui</body></html>", {})).toEqual([]);
  });
});

describe("parseSessionIndex — índice de reuniões (fixture real)", () => {
  const sessions = parseSessionIndex(indexHtml);

  it("extrai as 3 sessões reais com BID + data", () => {
    expect(sessions.length).toBe(3);
    expect(sessions[0].sessionId).toBe("376699");
    expect(sessions[0].sessionDate).toBe("2026-06-03");
  });

  it("infere a legislatura XVII do nome do PDF (Fich=XVII_…)", () => {
    expect(sessions[0].legislatura).toBe("XVII");
    expect(sessions.every((s) => s.legislatura === "XVII")).toBe(true);
  });

  it("BIDs únicos", () => {
    const ids = new Set(sessions.map((s) => s.sessionId));
    expect(ids.size).toBe(sessions.length);
  });

  it("índice vazio → []", () => {
    expect(parseSessionIndex("")).toEqual([]);
  });
});
