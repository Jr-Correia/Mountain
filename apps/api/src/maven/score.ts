import type { ConfidenceKind, QueueItem, QueueScoreBreakdown, QueueSeverity } from "./types";
import {
  CONFIDENCE_WEIGHT,
  KIND_WEIGHT,
  SCORE_CAP,
  SEVERITY_WEIGHT,
  VERDICT_ADJUST,
} from "./score-config";

export interface ScoreInput {
  kind: "signal" | "lead" | "discovery";
  payloadKind: string;
  base: number;
  severity: QueueSeverity;
  exposureEur?: number;
  recencyDays?: number;
  confidenceKind?: ConfidenceKind;
  verdict?: string | null;
  qValue?: number;
}

const EXPOSURE_CAP = 20;
const RECENCY_CAP = 10;

function exposureBoost(eur: number): number {
  if (eur <= 0) return 0;
  return Math.min(EXPOSURE_CAP, Math.log10(eur + 1) * 3);
}

function recencyBoost(days?: number): number {
  if (days == null || days < 0) return 0;
  return Math.max(0, Math.min(RECENCY_CAP, RECENCY_CAP * (1 - days / 365)));
}

function kindWeight(payloadKind: string, qValue?: number): number {
  if (payloadKind === "discovery" && qValue != null && qValue > 0 && qValue < 0.01) {
    return 15;
  }
  return KIND_WEIGHT[payloadKind] ?? KIND_WEIGHT._default;
}

function confidenceScore(kind?: ConfidenceKind, verdict?: string | null): number {
  const base = kind ? CONFIDENCE_WEIGHT[kind] : 0;
  const adjust =
    verdict && verdict in VERDICT_ADJUST
      ? VERDICT_ADJUST[verdict as keyof typeof VERDICT_ADJUST]
      : 0;
  return base + adjust;
}

export function computeBreakdown(input: ScoreInput): QueueScoreBreakdown {
  return {
    base: input.base,
    severity: SEVERITY_WEIGHT[input.severity],
    exposure: exposureBoost(input.exposureEur ?? 0),
    recency: recencyBoost(input.recencyDays),
    confidence: confidenceScore(input.confidenceKind, input.verdict),
    kind: kindWeight(input.payloadKind, input.qValue),
  };
}

export function finalScore(b: QueueScoreBreakdown): number {
  const sum = b.base + b.severity + b.exposure + b.recency + b.confidence + b.kind;
  return Math.min(SCORE_CAP, Math.max(0, Math.round(sum)));
}

export function compareQueueItems(a: QueueItem, b: QueueItem): number {
  if (b.score !== a.score) return b.score - a.score;
  return a.id.localeCompare(b.id);
}
