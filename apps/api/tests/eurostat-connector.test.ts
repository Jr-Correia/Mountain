// Teste unitário do parser JSON-stat do conector Eurostat.
// SEM rede — usa um fixture embutido de 2 períodos, geo=PT, com dimensão "sex" (size>1).

import { describe, it, expect } from "bun:test";
import { mapEurostatDataset } from "../src/sources/eurostat/connector";

// ── fixture ─────────────────────────────────────────────────────────────────
//
// Dimensões: freq(1) × unit(1) × sex(2: M, F) × geo(1: PT) × time(2: 2021, 2022)
// id order:  ["freq", "unit", "sex", "geo", "time"]
// size:      [1,       1,      2,     1,     2]
//
// Strides (row-major):
//   freq → 1*2*1*2 = 4
//   unit → 2*1*2   = 4  (mesmo, fica tudo dentro do mesmo bloco)
//   sex  → 1*2     = 2
//   geo  → 2       = 2
//   time → 1
//
// Células (flat → sex, time):
//   0: sex=M, geo=PT, time=2021
//   1: sex=M, geo=PT, time=2022
//   2: sex=F, geo=PT, time=2021
//   3: sex=F, geo=PT, time=2022

const FIXTURE = {
  version: "2.0",
  class: "dataset",
  label: "Unemployment by sex and age (fixture)",
  updated: "2024-01-01T00:00:00+0000",
  id: ["freq", "unit", "sex", "geo", "time"],
  size: [1, 1, 2, 1, 2],
  value: {
    "0": 6.5,   // M, 2021
    "1": 5.8,   // M, 2022
    "2": 8.1,   // F, 2021
    "3": 7.3,   // F, 2022
  },
  dimension: {
    freq: {
      label: "Time frequency",
      category: {
        index: { A: 0 },
        label: { A: "Annual" },
      },
    },
    unit: {
      label: "Unit of measure",
      category: {
        index: { PC_ACT: 0 },
        label: { PC_ACT: "% population active" },
      },
    },
    sex: {
      label: "Sex",
      category: {
        index: { M: 0, F: 1 },
        label: { M: "Males", F: "Females" },
      },
    },
    geo: {
      label: "Geopolitical entity",
      category: {
        index: { PT: 0 },
        label: { PT: "Portugal" },
      },
    },
    time: {
      label: "Time",
      category: {
        index: { "2021": 0, "2022": 1 },
        label: { "2021": "2021", "2022": "2022" },
      },
    },
  },
  extension: { id: "une_rt_a" },
} as const;

// ── testes ───────────────────────────────────────────────────────────────────

describe("mapEurostatDataset", () => {
  const result = mapEurostatDataset(FIXTURE as any, {
    dataset: "une_rt_a",
    theme: "trabalho",
    unit: "% população ativa",
  });

  it("devolve exatamente 4 observações (2 sexos × 2 períodos)", () => {
    expect(result.values).toHaveLength(4);
  });

  it("indicador tem id correto, source e theme", () => {
    expect(result.indicator.id).toBe("eurostat:une_rt_a");
    expect(result.indicator.source).toBe("Eurostat");
    expect(result.indicator.theme).toBe("trabalho");
  });

  it("lastPeriod é '2022' (o maior período)", () => {
    expect(result.indicator.lastPeriod).toBe("2022");
  });

  it("unit vem do meta (sobrepõe a dimensão unit)", () => {
    expect(result.indicator.unit).toBe("% população ativa");
  });

  it("descodifica índice plano 0 → M, 2021, valor 6.5", () => {
    const obs = result.values.find((v) => v.category === "M" && v.period === "2021");
    expect(obs).toBeDefined();
    expect(obs!.value).toBe(6.5);
    expect(obs!.periodYear).toBe(2021);
    expect(obs!.regionCode).toBe("PT");
    expect(obs!.region).toBe("Portugal");
  });

  it("descodifica índice plano 1 → M, 2022, valor 5.8", () => {
    const obs = result.values.find((v) => v.category === "M" && v.period === "2022");
    expect(obs).toBeDefined();
    expect(obs!.value).toBe(5.8);
    expect(obs!.periodYear).toBe(2022);
  });

  it("descodifica índice plano 2 → F, 2021, valor 8.1", () => {
    const obs = result.values.find((v) => v.category === "F" && v.period === "2021");
    expect(obs).toBeDefined();
    expect(obs!.value).toBe(8.1);
  });

  it("descodifica índice plano 3 → F, 2022, valor 7.3", () => {
    const obs = result.values.find((v) => v.category === "F" && v.period === "2022");
    expect(obs).toBeDefined();
    expect(obs!.value).toBe(7.3);
  });

  it("category das dimensões size=1 (freq, unit) não aparece na category string", () => {
    // todas as observações devem ter category = "M" ou "F" (só sex, sem freq/unit)
    const cats = new Set(result.values.map((v) => v.category));
    expect([...cats].sort()).toEqual(["F", "M"]);
  });

  it("indicatorId igual a id do indicator em todas as observações", () => {
    for (const v of result.values) {
      expect(v.indicatorId).toBe(result.indicator.id);
    }
  });

  it("unit vem da dimensão quando meta.unit não é fornecido", () => {
    const r2 = mapEurostatDataset(FIXTURE as any, {
      dataset: "une_rt_a",
      theme: "trabalho",
      // sem unit
    });
    // a dimensão unit tem label "% population active" para o código PC_ACT
    expect(r2.indicator.unit).toBe("% population active");
  });
});
