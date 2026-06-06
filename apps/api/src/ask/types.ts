export interface Source {
  kind: "contract" | "entity" | "government" | "initiative" | "signal" | "query";
  id: string;
  label: string;
  href?: string;
  meta?: Record<string, unknown>;
}

export interface VizSpec {
  kind: "timeline" | "bar" | "map" | "network" | "table" | "kpi";
  data: unknown;
  encoding?: Record<string, unknown>;
}

export interface CapabilityResult {
  summary: unknown;        // PEQUENO — é tudo o que o narrador vê
  sources: Source[];
  viz: VizSpec;
  notes?: string[];
  presentation?: { html: string };
}

export interface Plan {
  capabilityId: string | null;     // null ⇒ unanswerable
  mode?: "specific" | "generic";   // "generic" ⇒ consulta livre (SQL read-only)
  params: unknown;
  unanswerableReason?: string;
  confidence?: number;
}

export interface AskResult extends CapabilityResult {
  question: string;
  narrative: string;
  capabilityId: string | null;
  unanswerable?: { reason: string };
  suggestions?: string[];
  presentation?: { html: string };
}

export type AskJobStatus = "pending" | "running" | "done" | "failed";

export interface AskJob {
  id: string;
  question: string;
  questionNorm: string;
  status: AskJobStatus;
  plan: Plan | null;
  result: AskResult | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}
