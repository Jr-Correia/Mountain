/**
 * Testes do parser puro de atos societários (sem IO).
 * Fixture: apps/api/tests/fixtures/atos-detail-sample.json
 *
 * Cobre:
 *  - extração de nome, cargo, tipo de ato, data
 *  - id estável (hash determinístico)
 *  - múltiplos nomes por publicação
 *  - publicação sem nome extraível (linha anónima)
 *  - NIF da empresa (companyNif override vs pub.nipc)
 *  - deduplicação por id
 *  - officerId: mesmos inputs → mesmo id
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseAtos, officerId, type PublicacaoRaw } from "../src/sources/atos-societarios/parse";

const FIXTURE_PATH = join(import.meta.dir, "fixtures", "atos-detail-sample.json");
const fixture: PublicacaoRaw[] = JSON.parse(readFileSync(FIXTURE_PATH, "utf-8"));

// ── helper ──────────────────────────────────────────────────────────────────

function mkPub(over: Partial<PublicacaoRaw>): PublicacaoRaw {
  return {
    publicationId: "9999",
    nipc:          "500000001",
    firma:         "EMPRESA TESTE LDA",
    publicationDate: "01/01/2024",
    url:           "https://publicacoes.mj.pt/DetalhePublicacao.aspx?lngIdPublicacao=9999",
    texto:         "Texto de teste.",
    tipoAto:       "Nomeação de gerente",
    ...over,
  };
}

// ── officerId ────────────────────────────────────────────────────────────────

describe("officerId", () => {
  it("é determinístico: mesmos inputs → mesmo id", () => {
    const a = officerId("503614874", "MARIA SILVA", "Nomeação", "2024-01-15");
    const b = officerId("503614874", "MARIA SILVA", "Nomeação", "2024-01-15");
    expect(a).toBe(b);
  });

  it("começa com 'atos:'", () => {
    expect(officerId("503614874", "TEST", null, null)).toMatch(/^atos:[a-f0-9]{32}$/);
  });

  it("inputs diferentes → ids diferentes", () => {
    const a = officerId("503614874", "JOAO", "Nomeação", "2024-01-01");
    const b = officerId("503614874", "MARIA", "Nomeação", "2024-01-01");
    expect(a).not.toBe(b);
  });
});

// ── parseAtos com fixture real ────────────────────────────────────────────────

describe("parseAtos — fixture atos-detail-sample.json", () => {
  const officers = parseAtos(fixture);

  it("devolve pelo menos 5 officers do fixture (5 publicações, algumas com 2 nomes)", () => {
    expect(officers.length).toBeGreaterThanOrEqual(5);
  });

  it("extrai MARIA FERNANDA COSTA RODRIGUES como gerente (pub 7234501)", () => {
    const o = officers.find((x) => x.personName.includes("MARIA FERNANDA COSTA RODRIGUES"));
    expect(o).toBeDefined();
    expect(o!.role).toBe("gerente");
    expect(o!.actType).toBe("Nomeação");
    expect(o!.companyNif).toBe("503614874");
    expect(o!.companyName).toBe("TECH SOLUTIONS UNIPESSOAL LDA");
    expect(o!.publicationId).toBe("7234501");
  });

  it("extrai ANTÓNIO MANUEL FERREIRA SOUSA como gerente cessação (pub 7198322)", () => {
    const o = officers.find((x) => x.personName.includes("ANTÓNIO MANUEL FERREIRA SOUSA"));
    expect(o).toBeDefined();
    expect(o!.actType).toBe("Cessação");
    expect(o!.companyNif).toBe("503614874");
  });

  it("extrai data do ato como startDate (2024-03-10 de pub 7234501)", () => {
    const o = officers.find((x) => x.personName.includes("MARIA FERNANDA COSTA RODRIGUES"));
    expect(o!.startDate).toBe("2024-03-10");
  });

  it("extrai data do ato 2024-01-10 de pub 7198322", () => {
    const o = officers.find((x) => x.personName.includes("ANTÓNIO MANUEL FERREIRA SOUSA"));
    expect(o!.startDate).toBe("2024-01-10");
  });

  it("extrai CARLOS ALBERTO PINTO MENDES da pub 6944112 (alteração dupla)", () => {
    const o = officers.find((x) => x.personName.includes("CARLOS ALBERTO PINTO MENDES"));
    expect(o).toBeDefined();
    expect(o!.companyNif).toBe("503614874");
  });

  it("extrai RUI JORGE LOPES BATISTA da pub 6944112 (cessação)", () => {
    const o = officers.find((x) => x.personName.includes("RUI JORGE LOPES BATISTA"));
    expect(o).toBeDefined();
  });

  it("extrai PEDRO MIGUEL ALVES SANTOS como administrador (pub 5512900)", () => {
    const o = officers.find((x) => x.personName.includes("PEDRO MIGUEL ALVES SANTOS"));
    expect(o).toBeDefined();
    expect(o!.role).toBe("administrador");
    expect(o!.companyNif).toBe("500123456");
  });

  it("extrai ANA PAULA RIBEIRO CORREIA como gerente (pub 5512901)", () => {
    const o = officers.find((x) => x.personName.includes("ANA PAULA RIBEIRO CORREIA"));
    expect(o).toBeDefined();
    expect(o!.role).toBe("gerente");
  });

  it("todos os officers têm id com prefixo 'atos:'", () => {
    for (const o of officers) {
      expect(o.id).toMatch(/^atos:/);
    }
  });

  it("todos os officers têm url da publicação", () => {
    for (const o of officers) {
      expect(o.url).toContain("lngIdPublicacao");
    }
  });

  it("resultado é deduplicado por id", () => {
    const ids = officers.map((o) => o.id);
    const unique = new Set(ids);
    expect(ids.length).toBe(unique.size);
  });
});

// ── parseAtos com companyNif override ─────────────────────────────────────────

describe("parseAtos — companyNif override", () => {
  it("usa o NIF fornecido em vez do nipc da publicação", () => {
    const pubs: PublicacaoRaw[] = [
      mkPub({
        nipc: "111111111",
        texto: "Nome: TESTE OVERRIDE NOME. Data do ato: 15/06/2023.",
        tipoAto: "Nomeação de gerente",
      }),
    ];
    const officers = parseAtos(pubs, "999999999");
    expect(officers[0]?.companyNif).toBe("999999999");
  });
});

// ── parseAtos: publicação sem nome extraível ───────────────────────────────────

describe("parseAtos — publicação sem nome extraível", () => {
  it("cria uma linha anónima com personName='_unknown_'", () => {
    const pubs: PublicacaoRaw[] = [
      mkPub({
        texto: "Registo de ato societário. Data do ato: 10/10/2023.",
        tipoAto: "Alteração",
      }),
    ];
    const officers = parseAtos(pubs);
    expect(officers).toHaveLength(1);
    expect(officers[0].personName).toBe("_unknown_");
  });
});

// ── parseAtos: array vazio ─────────────────────────────────────────────────────

describe("parseAtos — array vazio", () => {
  it("devolve [] para input vazio", () => {
    expect(parseAtos([])).toHaveLength(0);
  });

  it("ignora publicações sem texto", () => {
    const pubs: PublicacaoRaw[] = [mkPub({ texto: "" }), mkPub({ texto: "   " })];
    expect(parseAtos(pubs)).toHaveLength(0);
  });
});

// ── parseAtos: deduplicação ────────────────────────────────────────────────────

describe("parseAtos — deduplicação", () => {
  it("duas publicações com mesmo hash → uma só linha", () => {
    const pub = mkPub({
      texto: "Nome: JOAO MANUEL PEREIRA DA SILVA. Data do ato: 01/03/2024.",
      tipoAto: "Nomeação de gerente",
    });
    const officers = parseAtos([pub, pub]);
    const ids = officers.map((o) => o.id);
    const unique = new Set(ids);
    expect(ids.length).toBe(unique.size);
  });
});

// ── parseAtos: datas ────────────────────────────────────────────────────────────

describe("parseAtos — conversão de datas", () => {
  it("converte DD/MM/YYYY para YYYY-MM-DD", () => {
    const pubs: PublicacaoRaw[] = [
      mkPub({ texto: "Nome: TESTE NOME VALIDO. Data do ato: 25/12/2023.", tipoAto: "Nomeação de gerente" }),
    ];
    const officers = parseAtos(pubs);
    const o = officers.find((x) => x.personName.includes("TESTE NOME VALIDO"));
    expect(o?.startDate).toBe("2023-12-25");
  });

  it("cai para a data da publicação se não encontrar Data do ato", () => {
    const pubs: PublicacaoRaw[] = [
      mkPub({
        publicationDate: "10/06/2022",
        texto: "Nome: FALLBACK DATA NOME. Cargo: gerente.",
        tipoAto: "Nomeação de gerente",
      }),
    ];
    const officers = parseAtos(pubs);
    const o = officers.find((x) => x.personName.includes("FALLBACK DATA NOME"));
    // Deve usar a publicationDate como fallback
    expect(o?.startDate).toBe("2022-06-10");
  });
});
