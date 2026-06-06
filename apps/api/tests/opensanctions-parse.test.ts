/**
 * Testes TDD para o parser puro mapOsEntity / isRelevantOsEntity
 * (sources/opensanctions/parse.ts).
 *
 * Usa entidades FtM REAIS do fixture entities.sample.ftm.json, extraídas da
 * coleção "sanctions" do OpenSanctions (https://data.opensanctions.org/):
 *   - Organization: "Myanmar Yatai International Holding Group Co., LTD." (NK-223CQDBzp8MRkdJMDiqXn3)
 *   - Company:      "OJSC EHMZ named after N. D. Zelinsky"               (NK-226GXBdQ5p6NjgrTpTQNVW)
 *   - Person:       "Michael Kuajien"                                    (NK-22HtK7WrxZ2sU3rmhz6PuZ)
 */

import { test, expect, describe } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mapOsEntity, isRelevantOsEntity, type OsEntity } from "../src/sources/opensanctions/parse";

// Lê o fixture NDJSON real (1 entidade FtM por linha).
const fixturePath = join(
  import.meta.dir,
  "../src/sources/opensanctions/__fixtures__/entities.sample.ftm.json",
);
const entities: OsEntity[] = readFileSync(fixturePath, "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l !== "")
  .map((l) => JSON.parse(l) as OsEntity);

const byId = (id: string): OsEntity => {
  const e = entities.find((x) => x.id === id);
  if (!e) throw new Error(`fixture sem entidade ${id}`);
  return e;
};

const ORG = byId("NK-223CQDBzp8MRkdJMDiqXn3");   // Organization
const COMPANY = byId("NK-226GXBdQ5p6NjgrTpTQNVW"); // Company
const PERSON = byId("NK-22HtK7WrxZ2sU3rmhz6PuZ");  // Person

describe("fixture sanity", () => {
  test("tem 3 entidades reais", () => {
    expect(entities.length).toBe(3);
  });
});

describe("mapOsEntity — campos básicos", () => {
  test("preserva o id estável OpenSanctions como PK", () => {
    expect(mapOsEntity(ORG).id).toBe("NK-223CQDBzp8MRkdJMDiqXn3");
  });

  test("name vem do caption", () => {
    expect(mapOsEntity(ORG).name).toBe("Myanmar Yatai International Holding Group Co., LTD.");
    expect(mapOsEntity(PERSON).name).toBe("Michael Kuajien");
  });

  test("schema é preservado", () => {
    expect(mapOsEntity(ORG).schema).toBe("Organization");
    expect(mapOsEntity(COMPANY).schema).toBe("Company");
    expect(mapOsEntity(PERSON).schema).toBe("Person");
  });

  test("datasets reflete as fontes da entidade", () => {
    expect(mapOsEntity(ORG).datasets).toEqual(["us_trade_csl", "us_ofac_sdn"]);
    // Company tem múltiplas fontes (EU/CH/UA/...)
    expect(mapOsEntity(COMPANY).datasets).toContain("eu_fsf");
    expect(mapOsEntity(COMPANY).datasets.length).toBeGreaterThan(1);
  });

  test("topics inclui 'sanction'", () => {
    expect(mapOsEntity(ORG).topics).toContain("sanction");
    expect(mapOsEntity(PERSON).topics).toContain("sanction");
  });
});

describe("mapOsEntity — aliases", () => {
  test("aliases vêm de properties.alias", () => {
    const aliases = mapOsEntity(ORG).aliases;
    expect(aliases).toContain("Yatai New City");
    expect(aliases).toContain("Shwe Kokko Special Economic Zone");
  });

  test("aliases não incluem o nome principal", () => {
    const m = mapOsEntity(ORG);
    expect(m.aliases).not.toContain(m.name);
  });

  test("Person: aliases combinam alias + nomes alternativos, sem duplicados", () => {
    const aliases = mapOsEntity(PERSON).aliases;
    // "Michael Kuajian" e "Michael Kuajien Duer Mayok" são aliases reais
    expect(aliases).toContain("Michael Kuajian");
    // sem duplicados
    expect(new Set(aliases).size).toBe(aliases.length);
  });
});

describe("mapOsEntity — countries", () => {
  test("country + nationality combinados, ISO2 minúsculas, sem duplicados", () => {
    // Person: country=["ke"], nationality=["ss"]
    const c = mapOsEntity(PERSON).countries;
    expect(c).toContain("ke");
    expect(c).toContain("ss");
    expect(new Set(c).size).toBe(c.length);
  });

  test("Organization: country mm", () => {
    expect(mapOsEntity(ORG).countries).toContain("mm");
  });
});

describe("mapOsEntity — birthDate e url", () => {
  test("birthDate extraído do 1.º valor", () => {
    expect(mapOsEntity(PERSON).birthDate).toBe("1979-01-01");
  });

  test("Organization sem birthDate → null", () => {
    expect(mapOsEntity(ORG).birthDate).toBeNull();
  });

  test("url vem de properties.sourceUrl quando presente", () => {
    expect(mapOsEntity(PERSON).url).toContain("ofac.treas.gov");
  });
});

describe("mapOsEntity — robustez", () => {
  test("raw preserva a entidade FtM completa", () => {
    const m = mapOsEntity(ORG);
    expect((m.raw as any).id).toBe("NK-223CQDBzp8MRkdJMDiqXn3");
    expect((m.raw as any).properties).toBeDefined();
  });

  test("entidade sem id lança erro", () => {
    expect(() => mapOsEntity({ schema: "Person", properties: {} })).toThrow();
  });

  test("entidade mínima (só id) → arrays vazios, não null", () => {
    const m = mapOsEntity({ id: "X-1" });
    expect(m.id).toBe("X-1");
    expect(m.aliases).toEqual([]);
    expect(m.countries).toEqual([]);
    expect(m.topics).toEqual([]);
    expect(m.datasets).toEqual([]);
    expect(m.name).toBeNull();
  });
});

describe("isRelevantOsEntity", () => {
  test("entidades alvo com tópico de sanção são relevantes", () => {
    expect(isRelevantOsEntity(ORG)).toBe(true);
    expect(isRelevantOsEntity(COMPANY)).toBe(true);
    expect(isRelevantOsEntity(PERSON)).toBe(true);
  });

  test("schema auxiliar (Address) é ignorado", () => {
    expect(isRelevantOsEntity({ schema: "Address", target: false, properties: {} })).toBe(false);
  });

  test("entidade sem tópicos é ignorada", () => {
    expect(isRelevantOsEntity({ schema: "Person", properties: { name: ["X"] } })).toBe(false);
  });

  test("target=false é ignorado", () => {
    expect(
      isRelevantOsEntity({ schema: "Person", target: false, properties: { topics: ["sanction"] } }),
    ).toBe(false);
  });

  test("tópico role.pep é relevante", () => {
    expect(
      isRelevantOsEntity({ schema: "Person", properties: { topics: ["role.pep"] } }),
    ).toBe(true);
  });
});
