import { z } from "zod";
import type { LlmClient } from "./llm";
import type { CapabilityRegistry } from "./registry";
import type { Plan } from "./types";

const planSchema = z.object({
  capabilityId: z.string().nullable(),
  params: z.any().optional(),
  unanswerableReason: z.string().optional(),
  confidence: z.number().optional(),
});

const SYSTEM = `És o encaminhador de um motor de análise de dados públicos portugueses.
Recebes uma pergunta e um catálogo de capacidades. Escolhe UMA capacidade que responda
à pergunta e extrai os parâmetros. Se nenhuma capacidade serve, devolve capabilityId=null
e explica em unanswerableReason. Responde APENAS com JSON: {capabilityId, params, unanswerableReason?}.
Nunca inventes capacidades fora do catálogo.`;

/** Pergunta + catálogo → Plan validado. Capacidade inexistente ⇒ unanswerable. */
export async function planQuestion(
  question: string,
  registry: CapabilityRegistry,
  llm: LlmClient,
): Promise<Plan> {
  const user = `Catálogo:\n${registry.catalogText()}\n\nPergunta: ${question}`;
  const raw = await llm.complete({ system: SYSTEM, user, schema: planSchema });
  const plan: Plan = {
    capabilityId: raw.capabilityId,
    params: raw.params ?? {},
    unanswerableReason: raw.unanswerableReason,
    confidence: raw.confidence,
  };
  if (plan.capabilityId && !registry.get(plan.capabilityId)) {
    return { capabilityId: null, params: {}, unanswerableReason: `Capacidade desconhecida: ${plan.capabilityId}` };
  }
  return plan;
}
