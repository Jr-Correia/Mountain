import { z } from "zod";
import type { LlmClient } from "./llm";
import type { CapabilityRegistry } from "./registry";
import type { Plan } from "./types";

const planSchema = z.object({
  capabilityId: z.string().nullable(),
  mode: z.enum(["specific", "generic"]).optional(),
  params: z.any().optional(),
  unanswerableReason: z.string().optional(),
  confidence: z.number().optional(),
});

const SYSTEM = `És o encaminhador de um motor de análise de dados públicos portugueses.
Recebes uma pergunta e um catálogo de capacidades. Escolhe UMA capacidade que responda
à pergunta e extrai os parâmetros (mode="specific"). Se NENHUMA capacidade serve mas os
dados públicos poderão responder, devolve capabilityId=null e mode="generic" (uma consulta
genérica será gerada depois). Só se nem isso for possível, mode omitido/null com
unanswerableReason. Responde APENAS com JSON: {capabilityId, mode, params, unanswerableReason?}.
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
    mode: raw.mode,
    params: raw.params ?? {},
    unanswerableReason: raw.unanswerableReason,
    confidence: raw.confidence,
  };
  if (plan.capabilityId && !registry.get(plan.capabilityId)) {
    return { capabilityId: null, mode: plan.mode, params: {}, unanswerableReason: `Capacidade desconhecida: ${plan.capabilityId}` };
  }
  return plan;
}
