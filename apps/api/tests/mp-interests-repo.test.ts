import { test, expect, describe, beforeEach } from "bun:test";
import { resetMpInterests } from "./helpers/db";
import {
  upsertMpInterests,
  countMpInterests,
  byDeputy,
  byEntityName,
  type MpInterest,
} from "../src/repo/mp-interests";
import { sql } from "../src/db/client";

const mk = (over: Partial<MpInterest> = {}): MpInterest => ({
  id: "ar-ri:XV:1893:participacao-social:banco-comercial-portugues:1",
  deputyName: "Pedro Artur Barreirinhas Sales Guedes Coimbra",
  legislatura: "XV",
  category: "participacao-social",
  description: "117440 ações — Sistema Financeiro",
  entityName: "Banco Comercial Português",
  entityNif: null,
  role: null,
  period: null,
  url: "https://app.parlamento.pt/webutils/docs/doc.txt?fich=RegistoInteressesXV_json.txt",
  raw: { Sociedade: "Banco Comercial Português", Participacao: "117440 ações" },
  ...over,
});

describe("upsertMpInterests — round-trip DB", () => {
  beforeEach(async () => {
    await resetMpInterests();
  });

  test("insere 2 interesses e devolve a contagem", async () => {
    const n = await upsertMpInterests([
      mk({ id: "i:1" }),
      mk({ id: "i:2", category: "cargo", entityName: "Águas de Coimbra, EM", role: "Presidente do CA" }),
    ]);
    expect(n).toBe(2);
    expect(await countMpInterests()).toBe(2);
  });

  test("upsert idempotente — segunda chamada não duplica", async () => {
    const i = mk({ id: "i:idem" });
    await upsertMpInterests([i]);
    await upsertMpInterests([i]);
    expect(await countMpInterests()).toBe(1);
  });

  test("dedupe por id dentro do mesmo lote (o último vence)", async () => {
    const n = await upsertMpInterests([
      mk({ id: "i:dup", description: "antigo" }),
      mk({ id: "i:dup", description: "novo" }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT description FROM mp_interests WHERE id = 'i:dup'`;
    expect(row.description).toBe("novo");
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertMpInterests([mk({ id: "i:upd", entityNif: null })]);
    await upsertMpInterests([mk({ id: "i:upd", entityNif: "501234567" })]);
    const [row] = await sql`SELECT entity_nif FROM mp_interests WHERE id = 'i:upd'`;
    expect(row.entity_nif).toBe("501234567");
  });

  test("lê de volta todos os campos críticos", async () => {
    await upsertMpInterests([
      mk({
        id: "i:full",
        category: "cargo",
        entityName: "Águas de Coimbra, EM",
        entityNif: "500000000",
        role: "Presidente do Conselho de Administração",
        period: "2013-11-03 → 2015-10-22",
      }),
    ]);
    const [row] = await sql`SELECT * FROM mp_interests WHERE id = 'i:full'`;
    expect(row.deputy_name).toBe("Pedro Artur Barreirinhas Sales Guedes Coimbra");
    expect(row.legislatura).toBe("XV");
    expect(row.category).toBe("cargo");
    expect(row.entity_name).toBe("Águas de Coimbra, EM");
    expect(row.entity_nif).toBe("500000000");
    expect(row.role).toBe("Presidente do Conselho de Administração");
    expect(row.period).toBe("2013-11-03 → 2015-10-22");
    expect(row.raw).toMatchObject({ Sociedade: "Banco Comercial Português" });
  });

  test("entity_nif nulo é aceite (fonte raramente publica NIF)", async () => {
    const n = await upsertMpInterests([mk({ id: "i:nonif", entityNif: null })]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT entity_nif FROM mp_interests WHERE id = 'i:nonif'`;
    expect(row.entity_nif).toBeNull();
  });

  test("byDeputy devolve os interesses do Deputado (case-insensitive)", async () => {
    await upsertMpInterests([
      mk({ id: "i:a", category: "participacao-social" }),
      mk({ id: "i:b", category: "cargo", entityName: "Águas de Coimbra, EM" }),
    ]);
    const found = await byDeputy("pedro artur barreirinhas sales guedes coimbra");
    expect(found.length).toBe(2);
    expect(found.map((r) => r.category).sort()).toEqual(["cargo", "participacao-social"]);
  });

  test("byEntityName devolve interesses por nome de entidade (fuzzy — join de conflito)", async () => {
    await upsertMpInterests([
      mk({ id: "i:bcp", entityName: "Banco Comercial Português" }),
      mk({ id: "i:other", entityName: "Pharol", deputyName: "Outro Deputado" }),
    ]);
    const found = await byEntityName("Comercial Portug");
    expect(found.length).toBe(1);
    expect(found[0].entityName).toBe("Banco Comercial Português");
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertMpInterests([])).toBe(0);
  });
});
