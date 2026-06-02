/**
 * Testes unitários — sem DB, sem rede.
 * Cobre: parseAcordaos, classifyCrimes.
 * Uso: bun test apps/api/tests/jurisprudence.test.ts
 */

import { describe, it, expect } from "bun:test";
import { parseAcordaos, classifyCrimes } from "../src/sources/dgsi/acordaos";

// ─── Fixture HTML mínimo ───────────────────────────────────────────────────────
// Simula uma página de resultados do DGSI (Lotus Domino).
// Dois acórdãos: um com corrupção, outro com peculato.

const FIXTURE_HTML = `
<!DOCTYPE html>
<html>
<body>
<table>
  <tr>
    <td><a href="/jstj.nsf/0/ABC123?OpenDocument">05/2021.T8LSB.S1</a></td>
    <td>15-03-2022</td>
    <td>Corrupção activa;Funcionário público;Pena suspensa</td>
    <td>O arguido foi condenado por corrupção activa no exercício de funções públicas, nos termos do artigo 373.º do Código Penal.</td>
  </tr>
  <tr>
    <td><a href="/jstj.nsf/0/DEF456?OpenDocument">123/2020.1TRLSB.S1</a></td>
    <td>20/06/2021</td>
    <td>Peculato;Administração pública;Reincidência</td>
    <td>Acórdão de peculato em contexto de administração pública, com pena de prisão efectiva por reincidência do arguido.</td>
  </tr>
  <tr>
    <!-- linha sem link válido — deve ser ignorada -->
    <td>Texto sem processo</td>
    <td>01-01-2023</td>
  </tr>
</table>
</body>
</html>
`;

// ─── Testes parseAcordaos ──────────────────────────────────────────────────────

describe("parseAcordaos", () => {
  it("extrai dois registos do fixture", () => {
    const records = parseAcordaos(FIXTURE_HTML, "STJ");
    expect(records.length).toBe(2);
  });

  it("primeiro registo tem processNum correto", () => {
    const [r] = parseAcordaos(FIXTURE_HTML, "STJ");
    expect(r.processNum).toBe("05/2021.T8LSB.S1");
  });

  it("data é normalizada para YYYY-MM-DD", () => {
    const [r] = parseAcordaos(FIXTURE_HTML, "STJ");
    expect(r.date).toBe("2022-03-15");
  });

  it("segundo registo tem data DD/MM/YYYY convertida", () => {
    const records = parseAcordaos(FIXTURE_HTML, "STJ");
    expect(records[1].date).toBe("2021-06-20");
  });

  it("descritores extraídos como array", () => {
    const [r] = parseAcordaos(FIXTURE_HTML, "STJ");
    expect(r.descriptors).toContain("Corrupção activa");
    expect(r.descriptors).toContain("Funcionário público");
  });

  it("URL absoluta construída corretamente", () => {
    const [r] = parseAcordaos(FIXTURE_HTML, "STJ");
    expect(r.url).toMatch(/^https:\/\/www\.dgsi\.pt/);
    expect(r.url).toContain("ABC123");
  });

  it("id é estável e contém o tribunal", () => {
    const [r] = parseAcordaos(FIXTURE_HTML, "STJ");
    expect(r.id).toMatch(/^STJ:/);
  });

  it("linha sem link válido é ignorada (3 trs, 2 resultados)", () => {
    const records = parseAcordaos(FIXTURE_HTML, "STJ");
    expect(records.length).toBe(2);
  });

  it("HTML vazio devolve array vazio", () => {
    expect(parseAcordaos("", "STJ")).toEqual([]);
  });

  it("HTML sem <tr> devolve array vazio", () => {
    expect(parseAcordaos("<html><body>sem tabela</body></html>", "STJ")).toEqual([]);
  });
});

// ─── Testes classifyCrimes ─────────────────────────────────────────────────────

describe("classifyCrimes", () => {
  it("deteta corrupção", () => {
    expect(classifyCrimes("condenado por corrupção activa")).toContain("corrupção");
  });

  it("deteta peculato", () => {
    expect(classifyCrimes("crime de peculato por funcionário")).toContain("peculato");
  });

  it("deteta prevaricação", () => {
    expect(classifyCrimes("arguido por prevaricação grave")).toContain("prevaricação");
  });

  it("deteta tráfico de influência", () => {
    expect(classifyCrimes("tráfico de influência em negócio público")).toContain("tráfico de influência");
  });

  it("deteta branqueamento", () => {
    expect(classifyCrimes("branqueamento de capitais")).toContain("branqueamento");
  });

  it("deteta abuso de poder", () => {
    expect(classifyCrimes("acusado de abuso de poder")).toContain("abuso de poder");
  });

  it("deteta fraude", () => {
    expect(classifyCrimes("caso de fraude fiscal")).toContain("fraude");
  });

  it("múltiplos crimes no mesmo texto", () => {
    const tags = classifyCrimes("corrupção e peculato e fraude");
    expect(tags).toContain("corrupção");
    expect(tags).toContain("peculato");
    expect(tags).toContain("fraude");
  });

  it("texto sem crimes devolve array vazio", () => {
    expect(classifyCrimes("acórdão de direito civil sobre arrendamento")).toEqual([]);
  });

  it("string vazia devolve array vazio", () => {
    expect(classifyCrimes("")).toEqual([]);
  });

  it("classificação é case-insensitive (CORRUPÇÃO maiúsculas)", () => {
    expect(classifyCrimes("CORRUPÇÃO PASSIVA")).toContain("corrupção");
  });

  it("crime tags no fixture são atribuídos aos acórdãos corretos", () => {
    const records = parseAcordaos(FIXTURE_HTML, "STJ");
    // Primeiro acórdão: corrupção
    expect(records[0].crimeTags).toContain("corrupção");
    // Segundo acórdão: peculato
    expect(records[1].crimeTags).toContain("peculato");
  });
});
