import { test, expect, describe, beforeEach } from "bun:test";
import { resetContracts } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { detectCapturaFornecedor, detectAnomaliaTemporal } from "../src/analysis/signals";
import type { Contract } from "../src/domain/contract";

// ── testes de funções puras de signals-extra (sem DB) ─────────────────────
import {
  sev,
  scoreConcorrenteUnico,
  scorePrazoCurto,
  scoreReincidencia,
  scoreValorRedondo,
  scoreCpvGenerico,
  scoreMonopolioConcelho,
  scorePertoLimiteEntidade,
} from "../src/analysis/signals-extra";

// ── sev ───────────────────────────────────────────────────────────────────

describe("sev — classificação de severidade", () => {
  test("score >=70 → 'alto'", () => {
    expect(sev(70)).toBe("alto");
    expect(sev(100)).toBe("alto");
  });
  test("score >=40 e <70 → 'medio'", () => {
    expect(sev(40)).toBe("medio");
    expect(sev(69)).toBe("medio");
  });
  test("score <40 → 'baixo'", () => {
    expect(sev(0)).toBe("baixo");
    expect(sev(39)).toBe("baixo");
  });
});

// ── scoreConcorrenteUnico ─────────────────────────────────────────────────

describe("scoreConcorrenteUnico", () => {
  test("base: 3 contratos, valor baixo → >=40", () => {
    const s = scoreConcorrenteUnico(3, 100_000);
    expect(s).toBeGreaterThanOrEqual(40);
  });
  test("sobe com mais contratos (10 vs 3, mesmo valor)", () => {
    const low = scoreConcorrenteUnico(3, 100_000);
    const high = scoreConcorrenteUnico(10, 100_000);
    expect(high).toBeGreaterThan(low);
  });
  test("sobe com valor mais elevado (1 M€ vs 100 k€, mesmo n)", () => {
    const low = scoreConcorrenteUnico(5, 100_000);
    const high = scoreConcorrenteUnico(5, 1_000_000);
    expect(high).toBeGreaterThan(low);
  });
  test("nunca ultrapassa 100", () => {
    expect(scoreConcorrenteUnico(999, 999_999_999)).toBeLessThanOrEqual(100);
  });
});

// ── scorePrazoCurto ───────────────────────────────────────────────────────

describe("scorePrazoCurto", () => {
  test("gap=0 (mesmo dia) dá score mais alto do que gap=3", () => {
    const same = scorePrazoCurto(0, 100_000);
    const three = scorePrazoCurto(3, 100_000);
    expect(same).toBeGreaterThan(three);
  });
  test("valor alto eleva o score (500k vs 50k, gap igual)", () => {
    const low = scorePrazoCurto(1, 50_000);
    const high = scorePrazoCurto(1, 500_000);
    expect(high).toBeGreaterThan(low);
  });
  test("resultado >=45 para qualquer combinação elegível", () => {
    expect(scorePrazoCurto(3, 50_000)).toBeGreaterThanOrEqual(45);
  });
  test("nunca ultrapassa 100", () => {
    expect(scorePrazoCurto(0, 999_999_999)).toBeLessThanOrEqual(100);
  });
});

// ── scoreReincidencia ─────────────────────────────────────────────────────

describe("scoreReincidencia", () => {
  test("sobe com nº de autoridades distintas", () => {
    const few = scoreReincidencia(3, 200_000);
    const many = scoreReincidencia(10, 200_000);
    expect(many).toBeGreaterThan(few);
  });
  test("sobe com valor total", () => {
    const low = scoreReincidencia(5, 200_000);
    const high = scoreReincidencia(5, 1_000_000);
    expect(high).toBeGreaterThan(low);
  });
  test("nunca ultrapassa 100", () => {
    expect(scoreReincidencia(999, 999_999_999)).toBeLessThanOrEqual(100);
  });
});

// ── scoreValorRedondo ─────────────────────────────────────────────────────

describe("scoreValorRedondo", () => {
  test("50k → score >=45", () => {
    expect(scoreValorRedondo(50_000)).toBeGreaterThanOrEqual(45);
  });
  test("200k → score superior a 50k", () => {
    expect(scoreValorRedondo(200_000)).toBeGreaterThan(scoreValorRedondo(50_000));
  });
  test("nunca ultrapassa 100", () => {
    expect(scoreValorRedondo(999_999_999)).toBeLessThanOrEqual(100);
  });
});

// ── scoreCpvGenerico ──────────────────────────────────────────────────────

describe("scoreCpvGenerico", () => {
  test("100% sem CPV (pct=100) dá score mais alto do que 50%", () => {
    const full = scoreCpvGenerico(100, 200_000);
    const half = scoreCpvGenerico(50, 200_000);
    expect(full).toBeGreaterThan(half);
  });
  test("valor alto eleva o score", () => {
    const low = scoreCpvGenerico(80, 50_000);
    const high = scoreCpvGenerico(80, 500_000);
    expect(high).toBeGreaterThan(low);
  });
  test("nunca ultrapassa 100", () => {
    expect(scoreCpvGenerico(100, 999_999_999)).toBeLessThanOrEqual(100);
  });
});

// ── scorePertoLimiteEntidade ──────────────────────────────────────────────

describe("scorePertoLimiteEntidade", () => {
  test("3 contratos (mínimo) → score base 45", () => {
    expect(scorePertoLimiteEntidade(3)).toBe(45);
  });
  test("sobe com mais contratos (5 > 3, mesmo tudo o resto)", () => {
    expect(scorePertoLimiteEntidade(5)).toBeGreaterThan(scorePertoLimiteEntidade(3));
  });
  test("n=10 → severidade 'alto' (score >=70)", () => {
    // 45 + (10-3)*8 = 45 + 56 = 101 → cap 100; sev = 'alto'
    expect(sev(scorePertoLimiteEntidade(10))).toBe("alto");
  });
  test("nunca ultrapassa 100", () => {
    expect(scorePertoLimiteEntidade(999)).toBeLessThanOrEqual(100);
  });
});

// ── scoreMonopolioConcelho ────────────────────────────────────────────────

describe("scoreMonopolioConcelho", () => {
  test("60% do valor da zona → score >=35", () => {
    expect(scoreMonopolioConcelho(60, 200_000)).toBeGreaterThanOrEqual(35);
  });
  test("100% (monopólio total) dá score mais alto do que 60%", () => {
    const full = scoreMonopolioConcelho(100, 500_000);
    const partial = scoreMonopolioConcelho(60, 500_000);
    expect(full).toBeGreaterThan(partial);
  });
  test("nunca ultrapassa 100", () => {
    expect(scoreMonopolioConcelho(100, 999_999_999)).toBeLessThanOrEqual(100);
  });
});

const mk = (over: Partial<Contract>): Contract => ({
  id: "x", source: "dados.gov.pt/portal-base", publicationDate: "2025-01-01", signingDate: "2025-01-01",
  contractType: null, procedureType: "Concurso público", contractingAuthority: "Câmara K",
  contractingAuthorityNif: null, contractor: "Empresa Z", contractorNif: null,
  objectDescription: "obj", cpv: null, valueEur: 30000, finalValueEur: null,
  priceChangeReason: null, executionLocation: null, raw: {}, ...over,
});

beforeEach(async () => { await resetContracts(); });

test("captura: fornecedor com ≥80% da faturação de um só comprador é sinalizado", async () => {
  // 5 contratos, todos de Câmara K, total 150 000 € → 100% dependência
  await upsertContracts(Array.from({ length: 5 }, (_, i) => mk({ id: `cap${i}`, valueEur: 30000 })));
  const r = await detectCapturaFornecedor();
  expect(r.length).toBe(1);
  expect(r[0].contractor).toContain("Empresa Z");
  expect(r[0].score).toBeGreaterThanOrEqual(80);
});

test("captura: não dispara quando a faturação está repartida por vários compradores", async () => {
  await upsertContracts([
    mk({ id: "s1", contractingAuthority: "Câmara A", valueEur: 30000 }),
    mk({ id: "s2", contractingAuthority: "Câmara B", valueEur: 30000 }),
    mk({ id: "s3", contractingAuthority: "Câmara C", valueEur: 30000 }),
    mk({ id: "s4", contractingAuthority: "Câmara D", valueEur: 30000 }),
    mk({ id: "s5", contractingAuthority: "Câmara E", valueEur: 30000 }),
  ]);
  const r = await detectCapturaFornecedor();
  expect(r.length).toBe(0);
});

test("anomalia temporal: celebração antes da adjudicação é sinalizada", async () => {
  await upsertContracts([
    // celebrado a 1 maio, mas adjudicado a 1 junho → impossível
    mk({ id: "t1", signingDate: "2026-05-01", adjudicationDate: "2026-06-01" }),
    // normal: adjudicado antes de celebrado
    mk({ id: "t2", signingDate: "2026-06-15", adjudicationDate: "2026-06-01" }),
  ]);
  const r = await detectAnomaliaTemporal();
  expect(r.length).toBe(1);
  expect(r[0].contractIds).toEqual(["t1"]);
});
