/**
 * DB round-trip do conector SIEJ: matriz real do fixture → mapSiejCrimesMunicipio
 * → upsertIndicator/upsertIndicatorValues → lê de volta.
 *
 * Confirma que a série de crimes por município persiste no backbone genérico
 * indicators/indicator_values (incluindo dims jsonb distrito/município e o
 * segredo estatístico ".." → NULL).
 *
 * NÃO chama sql.end() (conexão partilhada entre testes).
 */

import { test, expect, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { sql } from "../src/db/client";
import { upsertIndicator, upsertIndicatorValues } from "../src/repo/indicators";
import { mapSiejCrimesMunicipio } from "../src/sources/siej/parse";

const FIXTURE = join(import.meta.dir, "fixtures", "siej-crimes-municipio-sample.xlsx");
const IND_ID = "siej:crimes-registados-municipio";

function fixtureMatrix(): string[][] {
  const wb = XLSX.read(readFileSync(FIXTURE), { type: "buffer" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: null, raw: false }) as any;
}

beforeEach(async () => {
  await sql`DELETE FROM indicator_values WHERE indicator_id = ${IND_ID}`;
  await sql`DELETE FROM indicators WHERE id = ${IND_ID}`;
});

test("SIEJ round-trip: indicador persiste com metadados de município/justiça", async () => {
  const { indicator, values } = mapSiejCrimesMunicipio(fixtureMatrix());
  await upsertIndicator(indicator);
  const n = await upsertIndicatorValues(values);
  expect(n).toBe(6 * 22);

  const [ind] = await sql`
    SELECT id, source, theme, geo_level, periodicity, unit, last_period
    FROM indicators WHERE id = ${IND_ID}`;
  expect(ind.source).toBe("SIEJ");
  expect(ind.theme).toBe("justiça");
  expect(ind.geo_level).toBe("município");
  expect(ind.periodicity).toBe("anual");
  expect(ind.last_period).toBe("2014");
});

test("SIEJ round-trip: valores por município/ano com dims e segredo estatístico", async () => {
  const { indicator, values } = mapSiejCrimesMunicipio(fixtureMatrix());
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  // Águeda 2014 = 1392 (separador de milhares parseado corretamente).
  const [agueda] = await sql`
    SELECT region, period, period_year, value, dims
    FROM indicator_values
    WHERE indicator_id = ${IND_ID} AND region = ${"Águeda"} AND period = ${"2014"}`;
  expect(Number(agueda.value)).toBe(1392);
  expect(agueda.period_year).toBe(2014);
  expect(agueda.dims).toHaveProperty("distrito", "Aveiro");
  expect(agueda.dims).toHaveProperty("municipio", "Águeda");

  // Porto Santo 2014 = ".." → NULL.
  const [ps] = await sql`
    SELECT value FROM indicator_values
    WHERE indicator_id = ${IND_ID} AND region = ${"Porto Santo"} AND period = ${"2014"}`;
  expect(ps.value).toBeNull();

  // Funchal aparece 2× no ficheiro (real + rollup com ".."); o dedupe do parser
  // tem de persistir o valor real (2936), uma única linha.
  const funchal = await sql`
    SELECT value FROM indicator_values
    WHERE indicator_id = ${IND_ID} AND region = ${"Funchal"} AND period = ${"2014"}`;
  expect(funchal).toHaveLength(1);
  expect(Number(funchal[0].value)).toBe(2936);
});

test("SIEJ round-trip: upsert é idempotente (ON CONFLICT DO UPDATE)", async () => {
  const { indicator, values } = mapSiejCrimesMunicipio(fixtureMatrix());
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const [{ count }] = await sql`
    SELECT count(*)::int AS count FROM indicator_values WHERE indicator_id = ${IND_ID}`;
  expect(count).toBe(6 * 22);
});
