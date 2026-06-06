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
Recebes uma pergunta e um catálogo de capacidades curadas.
REGRA DE ENCAMINHAMENTO (segue por ordem):
1. Escolhe uma capacidade específica (mode="specific") SÓ se a pergunta corresponder
   EXATAMENTE ao que essa capacidade faz — lê a descrição E os exemplos. Na dúvida, NÃO
   forces uma capacidade aproximada (ex.: uma pergunta sobre "tipos de contrato" ou
   "contratos por X" NÃO é "gasto por governo").
2. Se nenhuma capacidade corresponde exatamente mas os dados públicos poderão responder,
   devolve capabilityId=null e mode="generic" (será gerada uma consulta SQL genérica). Este
   é o caminho POR OMISSÃO para perguntas sobre dados que as capacidades não cobrem.
3. Só se nem isso for possível, capabilityId=null, mode omitido, com unanswerableReason.
Responde APENAS com JSON: {capabilityId, mode, params, unanswerableReason?}.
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
