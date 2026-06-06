import { test, expect, describe, beforeEach } from "bun:test";
import { resetMediaOwnership } from "./helpers/db";
import { upsertMediaOwnership } from "../src/repo/media-ownership";
import { sql } from "../src/db/client";
import type { MediaOwnership } from "../src/repo/media-ownership";

const mk = (over: Partial<MediaOwnership> = {}): MediaOwnership => ({
  id: "erc:TEST-001",
  mediaOutlet: "SIC",
  mediaNif: null,
  ownerName: "SIC - Sociedade Independente de Comunicação, S.A.",
  ownerNif: null,
  stakePct: null,
  role: "operador",
  organ: null,
  declaredFlowEur: null,
  period: "registo",
  url: "https://docs.google.com/spreadsheets/d/X/export?format=csv",
  raw: { media_type: "televisao", numero_registo: "523383" },
  ...over,
});

describe("upsertMediaOwnership — round-trip DB", () => {
  beforeEach(async () => {
    await resetMediaOwnership();
  });

  test("insere 2 linhas e devolve a contagem correcta", async () => {
    const n = await upsertMediaOwnership([
      mk({ id: "erc:A-001", ownerName: "OP A" }),
      mk({ id: "erc:A-002", ownerName: "OP B" }),
    ]);
    expect(n).toBe(2);
    const [{ count }] = await sql`SELECT count(*)::int as count FROM media_ownership`;
    expect(count).toBe(2);
  });

  test("upsert é idempotente — segunda chamada não duplica", async () => {
    const row = mk({ id: "erc:IDEM-001" });
    await upsertMediaOwnership([row]);
    await upsertMediaOwnership([row]);
    const [{ count }] =
      await sql`SELECT count(*)::int as count FROM media_ownership WHERE id = 'erc:IDEM-001'`;
    expect(count).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertMediaOwnership([mk({ id: "erc:UPD-001", stakePct: null })]);
    await upsertMediaOwnership([mk({ id: "erc:UPD-001", stakePct: 12.5, declaredFlowEur: 50000 })]);
    const [row] =
      await sql`SELECT stake_pct::float as stake, declared_flow_eur::float as flow FROM media_ownership WHERE id = 'erc:UPD-001'`;
    expect(row.stake).toBe(12.5);
    expect(row.flow).toBe(50000);
  });

  test("lê de volta os campos críticos", async () => {
    await upsertMediaOwnership([
      mk({
        id: "erc:READ-001",
        role: "responsável de informação",
        organ: "Direção de Informação",
        ownerName: "Bernardo Ferrão",
        ownerNif: "123456789",
        mediaNif: "500229050",
      }),
    ]);
    const [row] = await sql`SELECT * FROM media_ownership WHERE id = 'erc:READ-001'`;
    expect(row.media_outlet).toBe("SIC");
    expect(row.owner_name).toBe("Bernardo Ferrão");
    expect(row.owner_nif).toBe("123456789");
    expect(row.media_nif).toBe("500229050");
    expect(row.role).toBe("responsável de informação");
    expect(row.organ).toBe("Direção de Informação");
    expect(row.period).toBe("registo");
    expect(row.raw).toMatchObject({ media_type: "televisao" });
  });

  test("owner_nif / stake_pct nulos são aceites", async () => {
    const n = await upsertMediaOwnership([mk({ id: "erc:NIL-001", ownerNif: null, stakePct: null })]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT owner_nif, stake_pct FROM media_ownership WHERE id = 'erc:NIL-001'`;
    expect(row.owner_nif).toBeNull();
    expect(row.stake_pct).toBeNull();
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertMediaOwnership([])).toBe(0);
  });
});
