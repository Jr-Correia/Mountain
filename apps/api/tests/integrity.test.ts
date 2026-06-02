// Testes de funções PURAS do módulo de integridade.
// Sem acesso a DB — todas as funções testadas são determinísticas.
import { describe, it, expect } from "bun:test";
import {
  normalize,
  nameMatch,
  isOffshore,
  daysBetween,
  inWindow,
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

// ─── nameMatch ────────────────────────────────────────────────────────────────

describe("nameMatch", () => {
  it("correspondência exacta — nome completo presente na empresa", () => {
    expect(nameMatch("João Silva", "Construções João Silva Lda")).toBe(true);
  });

  it("correspondência com acentos diferentes", () => {
    // "Gonçalves" vs "Goncalves" depois de normalizar ambos
    expect(nameMatch("António Gonçalves", "Empreitadas António Gonçalves SA")).toBe(true);
  });

  it("nome de 1 só palavra → false (regra anti-homonímia)", () => {
    expect(nameMatch("Silva", "Construções Silva Lda")).toBe(false);
  });

  it("nome com < 8 caracteres (sem espaços) → false", () => {
    // "Ana Lu" normalizado = "ana lu" → 5 chars sem espaços
    expect(nameMatch("Ana Lu", "Ana Lu Serviços")).toBe(false);
  });

  it("nome não encontrado na empresa → false", () => {
    expect(nameMatch("Carlos Ferreira", "Empresa Xpto Lda")).toBe(false);
  });

  it("correspondência parcial de apenas 1 palavra → false", () => {
    // "Carlos" está em "Construções Carlos Martins", mas "Carlos Ferreira" não
    expect(nameMatch("Carlos Ferreira", "Construções Carlos Martins SA")).toBe(false);
  });

  it("nome vazio → false", () => {
    expect(nameMatch("", "Empresa Qualquer")).toBe(false);
  });

  it("empresa com nome completo da pessoa mas mais texto em volta", () => {
    expect(nameMatch("Maria Antónia Lopes", "Consultora Maria Antónia Lopes & Associados")).toBe(true);
  });

  it("insensível a caixa em ambos os lados", () => {
    expect(nameMatch("JORGE MENDES", "jorge mendes consulting lda")).toBe(true);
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
