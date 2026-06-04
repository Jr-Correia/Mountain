/**
 * Testa parseIneCatalog com fixture embutido — sem rede, sem DB.
 * O parser é puro (regex sobre XML) e deve extrair campos concretos.
 */

import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseIneCatalog } from "../src/sources/ine/catalog-parse";

const FIXTURE_XML = readFileSync(
  join(import.meta.dir, "fixtures/ine-catalog-sample.xml"),
  "utf-8",
);

describe("parseIneCatalog", () => {
  const entries = parseIneCatalog(FIXTURE_XML);

  it("devolve exatamente 5 entradas (o MALFORMED é ignorado)", () => {
    expect(entries.length).toBe(5);
  });

  it("primeira entrada: varcd correto", () => {
    const e = entries.find((x) => x.varcd === "0001461");
    expect(e).toBeDefined();
  });

  it("primeira entrada: theme extraído do CDATA", () => {
    const e = entries.find((x) => x.varcd === "0001461")!;
    expect(e.theme).toBe("Agricultura, floresta e pescas");
  });

  it("primeira entrada: subtheme correto", () => {
    const e = entries.find((x) => x.varcd === "0001461")!;
    expect(e.subtheme).toBe("Produção vegetal");
  });

  it("primeira entrada: title inclui unidade", () => {
    const e = entries.find((x) => x.varcd === "0001461")!;
    expect(e.title).toContain("Árvores de fruto");
    expect(e.title).toContain("N.º");
  });

  it("primeira entrada: geoLevel = NUTS II", () => {
    const e = entries.find((x) => x.varcd === "0001461")!;
    expect(e.geoLevel).toBe("NUTS II");
  });

  it("primeira entrada: periodicity trimado", () => {
    const e = entries.find((x) => x.varcd === "0001461")!;
    expect(e.periodicity).toBe("Anual");
  });

  it("primeira entrada: lastPeriod correto (S7A2025)", () => {
    const e = entries.find((x) => x.varcd === "0001461")!;
    expect(e.lastPeriod).toBe("S7A2025");
  });

  it("primeira entrada: updatedDate como string ISO", () => {
    const e = entries.find((x) => x.varcd === "0001461")!;
    expect(e.updatedDate).toBe("2025-10-28");
  });

  it("primeira entrada: jsonDatasetUrl trim e correto", () => {
    const e = entries.find((x) => x.varcd === "0001461")!;
    expect(e.jsonDatasetUrl).toBe(
      "https://www.ine.pt/ine/json_indicador/pindica.jsp?op=2&varcd=0001461&lang=PT",
    );
  });

  it("segunda entrada (multi-theme): usa o primeiro theme", () => {
    const e = entries.find((x) => x.varcd === "0007229")!;
    expect(e.theme).toBe("Comércio internacional");
  });

  it("segunda entrada: jsonDatasetUrl contém varcd=0007229", () => {
    const e = entries.find((x) => x.varcd === "0007229")!;
    expect(e.jsonDatasetUrl).toContain("varcd=0007229");
  });

  it("segunda entrada: updatedDate (29-05-2026 → 2026-05-29)", () => {
    const e = entries.find((x) => x.varcd === "0007229")!;
    expect(e.updatedDate).toBe("2026-05-29");
  });

  it("raw contém todas as chaves de primeiro nível", () => {
    const e = entries.find((x) => x.varcd === "0001461")!;
    expect(e.raw).toHaveProperty("varcd");
    expect(e.raw).toHaveProperty("title");
    expect(e.raw).toHaveProperty("jsonDatasetUrl");
  });

  it("tolerante a XML vazio — devolve []", () => {
    expect(parseIneCatalog("")).toEqual([]);
  });

  it("tolerante a XML sem indicadores — devolve []", () => {
    expect(parseIneCatalog("<catalog></catalog>")).toEqual([]);
  });
});
