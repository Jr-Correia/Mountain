/**
 * DB round-trip do conector SICO-eVM: parseia o fixture real → upsert → lê de volta.
 * Confirma que mapSicoEvmConcelhos → upsertIndicator/upsertIndicatorValues persiste
 * corretamente (incluindo dims jsonb e period YYYY-WNN) no backbone
 * indicators/indicator_values.
 *
 * NÃO chama sql.end() (conexão partilhada).
 */

import { test, expect, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "../src/db/client";
import { upsertIndicator, upsertIndicatorValues } from "../src/repo/indicators";
import { mapSicoEvmConcelhos } from "../src/sources/sico-evm/parse";

const FIXTURE_PATH = join(import.meta.dir, "fixtures", "sico-evm-concelhos-sample.csv");
const csv = readFileSync(FIXTURE_PATH, "utf-8");
const INDICATOR_ID = "sico-evm:mortalidade-concelhos";

beforeEach(async () => {
  await sql`DELETE FROM indicator_values WHERE indicator_id = ${INDICATOR_ID}`;
  await sql`DELETE FROM indicators WHERE id = ${INDICATOR_ID}`;
});

test("SICO-eVM round-trip: indicador persistido com metadados", async () => {
  const { indicator, values } = mapSicoEvmConcelhos(csv);
  await upsertIndicator(indicator);
  const n = await upsertIndicatorValues(values);
  expect(n).toBe(25);

  const [ind] = await sql`
    SELECT id, source, theme, unit, geo_level, periodicity, last_period
    FROM indicators WHERE id = ${INDICATOR_ID}`;
  expect(ind.source).toBe("SICO-eVM");
  expect(ind.geo_level).toBe("concelho");
  expect(ind.periodicity).toBe("semanal");
  expect(ind.unit).toBe("óbitos");
  expect(ind.last_period).toBe("2024-W09");
});

test("SICO-eVM round-trip: valores persistidos com dims jsonb e period YYYY-WNN", async () => {
  const { indicator, values } = mapSicoEvmConcelhos(csv);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const [row] = await sql`
    SELECT region_code, region, period, period_year, category, value, dims
    FROM indicator_values
    WHERE indicator_id = ${INDICATOR_ID} AND region_code = 'lisboa' AND period = '2014-W01'`;
  expect(row).toBeDefined();
  expect(row.region).toBe("lisboa");
  expect(row.period_year).toBe(2014);
  expect(row.category).toBe("");
  expect(Number(row.value)).toBe(133);
  expect(row.dims).toHaveProperty("concelho", "lisboa");
  expect(row.dims).toHaveProperty("semana", "01-2014");
});

test("SICO-eVM round-trip: upsert é idempotente (ON CONFLICT DO UPDATE)", async () => {
  const { indicator, values } = mapSicoEvmConcelhos(csv);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const [{ count }] = await sql`
    SELECT count(*)::int AS count FROM indicator_values WHERE indicator_id = ${INDICATOR_ID}`;
  expect(count).toBe(25);
});
