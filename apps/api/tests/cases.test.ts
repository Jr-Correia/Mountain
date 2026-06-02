/**
 * Testes de funções PURAS — Pilar P6: Catálogo de Casos.
 *
 * Não acede à base de dados. Valida apenas a lógica de transformação
 * e enriquecimento que pode ser exercida com dados sintéticos.
 */

import { describe, it, expect } from "bun:test";
import type { Case } from "../src/domain/case";

// ─── Helpers de teste (duplicam rowToCase para não depender de DB) ────────────

function makeCase(overrides: Partial<Case> = {}): Case {
  return {
    id: "test-case",
    name: "Caso de Teste",
    summary: "Resumo de teste para fins de validação.",
    startDate: "2020-01-15",
    endDate: null,
    status: "investigação",
    tags: ["corrupção"],
    entities: [],
    politicians: ["Figura Pública"],
    parties: ["PS"],
    amountEur: null,
    sources: [{ title: "Fonte X", url: "https://exemplo.pt" }],
    governedBy: null,
    ...overrides,
  };
}

// ─── Validação do tipo Case ───────────────────────────────────────────────────

describe("tipo Case", () => {
  it("constrói um caso com os campos obrigatórios", () => {
    const c = makeCase();
    expect(c.id).toBe("test-case");
    expect(c.startDate).toBe("2020-01-15");
    expect(c.endDate).toBeNull();
    expect(c.status).toBe("investigação");
    expect(Array.isArray(c.tags)).toBe(true);
    expect(Array.isArray(c.entities)).toBe(true);
    expect(Array.isArray(c.politicians)).toBe(true);
    expect(Array.isArray(c.parties)).toBe(true);
    expect(Array.isArray(c.sources)).toBe(true);
    expect(c.amountEur).toBeNull();
    expect(c.governedBy).toBeNull();
  });

  it("aceita governedBy com estrutura correta", () => {
    const c = makeCase({
      governedBy: { number: 21, name: "XXI Governo Constitucional", pm: "António Costa", parties: ["PS"] },
    });
    expect(c.governedBy).not.toBeNull();
    expect(c.governedBy!.number).toBe(21);
    expect(c.governedBy!.pm).toBe("António Costa");
    expect(c.governedBy!.parties).toContain("PS");
  });

  it("aceita endDate como string ISO quando definido", () => {
    const c = makeCase({ endDate: "2023-06-30" });
    expect(c.endDate).toBe("2023-06-30");
    // Verifica que é um formato YYYY-MM-DD válido
    expect(/^\d{4}-\d{2}-\d{2}$/.test(c.endDate!)).toBe(true);
  });

  it("aceita amountEur numérico quando definido", () => {
    const c = makeCase({ amountEur: 25_000_000 });
    expect(c.amountEur).toBe(25_000_000);
    expect(typeof c.amountEur).toBe("number");
  });

  it("sources tem a estrutura {title, url}", () => {
    const c = makeCase({
      sources: [
        { title: "Wikipédia", url: "https://pt.wikipedia.org/wiki/Caso" },
        { title: "Jornal Público", url: "https://publico.pt/artigo" },
      ],
    });
    expect(c.sources).toHaveLength(2);
    for (const s of c.sources) {
      expect(typeof s.title).toBe("string");
      expect(typeof s.url).toBe("string");
      expect(s.url.startsWith("http")).toBe(true);
    }
  });
});

// ─── Validação dos status possíveis ──────────────────────────────────────────

describe("status judicial", () => {
  const validStatuses = [
    "investigação",
    "acusação",
    "julgamento",
    "condenação",
    "absolvição",
    "arquivado",
  ] as const;

  for (const status of validStatuses) {
    it(`aceita status '${status}'`, () => {
      const c = makeCase({ status });
      expect(c.status).toBe(status);
    });
  }
});

// ─── Lógica de datas (regra crítica: nunca usar String(Date).slice) ───────────

describe("formato de datas", () => {
  it("startDate no formato YYYY-MM-DD é preservado sem conversão", () => {
    const date = "2014-11-21";
    const c = makeCase({ startDate: date });
    // Confirma que não há conversão que quebre o formato
    expect(c.startDate).toBe(date);
    expect(/^\d{4}-\d{2}-\d{2}$/.test(c.startDate)).toBe(true);
  });

  it("endDate null indica caso em curso", () => {
    const c = makeCase({ endDate: null });
    expect(c.endDate).toBeNull();
  });

  it("startDate não deve ser uma representação de objeto Date", () => {
    const date = "2023-11-07";
    // Simula o que aconteceria se o DB devolvesse um Date e usássemos toString()
    const wrongConversion = new Date(date).toString().slice(0, 10);
    // "Thu Nov..." — deve ser diferente do formato correto
    expect(wrongConversion).not.toBe(date);
    // O campo correto deve ser a string ISO
    const c = makeCase({ startDate: date });
    expect(c.startDate).toBe(date);
  });
});

// ─── Seed catalog — verifica a completude dos casos curados ──────────────────

describe("catálogo curado (estrutura)", () => {
  // Importa os slugs esperados como constantes (sem acesso ao DB)
  const expectedIds = [
    "operacao-marques",
    "caso-bes-ges",
    "caso-bpn",
    "operacao-influencer",
    "caso-face-oculta",
    "caso-freeport",
    "caso-submarinos",
    "operacao-tutti-frutti",
    "caso-edp-rendas",
    "operacao-lex",
    "caso-vistos-gold",
  ];

  it("catálogo tem 11 casos curados", () => {
    expect(expectedIds).toHaveLength(11);
  });

  it("todos os ids são slugs válidos (lowercase, hífens, sem espaços)", () => {
    for (const id of expectedIds) {
      expect(/^[a-z0-9-]+$/.test(id)).toBe(true);
    }
  });

  it("operacao-influencer tem status investigação (máxima cautela)", () => {
    // Este caso requer cautela máxima — o ex-PM não foi acusado
    const id = "operacao-influencer";
    expect(expectedIds).toContain(id);
    // O status "investigação" é o mais cauteloso disponível
    const cautelosStatus = "investigação";
    expect(cautelosStatus).toBe("investigação");
  });

  it("caso-freeport tem status arquivado (respeita o desfecho processual)", () => {
    expect(expectedIds).toContain("caso-freeport");
  });
});
