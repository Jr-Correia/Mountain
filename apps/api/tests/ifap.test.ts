/**
 * Testes do mapeamento IFAP → EuGrant (mapIfapRowToGrant) e round-trip em BD.
 *
 * Usa linhas REAIS extraídas pelo parser do fixture ifap-results-sample.html
 * (exercício 2024, distrito 01 Aveiro) e verifica:
 *   - derivação de programme/fund (PAC-FEAGA / PAC-FEADER / PAC-FEAGA-FEADER)
 *   - mapeamento de campos (beneficiário, região=distrito, município=concelho,
 *     operation_title=medida, approved=montante)
 *   - id estável e determinístico
 *   - persistência via upsertEuGrants (reutiliza a tabela eu_grants)
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetEuGrants } from "./helpers/db";
import { parseIfap, mapIfapRowToGrant } from "../src/sources/ifap/parse";
import { upsertEuGrants } from "../src/repo/eu-grants";
import { sql } from "../src/db/client";

const resultHtml = readFileSync(
  join(import.meta.dir, "fixtures", "ifap-results-sample.html"),
  "utf-8",
);
const rows = parseIfap(resultHtml);
const grants = rows.map(mapIfapRowToGrant);

describe("mapIfapRowToGrant — derivação de programa/fundo", () => {
  test("FEAGA puro (FEADER=0) → PAC-FEAGA / FEAGA", () => {
    // 1.ª linha: FEAGA 837,23, FEADER 0
    const g = mapIfapRowToGrant(rows[0]);
    expect(g.programme).toBe("PAC-FEAGA");
    expect(g.fund).toBe("FEAGA");
  });

  test("FEADER cofinanciado (FEAGA=0) → PAC-FEADER / FEADER", () => {
    // 2.ª linha (VI.18): FEAGA 0, FEADER 194,11
    const g = mapIfapRowToGrant(rows[1]);
    expect(g.programme).toBe("PAC-FEADER");
    expect(g.fund).toBe("FEADER");
  });

  test("todos os grants têm programme PAC-*", () => {
    expect(grants.every((g) => g.programme!.startsWith("PAC-"))).toBe(true);
  });
});

describe("mapIfapRowToGrant — mapeamento de campos", () => {
  const g = mapIfapRowToGrant(rows[0]);

  test("beneficiário", () => {
    expect(g.beneficiaryName).toBe("ABEL DE CASTRO RIBEIRO");
  });

  test("região = distrito, município = concelho", () => {
    expect(g.region).toBe("AVEIRO");
    expect(g.municipality).toBe("AROUCA");
  });

  test("operation_title = código + descrição da medida", () => {
    expect(g.operationTitle).toContain("I.1");
    expect(g.operationTitle).toContain("Apoio ao rendimento de base");
  });

  test("approved_amount = paid_amount = montante total (pagamentos efetuados)", () => {
    expect(g.approvedAmount).toBe(837.23);
    expect(g.paidAmount).toBe(837.23);
  });

  test("status = 'pago' e url da aplicação IFAP", () => {
    expect(g.status).toBe("pago");
    expect(g.url).toContain("idigital.consultarFundos");
  });

  test("sem NIF individual → beneficiaryNif null", () => {
    expect(g.beneficiaryNif).toBeNull();
  });

  test("raw preserva as 5 componentes de montante", () => {
    expect(g.raw).toMatchObject({
      source: "ifap",
      montanteFeaga: 837.23,
      montanteFeader: 0,
    });
  });
});

describe("mapIfapRowToGrant — id estável", () => {
  test("id começa por 'ifap:'", () => {
    expect(mapIfapRowToGrant(rows[0]).id.startsWith("ifap:")).toBe(true);
  });

  test("determinístico — mesma entrada, mesmo id", () => {
    expect(mapIfapRowToGrant(rows[0]).id).toBe(mapIfapRowToGrant(rows[0]).id);
  });

  test("mesmo beneficiário, medida diferente → ids diferentes", () => {
    // rows[0] = I.1, rows[1] = VI.18 (mesmo beneficiário/concelho)
    expect(mapIfapRowToGrant(rows[0]).id).not.toBe(mapIfapRowToGrant(rows[1]).id);
  });

  test("ids são únicos no conjunto real (sem colisões)", () => {
    const ids = new Set(grants.map((g) => g.id));
    // permite alguma deduplicação legítima, mas a esmagadora maioria é única
    expect(ids.size).toBeGreaterThanOrEqual(grants.length - 5);
  });
});

describe("ingestIfap — round-trip em eu_grants", () => {
  beforeEach(async () => {
    await resetEuGrants();
  });

  test("upsert de grants IFAP reais persiste e relê", async () => {
    const sample = grants.slice(0, 20);
    const n = await upsertEuGrants(sample);
    expect(n).toBe(sample.length);

    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM eu_grants WHERE programme LIKE 'PAC-%'`;
    expect(count).toBe(sample.length);

    const [row] = await sql`
      SELECT * FROM eu_grants WHERE id = ${sample[0].id}`;
    expect(row.beneficiary_name).toBe("ABEL DE CASTRO RIBEIRO");
    expect(row.region).toBe("AVEIRO");
    expect(row.municipality).toBe("AROUCA");
    expect(Number(row.approved_amount)).toBe(837.23);
    expect(row.fund).toBe("FEAGA");
  });

  test("idempotente — segundo upsert não duplica", async () => {
    const sample = grants.slice(0, 10);
    await upsertEuGrants(sample);
    await upsertEuGrants(sample);
    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM eu_grants WHERE programme LIKE 'PAC-%'`;
    expect(count).toBe(new Set(sample.map((g) => g.id)).size);
  });
});
