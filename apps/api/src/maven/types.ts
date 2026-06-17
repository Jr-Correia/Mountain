import type { Source } from "../ask/types";
import type { Signal } from "../analysis/signals";
import type { Lead } from "../analysis/leads";

export type QueueItemKind = "signal" | "lead" | "discovery";
export type QueueSeverity = "alto" | "medio" | "baixo";
export type ConfidenceKind = "exato" | "derivado" | "provavel";

export interface QueueScoreBreakdown {
  base: number;
  severity: number;
  exposure: number;
  recency: number;
  confidence: number;
  kind: number;
}

/** Subconjunto de HypothesisPairRow (hypothesis-pairs.ts) — nomes alinhados à BD. */
export interface DiscoveryRowLite {
  id: string;
  x_id: string;
  y_id: string;
  n_obs: number | null;
  r_diff: number | null;
  q_value: number | null;
  result: Record<string, unknown> | null;
}

export interface QueueItem {
  id: string;
  kind: QueueItemKind;
  score: number;
  scoreBreakdown: QueueScoreBreakdown;
  severity: QueueSeverity;
  title: string;
  summary: string;
  entityNif?: string;
  entityId?: string;
  authority?: string;
  contractor?: string;
  geocod?: string;
  foundryType?: string;
  foundryId?: string;
  confidenceKind?: ConfidenceKind;
  verdict?: string | null;
  sources: Source[];
  occurredAt?: string | null;
  /** Discriminador leve (listagens); COA usa payload quando presente. */
  payloadKind: string;
  /** Raw para COA/templates — omitir em listagens paginadas se pesado. */
  payload?: Signal | Lead | DiscoveryRowLite;
}

export interface QueueListResponse {
  items: QueueItem[];
  meta: {
    total: number;
    truncated: boolean;
    refreshedAt: string;
    contractVersion: string;
    /** Leads/discoveries não têm datas fiáveis — incluídos sempre quando o filtro temporal está activo. */
    dateFilterPartial?: boolean;
    dateFrom?: string;
    dateTo?: string;
  };
  nextCursor?: string;
}

export interface QueueSummary {
  total: number;
  byKind: Record<QueueItemKind, number>;
  bySeverity: Record<QueueSeverity, number>;
  topScore: number;
  refreshedAt: string;
}

export interface QueueGeoBucket {
  geocod: string;
  label: string;
  count: number;
  totalScore: number;
}

/** Prefixos de ID — obrigatórios para getQueueItem */
export const QUEUE_ID_PREFIX = {
  signal: "signal:",
  lead: "lead:",
  discovery: "discovery:",
} as const;
