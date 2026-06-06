/**
 * DB round-trip do conector SNS: mapeia o fixture real → upsert → lê de volta.
 * Confirma que a cadeia mapSnsRecords → upsertIndicator/upsertIndicatorValues
 * persiste corretamente (incluindo dims jsonb e categoria) no backbone
 * indicators/indicator_values.
 *
 * NÃO chama sql.end() (conexão partilhada).
 */

import { test, expect, beforeEach } from "bun:test";
import { sql } from "../src/db/client";
import { upsertIndicator, upsertIndicatorValues } from "../src/repo/indicators";
import { mapSnsRecords } from "../src/sources/transparencia-sns/parse";
import type { SnsDatasetCfg } from "../src/sources/transparencia-sns/parse";
import fixture from "./fixtures/transparencia-sns-sample.json";

const cshRecords = (fixture as any)["monitorizacao-sazonal-csh"] as Record<string, unknown>[];

const cfg: SnsDatasetCfg = {
  dataset: "monitorizacao-sazonal-csh",
  name: "Atividade nos Cuidados Saúde Hospitalares — Monitorização Sazonal",
  valueCol: "valor",
  periodCol: "periodo",
  regionCols: ["ars"],
  categoryCol: "indicador",
  theme: "saúde",
  unit: "vários",
  periodicity: "mensal",
};

beforeEach(async () => {
  await sql`DELETE FROM indicator_values WHERE indicator_id = ${"sns:" + cfg.dataset}`;
  await sql`DELETE FROM indicators WHERE id = ${"sns:" + cfg.dataset}`;
});

test("SNS round-trip: upsert do indicador e leitura", async () => {
  const { indicator, values } = mapSnsRecords(cshRecords, cfg);
  await upsertIndicator(indicator);
  const n = await upsertIndicatorValues(values);
  expect(n).toBeGreaterThan(0);

  const [ind] = await sql`SELECT id, source, theme, geo_level, last_period FROM indicators WHERE id = ${indicator.id}`;
  expect(ind.source).toBe("SNS");
  expect(ind.geo_level).toBe("instituição");
  expect(ind.last_period).toBe("2016-11");
});

test("SNS round-trip: valores persistidos com dims jsonb e categoria", async () => {
  const { indicator, values } = mapSnsRecords(cshRecords, cfg);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const rows = await sql`
    SELECT region_code, region, period, period_year, category, value, dims
    FROM indicator_values WHERE indicator_id = ${indicator.id}
    ORDER BY region_code, category`;
  expect(rows.length).toBe(8);

  const centro = rows.find(
    (r: any) => r.region === "ARS Centro" && String(r.category).startsWith("Tempo"),
  );
  expect(centro).toBeDefined();
  expect(centro.period).toBe("2016-11");
  expect(centro.period_year).toBe(2016);
  expect(Number(centro.value)).toBeCloseTo(39.27749, 4);
  // dims jsonb preserva unidade
  expect(centro.dims).toHaveProperty("unidade", "minuto");
});

test("SNS round-trip: upsert é idempotente (ON CONFLICT DO UPDATE)", async () => {
  const { indicator, values } = mapSnsRecords(cshRecords, cfg);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);
  await upsertIndicator(indicator);
  await upsertIndicatorValues(values);

  const [{ count }] = await sql`
    SELECT count(*)::int AS count FROM indicator_values WHERE indicator_id = ${indicator.id}`;
  expect(count).toBe(8);
});
