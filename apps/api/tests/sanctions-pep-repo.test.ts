import { test, expect, describe, beforeEach } from "bun:test";
import { resetSanctionsPep } from "./helpers/db";
import { upsertSanctionsPep, type SanctionsPep } from "../src/repo/sanctions-pep";
import { sql } from "../src/db/client";

const mkRow = (over: Partial<SanctionsPep> = {}): SanctionsPep => ({
  id: "os:TEST-001",
  schema: "Person",
  name: "JOÃO TESTE",
  aliases: ["J. Teste", "John Test"],
  countries: ["pt", "ru"],
  topics: ["sanction", "role.pep"],
  datasets: ["us_ofac_sdn", "eu_fsf"],
  birthDate: "1970-05-04",
  url: "https://www.opensanctions.org/entities/os:TEST-001/",
  raw: { id: "os:TEST-001", schema: "Person", properties: { name: ["JOÃO TESTE"] } },
  ...over,
});

describe("upsertSanctionsPep — round-trip DB", () => {
  beforeEach(async () => {
    await resetSanctionsPep();
  });

  test("insere 2 linhas e devolve a contagem correcta", async () => {
    const n = await upsertSanctionsPep([
      mkRow({ id: "os:A-001" }),
      mkRow({ id: "os:A-002" }),
    ]);
    expect(n).toBe(2);
    const [{ count }] = await sql`SELECT count(*)::int as count FROM sanctions_pep`;
    expect(count).toBe(2);
  });

  test("upsert é idempotente — segunda chamada não duplica", async () => {
    const row = mkRow({ id: "os:IDEM-001" });
    await upsertSanctionsPep([row]);
    await upsertSanctionsPep([row]);
    const [{ count }] = await sql`SELECT count(*)::int as count FROM sanctions_pep WHERE id = 'os:IDEM-001'`;
    expect(count).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertSanctionsPep([mkRow({ id: "os:UPD-001", name: "ANTIGO" })]);
    await upsertSanctionsPep([mkRow({ id: "os:UPD-001", name: "NOVO NOME" })]);
    const [row] = await sql`SELECT name FROM sanctions_pep WHERE id = 'os:UPD-001'`;
    expect(row.name).toBe("NOVO NOME");
  });

  test("lê de volta todos os campos críticos (arrays incluídos)", async () => {
    await upsertSanctionsPep([mkRow()]);
    const [row] = await sql`SELECT * FROM sanctions_pep WHERE id = 'os:TEST-001'`;
    expect(row.schema).toBe("Person");
    expect(row.name).toBe("JOÃO TESTE");
    expect(row.aliases).toEqual(["J. Teste", "John Test"]);
    expect(row.countries).toEqual(["pt", "ru"]);
    expect(row.topics).toEqual(["sanction", "role.pep"]);
    expect(row.datasets).toEqual(["us_ofac_sdn", "eu_fsf"]);
    expect(row.birth_date).toBe("1970-05-04");
    expect(row.raw).toMatchObject({ id: "os:TEST-001" });
  });

  test("dedupe por id dentro do lote (último vence)", async () => {
    const n = await upsertSanctionsPep([
      mkRow({ id: "os:DUP-1", name: "primeiro" }),
      mkRow({ id: "os:DUP-1", name: "ultimo" }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT name FROM sanctions_pep WHERE id = 'os:DUP-1'`;
    expect(row.name).toBe("ultimo");
  });

  test("arrays vazios e campos null são aceites", async () => {
    const n = await upsertSanctionsPep([
      mkRow({ id: "os:NIL-1", schema: null, name: null, aliases: [], countries: [], topics: [], datasets: [], birthDate: null, url: null }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT * FROM sanctions_pep WHERE id = 'os:NIL-1'`;
    expect(row.name).toBeNull();
    expect(row.aliases).toEqual([]);
    expect(row.birth_date).toBeNull();
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertSanctionsPep([])).toBe(0);
  });

  test("filtragem por topics (GIN) — encontra PEP", async () => {
    await upsertSanctionsPep([
      mkRow({ id: "os:PEP-1", topics: ["role.pep"] }),
      mkRow({ id: "os:SANC-1", topics: ["sanction"] }),
    ]);
    const rows = await sql`SELECT id FROM sanctions_pep WHERE topics @> ARRAY['role.pep'] ORDER BY id`;
    expect(rows.map((r: any) => r.id)).toEqual(["os:PEP-1"]);
  });
});
