// Teste unitário do parser JSON-stat do conector BPstat.
// SEM rede — usa fixtures embutidos com o shape REAL observado na sondagem.
//
// SHAPE REAL descoberto (02-Jun-2026):
//   - value é ARRAY (não objeto como no Eurostat)
//   - dimensão temporal "reference_date": index = { "posição": "YYYY-MM-DD" } — i.e.
//     posição→data (INVERSO do Eurostat, que usa código→posição). Foi a fonte de um bug.
//   - território fixo numa dimensão numérica (role.geo) com label "Portugal"
//   - SIZE = [1, 1, ..., 1, n_datas] — último elemento é sempre reference_date
//   - role: { time: ["reference_date"], metric: [...], geo: [...] }
//
// Exemplo real validado ao vivo:
//   série 12562584 (PIB trimestral):
//     id:    ["2","5","18","19","28","29","40","63","70","reference_date"]
//     size:  [1,1,1,1,1,1,1,1,1,4]
//     value: [69843.6, 70575.1, 71814.2, 72951.6]
//     role:  { time:["reference_date"], metric:["29"], geo:["63"] }
//     dim 63 (Território): { index: {349: 0}, label: {349: "Portugal"} }

import { describe, it, expect } from "bun:test";
import { mapBpstatSeries } from "../src/sources/bpstat/connector";
import type { BpstatDataset } from "../src/sources/bpstat/connector";

// ── FIXTURE 1: PIB Trimestral (série 12562584) ─────────────────────────────────
//
// Shape real da API com obs_last_n=4:
//   dims: ["2","5","18","19","28","29","40","63","70","reference_date"]
//   size: [1,  1,  1,  1,  1,  1,  1,  1,  1,  4]
//   Apenas a última dimensão (reference_date) tem size>1
//
// Flat index → reference_date:
//   0 → "2024-03-31"
//   1 → "2024-06-30"
//   2 → "2024-09-30"
//   3 → "2024-12-31"

const FIXTURE_PIB: BpstatDataset = {
  version: "2.0",
  class: "dataset",
  label: "Agregados de despesa; Ajustamentos e efeitos temporários; Fonte; ...",
  source: "Banco de Portugal",
  id: ["2", "5", "18", "19", "28", "29", "40", "63", "70", "reference_date"],
  size: [1, 1, 1, 1, 1, 1, 1, 1, 1, 4],
  role: {
    time: ["reference_date"],
    metric: ["29"],
    geo: ["63"],
  },
  value: [69843.6, 70575.1, 71814.2, 72951.6],
  status: ["F", "F", "F", "F"],
  dimension: {
    "2": {
      label: "Agregados de despesa",
      category: { index: { "4261": 0 }, label: { "4261": "Produto interno bruto a preços de mercado" } },
    },
    "5": {
      label: "Ajustamentos e efeitos temporários",
      category: { index: { "4141": 0 }, label: { "4141": "Valores corrigidos de sazonalidade e de efeitos de calendário" } },
    },
    "18": {
      label: "Fonte",
      category: { index: { "35": 0 }, label: { "35": "Banco de Portugal" } },
    },
    "19": {
      label: "Fluxos, posições e preços",
      category: { index: { "7": 0 }, label: { "7": "Transações" } },
    },
    "28": {
      label: "Método de valorização",
      category: { index: { "23": 0 }, label: { "23": "Preços correntes" } },
    },
    "29": {
      label: "Métrica",
      category: { index: { "3609": 0 }, label: { "3609": "Valor" } },
    },
    "40": {
      label: "Periodicidade",
      category: { index: { "4265": 0 }, label: { "4265": "Trimestral" } },
    },
    "63": {
      label: "Território de referência",
      category: { index: { "349": 0 }, label: { "349": "Portugal" } },
    },
    "70": {
      label: "Unidade de medida",
      category: { index: { "3331": 0 }, label: { "3331": "Milhões de euros" } },
    },
    reference_date: {
      label: "Data",
      category: {
        // Convenção REAL do BPstat: posição → código(data) (oposto do Eurostat).
        index: {
          "0": "2024-03-31",
          "1": "2024-06-30",
          "2": "2024-09-30",
          "3": "2024-12-31",
        },
        label: {
          "2024-03-31": "2024-03-31",
          "2024-06-30": "2024-06-30",
          "2024-09-30": "2024-09-30",
          "2024-12-31": "2024-12-31",
        },
      },
    },
  },
  extension: {
    num_series: 1,
    obs_updated_at: "2026-06-01T16:00:00Z",
    series: [{ id: 12562584, label: "SEP-PIB-Trim-Preços correntes-M€", dimension_category: [] }],
  },
};

// ── FIXTURE 2: Taxa de Desemprego Mensal (série 5739364) ──────────────────────
//
// Shape real validado ao vivo:
//   dims: ["5","16","18","19","23","29","40","63","70","reference_date"]
//   size: [1,  1,  1,  1,  1,  1,  1,  1,  1,  3]
//   value: [5.6, 5.6, 5.8]
//   Datas: "2025-12-31", "2026-01-31", "2026-02-28"
//   role: { time:["reference_date"], metric:["29"], geo:["63"] }

const FIXTURE_DESEMP: BpstatDataset = {
  version: "2.0",
  class: "dataset",
  label: "Fonte; Fluxos, posições e preços; Indicadores; Métrica; Periodicidade; ...",
  source: "Banco de Portugal",
  id: ["5", "16", "18", "19", "23", "29", "40", "63", "70", "reference_date"],
  size: [1, 1, 1, 1, 1, 1, 1, 1, 1, 3],
  role: {
    time: ["reference_date"],
    metric: ["29"],
    geo: ["63"],
  },
  value: [5.6, 5.6, 5.8],
  status: ["F", "F", "F"],
  dimension: {
    "5": {
      label: "Ajustamentos e efeitos temporários",
      category: { index: { "4144": 0 }, label: { "4144": "Valores corrigidos de sazonalidade" } },
    },
    "16": {
      label: "Escalão de idade",
      category: { index: { "2766": 0 }, label: { "2766": "De 16 a 74 anos" } },
    },
    "18": {
      label: "Fonte",
      category: { index: { "4308": 0 }, label: { "4308": "Instituto Nacional de Estatística" } },
    },
    "19": {
      label: "Fluxos, posições e preços",
      category: { index: { "12": 0 }, label: { "12": "Posições" } },
    },
    "23": {
      label: "Indicadores",
      category: { index: { "3479": 0 }, label: { "3479": "Taxa de desemprego" } },
    },
    "29": {
      label: "Métrica",
      category: { index: { "3645": 0 }, label: { "3645": "Rácio" } },
    },
    "40": {
      label: "Periodicidade",
      category: { index: { "4264": 0 }, label: { "4264": "Mensal" } },
    },
    "63": {
      label: "Território de referência",
      category: { index: { "349": 0 }, label: { "349": "Portugal" } },
    },
    "70": {
      label: "Unidade de medida",
      category: { index: { "3327": 0 }, label: { "3327": "Percentagem" } },
    },
    reference_date: {
      label: "Data",
      category: {
        // Convenção REAL do BPstat: posição → código(data).
        index: {
          "0": "2025-12-31",
          "1": "2026-01-31",
          "2": "2026-02-28",
        },
        label: {
          "2025-12-31": "2025-12-31",
          "2026-01-31": "2026-01-31",
          "2026-02-28": "2026-02-28",
        },
      },
    },
  },
  extension: {
    num_series: 1,
    obs_updated_at: "2026-05-15T09:30:00Z",
    series: [{ id: 5739364, label: "Taxa de desemprego 16 a 74 anos-Estimativas mensais (vcs)", dimension_category: [] }],
  },
};

// ── META ────────────────────────────────────────────────────────────────────────

const META_PIB = {
  seriesId: 12562584,
  domainId: 31,
  datasetId: "8a9766347128321e0bd8a7806d8d2c02",
  name: "PIB a preços correntes (M€) — trimestral",
  theme: "economia",
  unit: "Milhões de euros",
};

const META_DESEMP = {
  seriesId: 5739364,
  domainId: 13,
  datasetId: "e1bc26e910f42ba278827b0ad804be2a",
  name: "Taxa de desemprego 16-74 anos (estimativa mensal, VCS)",
  theme: "trabalho",
  unit: "% população ativa",
};

// ── TESTES ────────────────────────────────────────────────────────────────────

describe("mapBpstatSeries — PIB trimestral (fixture real série 12562584)", () => {
  const result = mapBpstatSeries(FIXTURE_PIB, META_PIB);

  it("devolve exatamente 4 observações (4 trimestres)", () => {
    expect(result.values).toHaveLength(4);
  });

  it("indicator.id segue a convenção bpstat:{seriesId}", () => {
    expect(result.indicator.id).toBe("bpstat:12562584");
  });

  it("indicator.source é 'BPstat'", () => {
    expect(result.indicator.source).toBe("BPstat");
  });

  it("indicator.theme é 'economia'", () => {
    expect(result.indicator.theme).toBe("economia");
  });

  it("indicator.unit vem do meta", () => {
    expect(result.indicator.unit).toBe("Milhões de euros");
  });

  it("indicator.geoLevel é 'país'", () => {
    expect(result.indicator.geoLevel).toBe("país");
  });

  it("indicator.lastPeriod é '2024-12-31' (maior data)", () => {
    expect(result.indicator.lastPeriod).toBe("2024-12-31");
  });

  it("indicator.periodicity é 'trimestral' (inferido pelos intervalos ~90 dias)", () => {
    expect(result.indicator.periodicity).toBe("trimestral");
  });

  it("indicator.sourceUrl aponta para a série no BPstat", () => {
    expect(result.indicator.sourceUrl).toBe("https://bpstat.bportugal.pt/serie/12562584");
  });

  it("primeira observação: period='2024-03-31', value=69843.6, region='Portugal'", () => {
    const obs = result.values.find((v) => v.period === "2024-03-31");
    expect(obs).toBeDefined();
    expect(obs!.value).toBe(69843.6);
    expect(obs!.region).toBe("Portugal");
    expect(obs!.regionCode).toBe("PT");
    expect(obs!.periodYear).toBe(2024);
  });

  it("última observação: period='2024-12-31', value=72951.6", () => {
    const obs = result.values.find((v) => v.period === "2024-12-31");
    expect(obs).toBeDefined();
    expect(obs!.value).toBe(72951.6);
  });

  it("todas as observações têm indicatorId correto", () => {
    for (const v of result.values) {
      expect(v.indicatorId).toBe("bpstat:12562584");
    }
  });

  it("category é string vazia (todas as dimensões têm size=1 exceto reference_date)", () => {
    for (const v of result.values) {
      expect(v.category).toBe("");
    }
  });

  it("meta.datasetId e domainId ficam no indicator.meta", () => {
    const m = result.indicator.meta as Record<string, unknown>;
    expect(m.datasetId).toBe("8a9766347128321e0bd8a7806d8d2c02");
    expect(m.domainId).toBe(31);
  });
});

describe("mapBpstatSeries — desemprego mensal (fixture real série 5739364)", () => {
  const result = mapBpstatSeries(FIXTURE_DESEMP, META_DESEMP);

  it("devolve exatamente 3 observações (3 meses)", () => {
    expect(result.values).toHaveLength(3);
  });

  it("indicator.id é 'bpstat:5739364'", () => {
    expect(result.indicator.id).toBe("bpstat:5739364");
  });

  it("indicator.theme é 'trabalho'", () => {
    expect(result.indicator.theme).toBe("trabalho");
  });

  it("indicator.periodicity é 'mensal' (datas com ~30 dias de intervalo)", () => {
    expect(result.indicator.periodicity).toBe("mensal");
  });

  it("indicator.lastPeriod é '2026-02-28'", () => {
    expect(result.indicator.lastPeriod).toBe("2026-02-28");
  });

  it("observação Jan 2026: value=5.6, periodYear=2026", () => {
    const obs = result.values.find((v) => v.period === "2026-01-31");
    expect(obs).toBeDefined();
    expect(obs!.value).toBe(5.6);
    expect(obs!.periodYear).toBe(2026);
  });

  it("observação Fev 2026: value=5.8", () => {
    const obs = result.values.find((v) => v.period === "2026-02-28");
    expect(obs).toBeDefined();
    expect(obs!.value).toBe(5.8);
  });

  it("region é 'Portugal' em todas as observações", () => {
    for (const v of result.values) {
      expect(v.region).toBe("Portugal");
    }
  });
});

describe("mapBpstatSeries — tratamento de erros", () => {
  it("lança erro se value não é array", () => {
    const broken = { ...FIXTURE_PIB, value: { "0": 1 } as unknown as (number | null)[] };
    expect(() => mapBpstatSeries(broken, META_PIB)).toThrow();
  });

  it("value null → indicator.value = null (parseNum tolera null)", () => {
    const withNull: BpstatDataset = {
      ...FIXTURE_PIB,
      value: [null, 70575.1, 71814.2, 72951.6],
    };
    const result = mapBpstatSeries(withNull, META_PIB);
    const first = result.values.find((v) => v.period === "2024-03-31");
    expect(first!.value).toBeNull();
  });
});
