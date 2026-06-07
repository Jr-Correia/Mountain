// OKR por indicador de lente — só renderiza se existir meta oficial com source_url.
import type { IndicatorTarget } from "../repo/indicator-targets";
import type { KpiRow, Polarity } from "./lens-kpi";

export type OkrStatus = "on_track" | "off_track" | "no_target" | "no_value";

export interface OkrRow {
  seriesId: string;
  targetValue: number | null;
  targetYear: number | null;
  targetKind: string | null;
  sourceUrl: string | null;
  progressPct: number | null;
  gap: number | null;
  status: OkrStatus;
}

function okrStatus(polarity: Polarity, value: number | null, target: number): OkrStatus {
  if (value == null) return "no_value";
  if (polarity === "neutral") return value <= target ? "on_track" : "off_track";
  if (polarity === "higher_better") return value >= target ? "on_track" : "off_track";
  return value <= target ? "on_track" : "off_track";
}

export function okrFromKpi(kpi: KpiRow, target: IndicatorTarget | undefined): OkrRow {
  if (!target) {
    return {
      seriesId: kpi.seriesId, targetValue: null, targetYear: null, targetKind: null,
      sourceUrl: null, progressPct: null, gap: null, status: "no_target",
    };
  }
  const value = kpi.value;
  const gap = value != null ? value - target.targetValue : null;
  const progressPct = value != null && target.targetValue !== 0
    ? (value / target.targetValue) * 100
    : null;
  return {
    seriesId: kpi.seriesId,
    targetValue: target.targetValue,
    targetYear: target.periodYear,
    targetKind: target.targetKind,
    sourceUrl: target.sourceUrl,
    progressPct,
    gap,
    status: okrStatus(kpi.polarity, value, target.targetValue),
  };
}

export function attachOkrToKpis(kpis: KpiRow[], targets: Map<string, IndicatorTarget>): OkrRow[] {
  return kpis.map((k) => okrFromKpi(k, targets.get(k.seriesId)));
}
