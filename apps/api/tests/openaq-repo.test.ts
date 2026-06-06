/**
 * DB round-trip do conector OpenAQ: parseia as fixtures reais → upsert → lê de volta.
 * Confirma que parseLocations + mapSensorDays → upsertIndicator/upsertIndicatorValues
 * persiste corretamente (incl. dims jsonb, period YYYY-MM-DD, value null) no backbone
 * indicators/indicator_values. Reutiliza as tabelas existentes (sem migração).
 *
 * NÃO chama sql.end() (conexão partilhada).
 */

import { test, expect, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "../src/db/client";
import { upsertIndicator, upsertIndicatorValues } from "../src/repo/indicators";
import { parseLocations, mapSensorDays } from "../src/sources/openaq/parse";

const FX = (n: string) => join(import.meta.dir, "fixtures", n);
const locations = JSON.parse(readFileSync(FX("openaq-locations-pt.json"), "utf8"));
const days = JSON.parse(readFileSync(FX("openaq-sensor-3920-days.json"), "utf8"));
const INDICATOR_ID = "openaq:air-quality-pm25";

function pm25Mapping() {
  const stations = parseLocations(locations);
  const station = stations.find((s) => s.name === "Entrecampos")!;
  const sensor = station.sensors.find((s) => s.parameter === "pm25")!;
  return mapSensorDays(days, { station, sensor, concelho: "Lisboa" });
}

beforeEach(async () => {
  await sql`DELETE FROM indicator_values WHERE indicator_id = ${INDICATOR_ID}`;
  await sql`DELETE FROM indicators WHERE id = ${INDICATOR_ID}`;
});

test("OpenAQ round-trip: indicador persistido com metadados", async () => {
  const { indicator, values } = pm25Mapping();
  await upsertIndicator(indicator);
  const n = await upsertIndicatorValues(values);
  expect(n).toBe(3); // 3 dias na fixture

  const [ind] = await sql`
    SELECT id, source, theme, unit, geo_level, periodicity, last_period
    FROM indicators WHERE id = ${INDICATOR_ID}`;
  expect(ind.source).toBe("OpenAQ");
  expect(ind.theme).toBe("ambiente");
  expect(ind.unit).toBe("µg/m³");
  expect(ind.geo_level).toBe("estação");
  expect(ind.periodicity).toBe("diária");
  expect(ind.last_period).toBe("2026-06-03");
});

test("OpenAQ round-trip: valores persistidos com dims jsonb e period YYYY-MM-DD", async () => {
  const { indicator, values } = pm25Mapping();
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const [row] = await sql`
    SELECT region_code, region, period, period_year, category, value, dims
    FROM indicator_values
    WHERE indicator_id = ${INDICATOR_ID} AND region_code = '2161' AND period = '2026-06-01'`;
  expect(row).toBeDefined();
  expect(row.region).toBe("Entrecampos");
  expect(row.period_year).toBe(2026);
  expect(row.category).toBe("pm25");
  expect(Number(row.value)).toBe(12.4);
  expect(row.dims).toHaveProperty("station", "Entrecampos");
  expect(row.dims).toHaveProperty("concelho", "Lisboa");
  expect(row.dims).toHaveProperty("param", "pm25");
  expect(row.dims).toHaveProperty("units", "µg/m³");
});

test("OpenAQ round-trip: dia sem dados persiste value NULL", async () => {
  const { indicator, values } = pm25Mapping();
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const [row] = await sql`
    SELECT value FROM indicator_values
    WHERE indicator_id = ${INDICATOR_ID} AND region_code = '2161' AND period = '2026-06-03'`;
  expect(row).toBeDefined();
  expect(row.value).toBeNull();
});

test("OpenAQ round-trip: upsert é idempotente (ON CONFLICT DO UPDATE)", async () => {
  const { indicator, values } = pm25Mapping();
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const [{ count }] = await sql`
    SELECT count(*)::int AS count FROM indicator_values WHERE indicator_id = ${INDICATOR_ID}`;
  expect(count).toBe(3);
});
