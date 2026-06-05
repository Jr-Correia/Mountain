/**
 * Testes do parser PURO da DGERT (sem IO).
 *
 * Fixture REAL: dgert-list-sample.json — captura LIVE (2026-06-05) de uma página
 *   da API BI TableReport do portal de pesquisa de entidades certificadas DGERT:
 *     GET https://grp-2i3n08-api.platform.masterlink.pt/bi/tablereport/9336/17219/0
 *         ?page=1&rpp=12   (header X-Client-ID: dgert-ctx)
 *   12 entidades reais (100% Genial, 1013 LDA, 2045 Empresa de Segurança, …) com
 *   colunas NIPC / Denominação social / Designação comercial / Morada / Localidade /
 *   Código Postal / Concelho / Distrito / Contactos (HTML) / Áreas de educação.
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseDgertPage, mapColumns, type BiTableReport } from "../src/sources/dgert/parse";

const FIX = (name: string): BiTableReport =>
  JSON.parse(readFileSync(join(import.meta.dir, "fixtures", name), "utf-8"));

const report = FIX("dgert-list-sample.json");
const URL = "https://balcao.dgert.gov.pt/certifica/processo-de-certificacao1/portal-certifica-entidades-certificadas-dgert";

describe("mapColumns — cabeçalho real do report 9336", () => {
  const cols = mapColumns(report.header);

  it("mapeia NIPC, Denominação, Designação e Áreas por título", () => {
    expect(cols.nif).toBe("n0C100");
    expect(cols.name).toBe("n0C101");
    expect(cols.designacao).toBe("n0C102");
    expect(cols.areas).toBe("n0C105");
  });

  it("mapeia os campos de morada/contactos", () => {
    expect(cols.morada).toBe("n0C112");
    expect(cols.distrito).toBe("n0C114");
    expect(cols.contactos).toBe("n0C118");
  });
});

describe("parseDgertPage — fixture real (12 entidades)", () => {
  const rows = parseDgertPage(report, { url: URL });

  it("parseia todas as 12 linhas", () => {
    expect(rows.length).toBe(12);
  });

  it("extrai NIPC normalizado a 9 dígitos como nif", () => {
    const genial = rows.find((r) => r.name?.startsWith("100% Genial"));
    expect(genial).toBeDefined();
    expect(genial!.nif).toBe("509889824");
  });

  it("constrói o id determinístico a partir do NIF", () => {
    const genial = rows.find((r) => r.nif === "509889824");
    expect(genial!.id).toBe("dgert:509889824");
  });

  it("certifier='DGERT' e status='certificada' por omissão", () => {
    expect(rows.every((r) => r.certifier === "DGERT")).toBe(true);
    expect(rows.every((r) => r.status === "certificada")).toBe(true);
  });

  it("certifiedSince é null (não exposto pela lista pública)", () => {
    expect(rows.every((r) => r.certifiedSince === null)).toBe(true);
  });

  it("divide as áreas CNAEF num array de códigos de 3 dígitos", () => {
    const genial = rows.find((r) => r.nif === "509889824")!;
    // fonte: " 090,146,213,341,345,347,482,541,582,621,729,761,762,811,840,862"
    expect(genial.areas).toContain("090");
    expect(genial.areas).toContain("862");
    expect(genial.areas!.length).toBe(16);
    // ordenado e sem duplicados
    expect(genial.areas).toEqual([...genial.areas!].sort());
  });

  it("preserva o zero à esquerda no código de área (090, não 90)", () => {
    const insoul = rows.find((r) => r.nif === "514370165")!; // "11 ND" → área única "090"
    expect(insoul.areas).toEqual(["090"]);
  });

  it("aceita designação comercial vazia (2045 - Empresa de Segurança)", () => {
    const seg = rows.find((r) => r.nif === "502332905")!;
    expect(seg.name).toBe("2045 - Empresa de Segurança S.A.");
    expect(seg.raw["designacao_comercial"]).toBeNull();
  });

  it("limpa o HTML do campo Contactos para o raw", () => {
    const genial = rows.find((r) => r.nif === "509889824")!;
    const contactos = genial.raw["contactos"] as string;
    expect(contactos).not.toContain("<");
    expect(contactos).toContain("962800603");
  });

  it("guarda distrito/concelho/morada no raw para enriquecimento", () => {
    const genial = rows.find((r) => r.nif === "509889824")!;
    expect(genial.raw["distrito"]).toBe("Évora");
    expect(genial.raw["concelho"]).toBe("Montemor-o-Novo");
    expect(genial.raw["localidade"]).toBe("Santiago do Escoural");
  });

  it("preenche a url de origem", () => {
    expect(rows.every((r) => r.url === URL)).toBe(true);
  });

  it("ids são estáveis e únicos; reparse → mesmos ids", () => {
    const ids = new Set(rows.map((r) => r.id));
    expect(ids.size).toBe(rows.length);
    const again = parseDgertPage(report, { url: URL });
    expect(new Set(again.map((r) => r.id))).toEqual(ids);
  });
});

describe("parseDgertPage — robustez", () => {
  it("devolve [] para report vazio", () => {
    expect(parseDgertPage({ header: [], data: [] }, { url: URL })).toEqual([]);
    expect(parseDgertPage({} as BiTableReport, { url: URL })).toEqual([]);
  });

  it("devolve [] quando não há coluna de NIPC nem de nome", () => {
    const bogus: BiTableReport = {
      header: [{ title: "Foo", dataField: "x" }],
      data: [{ x: "bar" }],
    };
    expect(parseDgertPage(bogus, { url: URL })).toEqual([]);
  });

  it("ignora linhas sem NIPC nem nome", () => {
    const rep: BiTableReport = {
      header: report.header,
      data: [{ linha: 1, n0C100: "", n0C101: "" }, ...report.data!.slice(0, 1)],
    };
    const rows = parseDgertPage(rep, { url: URL });
    expect(rows.length).toBe(1);
  });

  it("NIPC inválido (≠9 dígitos) → nif null mas mantém a entidade pelo nome", () => {
    const rep: BiTableReport = {
      header: report.header,
      data: [{ linha: 77, n0C100: "12345", n0C101: "Entidade Sem NIF Válido" }],
    };
    const rows = parseDgertPage(rep, { url: URL });
    expect(rows.length).toBe(1);
    expect(rows[0].nif).toBeNull();
    expect(rows[0].id).toBe("dgert:row-77");
  });
});
