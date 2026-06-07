// KPI por indicador de lente: valor atual, delta YoY e semáforo (polaridade curada).
import { getCountrySeries } from "../repo/series";
import { getTargetsForIndicators } from "../repo/indicator-targets";
import { attachOkrToKpis, type OkrRow } from "./lens-okr";
import type { Lens, LensIndicatorRef, Polarity } from "./lenses";

export type KpiSignal = "green" | "red" | "gray";

export interface KpiRow {
  seriesId: string;
  label: string;
  unit: string | null;
  source: string;
  year: number | null;
  value: number | null;
  prevYear: number | null;
  prevValue: number | null;
  delta: number | null;
  deltaPct: number | null;
  polarity: Polarity;
  signal: KpiSignal;
  spanYears: number;
}

export interface LensKpiResult {
  lens: Pick<Lens, "id" | "title" | "audience" | "rationale">;
  kpis: KpiRow[];
  okrs: OkrRow[];
  highlightedRelations: Lens["highlightedRelations"];
}

function signalFor(polarity: Polarity, delta: number | null): KpiSignal {
  if (polarity === "neutral" || delta == null || !Number.isFinite(delta)) return "gray";
  if (delta === 0) return "gray";
  if (polarity === "higher_better") return delta > 0 ? "green" : "red";
  return delta < 0 ? "green" : "red";
}

export function kpiFromPoints(
  ref: LensIndicatorRef,
  label: string,
  unit: string | null,
  source: string,
  points: { year: number; value: number }[],
): KpiRow {
  const sorted = [...points].sort((a, b) => a.year - b.year);
  const last = sorted[sorted.length - 1];
  const prev = sorted[sorted.length - 2];
  const value = last?.value ?? null;
  const prevValue = prev?.value ?? null;
  const year = last?.year ?? null;
  const prevYear = prev?.year ?? null;
  const delta = value != null && prevValue != null ? value - prevValue : null;
  const deltaPct = delta != null && prevValue != null && prevValue !== 0
    ? (delta / Math.abs(prevValue)) * 100
    : null;
  return {
    seriesId: ref.seriesId,
    label: ref.shortLabel ?? label,
    unit,
    source,
    year,
    value,
    prevYear,
    prevValue,
    delta,
    deltaPct,
    polarity: ref.polarity,
    signal: signalFor(ref.polarity, delta),
    spanYears: sorted.length,
  };
}

export async function computeLensKpis(lens: Lens): Promise<LensKpiResult> {
  const kpis: KpiRow[] = [];
  for (const ref of lens.indicators) {
    const s = await getCountrySeries(ref.seriesId);
    if (!s) {
      kpis.push({
        seriesId: ref.seriesId,
        label: ref.shortLabel ?? ref.seriesId,
        unit: null,
        source: "?",
        year: null,
        value: null,
        prevYear: null,
        prevValue: null,
        delta: null,
        deltaPct: null,
        polarity: ref.polarity,
        signal: "gray",
        spanYears: 0,
      });
      continue;
    }
    kpis.push(kpiFromPoints(ref, s.label, s.unit, s.source, s.points));
  }
  const targets = await getTargetsForIndicators(kpis.map((k) => k.seriesId));
  const okrs = attachOkrToKpis(kpis, targets);
  return {
    lens: { id: lens.id, title: lens.title, audience: lens.audience, rationale: lens.rationale },
    kpis,
    okrs,
    highlightedRelations: lens.highlightedRelations,
  };
}
