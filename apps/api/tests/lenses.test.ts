import { describe, expect, it } from "bun:test";
import { kpiFromPoints, computeLensKpis } from "../src/analysis/lens-kpi";
import { LENSES, getLens } from "../src/analysis/lenses";

describe("lenses", () => {
  it("3 lentes curadas definidas", () => {
    expect(LENSES).toHaveLength(3);
    expect(getLens("financeiro")?.indicators.length).toBeGreaterThan(0);
  });
});

describe("lens-kpi", () => {
  it("semáforo verde quando higher_better e valor sobe", () => {
    const row = kpiFromPoints(
      { seriesId: "x", polarity: "higher_better" },
      "Teste", "N", "INE",
      [{ year: 2020, value: 10 }, { year: 2021, value: 12 }],
    );
    expect(row.signal).toBe("green");
    expect(row.delta).toBe(2);
  });

  it("semáforo cinza para polaridade neutral", () => {
    const row = kpiFromPoints(
      { seriesId: "x", polarity: "neutral" },
      "Teste", "€", "BASE",
      [{ year: 2020, value: 100 }, { year: 2021, value: 200 }],
    );
    expect(row.signal).toBe("gray");
  });

  it("semáforo verde quando lower_better e valor desce", () => {
    const row = kpiFromPoints(
      { seriesId: "x", polarity: "lower_better" },
      "Crime", "‰", "Eurostat",
      [{ year: 2019, value: 5 }, { year: 2020, value: 4 }],
    );
    expect(row.signal).toBe("green");
  });

  it("computeLensKpis devolve KPIs para lente financeiro (DB)", async () => {
    const res = await computeLensKpis(getLens("financeiro")!);
    expect(res.kpis).toHaveLength(4);
    expect(res.okrs).toHaveLength(4);
    expect(res.kpis.some((k) => k.seriesId === "contracts:total_value")).toBe(true);
  });
});
