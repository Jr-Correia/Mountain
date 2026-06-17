/**
 * Testa mapIneIndicator com fixture embutido — sem rede, sem DB.
 * Fixture: 2 anos × 2 regiões × 1 categoria = 4 values (+ 1 null value).
 */

import { describe, expect, it } from "bun:test";
import { mapIneIndicator, deriveUnit, categoryFromInePoint } from "../src/sources/ine/connector";

// ── fixture mínimo (estrutura real da API INE) ────────────────────────────────

const FIXTURE_ENTRY = { varcd: "0008074", theme: "justiça", unit: "‰" };

const FIXTURE_JSON = [
  {
    IndicadorCod: "0008074",
    IndicadorDsg: "Taxa de criminalidade (‰) por Localização geográfica",
    MetaInfUrl: "https://www.ine.pt/bddXplorer/htdocs/minfo.jsp?var_cd=0008074&lingua=PT",
    DataUltimoAtualizacao: "2023-03-17",
    UltimoPref: "2022",
    Dados: {
      "2021": [
        {
          geocod: "1111603",
          geodsg: "Melgaço",
          dim_3: "28211_2840",
          dim_3_t: "Furto",
          ind_string: "1,2",
          valor: "1,2",
        },
        {
          geocod: "1111604",
          geodsg: "Monção",
          dim_3: "28211_2840",
          dim_3_t: "Furto",
          ind_string: "...",
          valor: "...",  // valor nulo/ilegível
        },
      ],
      "2022": [
        {
          geocod: "1111603",
          geodsg: "Melgaço",
          dim_3: "28211_2840",
          dim_3_t: "Furto",
          ind_string: "0,8",
          valor: "0,8",
        },
        {
          geocod: "1111604",
          geodsg: "Monção",
          dim_3: "28211_2840",
          dim_3_t: "Furto",
          ind_string: "2,5",
          valor: "2,5",
        },
      ],
    },
  },
];

// ── testes ────────────────────────────────────────────────────────────────────

describe("mapIneIndicator", () => {
  const { indicator, values } = mapIneIndicator(FIXTURE_JSON, FIXTURE_ENTRY);

  it("indicator id segue a convenção ine:{varcd}", () => {
    expect(indicator.id).toBe("ine:0008074");
  });

  it("source é INE", () => {
    expect(indicator.source).toBe("INE");
  });

  it("lastPeriod vem do UltimoPref", () => {
    expect(indicator.lastPeriod).toBe("2022");
  });

  it("theme e unit vêm do entry curado", () => {
    expect(indicator.theme).toBe("justiça");
    expect(indicator.unit).toBe("‰");
  });

  it("geoLevel inferido como município (geocod 7 dígitos)", () => {
    expect(indicator.geoLevel).toBe("município");
  });

  it("total de values = 2 anos × 2 regiões = 4", () => {
    expect(values.length).toBe(4);
  });

  it("parseNum com vírgula decimal: '1,2' → 1.2", () => {
    const v = values.find((r) => r.period === "2021" && r.regionCode === "1111603");
    expect(v).toBeDefined();
    expect(v!.value).toBeCloseTo(1.2);
  });

  it("parseNum com '...' → null", () => {
    const v = values.find((r) => r.period === "2021" && r.regionCode === "1111604");
    expect(v).toBeDefined();
    expect(v!.value).toBeNull();
  });

  it("periodYear extraído correctamente do período string", () => {
    const v2022 = values.filter((r) => r.period === "2022");
    expect(v2022.length).toBe(2);
    expect(v2022[0]!.periodYear).toBe(2022);
  });

  it("regionCode e region corretos", () => {
    const v = values.find((r) => r.regionCode === "1111604" && r.period === "2022");
    expect(v).toBeDefined();
    expect(v!.region).toBe("Monção");
  });

  it("category vem de dim_3_t", () => {
    const v = values[0]!;
    expect(v.category).toBe("Furto");
  });

  it("category compõe dimensões não-geográficas (dim≥3)", () => {
    expect(
      categoryFromInePoint({ dim_3_t: "Total", dim_4_t: "1 - 9 pessoas" }),
    ).toBe("Total · 1 - 9 pessoas");
  });

  it("indicatorId referencia o indicator.id em todos os values", () => {
    expect(values.every((r) => r.indicatorId === "ine:0008074")).toBe(true);
  });

  it("dims preserva todos os pares dim_N / dim_N_t do ponto", () => {
    const v = values.find((r) => r.regionCode === "1111603" && r.period === "2021")!;
    expect(v.dims).toMatchObject({ dim_3: "28211_2840", dim_3_t: "Furto" });
  });
});

describe("deriveUnit", () => {
  it("extrai N.º de parênteses no fim do título", () => {
    expect(deriveUnit("Crimes registados (N.º)")).toBe("N.º");
  });

  it("extrai % de título com percentagem", () => {
    expect(deriveUnit("Taxa de emprego (%)")).toBe("%");
  });

  it("extrai € de título com euro", () => {
    expect(deriveUnit("Despesas das câmaras municipais (€)")).toBe("€");
  });

  it("extrai ‰ de título com permilagem", () => {
    expect(deriveUnit("Taxa de criminalidade (‰)")).toBe("‰");
  });

  it("extrai kg/ hab. de unidade composta", () => {
    expect(deriveUnit("Consumo humano de carne per capita (kg/ hab.)")).toBe("kg/ hab.");
  });

  it("devolve null quando não há parênteses", () => {
    expect(deriveUnit("Indicador sem unidade")).toBeNull();
  });

  it("devolve null para parênteses no meio do título", () => {
    // sem parêntese no fim, só no meio
    expect(deriveUnit("Indicador (meio) sem unidade final")).toBeNull();
  });
});
