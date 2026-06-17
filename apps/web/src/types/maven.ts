/** Espelho manual de apps/api/src/maven/types.ts — sem imports de API. */

export interface Source {
  kind: "contract" | "entity" | "government" | "initiative" | "signal" | "query";
  id: string;
  label: string;
  href?: string;
  meta?: Record<string, unknown>;
}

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
  payloadKind: string;
  payload?: Record<string, unknown>;
}

export interface QueueListResponse {
  items: QueueItem[];
  meta: {
    total: number;
    truncated: boolean;
    refreshedAt: string;
    contractVersion: string;
    /** Leads/discoveries lack reliable dates — always included when a date filter is active. */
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

export interface CoaStepResult {
  label: string;
  capabilityId: string;
  summary: unknown;
  sources: Source[];
}

export interface CoaResult {
  itemId: string;
  question: string;
  capabilityId: "coa";
  steps: CoaStepResult[];
  narrative: string;
  sources: Source[];
  suggestedLinks: { label: string; href: string }[];
  summary: unknown;
  notes?: string[];
}

export type BoardDecision = "reviewing" | "deeper" | "dismissed" | "exported";
export type BoardStatus = "open" | "archived";

export interface InvestigationBoard {
  id: string;
  title: string;
  status: BoardStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BoardItem {
  boardId: string;
  queueItemId: string;
  snapshot: QueueItem;
  note: string | null;
  decision: BoardDecision | null;
  decidedAt: string | null;
}

export interface InvestigationBoardDetail extends InvestigationBoard {
  items: BoardItem[];
}
