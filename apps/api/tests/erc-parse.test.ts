/**
 * Testes do parser PURO da ERC (sem IO).
 *
 * Fixtures REAIS (CSV exportado das Google Sheets públicas do Registo de OCS da ERC,
 * https://www.erc.pt/pt/registo-de-ocs/listagem-de-registos-):
 *   - erc-tv-sample.csv    → folha de Operadores de Televisão (SIC, TVI, Sport TV)
 *                            layout: linha de título + cabeçalho + linhas de canais
 *   - erc-radio-sample.csv → folha de Operadores de Rádio (RTP)
 *                            layout diferente (mais colunas, cabeçalho noutra linha)
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseErcRegisto, ercRowId } from "../src/sources/erc/parse";
import { extractSheets } from "../src/sources/erc/connector";

const FIX = (name: string) =>
  readFileSync(join(import.meta.dir, "fixtures", name), "utf-8");

const tvCsv = FIX("erc-tv-sample.csv");
const radioCsv = FIX("erc-radio-sample.csv");

const SRC = "https://docs.google.com/spreadsheets/d/TVID/export?format=csv";

describe("parseErcRegisto — fixture real TV (SIC/TVI/Sport TV)", () => {
  const rows = parseErcRegisto(tvCsv, { mediaType: "televisao", url: SRC });

  it("produz linhas", () => {
    expect(rows.length).toBeGreaterThan(0);
  });

  it("extrai o operador SIC como role='operador'", () => {
    const sicOp = rows.find(
      (r) => r.role === "operador" && /SIC - Sociedade Independente/i.test(r.ownerName ?? ""),
    );
    expect(sicOp).toBeDefined();
    expect(sicOp!.mediaOutlet).toBe("SIC");
  });

  it("liga o canal (media_outlet) ao operador (owner_name) na mesma linha de registo", () => {
    const sicK = rows.find((r) => r.mediaOutlet === "SIC K" && r.role === "operador");
    expect(sicK).toBeDefined();
    expect(sicK!.ownerName).toBe("SIC - Sociedade Independente de Comunicação, S.A.");
  });

  it("extrai o responsável de informação como linha própria com organ", () => {
    const resp = rows.find(
      (r) =>
        r.mediaOutlet === "SIC" &&
        r.role === "responsável de informação" &&
        r.ownerName === "Bernardo Ferrão",
    );
    expect(resp).toBeDefined();
    expect(resp!.organ).toBe("Direção de Informação");
  });

  it("extrai o responsável de programação como linha própria", () => {
    const resp = rows.find(
      (r) =>
        r.mediaOutlet === "SIC" &&
        r.role === "responsável de programação" &&
        r.ownerName === "Daniel Carlos Ferreira de Oliveira",
    );
    expect(resp).toBeDefined();
    expect(resp!.organ).toBe("Direção de Programação");
  });

  it("não emite linha de responsável quando o campo é '-' ou vazio", () => {
    // SIC Caras tem RESPONSÁVEL DE INFORMAÇÃO = '-'
    const bogus = rows.find(
      (r) => r.mediaOutlet === "SIC Caras" && r.role === "responsável de informação",
    );
    expect(bogus).toBeUndefined();
  });

  it("preenche period e url", () => {
    expect(rows[0].period).toBe("registo");
    expect(rows[0].url).toBe(SRC);
  });

  it("guarda o número de registo e o tipo de media no raw", () => {
    const r = rows.find((x) => x.mediaOutlet === "SIC" && x.role === "operador")!;
    expect(r.raw["numero_registo"]).toBe("523383");
    expect(r.raw["media_type"]).toBe("televisao");
  });

  it("ids são estáveis e únicos", () => {
    const ids = new Set(rows.map((r) => r.id));
    expect(ids.size).toBe(rows.length);
    // reparse → mesmos ids
    const again = parseErcRegisto(tvCsv, { mediaType: "televisao", url: SRC });
    expect(new Set(again.map((r) => r.id))).toEqual(ids);
  });
});

describe("parseErcRegisto — fixture real Rádio (RTP, layout diferente)", () => {
  const rows = parseErcRegisto(radioCsv, { mediaType: "radio", url: SRC });

  it("produz linhas apesar do cabeçalho noutra linha e +colunas", () => {
    expect(rows.length).toBeGreaterThan(0);
  });

  it("extrai o operador RTP", () => {
    const op = rows.find(
      (r) => r.role === "operador" && /Rádio e Televisão de Portugal/i.test(r.ownerName ?? ""),
    );
    expect(op).toBeDefined();
  });

  it("usa 'SERVIÇO DE PROGRAMAS DE RÁDIO' como media_outlet", () => {
    const ant1 = rows.find((r) => r.mediaOutlet === "RTP Antena 1");
    expect(ant1).toBeDefined();
  });
});

describe("parseErcRegisto — fixture real Publicações Periódicas (EDITOR/DIRETOR/PROP)", () => {
  const rows = parseErcRegisto(FIX("erc-periodicas-sample.csv"), {
    mediaType: "publicacao-periodica",
    url: SRC,
  });

  it("produz linhas", () => {
    expect(rows.length).toBeGreaterThan(0);
  });

  it("usa a DENOMINAÇÃO como media_outlet (a publicação)", () => {
    const elvas = rows.find((r) => r.mediaOutlet === "Linhas de Elvas");
    expect(elvas).toBeDefined();
  });

  it("extrai a proprietária (NOME / DESIGNAÇÃO SOCIAL PROP) como role='proprietário'", () => {
    const prop = rows.find(
      (r) => r.mediaOutlet === "Voz de Lamego" && r.role === "proprietário",
    );
    expect(prop).toBeDefined();
    expect(prop!.ownerName).toBe("Fundação Vox Lamacensis");
  });

  it("extrai o DIRETOR como role='diretor'", () => {
    const dir = rows.find(
      (r) => r.mediaOutlet === "Voz de Lamego" && r.role === "diretor",
    );
    expect(dir).toBeDefined();
    expect(dir!.ownerName).toBe("Manuel Pereira Gonçalves");
    expect(dir!.organ).toBe("Direção Editorial");
  });
});

describe("parseErcRegisto — fixture real VOD (OPERADOR + SAP + catálogo)", () => {
  const rows = parseErcRegisto(FIX("erc-vod-sample.csv"), { mediaType: "vod", url: SRC });

  it("liga DESIGNAÇÃO DO SAP (outlet) ao OPERADOR", () => {
    const opto = rows.find((r) => r.mediaOutlet === "Opto" && r.role === "operador");
    expect(opto).toBeDefined();
    expect(opto!.ownerName).toMatch(/Sic-Sociedade Independente/i);
  });

  it("extrai o RESPONSÁVEL PELO CATÁLOGO como responsável de programação", () => {
    const resp = rows.find(
      (r) => r.mediaOutlet === "Opto" && r.role === "responsável de programação",
    );
    expect(resp).toBeDefined();
    expect(resp!.ownerName).toBe("Vanessa Fino Tierno");
  });
});

describe("parseErcRegisto — fixture real Comunidades (Proprietário + Titularidade)", () => {
  const rows = parseErcRegisto(FIX("erc-comunidades-sample.csv"), {
    mediaType: "comunidades",
    url: SRC,
  });

  it("usa OCS como media_outlet", () => {
    const cm = rows.find((r) => r.mediaOutlet === "Correio da Manhã Canadá");
    expect(cm).toBeDefined();
  });

  it("extrai o Proprietário como role='proprietário'", () => {
    const prop = rows.find(
      (r) => r.mediaOutlet === "Correio da Manhã Canadá" && r.role === "proprietário",
    );
    expect(prop).toBeDefined();
    expect(prop!.ownerName).toMatch(/Universal Promotions/i);
  });

  it("extrai os titulares de 'Titularidade das participações' como role='titular'", () => {
    const titulares = rows.filter(
      (r) => r.mediaOutlet === "Portugal Post (PT Post)" && r.role === "titular",
    );
    // "Tiago Cabral Pinto Pais; Liz..." → ≥1 titular separado por ';'
    expect(titulares.length).toBeGreaterThanOrEqual(1);
    expect(titulares.some((t) => /Tiago Cabral Pinto Pais/i.test(t.ownerName ?? ""))).toBe(true);
  });
});

describe("parseErcRegisto — robustez", () => {
  it("devolve [] para CSV vazio", () => {
    expect(parseErcRegisto("", { mediaType: "x", url: SRC })).toEqual([]);
  });

  it("devolve [] para CSV sem cabeçalho reconhecível", () => {
    expect(parseErcRegisto("foo,bar\n1,2\n", { mediaType: "x", url: SRC })).toEqual([]);
  });

  it("não rebenta com aspas e vírgulas dentro de campos", () => {
    const csv =
      `NÚMERO DE REGISTO,DESIGNAÇÃO SOCIAL OPERADOR,NOME DE SERVIÇO DE PROGRAMAS\n` +
      `999,"ACME, S.A.","Canal ""X"""\n`;
    const rows = parseErcRegisto(csv, { mediaType: "x", url: SRC });
    const op = rows.find((r) => r.role === "operador");
    expect(op!.ownerName).toBe("ACME, S.A.");
    expect(op!.mediaOutlet).toBe('Canal "X"');
  });
});

describe("ercRowId — determinístico", () => {
  it("mesmo input → mesmo id", () => {
    const a = ercRowId("televisao", "523383", "SIC", "operador", "SIC - ...");
    const b = ercRowId("televisao", "523383", "SIC", "operador", "SIC - ...");
    expect(a).toBe(b);
    expect(a.startsWith("erc:")).toBe(true);
  });

  it("inputs diferentes → ids diferentes", () => {
    const a = ercRowId("televisao", "523383", "SIC", "operador", "X");
    const b = ercRowId("televisao", "523383", "SIC", "responsável de informação", "Y");
    expect(a).not.toBe(b);
  });
});

// ── extractSheets (conector, puro sobre HTML) — fixture real da listagem ──────

describe("extractSheets — fixture real da página de listagem da ERC", () => {
  const html = FIX("erc-listagem-sample.html");
  const sheets = extractSheets(html);

  it("encontra as 9 folhas de registo de OCS", () => {
    expect(sheets.length).toBe(9);
  });

  it("deriva media_type a partir do rótulo (TV, rádio, imprensa)", () => {
    const types = new Set(sheets.map((s) => s.mediaType));
    expect(types.has("televisao")).toBe(true);
    expect(types.has("radio")).toBe(true);
    expect(types.has("imprensa")).toBe(true);
  });

  it("constrói o URL de export CSV", () => {
    expect(sheets[0].csvUrl).toMatch(
      /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[^/]+\/export\?format=csv$/,
    );
  });

  it("não duplica sheetIds", () => {
    const ids = sheets.map((s) => s.sheetId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
