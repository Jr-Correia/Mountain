import { describe, expect, it } from "bun:test";
import { okrFromKpi } from "../src/analysis/lens-okr";
import type { KpiRow } from "../src/analysis/lens-kpi";

const baseKpi = (over: Partial<KpiRow> = {}): KpiRow => ({
  seriesId: "ind:bpstat:87282",
  label: "Dívida",
  unit: "%",
  source: "BPstat",
  year: 2024,
  value: 120,
  prevYear: 2023,
  prevValue: 125,
  delta: -5,
  deltaPct: -4,
  polarity: "lower_better",
  signal: "green",
  spanYears: 10,
  ...over,
});

describe("lens-okr", () => {
  it("sem meta → no_target", () => {
    const o = okrFromKpi(baseKpi(), undefined);
    expect(o.status).toBe("no_target");
    expect(o.sourceUrl).toBeNull();
  });

  it("lower_better abaixo da meta → on_track", () => {
    const o = okrFromKpi(baseKpi({ value: 55 }), {
      indicatorId: "bpstat:87282",
      regionCode: "PT",
      periodYear: 2030,
      targetValue: 60,
      targetKind: "UE_headline",
      sourceUrl: "https://example.eu/ref",
      raw: {},
    });
    expect(o.status).toBe("on_track");
    expect(o.gap).toBe(-5);
  });

  it("higher_better abaixo da meta → off_track", () => {
    const o = okrFromKpi(baseKpi({ polarity: "higher_better", value: 70 }), {
      indicatorId: "x",
      regionCode: "PT",
      periodYear: 2030,
      targetValue: 75,
      targetKind: "SDG",
      sourceUrl: "https://example.eu/sdg",
      raw: {},
    });
    expect(o.status).toBe("off_track");
  });
});
