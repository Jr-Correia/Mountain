import { test, expect, describe, beforeEach } from "bun:test";
import { resetCertifiedEntities } from "./helpers/db";
import {
  upsertCertifiedEntities,
  countCertifiedEntities,
  byNif,
  type CertifiedEntity,
} from "../src/repo/certified-entities";
import { sql } from "../src/db/client";

const mk = (over: Partial<CertifiedEntity> = {}): CertifiedEntity => ({
  id: "dgert:509889824",
  nif: "509889824",
  name: "100% Genial, Unipessoal, Lda.",
  certifier: "DGERT",
  areas: ["090", "345", "862"],
  status: "certificada",
  certifiedSince: null,
  url: "https://balcao.dgert.gov.pt/certifica/.../portal-certifica-entidades-certificadas-dgert",
  raw: { source: "balcao.dgert.gov.pt/certifica", nipc: "509889824" },
  ...over,
});

describe("upsertCertifiedEntities — round-trip DB", () => {
  beforeEach(async () => {
    await resetCertifiedEntities();
  });

  test("insere 2 entidades e devolve a contagem", async () => {
    const n = await upsertCertifiedEntities([
      mk({ id: "dgert:1", nif: "111111111" }),
      mk({ id: "dgert:2", nif: "222222222", name: "Outra, Lda." }),
    ]);
    expect(n).toBe(2);
    expect(await countCertifiedEntities()).toBe(2);
  });

  test("upsert idempotente — segunda chamada não duplica", async () => {
    const e = mk({ id: "dgert:idem" });
    await upsertCertifiedEntities([e]);
    await upsertCertifiedEntities([e]);
    expect(await countCertifiedEntities()).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertCertifiedEntities([mk({ id: "dgert:upd", status: "certificada" })]);
    await upsertCertifiedEntities([mk({ id: "dgert:upd", status: "revogada" })]);
    const [row] = await sql`SELECT status FROM certified_entities WHERE id = 'dgert:upd'`;
    expect(row.status).toBe("revogada");
  });

  test("round-trip do array de áreas (text[])", async () => {
    await upsertCertifiedEntities([mk({ id: "dgert:areas", areas: ["090", "146", "862"] })]);
    const [row] = await sql`SELECT areas FROM certified_entities WHERE id = 'dgert:areas'`;
    expect(row.areas).toEqual(["090", "146", "862"]);
  });

  test("areas null é aceite", async () => {
    const n = await upsertCertifiedEntities([mk({ id: "dgert:noareas", areas: null })]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT areas FROM certified_entities WHERE id = 'dgert:noareas'`;
    expect(row.areas).toBeNull();
  });

  test("certifier tem default 'DGERT' quando passado", async () => {
    await upsertCertifiedEntities([mk({ id: "dgert:cert" })]);
    const [row] = await sql`SELECT certifier FROM certified_entities WHERE id = 'dgert:cert'`;
    expect(row.certifier).toBe("DGERT");
  });

  test("lê de volta todos os campos críticos", async () => {
    await upsertCertifiedEntities([mk({ id: "dgert:full" })]);
    const [row] = await sql`SELECT * FROM certified_entities WHERE id = 'dgert:full'`;
    expect(row.nif).toBe("509889824");
    expect(row.name).toBe("100% Genial, Unipessoal, Lda.");
    expect(row.certifier).toBe("DGERT");
    expect(row.areas).toEqual(["090", "345", "862"]);
    expect(row.status).toBe("certificada");
    expect(row.certified_since).toBeNull();
    expect(row.raw).toMatchObject({ source: "balcao.dgert.gov.pt/certifica" });
  });

  test("byNif faz o lookup pela join key principal", async () => {
    await upsertCertifiedEntities([mk({ id: "dgert:lk", nif: "509889824" })]);
    const found = await byNif("509889824");
    expect(found).not.toBeNull();
    expect(found!.name).toBe("100% Genial, Unipessoal, Lda.");
    expect(found!.areas).toEqual(["090", "345", "862"]);
  });

  test("byNif devolve null quando não existe", async () => {
    expect(await byNif("000000000")).toBeNull();
  });

  test("nif null é aceite (entidade sem NIPC válido)", async () => {
    const n = await upsertCertifiedEntities([
      mk({ id: "dgert:nonif", nif: null }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT nif FROM certified_entities WHERE id = 'dgert:nonif'`;
    expect(row.nif).toBeNull();
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertCertifiedEntities([])).toBe(0);
  });

  test("JOIN certified_entities.nif ↔ entities.nif", async () => {
    // Cruzamento-chave: uma entidade certificada que existe em `entities`.
    await sql`TRUNCATE entities`;
    await sql`INSERT INTO entities (id, nif, name, source, raw)
      VALUES ('ent-x', '509889824', 'Empresa X', 'test', ${sql.json({})})`;
    await upsertCertifiedEntities([mk({ id: "dgert:join", nif: "509889824" })]);
    const rows = await sql`
      SELECT e.name AS entity_name, c.name AS certified_name
      FROM certified_entities c
      JOIN entities e ON e.nif = c.nif
      WHERE c.nif = '509889824'`;
    expect(rows.length).toBe(1);
    expect(rows[0].entity_name).toBe("Empresa X");
  });
});
