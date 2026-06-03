// Testes unitários para parseInitiatives — sem DB, sem rede.
// Fixture: objetos representativos do formato JSON da AR (XVI legislatura).

import { describe, it, expect } from "bun:test";
import { parseInitiatives } from "../src/sources/parlamento/initiatives";

// ─── Fixture embutida ─────────────────────────────────────────────────────────
// Simula a estrutura aninhada devolvida pela AR:
// { IniciativasAprovadas: { Iniciativa: [...] } }
const FIXTURE_NESTED = {
  IniciativasAprovadas: {
    Iniciativa: [
      {
        IniNr: "42",
        IniLeg: "XVI",
        IniTipo: "PJL",
        IniDescTipo: "Projeto de Lei",
        IniTitulo: "Transparência no financiamento de partidos políticos",
        DataInicioleg: "15-09-2023",
        IniSituacao: "Aprovada",
        IniLinkTexto: "https://www.parlamento.pt/ActividadeParlamentar/Paginas/DetalheIniciativa.aspx?BID=12345",
        IniAutorGruposParlamentares: { GP: "PS" },
        IniAutorDeputados: { Nome: "Ana Silva" },
      },
      {
        IniNr: "7",
        IniLeg: "XVI",
        IniTipo: "PPL",
        IniDescTipo: "Proposta de Lei",
        IniTitulo: "Orçamento do Estado para 2024",
        DataInicioleg: "2023-10-13",
        IniSituacao: "Rejeitada",
        IniLinkTexto: null,
        IniAutorGruposParlamentares: null,
        IniAutorOutros: "Governo",
      },
    ],
  },
};

// Simula a forma "array no topo" (sem envelope)
const FIXTURE_ARRAY = [
  {
    IniNr: "99",
    IniLeg: "XV",
    IniTipo: "PJL",
    IniDescTipo: "Projeto de Lei",
    IniTitulo: "Proteção de dados de eleitores",
    DataInicioleg: "01-03-2022",
    IniSituacao: "Pendente",
    IniAutorGruposParlamentares: "IL",
  },
];

// Fixture com campos em falta — testa a resiliência do parser
const FIXTURE_SPARSE = {
  Iniciativa: [
    {
      IniNr: "1",
      IniTitulo: "Iniciativa sem metadados completos",
      // sem IniLeg, IniTipo, datas, etc.
    },
  ],
};

// ─── Testes ───────────────────────────────────────────────────────────────────

describe("parseInitiatives", () => {
  it("devolve [] para null/undefined", () => {
    expect(parseInitiatives(null)).toEqual([]);
    expect(parseInitiatives(undefined)).toEqual([]);
  });

  it("devolve [] para string vazia", () => {
    expect(parseInitiatives("")).toEqual([]);
  });

  it("devolve [] para array vazio", () => {
    expect(parseInitiatives([])).toEqual([]);
  });

  it("extrai 2 iniciativas do fixture com envelope IniciativasAprovadas", () => {
    const rows = parseInitiatives(FIXTURE_NESTED);
    expect(rows).toHaveLength(2);
  });

  it("primeira iniciativa tem os campos corretos", () => {
    const [first] = parseInitiatives(FIXTURE_NESTED);
    expect(first.legislature).toBe("XVI");
    expect(first.number).toBe("42");
    expect(first.type).toBe("Projeto de Lei");
    expect(first.title).toBe("Transparência no financiamento de partidos políticos");
    expect(first.authorParty).toBe("PS");
    expect(first.authors).toContain("PS");
    expect(first.authors).toContain("Ana Silva");
    expect(first.submittedAt).toBe("2023-09-15"); // DD-MM-YYYY → YYYY-MM-DD
    expect(first.status).toBe("Aprovada");
    expect(first.url).toContain("parlamento.pt");
  });

  it("segunda iniciativa: data ISO, autor governo, url null", () => {
    const [, second] = parseInitiatives(FIXTURE_NESTED);
    expect(second.type).toBe("Proposta de Lei");
    expect(second.submittedAt).toBe("2023-10-13"); // já era ISO
    expect(second.authorParty).toBe("Governo");
    expect(second.url).toBeNull();
  });

  it("gera id estável no formato leg-tipo-nr", () => {
    const [first, second] = parseInitiatives(FIXTURE_NESTED);
    expect(first.id).toBe("XVI-PJL-42");
    expect(second.id).toBe("XVI-PPL-7");
  });

  it("extrai iniciativas de array no topo (sem envelope)", () => {
    const rows = parseInitiatives(FIXTURE_ARRAY);
    expect(rows).toHaveLength(1);
    expect(rows[0].legislature).toBe("XV");
    expect(rows[0].authorParty).toBe("IL");
    expect(rows[0].submittedAt).toBe("2022-03-01");
  });

  it("é resiliente a campos em falta (fixture sparse)", () => {
    const rows = parseInitiatives(FIXTURE_SPARSE);
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe("Iniciativa sem metadados completos");
    expect(rows[0].legislature).toBeNull();
    expect(rows[0].submittedAt).toBeNull();
    expect(rows[0].authorParty).toBeNull();
    expect(rows[0].authors).toEqual([]);
  });

  it("o id é não-vazio mesmo para fixture sparse", () => {
    const [row] = parseInitiatives(FIXTURE_SPARSE);
    expect(row.id.length).toBeGreaterThan(0);
    // fallback: "XVI-INI-1"
    expect(row.id).toBe("XVI-INI-1");
  });

  it("devolve o raw original intacto", () => {
    const [first] = parseInitiatives(FIXTURE_NESTED);
    const src = (FIXTURE_NESTED.IniciativasAprovadas.Iniciativa as any[])[0];
    expect(first.raw).toBe(src); // mesma referência
  });
});
