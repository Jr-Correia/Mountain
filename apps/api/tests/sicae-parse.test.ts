/**
 * Testes do parser PURO do SICAE (sem IO).
 * Fixtures REAIS (HTML obtido por HTTP de www.sicae.pt/Consulta.aspx):
 *   - sicae-result-sample.html   → NIPC 500697256 (EDP, S.A.) com 1 principal + 2 secundários
 *   - sicae-noresult-sample.html → pesquisa sem dados ("Não existem dados…")
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSicae } from "../src/sources/sicae/parse";

const FIX = (name: string) =>
  readFileSync(join(import.meta.dir, "fixtures", name), "utf-8");

const resultHtml = FIX("sicae-result-sample.html");
const noResultHtml = FIX("sicae-noresult-sample.html");

describe("parseSicae — fixture real EDP (500697256)", () => {
  const r = parseSicae(resultHtml, "500697256");

  it("devolve um resultado (não null)", () => {
    expect(r).not.toBeNull();
  });

  it("extrai o NIF correto da grid", () => {
    expect(r!.nif).toBe("500697256");
  });

  it("extrai a firma", () => {
    expect(r!.firma).toBe("EDP, S.A.");
  });

  it("extrai o CAE principal 70100", () => {
    expect(r!.caePrincipal).toBe("70100");
  });

  it("extrai os CAEs secundários 55206 e 58130", () => {
    expect(r!.caeSecundarios).toEqual(["55206", "58130"]);
  });

  it("o principal não aparece nos secundários", () => {
    expect(r!.caeSecundarios).not.toContain(r!.caePrincipal);
  });
});

describe("parseSicae — sem resultados", () => {
  it("devolve null para 'Não existem dados para o critério...'", () => {
    expect(parseSicae(noResultHtml, "999999990")).toBeNull();
  });
});

describe("parseSicae — robustez", () => {
  it("devolve null para HTML sem grid", () => {
    expect(parseSicae("<html><body>nada aqui</body></html>", "500697256")).toBeNull();
  });

  it("devolve null para string vazia", () => {
    expect(parseSicae("", "500697256")).toBeNull();
  });

  it("usa o NIF pesquisado quando a célula NIPC vem vazia", () => {
    const html = `
      <table id="ctl00_MainContent_ConsultaDataGrid">
        <tr class="gridHeader"><td>NIPC</td><td>Firma</td><td>CAE Principal</td><td>CAEs Secundários</td></tr>
        <tr>
          <td>&nbsp;</td>
          <td class="upperFirma"><div title="ENTIDADE X LDA">ENTIDADE X LDA</div></td>
          <td><div title="x">62010</div></td>
          <td class="centerCae"><div title="y">63110</div></td>
        </tr>
      </table>`;
    const r = parseSicae(html, "501234567");
    expect(r).not.toBeNull();
    expect(r!.nif).toBe("501234567");
    expect(r!.caePrincipal).toBe("62010");
    expect(r!.caeSecundarios).toEqual(["63110"]);
  });

  it("entidade só com CAE principal (sem secundários)", () => {
    const html = `
      <table id="ctl00_MainContent_ConsultaDataGrid">
        <tr class="gridHeader"><td>NIPC</td><td>Firma</td><td>CAE Principal</td><td>CAEs Secundários</td></tr>
        <tr>
          <td>500000001</td>
          <td class="upperFirma"><div title="SO PRINCIPAL LDA">SO PRINCIPAL LDA</div></td>
          <td><div title="x">46900</div></td>
          <td class="centerCae"><div title=""></div></td>
        </tr>
      </table>`;
    const r = parseSicae(html);
    expect(r).not.toBeNull();
    expect(r!.nif).toBe("500000001");
    expect(r!.caePrincipal).toBe("46900");
    expect(r!.caeSecundarios).toEqual([]);
  });
});
