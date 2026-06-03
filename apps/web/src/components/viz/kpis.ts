import { eur, num } from "../../format";
import type { IngestStatus, Signal } from "../../types";

export interface Kpi { label: string; value: string; hint?: string }

export function buildKpis(
  ingest: IngestStatus,
  signals: Signal[],
  summary: { type: string; count: number; totalValue: number }[],
): Kpi[] {
  const totalValue = summary.reduce((s, r) => s + (r.totalValue || 0), 0);
  return [
    { label: "Contratos", value: num(ingest.coverage.total), hint: "dataset completo" },
    { label: "Valor total", value: eur(totalValue), hint: "sob sinal" },
    { label: "Entidades", value: num(ingest.entities.total) },
    { label: "Sinais", value: num(signals.length) },
  ];
}

export function topSignals(signals: Signal[], n: number): Signal[] {
  return [...signals].sort((a, b) => b.score - a.score).slice(0, n);
}
