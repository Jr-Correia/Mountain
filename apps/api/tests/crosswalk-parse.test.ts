/**
 * Testes do mapeamento PURO do crosswalk (sem rede, sem BD).
 * Fixture com registos REAIS da GEO API PT (/municipios/freguesias).
 */

import { test, expect, describe } from "bun:test";
import { mapCrosswalk, geocodOf } from "../src/sources/crosswalk/parse";
import { distritoForGeocod } from "../src/sources/crosswalk/distritos";
import fixture from "./fixtures/crosswalk-geoapi-sample.json";

const records = fixture as any[];

describe("geocodOf", () => {
  test("usa dtmn e normaliza para 4 dígitos", () => {
    expect(geocodOf({ nome: "X", dtmn: "1106" })).toBe("1106");
    expect(geocodOf({ nome: "X", dtmn: "101" })).toBe("0101");
    expect(geocodOf({ nome: "X", codigoine: "0805" })).toBe("0805");
  });
  test("rejeita input inválido", () => {
    expect(geocodOf({ nome: "X" })).toBeNull();
    expect(geocodOf({ nome: "X", dtmn: "abc" })).toBeNull();
    expect(geocodOf({ nome: "X", dtmn: "12345" })).toBeNull();
  });
});

describe("distritoForGeocod", () => {
  test("resolve distrito do prefixo DICOFRE", () => {
    expect(distritoForGeocod("1106")?.nome).toBe("Lisboa");
    expect(distritoForGeocod("0101")?.nome).toBe("Aveiro");
    expect(distritoForGeocod("1312")?.nome).toBe("Porto");
    expect(distritoForGeocod("0805")?.nome).toBe("Faro");
    expect(distritoForGeocod("3103")?.nome).toBe("Madeira");
    expect(distritoForGeocod("4203")?.nome).toBe("Açores");
  });
  test("devolve null para prefixo desconhecido", () => {
    expect(distritoForGeocod("9900")).toBeNull();
    expect(distritoForGeocod("0000")).toBeNull();
  });
});

describe("mapCrosswalk", () => {
  const rows = mapCrosswalk(records);

  test("mapeia todos os registos válidos do fixture", () => {
    expect(rows.length).toBe(records.length);
  });

  test("saída ordenada por geocod", () => {
    const codes = rows.map((r) => r.geocod);
    expect(codes).toEqual([...codes].sort());
  });

  test("Lisboa: geocod, municipio e distrito correctos", () => {
    const lx = rows.find((r) => r.geocod === "1106");
    expect(lx).toBeDefined();
    expect(lx!.municipio).toBe("Lisboa");
    expect(lx!.distrito).toBe("Lisboa");
  });

  test("Águeda → distrito Aveiro (prefixo 01)", () => {
    const ag = rows.find((r) => r.geocod === "0101");
    expect(ag!.municipio).toBe("Águeda");
    expect(ag!.distrito).toBe("Aveiro");
  });

  test("regiões autónomas: Funchal→Madeira, Ponta Delgada→Açores", () => {
    expect(rows.find((r) => r.geocod === "3103")!.distrito).toBe("Madeira");
    expect(rows.find((r) => r.geocod === "3103")!.nuts2).toBe("Região Autónoma da Madeira");
    expect(rows.find((r) => r.geocod === "4203")!.distrito).toBe("Açores");
    expect(rows.find((r) => r.geocod === "4203")!.nuts2).toBe("Região Autónoma dos Açores");
  });

  test("nuts2 estável quando inequívoco (Faro→Algarve), null quando ambíguo (Lisboa)", () => {
    expect(rows.find((r) => r.geocod === "0805")!.nuts2).toBe("Algarve");
    expect(rows.find((r) => r.geocod === "1106")!.nuts2).toBeNull();
  });

  test("nuts3 fica null (não disponível neste endpoint)", () => {
    for (const r of rows) expect(r.nuts3).toBeNull();
  });

  test("raw preserva código de distrito e contagem de freguesias", () => {
    const lx = rows.find((r) => r.geocod === "1106")!;
    expect(lx.raw.distrito_codigo).toBe("11");
    expect(lx.raw.n_freguesias).toBe(2);
    expect(lx.raw.codigoine).toBe("1106");
  });

  test("dedupe por geocod (último vence)", () => {
    const dup = mapCrosswalk([
      { nome: "Lisboa A", dtmn: "1106" } as any,
      { nome: "Lisboa B", dtmn: "1106" } as any,
    ]);
    expect(dup.length).toBe(1);
    expect(dup[0]!.municipio).toBe("Lisboa B");
  });

  test("ignora registos sem geocod ou sem nome", () => {
    const partial = mapCrosswalk([
      { nome: "Sem código" } as any,
      { nome: "", dtmn: "1106" } as any,
      { nome: "Válido", dtmn: "0205" } as any,
    ]);
    expect(partial.length).toBe(1);
    expect(partial[0]!.municipio).toBe("Válido");
  });
});
