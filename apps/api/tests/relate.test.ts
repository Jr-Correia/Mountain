import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { sql } from "../src/db/client";
import { listCountrySeries, getCountrySeries } from "../src/repo/series";
import { relate } from "../src/analysis/relate";

async function seedCountryIndicator() {
  await sql`DELETE FROM indicator_values WHERE indicator_id = 'test:pais'`;
  await sql`DELETE FROM indicators WHERE id = 'test:pais'`;
  await sql`INSERT INTO indicators (id, source, code, name, theme, unit, geo_level, periodicity)
            VALUES ('test:pais','Eurostat','t1','Indicador teste país','economia','€','país','anual')`;
  const rows = Array.from({ length: 10 }, (_, i) => ({
    indicator_id: "test:pais", region_code: "PT", region: "Portugal",
    period: String(2010 + i), period_year: 2010 + i, category: "", value: 100 + i * 5,
  }));
  await sql`INSERT INTO indicator_values ${sql(rows)}`;
}

beforeEach(seedCountryIndicator);
afterAll(async () => {
  await sql`DELETE FROM indicator_values WHERE indicator_id = 'test:pais'`;
  await sql`DELETE FROM indicators WHERE id = 'test:pais'`;
});

describe("repo/series — adaptador país", () => {
  it("getCountrySeries lê um indicador país como série anual", async () => {
    const s = await getCountrySeries("ind:test:pais");
    expect(s).not.toBeNull();
    expect(s!.points.length).toBe(10);
    expect(s!.points[0]).toEqual({ year: 2010, value: 100 });
    expect(s!.source).toBe("Eurostat");
  });

  it("listCountrySeries inclui o indicador país e as séries de contratos", async () => {
    const list = await listCountrySeries();
    expect(list.some((s) => s.id === "ind:test:pais")).toBe(true);
    expect(list.some((s) => s.id === "contracts:total_value")).toBe(true);
  });

  it("getCountrySeries de uma série de contratos lê da matview", async () => {
    const s = await getCountrySeries("contracts:total_value");
    expect(s).not.toBeNull();
    expect(s!.source).toBe("BASE");
    expect(Array.isArray(s!.points)).toBe(true);
  });
});

describe("relate", () => {
  it("recusa quando uma série não existe", async () => {
    await expect(relate("ind:nao-existe", "contracts:total_value")).rejects.toThrow();
  });

  it("relaciona o indicador país de teste consigo próprio (correlação perfeita em níveis)", async () => {
    const res = await relate("ind:test:pais", "ind:test:pais");
    expect(res.correlate.n).toBe(10);
    expect(res.aligned.length).toBe(10);
    expect(res.sources.length).toBeGreaterThan(0);
  });
});
