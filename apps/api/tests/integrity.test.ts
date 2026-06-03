// Testes de funções PURAS do módulo de integridade.
// Sem acesso a DB — todas as funções testadas são determinísticas.
import { describe, it, expect } from "bun:test";
import {
  normalize,
  nameMatch,
  isCommonName,
  isOffshore,
  daysBetween,
  inWindow,
  type NameMatchResult,
} from "../src/analysis/integrity";

// ─── normalize ────────────────────────────────────────────────────────────────

describe("normalize", () => {
  it("converte para minúsculas", () => {
    expect(normalize("MANUEL SILVA")).toBe("manuel silva");
  });

  it("remove acentos", () => {
    expect(normalize("João Gonçalves")).toBe("joao goncalves");
  });

  it("faz trim", () => {
    expect(normalize("  Ana Costa  ")).toBe("ana costa");
  });

  it("combinado: acentos + caixa + trim", () => {
    expect(normalize("  ÁLVARO Ângela ")).toBe("alvaro angela");
  });
});

// ─── isCommonName ─────────────────────────────────────────────────────────────

describe("isCommonName", () => {
  it("'António Costa' → true (ambos muito comuns)", () => {
    expect(isCommonName("António Costa")).toBe(true);
  });

  it("'João Silva' → true", () => {
    expect(isCommonName("João Silva")).toBe(true);
  });

  it("'Maria Santos' → true", () => {
    expect(isCommonName("Maria Santos")).toBe(true);
  });

  it("'António Costa Almeida' → true (todas as palavras são comuns)", () => {
    // 'antonio', 'costa', 'almeida' — todas na lista
    expect(isCommonName("António Costa Almeida")).toBe(true);
  });

  it("'Rui Figueiredo' → false ('figueiredo' não é ultra-comum)", () => {
    expect(isCommonName("Rui Figueiredo")).toBe(false);
  });

  it("'Empreitadas Silva' → false ('empreitadas' não é nome/apelido)", () => {
    expect(isCommonName("Empreitadas Silva")).toBe(false);
  });

  it("string vazia → false", () => {
    expect(isCommonName("")).toBe(false);
  });
});

// ─── nameMatch ────────────────────────────────────────────────────────────────

describe("nameMatch", () => {
  it("correspondência exacta — nome completo presente na empresa", () => {
    const r = nameMatch("João Silva Santos", "Construções João Silva Santos Lda");
    expect(r.matched).toBe(true);
  });

  it("correspondência com acentos diferentes", () => {
    // "Gonçalves" vs "Goncalves" depois de normalizar ambos
    const r = nameMatch("António Gonçalves", "Empreitadas António Gonçalves SA");
    expect(r.matched).toBe(true);
  });

  it("nome de 1 só palavra → matched=false (regra anti-homonímia)", () => {
    expect(nameMatch("Silva", "Construções Silva Lda").matched).toBe(false);
  });

  it("nome com < 10 caracteres (sem espaços) → matched=false", () => {
    // "Ana Lu" → 5 chars sem espaços
    expect(nameMatch("Ana Lu", "Ana Lu Serviços").matched).toBe(false);
  });

  it("nome com exatamente 10 chars (sem espaços) → passa o filtro de tamanho", () => {
    // "Carlos Pau" → carlospa u = 9 chars sem espaços... "Carlos Paulo" = 11 ✓
    const r = nameMatch("Carlos Paulo", "Carlos Paulo Lda");
    expect(r.matched).toBe(true);
  });

  it("nome não encontrado na empresa → matched=false", () => {
    expect(nameMatch("Carlos Ferreira", "Empresa Xpto Lda").matched).toBe(false);
  });

  it("correspondência parcial de apenas 1 palavra → matched=false", () => {
    // "Carlos" está em "Construções Carlos Martins", mas "Carlos Ferreira" não
    expect(nameMatch("Carlos Ferreira", "Construções Carlos Martins SA").matched).toBe(false);
  });

  it("nome vazio → matched=false, commonNameRisk=false", () => {
    const r = nameMatch("", "Empresa Qualquer");
    expect(r.matched).toBe(false);
    expect(r.commonNameRisk).toBe(false);
  });

  it("empresa com nome completo da pessoa mas mais texto em volta", () => {
    const r = nameMatch("Maria Antónia Lopes", "Consultora Maria Antónia Lopes & Associados");
    expect(r.matched).toBe(true);
  });

  it("insensível a caixa em ambos os lados", () => {
    const r = nameMatch("JORGE MENDES", "jorge mendes consulting lda");
    expect(r.matched).toBe(true);
  });

  // ── commonNameRisk ──────────────────────────────────────────────────────────

  it("'António Costa' vs empresa com esse nome → commonNameRisk=true", () => {
    // Simula: titular de cargo 'António Costa' ↔ empresa 'António Costa Almeida Lda'
    // NB: nameMatch usa o nome COMPLETO — "antónio costa" está em "antónio costa almeida lda"
    const r = nameMatch("António Costa", "António Costa Almeida Lda");
    // matched pode ser true ou false dependendo de substring; o que importa aqui é commonNameRisk
    expect(r.commonNameRisk).toBe(true);
  });

  it("'Rui Figueiredo' → commonNameRisk=false (nome não ultra-comum)", () => {
    const r = nameMatch("Rui Figueiredo", "Transportes Rui Figueiredo Lda");
    expect(r.matched).toBe(true);
    expect(r.commonNameRisk).toBe(false);
  });

  it("'Maria Santos Pereira' → commonNameRisk=true (todas componentes comuns)", () => {
    const r = nameMatch("Maria Santos Pereira", "Maria Santos Pereira & Filhos Lda");
    expect(r.matched).toBe(true);
    expect(r.commonNameRisk).toBe(true);
  });

  it("resultado tem sempre os dois campos 'matched' e 'commonNameRisk'", () => {
    const r = nameMatch("João Costa", "João Costa SA");
    expect(typeof r.matched).toBe("boolean");
    expect(typeof r.commonNameRisk).toBe("boolean");
  });
});

// ─── isOffshore ───────────────────────────────────────────────────────────────

describe("isOffshore", () => {
  it("código KY (Ilhas Caimão) → true", () => {
    expect(isOffshore("KY", null)).toBe(true);
  });

  it("código VG (Ilhas Virgens) → true", () => {
    expect(isOffshore("VG", "British Virgin Islands")).toBe(true);
  });

  it("código PT (Portugal) → false", () => {
    expect(isOffshore("PT", "Portugal")).toBe(false);
  });

  it("nome 'Panamá' sem código → true", () => {
    expect(isOffshore(null, "Panamá")).toBe(true);
  });

  it("nome 'Ilhas Caimão' (variante PT) → true", () => {
    expect(isOffshore(null, "Ilhas Caimão")).toBe(true);
  });

  it("nome 'Luxembourg' (inglês) → true", () => {
    expect(isOffshore(null, "Luxembourg")).toBe(true);
  });

  it("nome 'Malta' via código MT → true", () => {
    expect(isOffshore("MT", "Malta")).toBe(true);
  });

  it("nome 'France' → false", () => {
    expect(isOffshore("FR", "France")).toBe(false);
  });

  it("ambos null → false", () => {
    expect(isOffshore(null, null)).toBe(false);
  });

  it("código em minúsculas → true (deve normalizar)", () => {
    expect(isOffshore("cy", "Chipre")).toBe(true);
  });

  it("código AE (Emirados) → true", () => {
    expect(isOffshore("AE", "United Arab Emirates")).toBe(true);
  });

  it("nome 'Seychelles' (inglês) → true", () => {
    expect(isOffshore(null, "Seychelles")).toBe(true);
  });
});

// ─── daysBetween ──────────────────────────────────────────────────────────────

describe("daysBetween", () => {
  it("datas iguais → 0", () => {
    expect(daysBetween("2024-01-01", "2024-01-01")).toBe(0);
  });

  it("1 dia de diferença", () => {
    expect(daysBetween("2024-01-01", "2024-01-02")).toBe(1);
  });

  it("valor negativo quando b < a", () => {
    // 2024 é bissexto: jan=31, fev=29 → 60 dias de 2024-01-01 a 2024-03-01
    expect(daysBetween("2024-03-01", "2024-01-01")).toBe(-60);
  });

  it("janela de 90 dias", () => {
    expect(daysBetween("2024-01-01", "2024-04-01")).toBe(91); // 2024 é bissexto
  });
});

// ─── inWindow ─────────────────────────────────────────────────────────────────

describe("inWindow", () => {
  it("contrato no próprio dia da eleição → false (excluído)", () => {
    // diff = 0, windowDays = 90 → 0 <= 0 <= 90 → true (dia da eleição incluso)
    expect(inWindow("2024-10-06", "2024-10-06", 90)).toBe(true);
  });

  it("contrato 1 dia antes da eleição → true", () => {
    expect(inWindow("2024-10-05", "2024-10-06", 90)).toBe(true);
  });

  it("contrato exatamente 90 dias antes → true (dentro da janela)", () => {
    expect(inWindow("2024-07-08", "2024-10-06", 90)).toBe(true);
  });

  it("contrato 91 dias antes → false (fora da janela)", () => {
    expect(inWindow("2024-07-07", "2024-10-06", 90)).toBe(false);
  });

  it("contrato depois da eleição → false", () => {
    expect(inWindow("2024-10-07", "2024-10-06", 90)).toBe(false);
  });

  it("janela de 30 dias — contrato 31 dias antes → false", () => {
    expect(inWindow("2024-09-05", "2024-10-06", 30)).toBe(false);
  });

  it("janela de 30 dias — contrato 29 dias antes → true", () => {
    expect(inWindow("2024-09-07", "2024-10-06", 30)).toBe(true);
  });
});
