/**
 * Testes de round-trip DB para upsertEntityCae / getEntityCae.
 * Cobre: insert, idempotência, update, array text[], campos nulos, array vazio.
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { resetEntityCae } from "./helpers/db";
import {
  upsertEntityCae,
  getEntityCae,
  countEntityCae,
  type EntityCae,
} from "../src/repo/entity-cae";
import { sql } from "../src/db/client";

const mk = (over: Partial<EntityCae> = {}): EntityCae => ({
  nif: "500697256",
  caePrincipal: "70100",
  caeSecundarios: ["55206", "58130"],
  firma: "EDP, S.A.",
  raw: { source: "sicae", nipc: "500697256" },
  ...over,
});

describe("upsertEntityCae — round-trip DB", () => {
  beforeEach(async () => {
    await resetEntityCae();
  });

  test("insere 2 registos e devolve a contagem", async () => {
    const n = await upsertEntityCae([
      mk({ nif: "500000001" }),
      mk({ nif: "500000002", caePrincipal: "46900", caeSecundarios: [] }),
    ]);
    expect(n).toBe(2);
    expect(await countEntityCae()).toBe(2);
  });

  test("upsert é idempotente — segunda chamada não duplica", async () => {
    await upsertEntityCae([mk()]);
    await upsertEntityCae([mk()]);
    expect(await countEntityCae()).toBe(1);
  });

  test("lê de volta o array text[] e a firma", async () => {
    await upsertEntityCae([mk()]);
    const r = await getEntityCae("500697256");
    expect(r).not.toBeNull();
    expect(r!.caePrincipal).toBe("70100");
    expect(r!.caeSecundarios).toEqual(["55206", "58130"]);
    expect(r!.firma).toBe("EDP, S.A.");
    expect(r!.raw).toMatchObject({ source: "sicae" });
  });

  test("actualiza campos num segundo upsert (cae_secundarios e firma)", async () => {
    await upsertEntityCae([mk({ caeSecundarios: ["55206"], firma: "EDP" })]);
    await upsertEntityCae([mk({ caeSecundarios: ["55206", "58130", "12345"], firma: "EDP, S.A." })]);
    const r = await getEntityCae("500697256");
    expect(r!.caeSecundarios).toEqual(["55206", "58130", "12345"]);
    expect(r!.firma).toBe("EDP, S.A.");
  });

  test("array de secundários vazio é aceite e persistido como {}", async () => {
    await upsertEntityCae([mk({ nif: "500000003", caeSecundarios: [] })]);
    const r = await getEntityCae("500000003");
    expect(r!.caeSecundarios).toEqual([]);
  });

  test("campos nulos (principal/firma) são aceites", async () => {
    const n = await upsertEntityCae([
      mk({ nif: "500000004", caePrincipal: null, firma: null, caeSecundarios: [] }),
    ]);
    expect(n).toBe(1);
    const r = await getEntityCae("500000004");
    expect(r!.caePrincipal).toBeNull();
    expect(r!.firma).toBeNull();
  });

  test("array vazio de input devolve 0", async () => {
    expect(await upsertEntityCae([])).toBe(0);
  });

  test("gin index em cae_secundarios funciona (query por contains)", async () => {
    await upsertEntityCae([mk()]);
    const rows = await sql`
      SELECT nif FROM entity_cae WHERE cae_secundarios @> ARRAY['58130']::text[]`;
    expect(rows.length).toBe(1);
  });
});
