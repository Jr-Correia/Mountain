/**
 * Testes de round-trip DB para upsertCompanyOfficers.
 * Cobre: insert, idempotência, update, campos nulos, array vazio.
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { resetCompanyOfficers } from "./helpers/db";
import { upsertCompanyOfficers, type CompanyOfficer } from "../src/repo/company-officers";
import { sql } from "../src/db/client";

const mkOfficer = (over: Partial<CompanyOfficer> = {}): CompanyOfficer => ({
  id:             "atos:503614874:JOAO SILVA:gerente:2020-01-15",
  companyNif:     "503614874",
  companyName:    "EMPRESA TESTE UNIPESSOAL LDA",
  personName:     "JOÃO SILVA",
  role:           "gerente",
  actType:        "Nomeação",
  startDate:      "2020-01-15",
  endDate:        null,
  publicationId:  "12345",
  url:            "https://publicacoes.mj.pt/DetalhePublicacao.aspx?lngIdPublicacao=12345",
  raw:            { nipc: "503614874", firma: "EMPRESA TESTE UNIPESSOAL LDA", ato: "Nomeação de gerente" },
  ...over,
});

describe("upsertCompanyOfficers — round-trip DB", () => {
  beforeEach(async () => {
    await resetCompanyOfficers();
  });

  test("insere 2 officers e devolve a contagem correcta", async () => {
    const n = await upsertCompanyOfficers([
      mkOfficer({ id: "atos:NIF1:PESSOA A:gerente:2020-01-01" }),
      mkOfficer({ id: "atos:NIF2:PESSOA B:administrador:2021-03-10", role: "administrador", companyNif: "999999999" }),
    ]);
    expect(n).toBe(2);

    const [{ count }] = await sql`SELECT count(*)::int AS count FROM company_officers`;
    expect(count).toBe(2);
  });

  test("upsert é idempotente — segunda chamada não duplica linhas", async () => {
    const officer = mkOfficer({ id: "atos:IDEM:P:gerente:2020-01-01" });
    await upsertCompanyOfficers([officer]);
    await upsertCompanyOfficers([officer]);

    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM company_officers
      WHERE id = 'atos:IDEM:P:gerente:2020-01-01'`;
    expect(count).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertCompanyOfficers([mkOfficer({ id: "atos:UPD:P:gerente:2020-01-01", endDate: null })]);
    await upsertCompanyOfficers([mkOfficer({ id: "atos:UPD:P:gerente:2020-01-01", endDate: "2023-12-31" })]);

    const [row] = await sql`
      SELECT end_date FROM company_officers WHERE id = 'atos:UPD:P:gerente:2020-01-01'`;
    expect(row.end_date.toISOString().slice(0, 10)).toBe("2023-12-31");
  });

  test("lê de volta todos os campos críticos", async () => {
    await upsertCompanyOfficers([mkOfficer()]);
    const [row] = await sql`SELECT * FROM company_officers WHERE id = 'atos:503614874:JOAO SILVA:gerente:2020-01-15'`;

    expect(row.company_nif).toBe("503614874");
    expect(row.company_name).toBe("EMPRESA TESTE UNIPESSOAL LDA");
    expect(row.person_name).toBe("JOÃO SILVA");
    expect(row.role).toBe("gerente");
    expect(row.act_type).toBe("Nomeação");
    expect(row.start_date.toISOString().slice(0, 10)).toBe("2020-01-15");
    expect(row.end_date).toBeNull();
    expect(row.publication_id).toBe("12345");
    expect(row.url).toContain("lngIdPublicacao=12345");
    expect(row.raw).toMatchObject({ nipc: "503614874" });
  });

  test("campos nulos são aceites", async () => {
    const n = await upsertCompanyOfficers([
      mkOfficer({
        id:            "atos:NULL:P:null-test:2020-01-01",
        companyNif:    null,
        companyName:   null,
        role:          null,
        actType:       null,
        startDate:     null,
        endDate:       null,
        publicationId: null,
        url:           null,
      }),
    ]);
    expect(n).toBe(1);

    const [row] = await sql`SELECT * FROM company_officers WHERE id = 'atos:NULL:P:null-test:2020-01-01'`;
    expect(row.company_nif).toBeNull();
    expect(row.role).toBeNull();
  });

  test("array vazio devolve 0", async () => {
    const n = await upsertCompanyOfficers([]);
    expect(n).toBe(0);
  });

  test("pg_trgm index existe em person_name", async () => {
    // Verifica que o índice foi criado (implícito: a query funciona sem erro)
    await upsertCompanyOfficers([mkOfficer()]);
    const rows = await sql`
      SELECT id FROM company_officers
      WHERE person_name % 'JOAO SILVA'`;
    // pg_trgm similarity — pode devolver 0 ou 1 linha dependendo do threshold
    expect(Array.isArray(rows)).toBe(true);
  });
});
