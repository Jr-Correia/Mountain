import { beforeEach, expect, test } from "bun:test";
import { sql } from "../src/db/client";
import { upsertIndicator, upsertIndicatorValues } from "../src/repo/indicators";
import {
  getIndicatorYearCount,
  getIndicatorYearSpan,
  refreshIndicatorYearSpans,
} from "../src/repo/indicator-year-spans";

beforeEach(async () => {
  await sql`TRUNCATE indicators CASCADE`;
});

test("refreshIndicatorYearSpans agrega anos e upsertIndicatorValues mantém resumo", async () => {
  await upsertIndicator({
    id: "ine:SPAN1", source: "INE", code: "SPAN1", name: "Teste anual",
    theme: "teste", unit: "N.º", geoLevel: "município", periodicity: "anual",
    sourceUrl: null, lastPeriod: "2023",
  });

  await upsertIndicatorValues([
    { indicatorId: "ine:SPAN1", regionCode: "PT", region: "Portugal", period: "2021", periodYear: 2021, category: "", value: 1 },
    { indicatorId: "ine:SPAN1", regionCode: "PT", region: "Portugal", period: "2022", periodYear: 2022, category: "", value: 2 },
  ]);

  const span = await getIndicatorYearSpan("ine:SPAN1");
  expect(span?.yearCount).toBe(2);
  expect(span?.y0).toBe(2021);
  expect(span?.y1).toBe(2022);
  expect(await getIndicatorYearCount("ine:SPAN1")).toBe(2);

  await upsertIndicatorValues([
    { indicatorId: "ine:SPAN1", regionCode: "PT", region: "Portugal", period: "2023", periodYear: 2023, category: "", value: 3 },
  ]);
  expect(await getIndicatorYearCount("ine:SPAN1")).toBe(3);
});

test("refreshIndicatorYearSpans funciona sem upsert prévio", async () => {
  await upsertIndicator({
    id: "ine:SPAN2", source: "INE", code: "SPAN2", name: "Manual",
    theme: null, unit: null, geoLevel: null, periodicity: null,
    sourceUrl: null, lastPeriod: null,
  });
  await sql`
    INSERT INTO indicator_values (indicator_id, region_code, period, period_year, value)
    VALUES ('ine:SPAN2', 'PT', '2020', 2020, 1)`;
  await refreshIndicatorYearSpans(["ine:SPAN2"]);
  expect(await getIndicatorYearCount("ine:SPAN2")).toBe(1);
});
