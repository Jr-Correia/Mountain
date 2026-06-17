import type { CapabilityRegistry } from "../ask/registry";
import type { LlmClient } from "../ask/llm";
import { executeMultiPlan } from "../ask/executor";
import { narrateCoa } from "../ask/narrator";
import type { AskJob, CoaResult, CoaStepResult, Plan, Source } from "../ask/types";
import { relate } from "../analysis/relate";
import { normalizeQuestion } from "../ask/normalize";
import { createJob } from "../repo/ask-jobs";
import { enqueue } from "../ask/queue";
import { getQueueItem } from "./queue";
import { askStepsFromTemplate, relateStepFromTemplate } from "./coa-templates";

const COA_PREFIX = "COA:";

function dedupeSources(sources: Source[]): Source[] {
  const seen = new Set<string>();
  return sources.filter((s) => {
    const key = `${s.kind}:${s.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function suggestedLinksForItem(item: Awaited<ReturnType<typeof getQueueItem>>): { label: string; href: string }[] {
  if (!item) return [];
  const links: { label: string; href: string }[] = [];
  if (item.foundryType && item.foundryId) {
    links.push({ label: item.title, href: `/objeto/${item.foundryType}/${encodeURIComponent(item.foundryId)}` });
  }
  if (item.entityNif) {
    links.push({ label: `Entidade ${item.entityNif}`, href: `/objeto/entidade/${item.entityNif}` });
  }
  for (const s of item.sources.slice(0, 5)) {
    if (s.href) links.push({ label: s.label, href: s.href });
    else if (s.kind === "signal") links.push({ label: s.label, href: `/sinais#${s.id}` });
  }
  return links;
}

function coaQuestion(itemId: string): string {
  return `${COA_PREFIX}${itemId}`;
}

function buildPlan(steps: ReturnType<typeof askStepsFromTemplate>): Plan {
  return {
    capabilityId: null,
    mode: "multi",
    params: {},
    steps,
  };
}

/** Cria job async COA para um item da fila. */
export async function startCoaJob(itemId: string): Promise<{ jobId: string }> {
  const item = await getQueueItem(itemId);
  if (!item) throw new Error("item não encontrado");

  const askSteps = askStepsFromTemplate(item);
  const plan = askSteps.length > 0 ? buildPlan(askSteps) : null;
  const id = crypto.randomUUID();
  const question = coaQuestion(itemId);
  await createJob(id, question, normalizeQuestion(question), plan);
  await enqueue(id);
  return { jobId: id };
}

/** Executa roteiro COA (worker ou sync). */
export async function buildCoaResult(
  job: AskJob,
  registry: CapabilityRegistry,
  llm: LlmClient,
): Promise<CoaResult> {
  const itemId = job.question.slice(COA_PREFIX.length);
  const item = await getQueueItem(itemId);
  if (!item) throw new Error("item COA não encontrado");

  const stepResults: CoaStepResult[] = [];
  let sources: Source[] = [...item.sources];
  let viz = { kind: "kpi" as const, data: null };
  const summaryParts: unknown[] = [];

  const askSteps = job.plan?.steps ?? askStepsFromTemplate(item);
  if (askSteps.length > 0) {
    const merged = await executeMultiPlan(askSteps, registry);
    for (const part of merged.summary as { label: string; capabilityId: string; summary: unknown }[]) {
      stepResults.push({
        label: part.label,
        capabilityId: part.capabilityId,
        summary: part.summary,
        sources: [],
      });
      summaryParts.push(part);
    }
    sources = dedupeSources([...sources, ...merged.sources]);
    if (merged.viz?.data != null) viz = merged.viz;
  }

  const relateStep = relateStepFromTemplate(item);
  if (relateStep) {
    const rel = await relate(relateStep.xId, relateStep.yId);
    const relSummary = {
      x: rel.x.label,
      y: rel.y.label,
      verdict: rel.correlate.verdict,
      n: rel.correlate.n,
      rDiff: rel.correlate.rDiff,
    };
    stepResults.push({
      label: relateStep.label,
      capabilityId: "relate",
      summary: relSummary,
      sources: rel.sources.map((s) => ({ kind: s.kind as Source["kind"], id: s.id, label: s.label })),
    });
    summaryParts.push({ label: relateStep.label, capabilityId: "relate", summary: relSummary });
    sources = dedupeSources([
      ...sources,
      ...rel.sources.map((s) => ({ kind: s.kind as Source["kind"], id: s.id, label: s.label })),
    ]);
    viz = { kind: "table", data: rel.aligned.slice(0, 20) };
    const relateHref = `/relate?x=${encodeURIComponent(relateStep.xId)}&y=${encodeURIComponent(relateStep.yId)}`;
    sources.push({ kind: "query", id: `${relateStep.xId}:${relateStep.yId}`, label: "Análise relate", href: relateHref });
  }

  const suggestedLinks = suggestedLinksForItem(item);
  const res = await narrateCoa({
    itemTitle: item.title,
    summary: summaryParts,
    suggestedLinks,
    llm,
  });

  const notes = res.revised
    ? ["Narrativa COA gerada de forma conservadora — confirma pelos dados e fontes. São pistas, não veredictos."]
    : ["São pistas, não veredictos."];

  return {
    itemId,
    question: job.question,
    capabilityId: "coa",
    steps: stepResults,
    narrative: res.narrative,
    sources,
    suggestedLinks,
    summary: summaryParts,
    viz,
    notes,
  };
}

/** Formata job COA concluído para resposta API. */
export function formatCoaJobResponse(job: AskJob): {
  jobId: string;
  status: AskJob["status"];
  result: CoaResult | null;
  error: string | null;
} {
  return {
    jobId: job.id,
    status: job.status,
    result: job.result as CoaResult | null,
    error: job.error,
  };
}
