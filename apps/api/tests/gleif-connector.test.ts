/**
 * Conector + repo do GLEIF — round-trip em BD via páginas injetadas (sem rede).
 * Usa o fixture REAL (gleif-pt-lei.json, 5 registos) como página 1 e uma 2.ª
 * página sintética mínima para exercitar a paginação e a idempotência.
 */
import { describe, test, expect, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ingestGleif, buildGleifUrl } from "../src/sources/gleif/connector";
import { upsertLeiEntities, type LeiEntity } from "../src/repo/lei-entities";
import { resetLeiEntities } from "./helpers/db";
import { sql } from "../src/db/client";

const page1 = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures", "gleif-pt-lei.json"), "utf-8"),
) as Record<string, unknown>;

// Página 2 sintética: 1 registo extra (LEI distinto) para testar a soma entre páginas.
const page2 = {
  meta: { pagination: { currentPage: 2, perPage: 5, total: 17855, lastPage: 3571 } },
  data: [
    {
      type: "lei-records",
      id: "TESTLEI0000000000099",
      attributes: {
        lei: "TESTLEI0000000000099",
        entity: {
          legalName: { name: "EMPRESA SINTÉTICA DE TESTE, LDA", language: "pt" },
          legalAddress: { country: "PT" },
          legalForm: { id: "USOG", other: null },
          registeredAt: { id: "RA000487", other: null },
          registeredAs: "999888777",
          status: "ACTIVE",
        },
      },
    },
  ],
};

const mkRow = (over: Partial<LeiEntity> = {}): LeiEntity => ({
  id: "TESTLEI0000000000001",
  lei: "TESTLEI0000000000001",
  legalName: "ENTIDADE TESTE LDA",
  country: "PT",
  legalForm: "USOG",
  status: "ACTIVE",
  registrationAuthority: "RA000487",
  registrationId: "500000001",
  raw: { id: "TESTLEI0000000000001" },
  ...over,
});

describe("buildGleifUrl", () => {
  test("monta filtro de país + paginação", () => {
    const url = buildGleifUrl("PT", 2, 100);
    expect(url).toContain("filter%5Bentity.legalAddress.country%5D=PT");
    expect(url).toContain("page%5Bsize%5D=100");
    expect(url).toContain("page%5Bnumber%5D=2");
    expect(url).toContain("https://api.gleif.org/api/v1/lei-records?");
  });
  test("normaliza o país para maiúsculas", () => {
    expect(buildGleifUrl("pt", 1, 100)).toContain("country%5D=PT");
  });
  test("adiciona filtros extra (partição) ANDed ao país", () => {
    const url = buildGleifUrl("PT", 1, 100, { "registration.status": "ISSUED" });
    expect(url).toContain("filter%5Bentity.legalAddress.country%5D=PT");
    expect(url).toContain("filter%5Bregistration.status%5D=ISSUED");
  });
  test("suporta sub-split por dois filtros (status + category)", () => {
    const url = buildGleifUrl("PT", 1, 100, {
      "registration.status": "ISSUED",
      "entity.category": "GENERAL",
    });
    expect(url).toContain("filter%5Bregistration.status%5D=ISSUED");
    expect(url).toContain("filter%5Bentity.category%5D=GENERAL");
  });
  test("sem filtros extra mantém o URL legado (compat)", () => {
    const url = buildGleifUrl("PT", 3, 100);
    expect(url).not.toContain("registration.status");
    expect(url).toContain("page%5Bnumber%5D=3");
  });
});

describe("ingestGleif — páginas injetadas (sem rede)", () => {
  beforeEach(async () => {
    await resetLeiEntities();
  });

  test("ingere o fixture real (5) + página 2 (1) = 6 entidades, 2 páginas", async () => {
    const res = await ingestGleif({ pages: [page1, page2] });
    expect(res.pages).toBe(2);
    expect(res.entities).toBe(6);
    expect(res.skipped).toBe(0);
    expect(res.total).toBe(17855);

    const [{ count }] = await sql`SELECT count(*)::int AS count FROM lei_entities`;
    expect(count).toBe(6);
  });

  test("persiste campos críticos de um registo real", async () => {
    await ingestGleif({ pages: [page1] });
    const [row] = await sql`SELECT * FROM lei_entities WHERE id = '98450093B09B7B82BD30'`;
    expect(row.lei).toBe("98450093B09B7B82BD30");
    expect(row.legal_name).toBe("Wisdom Embrace - Lda");
    expect(row.country).toBe("PT");
    expect(row.legal_form).toBe("USOG");
    expect(row.status).toBe("ACTIVE");
    expect(row.registration_authority).toBe("RA000487");
    expect(row.registration_id).toBe("515985155");
    expect(row.raw).toMatchObject({ id: "98450093B09B7B82BD30" });
  });

  test("é idempotente — segunda corrida não duplica", async () => {
    await ingestGleif({ pages: [page1, page2] });
    await ingestGleif({ pages: [page1, page2] });
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM lei_entities`;
    expect(count).toBe(6);
  });

  test("tolerante — registo inválido (sem lei/id) é skipped sem derrubar a corrida", async () => {
    const bad = {
      meta: { pagination: { total: 1 } },
      data: [{ attributes: { entity: { legalName: { name: "sem lei" } } } }],
    };
    const res = await ingestGleif({ pages: [bad as any] });
    expect(res.entities).toBe(0);
    expect(res.skipped).toBe(1);
    expect(res.pages).toBe(1);
  });

  test("página vazia → 0 entidades", async () => {
    const res = await ingestGleif({ pages: [{ meta: { pagination: { total: 0 } }, data: [] }] });
    expect(res.entities).toBe(0);
  });
});

describe("upsertLeiEntities — round-trip direto", () => {
  beforeEach(async () => {
    await resetLeiEntities();
  });

  test("insere 2 e devolve contagem", async () => {
    const n = await upsertLeiEntities([
      mkRow({ id: "TESTLEI0000000000A01", lei: "TESTLEI0000000000A01" }),
      mkRow({ id: "TESTLEI0000000000A02", lei: "TESTLEI0000000000A02" }),
    ]);
    expect(n).toBe(2);
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM lei_entities`;
    expect(count).toBe(2);
  });

  test("upsert é idempotente — segunda chamada não duplica", async () => {
    const row = mkRow({ id: "TESTLEI000000000IDEM", lei: "TESTLEI000000000IDEM" });
    await upsertLeiEntities([row]);
    await upsertLeiEntities([row]);
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM lei_entities WHERE id = 'TESTLEI000000000IDEM'`;
    expect(count).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertLeiEntities([mkRow({ id: "TESTLEI00000000UPD01", lei: "TESTLEI00000000UPD01", legalName: "ANTIGO" })]);
    await upsertLeiEntities([mkRow({ id: "TESTLEI00000000UPD01", lei: "TESTLEI00000000UPD01", legalName: "NOVO NOME" })]);
    const [row] = await sql`SELECT legal_name FROM lei_entities WHERE id = 'TESTLEI00000000UPD01'`;
    expect(row.legal_name).toBe("NOVO NOME");
  });

  test("dedupe por id dentro do lote (último vence)", async () => {
    const n = await upsertLeiEntities([
      mkRow({ id: "TESTLEI00000000DUP01", lei: "TESTLEI00000000DUP01", legalName: "primeiro" }),
      mkRow({ id: "TESTLEI00000000DUP01", lei: "TESTLEI00000000DUP01", legalName: "ultimo" }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT legal_name FROM lei_entities WHERE id = 'TESTLEI00000000DUP01'`;
    expect(row.legal_name).toBe("ultimo");
  });

  test("campos null são aceites", async () => {
    const n = await upsertLeiEntities([
      mkRow({ id: "TESTLEI00000000NIL01", lei: "TESTLEI00000000NIL01", legalName: null, legalForm: null, status: null, registrationAuthority: null, registrationId: null }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT * FROM lei_entities WHERE id = 'TESTLEI00000000NIL01'`;
    expect(row.legal_name).toBeNull();
    expect(row.registration_id).toBeNull();
  });

  test("array vazio → 0", async () => {
    expect(await upsertLeiEntities([])).toBe(0);
  });

  test("join key: registration_id encontra a linha (índice b-tree)", async () => {
    await upsertLeiEntities([mkRow({ id: "TESTLEI0000000NIF001", lei: "TESTLEI0000000NIF001", registrationId: "501234567" })]);
    const rows = await sql`SELECT id FROM lei_entities WHERE registration_id = '501234567'`;
    expect(rows.map((r: any) => r.id)).toEqual(["TESTLEI0000000NIF001"]);
  });
});
