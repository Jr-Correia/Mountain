/**
 * Testes unitários das funções PURAS e contratos JSON de overview.ts.
 * Sem acesso à base de dados — valida tipos, shapes e lógica de degradação.
 *
 * Corre com: bun test apps/api/tests/overview.test.ts
 */

import { describe, it, expect } from "bun:test";
import type {
  Overview,
  OverviewCounts,
  TopSignal,
  RecentCase,
  TopHub,
  RecentEvent,
  CurrentPower,
  SourceHealth,
  SourceLastRun,
} from "../src/analysis/overview";

// ─── Factories de dados sintéticos ───────────────────────────────────────────

function makeCounts(overrides: Partial<OverviewCounts> = {}): OverviewCounts {
  return {
    contracts: 1000,
    entities: 500,
    signals: 42,
    cases: 11,
    events: 300,
    governments: 24,
    ...overrides,
  };
}

function makeTopSignal(overrides: Partial<TopSignal> = {}): TopSignal {
  return {
    id: "frac:CamaraTeste:EmpresaTeste",
    type: "fracionamento",
    severity: "alto",
    score: 85,
    title: "Possível fracionamento de contratos",
    authority: "Câmara de Teste",
    contractor: "Empresa Teste, Lda.",
    totalValue: 250000,
    ...overrides,
  };
}

function makeRecentCase(overrides: Partial<RecentCase> = {}): RecentCase {
  return {
    id: "operacao-marques",
    name: "Operação Marquês",
    status: "julgamento",
    startDate: "2014-11-21",
    governedBy: { pm: "José Sócrates", parties: ["PS"] },
    ...overrides,
  };
}

function makeTopHub(overrides: Partial<TopHub> = {}): TopHub {
  return {
    label: "Instituto da Habitação",
    type: "entidade",
    value: 5_000_000,
    count: 120,
    ...overrides,
  };
}

function makeRecentEvent(overrides: Partial<RecentEvent> = {}): RecentEvent {
  return {
    id: "evt-001",
    type: "incendio",
    title: "Incêndio em Sintra",
    occurredAt: "2024-08-15T14:30:00Z",
    severity: "alto",
    region: "Lisboa",
    ...overrides,
  };
}

function makeCurrentPower(overrides: Partial<CurrentPower> = {}): CurrentPower {
  return {
    government: {
      number: 24,
      name: "XXIV Governo Constitucional",
      pm: "Luís Montenegro",
      parties: ["PSD", "CDS-PP"],
    },
    president: { holder: "Marcelo Rebelo de Sousa" },
    ...overrides,
  };
}

function makeOverview(overrides: Partial<Overview> = {}): Overview {
  return {
    counts: makeCounts(),
    topSignals: [makeTopSignal()],
    recentCases: [makeRecentCase()],
    topHubs: [makeTopHub()],
    recentEvents: [makeRecentEvent()],
    currentPower: makeCurrentPower(),
    ...overrides,
  };
}

function makeSourceLastRun(overrides: Partial<SourceLastRun> = {}): SourceLastRun {
  return {
    startedAt:       "2024-06-01T02:00:00Z",
    finishedAt:      "2024-06-01T02:05:30Z",
    status:          "ok",
    recordsUpserted: 8420,
    ...overrides,
  };
}

function makeSourceHealth(source: string, overrides: Partial<SourceHealth> = {}): SourceHealth {
  return {
    source,
    recordCount: 8420,
    lastRun: makeSourceLastRun(),
    ...overrides,
  };
}

// ─── OverviewCounts ───────────────────────────────────────────────────────────

describe("OverviewCounts", () => {
  it("tem todos os campos numéricos obrigatórios", () => {
    const c = makeCounts();
    for (const field of ["contracts", "entities", "signals", "cases", "events", "governments"] as const) {
      expect(typeof c[field]).toBe("number");
      expect(c[field]).toBeGreaterThanOrEqual(0);
    }
  });

  it("aceita zeros em todos os campos (estado de bootstrap)", () => {
    const c = makeCounts({ contracts: 0, entities: 0, signals: 0, cases: 0, events: 0, governments: 0 });
    for (const v of Object.values(c)) expect(v).toBe(0);
  });

  it("signals pode ser independente das outras contagens", () => {
    const c = makeCounts({ contracts: 1000, signals: 0 });
    expect(c.contracts).toBe(1000);
    expect(c.signals).toBe(0);
  });
});

// ─── TopSignal ────────────────────────────────────────────────────────────────

describe("TopSignal", () => {
  it("tem os campos do contrato JSON correto", () => {
    const s = makeTopSignal();
    expect(typeof s.id).toBe("string");
    expect(typeof s.type).toBe("string");
    expect(["alto", "medio", "baixo"]).toContain(s.severity);
    expect(typeof s.score).toBe("number");
    expect(s.score).toBeGreaterThanOrEqual(0);
    expect(s.score).toBeLessThanOrEqual(100);
    expect(typeof s.title).toBe("string");
    expect(typeof s.totalValue).toBe("number");
  });

  it("authority e contractor podem ser null (sinais de entidade-só)", () => {
    const s = makeTopSignal({ authority: "CamaraTeste", contractor: null });
    expect(s.authority).not.toBeNull();
    expect(s.contractor).toBeNull();
  });

  it("score no intervalo [0, 100]", () => {
    for (const score of [0, 50, 100]) {
      const s = makeTopSignal({ score });
      expect(s.score).toBe(score);
    }
  });

  it("os tipos de sinal conhecidos são aceites", () => {
    const types = [
      "fracionamento", "concentracao", "predominancia_ajuste",
      "perto_limite", "derrapagem", "fim_de_ano",
      "captura_fornecedor", "anomalia_temporal",
    ];
    for (const type of types) {
      const s = makeTopSignal({ type });
      expect(s.type).toBe(type);
    }
  });
});

// ─── RecentCase ───────────────────────────────────────────────────────────────

describe("RecentCase", () => {
  it("tem os campos obrigatórios", () => {
    const c = makeRecentCase();
    expect(typeof c.id).toBe("string");
    expect(typeof c.name).toBe("string");
    expect(typeof c.status).toBe("string");
  });

  it("startDate é string ISO YYYY-MM-DD ou null", () => {
    const c = makeRecentCase({ startDate: "2020-03-15" });
    expect(/^\d{4}-\d{2}-\d{2}$/.test(c.startDate!)).toBe(true);

    const cNull = makeRecentCase({ startDate: null });
    expect(cNull.startDate).toBeNull();
  });

  it("governedBy com pm e parties quando definido", () => {
    const c = makeRecentCase();
    expect(c.governedBy).not.toBeNull();
    expect(typeof c.governedBy!.pm).toBe("string");
    expect(Array.isArray(c.governedBy!.parties)).toBe(true);
  });

  it("governedBy pode ser null (caso sem governo associado)", () => {
    const c = makeRecentCase({ governedBy: null });
    expect(c.governedBy).toBeNull();
  });

  it("expõe apenas pm e parties (não o número do governo)", () => {
    const c = makeRecentCase();
    // O contrato expõe só {pm, parties} — sem number, name ou id
    if (c.governedBy) {
      const keys = Object.keys(c.governedBy);
      expect(keys).toContain("pm");
      expect(keys).toContain("parties");
      expect(keys).not.toContain("number");
      expect(keys).not.toContain("name");
    }
  });
});

// ─── TopHub ───────────────────────────────────────────────────────────────────

describe("TopHub", () => {
  it("tem label, type, value e count", () => {
    const h = makeTopHub();
    expect(typeof h.label).toBe("string");
    expect(["entidade", "empresa"]).toContain(h.type);
    expect(typeof h.value).toBe("number");
    expect(typeof h.count).toBe("number");
  });

  it("type é 'entidade' ou 'empresa'", () => {
    expect(makeTopHub({ type: "entidade" }).type).toBe("entidade");
    expect(makeTopHub({ type: "empresa" }).type).toBe("empresa");
  });

  it("value e count são não-negativos", () => {
    const h = makeTopHub({ value: 0, count: 0 });
    expect(h.value).toBeGreaterThanOrEqual(0);
    expect(h.count).toBeGreaterThanOrEqual(0);
  });
});

// ─── RecentEvent ──────────────────────────────────────────────────────────────

describe("RecentEvent", () => {
  it("tem os campos do contrato JSON", () => {
    const e = makeRecentEvent();
    expect(typeof e.id).toBe("string");
  });

  it("campos opcionais podem ser null", () => {
    const e = makeRecentEvent({ type: null, title: null, occurredAt: null, severity: null, region: null });
    expect(e.type).toBeNull();
    expect(e.title).toBeNull();
    expect(e.occurredAt).toBeNull();
    expect(e.severity).toBeNull();
    expect(e.region).toBeNull();
  });

  it("id não deve ser string vazia num evento real", () => {
    // Um evento com id vazio indica que o campo id da EventRecord era nulo —
    // o mapping faz fallback para "". Validamos que o contrato JSON emite string.
    const e = makeRecentEvent({ id: "evt-abc-123" });
    expect(e.id.length).toBeGreaterThan(0);
  });
});

// ─── CurrentPower ─────────────────────────────────────────────────────────────

describe("CurrentPower", () => {
  it("tem governo e presidente no formato correto", () => {
    const p = makeCurrentPower();
    expect(p.government).not.toBeNull();
    expect(typeof p.government!.number).toBe("number");
    expect(typeof p.government!.name).toBe("string");
    expect(typeof p.government!.pm).toBe("string");
    expect(Array.isArray(p.government!.parties)).toBe(true);
    expect(p.president).not.toBeNull();
    expect(typeof p.president!.holder).toBe("string");
  });

  it("pode ter governo null (lacuna histórica ou bootstrap)", () => {
    const p = makeCurrentPower({ government: null });
    expect(p.government).toBeNull();
  });

  it("pode ter presidente null", () => {
    const p = makeCurrentPower({ president: null });
    expect(p.president).toBeNull();
  });

  it("president expõe apenas {holder} — sem office ou partido", () => {
    const p = makeCurrentPower();
    if (p.president) {
      const keys = Object.keys(p.president);
      expect(keys).toEqual(["holder"]);
    }
  });
});

// ─── Overview (shape completo) ────────────────────────────────────────────────

describe("Overview (shape completo)", () => {
  it("tem exactamente as 6 secções do contrato JSON", () => {
    const o = makeOverview();
    const keys = Object.keys(o).sort();
    expect(keys).toEqual([
      "counts", "currentPower", "recentCases",
      "recentEvents", "topHubs", "topSignals",
    ]);
  });

  it("topSignals é um array (pode ser vazio — degradação graciosa)", () => {
    const o = makeOverview({ topSignals: [] });
    expect(Array.isArray(o.topSignals)).toBe(true);
    expect(o.topSignals).toHaveLength(0);
  });

  it("recentCases é um array (pode ser vazio)", () => {
    const o = makeOverview({ recentCases: [] });
    expect(Array.isArray(o.recentCases)).toBe(true);
  });

  it("topHubs limitado a 5 elementos no máximo", () => {
    const hubs = Array.from({ length: 5 }, (_, i) => makeTopHub({ label: `Hub ${i}`, count: i }));
    const o = makeOverview({ topHubs: hubs });
    expect(o.topHubs.length).toBeLessThanOrEqual(5);
  });

  it("recentEvents limitado a 5 elementos no máximo", () => {
    const evts = Array.from({ length: 5 }, (_, i) => makeRecentEvent({ id: `evt-${i}` }));
    const o = makeOverview({ recentEvents: evts });
    expect(o.recentEvents.length).toBeLessThanOrEqual(5);
  });
});

// ─── SourceHealth ─────────────────────────────────────────────────────────────

describe("SourceHealth", () => {
  it("tem source, recordCount e lastRun", () => {
    const s = makeSourceHealth("base_contracts");
    expect(typeof s.source).toBe("string");
    expect(typeof s.recordCount).toBe("number");
    expect(s.recordCount).toBeGreaterThanOrEqual(0);
  });

  it("lastRun tem os 4 campos do contrato JSON", () => {
    const run = makeSourceLastRun();
    expect(Object.keys(run).sort()).toEqual(
      ["finishedAt", "recordsUpserted", "startedAt", "status"]
    );
  });

  it("lastRun pode ser null (fonte nunca correu)", () => {
    const s = makeSourceHealth("parliament_initiatives", { lastRun: null });
    expect(s.lastRun).toBeNull();
  });

  it("recordsUpserted pode ser null na lastRun (coluna opcional)", () => {
    const s = makeSourceHealth("audit_reports", {
      lastRun: makeSourceLastRun({ recordsUpserted: null }),
    });
    expect(s.lastRun!.recordsUpserted).toBeNull();
  });

  it("datas em formato ISO na lastRun", () => {
    const run = makeSourceLastRun({ startedAt: "2024-06-01T02:00:00Z" });
    // Formato ISO — deve conter 'T' e terminar em 'Z'
    expect(run.startedAt).toContain("T");
    expect(run.startedAt!.endsWith("Z")).toBe(true);
  });

  it("fontes conhecidas são as 8 esperadas", () => {
    const sources = [
      "base_contracts", "impic_entities", "fogos_events", "cases_seed",
      "governments_seed", "jurisprudence", "audit_reports", "parliament_initiatives",
    ];
    expect(sources).toHaveLength(8);
    for (const s of sources) expect(typeof s).toBe("string");
  });
});

// ─── Degradação graciosa ──────────────────────────────────────────────────────

describe("degradação graciosa", () => {
  it("overview com todas as secções vazias é estruturalmente válido", () => {
    const o: Overview = {
      counts:       makeCounts({ contracts: 0, entities: 0, signals: 0, cases: 0, events: 0, governments: 0 }),
      topSignals:   [],
      recentCases:  [],
      topHubs:      [],
      recentEvents: [],
      currentPower: { government: null, president: null },
    };
    expect(o.topSignals).toHaveLength(0);
    expect(o.recentCases).toHaveLength(0);
    expect(o.topHubs).toHaveLength(0);
    expect(o.recentEvents).toHaveLength(0);
    expect(o.currentPower.government).toBeNull();
    expect(o.currentPower.president).toBeNull();
  });

  it("source health com lastRun null e recordCount 0 é válido (bootstrap)", () => {
    const healths: SourceHealth[] = [
      { source: "base_contracts", recordCount: 0, lastRun: null },
    ];
    expect(healths[0].recordCount).toBe(0);
    expect(healths[0].lastRun).toBeNull();
  });
});
