/**
 * Testes do parser PURO do "Registo de Interesses dos Deputados" (sem IO).
 *
 * Fonte: parlamento.pt → Dados Abertos → Registo Biográfico → por legislatura →
 *        RegistoInteressesXX_json.txt (servido por app.parlamento.pt/webutils).
 *        JSON: array de Deputados, cada um com RegistoInteressesV1..V5.
 *        O modelo V5 (legislatura XV em diante) traz os line-items detalhados.
 *
 * Fixture REAL (capturada 2026-06-05 de RegistoInteressesXV_json.txt):
 *   registo-interesses-xv-sample.json — 3 Deputados reais:
 *     - Pedro Artur Barreirinhas Sales Guedes Coimbra (V5): 14 participações
 *       sociais (BCP, Pharol, …), 6+12 cargos, 1 apoio. Caso rico.
 *     - Diogo Feijóo Leão Campos Rodrigues (V5): cargos + 1 apoio; sociedade,
 *       serviço e outra-situação = "Nada a declarar" (devem ser filtrados).
 *     - Susana Isabel Pereira Espada (V3 apenas): cabeçalho biográfico, sem
 *       line-items → 0 interesses extraídos.
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseRegistoInteresses } from "../src/sources/registo-interesses/parse";

const raw = readFileSync(
  join(import.meta.dir, "fixtures", "registo-interesses-xv-sample.json"),
  "utf-8",
);
const json = JSON.parse(raw);

const URL = "https://app.parlamento.pt/webutils/docs/doc.txt?fich=RegistoInteressesXV_json.txt";

const rows = parseRegistoInteresses(json, { legislatura: "XV", sourceUrl: URL });

describe("parseRegistoInteresses — fixture real (legislatura XV)", () => {
  it("extrai vários interesses", () => {
    expect(rows.length).toBeGreaterThan(20);
  });

  it("preenche os campos comuns (deputy_name, legislatura, url)", () => {
    for (const r of rows) {
      expect(r.deputyName).toBeTruthy();
      expect(r.legislatura).toBe("XV");
      expect(r.url).toBe(URL);
      expect(r.id).toBeTruthy();
      expect(r.raw).toBeDefined();
    }
  });

  it("classifica participações sociais (GenSociedade → participacao-social)", () => {
    const bcp = rows.find(
      (r) =>
        r.deputyName === "Pedro Artur Barreirinhas Sales Guedes Coimbra" &&
        r.entityName === "Banco Comercial Português",
    );
    expect(bcp).toBeDefined();
    expect(bcp!.category).toBe("participacao-social");
    // a participação (nº de ações) entra na descrição
    expect(bcp!.description).toContain("117440");
  });

  it("classifica cargos/funções (GenCargos* → cargo) com período e papel", () => {
    const aguas = rows.find(
      (r) => r.entityName === "Águas de Coimbra, EM" && r.category === "cargo",
    );
    expect(aguas).toBeDefined();
    expect(aguas!.role).toContain("Presidente do Conselho de Administração");
    expect(aguas!.deputyName).toBe("Pedro Artur Barreirinhas Sales Guedes Coimbra");
    // período = início → termo
    expect(aguas!.period).toContain("2013-11-03");
    expect(aguas!.period).toContain("2015-10-22");
  });

  it("classifica apoios (GenApoios → apoio)", () => {
    const apoio = rows.find((r) => r.category === "apoio");
    expect(apoio).toBeDefined();
    expect(apoio!.entityName).toBeTruthy();
    expect(apoio!.description).toBeTruthy();
  });

  it("FILTRA itens 'Nada a declarar' (não são interesses reais)", () => {
    const nada = rows.filter((r) =>
      /nada a declarar/i.test(
        `${r.description ?? ""} ${r.entityName ?? ""} ${r.role ?? ""}`,
      ),
    );
    expect(nada.length).toBe(0);
  });

  it("NÃO extrai line-items de um registo só-V3 (Susana Espada)", () => {
    const susana = rows.filter((r) => /Susana Isabel Pereira Espada/i.test(r.deputyName ?? ""));
    expect(susana.length).toBe(0);
  });

  it("gera ids determinísticos e únicos dentro do lote", () => {
    const rows2 = parseRegistoInteresses(json, { legislatura: "XV", sourceUrl: URL });
    expect(rows[0].id).toBe(rows2[0].id);
    const ids = new Set(rows.map((r) => r.id));
    expect(ids.size).toBe(rows.length);
  });

  it("a categoria é sempre um valor conhecido", () => {
    const allowed = new Set(["cargo", "participacao-social", "atividade", "apoio", "outro"]);
    for (const r of rows) expect(allowed.has(r.category ?? "")).toBe(true);
  });

  it("conta as 14 participações sociais reais do Deputado Pedro Coimbra", () => {
    const part = rows.filter(
      (r) =>
        r.deputyName === "Pedro Artur Barreirinhas Sales Guedes Coimbra" &&
        r.category === "participacao-social",
    );
    expect(part.length).toBe(14);
  });
});

describe("parseRegistoInteresses — robustez", () => {
  it("null/undefined → []", () => {
    expect(parseRegistoInteresses(null, { legislatura: "XV", sourceUrl: URL })).toEqual([]);
    expect(parseRegistoInteresses(undefined, { legislatura: "XV", sourceUrl: URL })).toEqual([]);
  });

  it("array vazio → []", () => {
    expect(parseRegistoInteresses([], { legislatura: "XV", sourceUrl: URL })).toEqual([]);
  });

  it("objeto sem versões conhecidas → [] (tolerante)", () => {
    const out = parseRegistoInteresses([{ foo: "bar" }], { legislatura: "XV", sourceUrl: URL });
    expect(out).toEqual([]);
  });

  it("extrai um NIF do texto livre quando presente", () => {
    const synthetic = [
      {
        RegistoInteressesV5: {
          NomeIdentificacao: "Teste NIF",
          Legislatura: "XV",
          Categoria: "Deputado(a)",
          GenSociedade: [
            {
              Sociedade: "Empresa X, Lda (NIF 501234567)",
              Participacao: "50 quotas",
              Natureza: "Sociedade comercial",
              NaturezaArea: "Lisboa",
              LocalSede: "Lisboa",
            },
          ],
        },
      },
    ];
    const out = parseRegistoInteresses(synthetic, { legislatura: "XV", sourceUrl: URL });
    const soc = out.find((r) => r.category === "participacao-social");
    expect(soc).toBeDefined();
    expect(soc!.entityNif).toBe("501234567");
  });
});
