import type { LlmClient } from "./llm";
import type { CapabilityRegistry } from "./registry";
import type { AskResult } from "./types";
import { planQuestion } from "./planner";
import { executePlan } from "./executor";
import { narrate } from "./narrator";

/** Orquestra planner → executor → narrador. É o "cérebro" (puro: recebe registry + llm). */
export async function answerQuestion(
  question: string,
  registry: CapabilityRegistry,
  llm: LlmClient,
): Promise<AskResult> {
  const plan = await planQuestion(question, registry, llm);

  if (!plan.capabilityId) {
    return {
      question, capabilityId: null, narrative: "",
      summary: null, sources: [], viz: { kind: "kpi", data: null },
      unanswerable: { reason: plan.unanswerableReason ?? "Sem capacidade para esta pergunta." },
      notes: ["Ainda não consigo responder a isto. Vê as capacidades em /ask/capabilities."],
    };
  }

  const result = await executePlan(plan, registry);
  const { narrative, revised } = await narrate({ question, summary: result.summary, llm });
  const notes = [...(result.notes ?? [])];
  if (revised) notes.push("Narrativa revista automaticamente (números fora dos dados).");

  return {
    question, capabilityId: plan.capabilityId,
    summary: result.summary, sources: result.sources, viz: result.viz,
    narrative, notes,
  };
}
