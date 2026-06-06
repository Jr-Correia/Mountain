import { test, expect, beforeEach } from "bun:test";
import { sql } from "../src/db/client";
import { upsertIndicator, upsertIndicatorValues } from "../src/repo/indicators";

beforeEach(async () => { await sql`TRUNCATE indicators CASCADE`; });

test("upsertIndicatorValues persiste dims jsonb", async () => {
  await upsertIndicator({
    id: "ine:TEST", source: "INE", code: "TEST", name: "Teste",
    theme: "teste", unit: "N.º", geoLevel: "município", periodicity: "anual",
    sourceUrl: null, lastPeriod: "2022",
  });
  await upsertIndicatorValues([{
    indicatorId: "ine:TEST", regionCode: "1111603", region: "Melgaço",
    period: "2022", periodYear: 2022, category: "Furto", value: 1.2,
    dims: { dim_3_t: "Furto", dim_2_t: "Crimes contra o património" },
  }]);
  const [row] = await sql`SELECT dims FROM indicator_values WHERE indicator_id = 'ine:TEST'`;
  expect(row.dims).toEqual({ dim_3_t: "Furto", dim_2_t: "Crimes contra o património" });
});
