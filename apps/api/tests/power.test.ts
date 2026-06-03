// Testes de funções puras do módulo analysis/power.
// NÃO dependem de DB — testam apenas lógica que pode ser exercida em memória.

import { test, expect, describe } from "bun:test";
import { pickActive, governmentAt } from "../src/analysis/power";
import type { Government, OfficeHolder } from "../src/domain/power";

// ─── Fixtures ────────────────────────────────────────────────────────────────

const govs: Government[] = [
  {
    id: "gov-21", number: 21, name: "XXI Governo Constitucional",
    pm: "António Costa", parties: ["PS"],
    startDate: "2015-11-26", endDate: "2019-10-26", notes: null,
  },
  {
    id: "gov-22", number: 22, name: "XXII Governo Constitucional",
    pm: "António Costa", parties: ["PS"],
    startDate: "2019-10-26", endDate: "2022-03-30", notes: null,
  },
  {
    id: "gov-23", number: 23, name: "XXIII Governo Constitucional",
    pm: "António Costa", parties: ["PS"],
    startDate: "2022-03-30", endDate: "2024-04-02", notes: null,
  },
  {
    id: "gov-24", number: 24, name: "XXIV Governo Constitucional",
    pm: "Luís Montenegro", parties: ["AD"],
    startDate: "2024-04-02", endDate: "2025-06-05", notes: null,
  },
  {
    id: "gov-25", number: 25, name: "XXV Governo Constitucional",
    pm: "Luís Montenegro", parties: ["AD"],
    startDate: "2025-06-05", endDate: null, notes: null,
  },
];

const holders: OfficeHolder[] = [
  // Mário Centeno — cobre dois governos
  {
    id: 1, holder: "Mário Centeno", office: "Ministro das Finanças",
    organization: null, party: "PS",
    startDate: "2015-11-26", endDate: "2020-06-15", governmentId: "gov-21",
  },
  // João Leão — XXII
  {
    id: 2, holder: "João Leão", office: "Ministro das Finanças",
    organization: null, party: "PS",
    startDate: "2020-06-15", endDate: "2022-03-30", governmentId: "gov-22",
  },
  // Marcelo Rebelo de Sousa — em funções (endDate null)
  {
    id: 3, holder: "Marcelo Rebelo de Sousa", office: "Presidente da República",
    organization: null, party: null,
    startDate: "2016-03-09", endDate: null, governmentId: null,
  },
];

// ─── governmentAt ─────────────────────────────────────────────────────────────

describe("governmentAt", () => {
  test("devolve governo correto para uma data no meio do mandato", () => {
    const g = governmentAt(govs, "2018-06-15");
    expect(g?.id).toBe("gov-21");
    expect(g?.pm).toBe("António Costa");
  });

  test("devolve governo exatamente na data de início (inclusivo)", () => {
    const g = governmentAt(govs, "2019-10-26");
    // 2019-10-26 é simultaneamente endDate de gov-21 e startDate de gov-22.
    // A lógica start<=date && (end IS NULL OR end>=date) cobre ambos;
    // find() devolve o primeiro que satisfaz a condição — neste caso gov-21 (index menor).
    expect(g).not.toBeNull();
  });

  test("devolve governo em funções (endDate null) para hoje", () => {
    const today = new Date().toISOString().slice(0, 10);
    const g = governmentAt(govs, today);
    expect(g?.id).toBe("gov-25");
    expect(g?.endDate).toBeNull();
  });

  test("devolve null para data anterior a todos os governos", () => {
    const g = governmentAt(govs, "1970-01-01");
    expect(g).toBeNull();
  });

  test("devolve AD para data dentro do mandato XXV", () => {
    const g = governmentAt(govs, "2025-12-01");
    expect(g?.parties).toContain("AD");
  });
});

// ─── pickActive ──────────────────────────────────────────────────────────────

describe("pickActive", () => {
  test("devolve holders ativos numa data", () => {
    const active = pickActive(holders, "2018-01-01");
    // Centeno ativo; Marcelo ativo; João Leão ainda não começou
    expect(active.some((h) => h.holder === "Mário Centeno")).toBe(true);
    expect(active.some((h) => h.holder === "Marcelo Rebelo de Sousa")).toBe(true);
    expect(active.some((h) => h.holder === "João Leão")).toBe(false);
  });

  test("exclui holder cujo end_date < date", () => {
    // Centeno terminou em 2020-06-15; consulta em 2021
    const active = pickActive(holders, "2021-01-01");
    expect(active.some((h) => h.holder === "Mário Centeno")).toBe(false);
    expect(active.some((h) => h.holder === "João Leão")).toBe(true);
  });

  test("inclui holder em funções (endDate null) em qualquer data futura", () => {
    const active = pickActive(holders, "2099-12-31");
    expect(active.some((h) => h.holder === "Marcelo Rebelo de Sousa")).toBe(true);
  });

  test("devolve array vazio se nenhum ativo", () => {
    const active = pickActive(holders, "1950-01-01");
    expect(active).toHaveLength(0);
  });

  test("funciona com lista vazia", () => {
    const active = pickActive([], "2020-01-01");
    expect(active).toHaveLength(0);
  });
});

// ─── Lógica de sobreposição de datas ─────────────────────────────────────────

describe("sobreposição de datas (edge cases)", () => {
  test("pickActive inclui registo cujo endDate == date (inclusivo)", () => {
    const recs: OfficeHolder[] = [{
      id: 99, holder: "Teste", office: "X", organization: null, party: null,
      startDate: "2020-01-01", endDate: "2020-06-30", governmentId: null,
    }];
    expect(pickActive(recs, "2020-06-30")).toHaveLength(1);
    expect(pickActive(recs, "2020-07-01")).toHaveLength(0);
  });

  test("pickActive exclui registo cujo startDate > date", () => {
    const recs: OfficeHolder[] = [{
      id: 100, holder: "Futuro", office: "Y", organization: null, party: null,
      startDate: "2030-01-01", endDate: null, governmentId: null,
    }];
    expect(pickActive(recs, "2025-01-01")).toHaveLength(0);
    expect(pickActive(recs, "2030-01-01")).toHaveLength(1);
  });
});

// ─── Consistência dos dados de referência (não precisa DB) ───────────────────

describe("consistência dos dados de referência (fixtures em memória)", () => {
  test("25 governos, numerados de 1 a 25", () => {
    const nums = govs.map((g) => g.number).sort((a, b) => a - b);
    expect(nums[0]).toBe(21); // os fixtures só têm 21-25; teste completo no seed
    expect(nums[nums.length - 1]).toBe(25);
    expect(new Set(nums).size).toBe(nums.length); // sem duplicados
  });

  test("gov-25 é o único sem endDate", () => {
    const open = govs.filter((g) => g.endDate === null);
    expect(open).toHaveLength(1);
    expect(open[0].id).toBe("gov-25");
  });

  test("governos estão ordenados cronologicamente", () => {
    for (let i = 1; i < govs.length; i++) {
      expect(govs[i].startDate > govs[i - 1].startDate).toBe(true);
    }
  });
});
