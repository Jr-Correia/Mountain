/**
 * DB round-trip do conector SNIRH: parseia o fixture real → upsert → lê de volta.
 * Confirma que mapSnirhArmazenamento → upsertIndicator/upsertIndicatorValues
 * persiste corretamente (incluindo dims jsonb e period YYYY-MM) no backbone
 * indicators/indicator_values. Reutiliza as tabelas existentes (sem migração).
 *
 * NÃO chama sql.end() (conexão partilhada).
 */

import { test, expect, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "../src/db/client";
import { upsertIndicator, upsertIndicatorValues } from "../src/repo/indicators";
import { mapSnirhArmazenamento } from "../src/sources/snirh/parse";

const FIXTURE_PATH = join(
  import.meta.dir,
  "fixtures",
  "snirh-albufeiras-tabelageral-2024.html",
);
const html = readFileSync(FIXTURE_PATH, "latin1");
const INDICATOR_ID = "snirh:armazenamento-albufeiras-pct";

beforeEach(async () => {
  await sql`DELETE FROM indicator_values WHERE indicator_id = ${INDICATOR_ID}`;
  await sql`DELETE FROM indicators WHERE id = ${INDICATOR_ID}`;
});

test("SNIRH round-trip: indicador persistido com metadados", async () => {
  const { indicator, values } = mapSnirhArmazenamento(html);
  await upsertIndicator(indicator);
  const n = await upsertIndicatorValues(values);
  expect(n).toBe(288); // 2 anos hidrológicos × 12 meses × 12 bacias

  const [ind] = await sql`
    SELECT id, source, theme, unit, geo_level, periodicity, last_period
    FROM indicators WHERE id = ${INDICATOR_ID}`;
  expect(ind.source).toBe("SNIRH");
  expect(ind.theme).toBe("ambiente");
  expect(ind.unit).toBe("%");
  expect(ind.geo_level).toBe("bacia hidrográfica");
  expect(ind.periodicity).toBe("mensal");
  expect(ind.last_period).toBe("2025-09");
});

test("SNIRH round-trip: valores persistidos com dims jsonb e period YYYY-MM", async () => {
  const { indicator, values } = mapSnirhArmazenamento(html);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const [row] = await sql`
    SELECT region_code, region, period, period_year, category, value, dims
    FROM indicator_values
    WHERE indicator_id = ${INDICATOR_ID} AND region_code = 'DOURO' AND period = '2024-10'`;
  expect(row).toBeDefined();
  expect(row.region).toBe("DOURO");
  expect(row.period_year).toBe(2024);
  expect(row.category).toBe("");
  expect(Number(row.value)).toBe(72.4);
  expect(row.dims).toHaveProperty("bacia", "DOURO");
  expect(row.dims).toHaveProperty("mes", "OUT");
  expect(row.dims).toHaveProperty("ano_hidrologico", "2024/2025");
  expect(row.dims).toHaveProperty("capacidade_hm3", "297.2");
});

test("SNIRH round-trip: cobre as 12 bacias", async () => {
  const { indicator, values } = mapSnirhArmazenamento(html);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const [{ count }] = await sql`
    SELECT count(DISTINCT region_code)::int AS count
    FROM indicator_values WHERE indicator_id = ${INDICATOR_ID}`;
  expect(count).toBe(12);
});

test("SNIRH round-trip: upsert é idempotente (ON CONFLICT DO UPDATE)", async () => {
  const { indicator, values } = mapSnirhArmazenamento(html);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const [{ count }] = await sql`
    SELECT count(*)::int AS count FROM indicator_values WHERE indicator_id = ${INDICATOR_ID}`;
  expect(count).toBe(288);
});
