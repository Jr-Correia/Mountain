import type { Lead } from "../analysis/leads";
import type { Signal } from "../analysis/signals";
import { computeBreakdown, finalScore } from "./score";
import type { ConfidenceKind, DiscoveryRowLite, QueueItem, QueueSeverity } from "./types";

/** Subset of `HypothesisPairRow` from `repo/hypothesis-pairs.ts` (`listDiscoveries`). */
export interface HypothesisPairDiscoveryRow {
  id: string;
  x_id: string;
  y_id: string;
  n_obs: number | null;
  r_diff: number | null;
  q_value: number | null;
  result: Record<string, unknown> | null;
}

const EXACT_LEAD_KINDS = new Set(["lei", "subsidio", "certificada"]);

const NIF_RE = /\b(\d{9})\b/;

function extractNif(...texts: (string | null | undefined)[]): string | undefined {
  for (const text of texts) {
    if (!text) continue;
    const match = text.match(NIF_RE);
    if (match) return match[1];
  }
  return undefined;
}

function leadConfidenceKind(kind: Lead["kind"]): ConfidenceKind {
  return EXACT_LEAD_KINDS.has(kind) ? "exato" : "provavel";
}

export function discoveryBaseFromQ(qValue: number): number {
  if (qValue <= 0) return 0;
  return Math.min(50, -Math.log10(qValue) * 10);
}

function discoverySeverity(base: number): QueueSeverity {
  if (base >= 25) return "alto";
  if (base >= 15) return "medio";
  return "baixo";
}

export function hypothesisPairToDiscoveryLite(row: HypothesisPairDiscoveryRow): DiscoveryRowLite {
  return {
    id: row.id,
    x_id: row.x_id,
    y_id: row.y_id,
    n_obs: row.n_obs,
    r_diff: row.r_diff,
    q_value: row.q_value,
    result: row.result,
  };
}

export function signalToQueueItem(s: Signal): QueueItem {
  const nif = extractNif(s.contractor, s.authority);
  const breakdown = computeBreakdown({
    kind: "signal",
    payloadKind: s.type,
    base: s.score,
    severity: s.severity,
    exposureEur: s.totalValue,
  });

  return {
    id: `signal:${s.type}:${s.id}`,
    kind: "signal",
    score: finalScore(breakdown),
    scoreBreakdown: breakdown,
    severity: s.severity,
    title: s.title,
    summary: s.description,
    authority: s.authority ?? undefined,
    contractor: s.contractor ?? undefined,
    entityNif: nif,
    foundryType: nif ? "entidade" : undefined,
    foundryId: nif,
    sources: [{ kind: "signal", id: s.id, label: s.title }],
    payloadKind: s.type,
    payload: s,
  };
}

export function leadToQueueItem(l: Lead): QueueItem {
  const confidenceKind = leadConfidenceKind(l.kind);
  const breakdown = computeBreakdown({
    kind: "lead",
    payloadKind: l.kind,
    base: l.score,
    severity: l.severity,
    exposureEur: l.exposure,
    confidenceKind,
    verdict: l.verdict,
  });

  return {
    id: `lead:${l.kind}:${l.id}`,
    kind: "lead",
    score: finalScore(breakdown),
    scoreBreakdown: breakdown,
    severity: l.severity,
    title: l.title,
    summary: l.detail,
    entityNif: l.nif ?? undefined,
    entityId: l.entityId,
    confidenceKind,
    verdict: l.verdict ?? null,
    foundryType: l.nif ? "entidade" : undefined,
    foundryId: l.nif ?? undefined,
    sources: [{ kind: "entity", id: l.entityId, label: l.entityName }],
    payloadKind: l.kind,
    payload: l,
  };
}

export function discoveryToQueueItem(d: DiscoveryRowLite): QueueItem {
  const result = (d.result ?? {}) as Record<string, unknown>;
  const xLabel = String(result.xLabel ?? result.xSource ?? d.x_id);
  const yLabel = String(result.yLabel ?? result.ySource ?? d.y_id);
  const qValue = d.q_value ?? 1;
  const rDiff = d.r_diff ?? 0;
  const n = d.n_obs ?? 0;
  const base = discoveryBaseFromQ(qValue);
  const severity = discoverySeverity(base);
  const breakdown = computeBreakdown({
    kind: "discovery",
    payloadKind: "discovery",
    base,
    severity,
    qValue,
  });

  return {
    id: `discovery:${d.id}`,
    kind: "discovery",
    score: finalScore(breakdown),
    scoreBreakdown: breakdown,
    severity,
    title: `${xLabel} ↔ ${yLabel}`,
    summary: `r_diff=${rDiff.toFixed(3)}, n=${n}, q=${qValue}`,
    sources: [
      {
        kind: "query",
        id: d.id,
        label: `${xLabel} × ${yLabel}`,
        href: `/relacionar?x=${encodeURIComponent(d.x_id)}&y=${encodeURIComponent(d.y_id)}`,
      },
    ],
    payloadKind: "discovery",
    payload: d,
  };
}
