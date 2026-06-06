/**
 * Testes do parser PURO do conector DGSI (acórdãos) — sem DB, sem rede.
 * Cobre: parseAcordaos, parseAcordaoDoc, classifyCrimes.
 *
 * Fixtures REAIS capturadas em 2026-06-05 da pesquisa full-text do DGSI:
 *   - dgsi-stj-search-sample.html → resultados `?SearchView` do STJ
 *     (Query="corrupção OR peculato", SearchMax=8), tabela Domino
 *     [ícone] | SESSÃO (MM/DD/YYYY) | PROCESSO (link) | RELATOR | DESCRITOR (<br>)
 *   - dgsi-trl-search-sample.html → idem para o Tribunal da Relação de Lisboa
 *   - dgsi-stj-doc-sample.html    → documento individual (?OpenDocument),
 *     servido em ISO-8859-1, com campos "Sumário :", "Data do Acórdão:" etc.
 *
 * Uso: bun test apps/api/tests/jurisprudence.test.ts
 */

import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  parseAcordaos,
  parseAcordaoDoc,
  classifyCrimes,
  searchUrl,
  COURTS,
} from "../src/sources/dgsi/acordaos";

const FIX = (name: string) =>
  readFileSync(join(import.meta.dir, "fixtures", name));

// A página de pesquisa é UTF-8; o documento individual é ISO-8859-1.
const stjSearch = FIX("dgsi-stj-search-sample.html").toString("utf-8");
const trlSearch = FIX("dgsi-trl-search-sample.html").toString("utf-8");
const stjDoc = FIX("dgsi-stj-doc-sample.html").toString("latin1");

// ─── parseAcordaos — fixture REAL STJ ──────────────────────────────────────────

describe("parseAcordaos — fixture real STJ (?SearchView)", () => {
  const records = parseAcordaos(stjSearch, "STJ");

  it("extrai os 8 acórdãos da página de resultados", () => {
    expect(records.length).toBe(8);
  });

  it("primeiro registo tem o nº de processo correto", () => {
    expect(records[0].processNum).toBe("047817");
  });

  it("converte a data MM/DD/YYYY do Domino para ISO YYYY-MM-DD", () => {
    // SESSÃO mostrada "06/07/1995" = Junho 7, 1995 (confirmado pelo docId SJ19950607...)
    expect(records[0].date).toBe("1995-06-07");
  });

  it("trata corretamente data com dia > 12 (DD/MM ambíguo)", () => {
    // "02/13/1986" → mês 02, dia 13
    expect(records[1].processNum).toBe("038212");
    expect(records[1].date).toBe("1986-02-13");
  });

  it("extrai os descritores separados por <br> como array", () => {
    expect(records[0].descriptors).toContain("CORRUPÇÃO ACTIVA");
    expect(records[0].descriptors).toContain("CORRUPÇÃO PASSIVA PARA ACTO ILÍCITO");
  });

  it("extrai o relator", () => {
    expect(records[0].relator).toBe("HERCULANO LIMA");
  });

  it("constrói o URL absoluto do documento (?OpenDocument)", () => {
    expect(records[0].url).toMatch(/^https:\/\/www\.dgsi\.pt\/jstj\.nsf\//);
    expect(records[0].url).toContain("?OpenDocument");
  });

  it("o id é estável, contém o tribunal e o docId (UNID Domino)", () => {
    expect(records[0].id).toBe("STJ:33f07b54128e417c802568fc003ae274");
  });

  it("classifica os crime_tags a partir dos descritores", () => {
    expect(records[0].crimeTags).toContain("corrupção");
    // 2º acórdão (FURTO QUALIFICADO / PECULATO / ...)
    expect(records[1].crimeTags).toContain("peculato");
  });

  it("ids são únicos no conjunto de resultados", () => {
    const ids = new Set(records.map((r) => r.id));
    expect(ids.size).toBe(records.length);
  });

  it("reparse → mesmos ids (determinístico)", () => {
    const again = parseAcordaos(stjSearch, "STJ");
    expect(new Set(again.map((r) => r.id))).toEqual(new Set(records.map((r) => r.id)));
  });
});

// ─── parseAcordaos — fixture REAL TR Lisboa (mesma estrutura, outra base) ───────

describe("parseAcordaos — fixture real TRL (Relação de Lisboa)", () => {
  const records = parseAcordaos(trlSearch, "TRL");

  it("produz registos", () => {
    expect(records.length).toBeGreaterThan(0);
  });

  it("o tribunal é propagado para o id e para o campo court", () => {
    expect(records[0].court).toBe("TRL");
    expect(records[0].id).toMatch(/^TRL:/);
  });

  it("cada registo tem nº de processo e URL", () => {
    for (const r of records) {
      expect(r.processNum.length).toBeGreaterThan(0);
      expect(r.url).toMatch(/^https:\/\/www\.dgsi\.pt\/jtrl\.nsf\//);
    }
  });

  it("pelo menos um acórdão é classificado como corrupção", () => {
    expect(records.some((r) => r.crimeTags.includes("corrupção"))).toBe(true);
  });
});

// ─── parseAcordaos — robustez ──────────────────────────────────────────────────

describe("parseAcordaos — robustez", () => {
  it("HTML vazio devolve []", () => {
    expect(parseAcordaos("", "STJ")).toEqual([]);
  });

  it("HTML sem documentos devolve []", () => {
    expect(parseAcordaos("<html><body>sem resultados</body></html>", "STJ")).toEqual([]);
  });

  it("ignora linhas sem link ?OpenDocument", () => {
    const html = `<table><tr><td>06/07/1995</td><td>nada</td></tr></table>`;
    expect(parseAcordaos(html, "STJ")).toEqual([]);
  });
});

// ─── parseAcordaoDoc — fixture REAL documento individual (ISO-8859-1) ───────────

describe("parseAcordaoDoc — fixture real documento STJ (sumário)", () => {
  const doc = parseAcordaoDoc(stjDoc);

  it("extrai o sumário do acórdão", () => {
    expect(doc.summary).toBeTruthy();
    expect(doc.summary!.length).toBeGreaterThan(50);
    expect(doc.summary!.toLowerCase()).toContain("corrupção");
  });

  it("extrai a data do acórdão em ISO", () => {
    expect(doc.date).toBe("1995-06-07");
  });

  it("extrai descritores do documento", () => {
    expect(doc.descriptors.some((d) => /CORRUP/i.test(d))).toBe(true);
  });

  it("não inclui o rótulo 'Decisão' dentro do sumário", () => {
    expect(doc.summary).not.toMatch(/Decis[ãa]o\s*:/);
  });
});

// ─── searchUrl / COURTS — configuração dos tribunais ───────────────────────────

describe("searchUrl + COURTS", () => {
  it("os 6 tribunais (STJ + 5 Relações) estão configurados", () => {
    expect(Object.keys(COURTS).sort()).toEqual(
      ["STJ", "TRC", "TRE", "TRG", "TRL", "TRP"].sort(),
    );
  });

  it("constrói o URL de pesquisa full-text por tribunal com o viewId correto", () => {
    const url = searchUrl("STJ", "corrupção", 10);
    expect(url).toContain("/jstj.nsf/954f0ce6ad9dd8b980256b5f003fa814");
    expect(url).toContain("?SearchView&Query=");
    expect(url).toContain("SearchMax=10");
  });

  it("lança para tribunal desconhecido", () => {
    expect(() => searchUrl("XXX")).toThrow();
  });
});

// ─── classifyCrimes ────────────────────────────────────────────────────────────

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
    expect(classifyCrimes("tráfico de influência em negócio público")).toContain(
      "tráfico de influência",
    );
  });

  it("deteta branqueamento", () => {
    expect(classifyCrimes("branqueamento de capitais")).toContain("branqueamento");
  });

  it("múltiplos crimes no mesmo texto", () => {
    const tags = classifyCrimes("corrupção e peculato e fraude");
    expect(tags).toContain("corrupção");
    expect(tags).toContain("peculato");
    expect(tags).toContain("fraude");
  });

  it("texto sem crimes devolve []", () => {
    expect(classifyCrimes("acórdão de direito civil sobre arrendamento")).toEqual([]);
  });

  it("string vazia devolve []", () => {
    expect(classifyCrimes("")).toEqual([]);
  });

  it("é case-insensitive", () => {
    expect(classifyCrimes("CORRUPÇÃO PASSIVA")).toContain("corrupção");
  });
});
