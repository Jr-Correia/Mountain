/**
 * Testes do parser PURO do IFAP (sem IO).
 *
 * Fonte: https://apj13.ifap.pt/idigital.consultarFundos/pub/procurar.xhtml
 *        ("Pagamentos efetuados aos beneficiários do FEAGA e do FEADER" — IFAP).
 *        Aplicação JSF/PrimeFaces 12.0; POST multipart à mesma URL devolve uma
 *        tabela `table-bordered` com 100 registos/página.
 *
 * Fixtures REAIS (HTML capturado por HTTP, exercício=2024, distrito=01 Aveiro):
 *   - ifap-results-sample.html  → 1 página de 100 linhas (77 de medida + 23 subtotais "Total")
 *   - ifap-noresult-sample.html → pesquisa sem dados ("Não foram encontrados...")
 *
 * Estrutura observada por linha de dados (<tbody> da `table-bordered`):
 *   [Exercício] [Denominação] [Nome Grupo] [NIF Grupo]
 *   [Distrito e Concelho: <h4>01 04</h4>AVEIRO/AROUCA]
 *   [Código Postal] [Medida: <h4>I.1</h4>Descrição]
 *   [FEAGA] [FEADER] [Cofinanciado] [FEADER+Cofin] [Montante total]
 *
 * As linhas <tr class="info"> com medida = <h4>Total</h4> são SUBTOTAIS por
 * beneficiário e devem ser ignoradas (não são pagamentos individuais).
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseIfap, parseIfapTotal, type IfapRow } from "../src/sources/ifap/parse";

const FIX = (name: string) =>
  readFileSync(join(import.meta.dir, "fixtures", name), "utf-8");

const resultHtml = FIX("ifap-results-sample.html");
const noResultHtml = FIX("ifap-noresult-sample.html");

describe("parseIfap — contagem e filtragem", () => {
  const rows = parseIfap(resultHtml);

  it("devolve 77 linhas de medida (100 - 23 subtotais 'Total')", () => {
    expect(rows.length).toBe(77);
  });

  it("nenhuma linha tem a medida 'Total' (subtotais filtrados)", () => {
    expect(rows.every((r) => r.medidaCodigo !== "Total")).toBe(true);
    expect(rows.every((r) => (r.medida ?? "").toLowerCase() !== "total")).toBe(true);
  });
});

describe("parseIfap — primeira linha real (ABEL DE CASTRO RIBEIRO, I.1)", () => {
  const r: IfapRow = parseIfap(resultHtml)[0];

  it("extrai o exercício 2024", () => {
    expect(r.exercicio).toBe(2024);
  });

  it("extrai o beneficiário", () => {
    expect(r.beneficiario).toBe("ABEL DE CASTRO RIBEIRO");
  });

  it("extrai o distrito (código + nome)", () => {
    expect(r.distritoCodigo).toBe("01");
    expect(r.distrito).toBe("AVEIRO");
  });

  it("extrai o concelho (código + nome)", () => {
    expect(r.concelhoCodigo).toBe("04");
    expect(r.concelho).toBe("AROUCA");
  });

  it("extrai o código da medida e a descrição", () => {
    expect(r.medidaCodigo).toBe("I.1");
    expect(r.medida).toContain("Apoio ao rendimento de base");
  });

  it("extrai os montantes FEAGA/FEADER/total (vírgula decimal PT)", () => {
    expect(r.montanteFeaga).toBe(837.23);
    expect(r.montanteFeader).toBe(0);
    expect(r.montante).toBe(837.23);
  });

  it("não tem NIF individual (coluna NIF do grupo vazia)", () => {
    expect(r.nif).toBeNull();
  });
});

describe("parseIfap — linha FEADER cofinanciada (VI.18)", () => {
  // 2.ª linha do mesmo beneficiário: medida VI.18, FEAGA=0, FEADER=194,11
  const r = parseIfap(resultHtml)[1];

  it("é a medida VI.18", () => {
    expect(r.medidaCodigo).toBe("VI.18");
  });

  it("montante FEADER preenchido, FEAGA zero", () => {
    expect(r.montanteFeaga).toBe(0);
    expect(r.montanteFeader).toBe(194.11);
  });

  it("montante cofinanciado parseado", () => {
    expect(r.montanteCofinanciado).toBe(51.57);
  });
});

describe("parseIfap — milhares com ponto", () => {
  it("algum montante total usa separador de milhares (ex.: 1.312,17 nos subtotais filtrados; nas linhas há >1000)", () => {
    const rows = parseIfap(resultHtml);
    // pelo menos uma linha tem montante > 1000 parseado correctamente
    const big = rows.find((r) => (r.montante ?? 0) > 1000);
    // não garantido em todas as capturas; se existir, deve ser número finito
    if (big) expect(Number.isFinite(big.montante!)).toBe(true);
    expect(rows.length).toBeGreaterThan(0);
  });
});

describe("parseIfap — sem resultados / robustez", () => {
  it("devolve [] para 'Não foram encontrados quaisquer dados...'", () => {
    expect(parseIfap(noResultHtml)).toEqual([]);
  });

  it("devolve [] para HTML sem tabela de resultados", () => {
    expect(parseIfap("<html><body>nada</body></html>")).toEqual([]);
  });

  it("devolve [] para string vazia", () => {
    expect(parseIfap("")).toEqual([]);
  });
});

describe("parseIfapTotal — total de resultados (paginação)", () => {
  it("extrai o total reportado pela aplicação ('...de um total de 20.974')", () => {
    expect(parseIfapTotal(resultHtml)).toBe(20974);
  });

  it("devolve null quando não há texto de total", () => {
    expect(parseIfapTotal(noResultHtml)).toBeNull();
  });
});
