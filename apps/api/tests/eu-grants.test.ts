import { test, expect, describe, beforeEach } from "bun:test";
import { resetEuGrants } from "./helpers/db";
import { upsertEuGrants } from "../src/repo/eu-grants";
import { sql } from "../src/db/client";
import type { EuGrant } from "../src/repo/eu-grants";

const mkGrant = (over: Partial<EuGrant> = {}): EuGrant => ({
  id: "prr:TEST-001",
  programme: "PRR",
  fund: "RRF",
  beneficiaryName: "EMPRESA TESTE SA",
  beneficiaryNif: "123456789",
  operationTitle: "Projeto Teste Digital",
  approvedAmount: 50000.00,
  paidAmount: 25000.00,
  municipality: "Lisboa",
  region: "Área Metropolitana de Lisboa",
  startDate: "2023-01-01",
  endDate: "2024-12-31",
  status: null,
  url: null,
  raw: { cd_projeto: "TEST-001", nif_entidade: "123456789" },
  ...over,
});

describe("upsertEuGrants — round-trip DB", () => {
  beforeEach(async () => {
    await resetEuGrants();
  });

  test("insere 2 grants e devolve a contagem correcta", async () => {
    const n = await upsertEuGrants([
      mkGrant({ id: "prr:A-001", beneficiaryNif: "111111111" }),
      mkGrant({ id: "prr:A-002", beneficiaryNif: "222222222" }),
    ]);
    expect(n).toBe(2);

    const [{ count }] = await sql`SELECT count(*)::int as count FROM eu_grants`;
    expect(count).toBe(2);
  });

  test("upsert é idempotente — segunda chamada não duplica linhas", async () => {
    const grant = mkGrant({ id: "prr:IDEM-001" });
    await upsertEuGrants([grant]);
    await upsertEuGrants([grant]);

    const [{ count }] = await sql`SELECT count(*)::int as count FROM eu_grants WHERE id = 'prr:IDEM-001'`;
    expect(count).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertEuGrants([mkGrant({ id: "prr:UPD-001", paidAmount: 100 })]);
    await upsertEuGrants([mkGrant({ id: "prr:UPD-001", paidAmount: 9999.99 })]);

    const [row] = await sql`SELECT paid_amount::float as paid_amount FROM eu_grants WHERE id = 'prr:UPD-001'`;
    expect(row.paid_amount).toBe(9999.99);
  });

  test("lê de volta todos os campos críticos", async () => {
    await upsertEuGrants([mkGrant()]);
    const [row] = await sql`SELECT * FROM eu_grants WHERE id = 'prr:TEST-001'`;

    expect(row.programme).toBe("PRR");
    expect(row.fund).toBe("RRF");
    expect(row.beneficiary_name).toBe("EMPRESA TESTE SA");
    expect(row.beneficiary_nif).toBe("123456789");
    expect(row.operation_title).toBe("Projeto Teste Digital");
    expect(Number(row.approved_amount)).toBe(50000.00);
    expect(Number(row.paid_amount)).toBe(25000.00);
    expect(row.municipality).toBe("Lisboa");
    expect(row.start_date.toISOString().slice(0, 10)).toBe("2023-01-01");
    expect(row.end_date.toISOString().slice(0, 10)).toBe("2024-12-31");
    expect(row.raw).toMatchObject({ cd_projeto: "TEST-001" });
  });

  test("beneficiary_nif nulo é aceite", async () => {
    const n = await upsertEuGrants([mkGrant({ id: "prr:NIL-001", beneficiaryNif: null })]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT beneficiary_nif FROM eu_grants WHERE id = 'prr:NIL-001'`;
    expect(row.beneficiary_nif).toBeNull();
  });

  test("array vazio devolve 0", async () => {
    const n = await upsertEuGrants([]);
    expect(n).toBe(0);
  });
});
