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

export interface PlanStep {
  capabilityId: string;
  params: unknown;
  label: string;
}

export interface Plan {
  capabilityId: string | null;     // null ⇒ unanswerable
  mode?: "specific" | "generic" | "multi";
  params: unknown;
  steps?: PlanStep[];              // when mode=multi
  unanswerableReason?: string;
  confidence?: number;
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
  viz: VizSpec;
  notes?: string[];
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
