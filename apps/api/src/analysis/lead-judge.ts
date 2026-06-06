import { z } from "zod";
import type { LlmClient } from "../ask/llm";

/**
 * Juiz-IA dos leads de cruzamento. O name-matching trigram gera falsos positivos
 * (uma empresa/hotel PT homónimo de uma entidade sancionada noutro país). Um LLM
 * pesa país, generalidade do nome e setor para classificar cada lead em
 * provável-mesma-entidade vs coincidência — a triagem que um humano faria, em
 * escala. NÃO é veredicto legal; é uma pista priorizada.
 */

export const VerdictSchema = z.object({
  verdict: z.enum(["provavel", "coincidencia", "incerto"]),
  confidence: z.number().min(0).max(1),
  reasoning: z.string().max(600),
});
export type Verdict = z.infer<typeof VerdictSchema>;

export interface SanctionJudgeInput {
  entityName: string; // contratante PT
  nif: string | null;
  cae: string | null; // setor (CAE principal + firma), se houver
  sanctionName: string; // entidade sancionada
  countries: string[]; // ISO2 da entidade sancionada
  datasets: string[]; // listas de origem (us_ofac_sdn, eu_fsf, …)
  similarity: number; // 0..1 trgm
}

export const JUDGE_SYSTEM =
  "És um analista OSINT anti-corrupção. Recebes uma ENTIDADE adjudicante de contratos públicos PORTUGUESA e uma ENTIDADE SANCIONADA internacionalmente cujo NOME é semelhante (match aproximado). " +
  "Decide se são PROVAVELMENTE A MESMA entidade ou uma COINCIDÊNCIA de nome. Critérios: " +
  "(1) PAÍS — uma empresa portuguesa ativa em contratos públicos PT raramente é a mesma que uma entidade sancionada sediada na Rússia/Síria/Cuba/etc.; só é plausível se for claramente uma multinacional estrangeira a operar em Portugal. " +
  "(2) GENERALIDADE — nomes genéricos ('Hotel X', 'Digital Lab', 'Ministry of Defence', 'Global Trading') casam por acaso; nomes distintos/raros ('Idronaut', marcas próprias) são mais fortes. " +
  "(3) SETOR — coerência entre o CAE da empresa PT e a natureza da entidade sancionada. " +
  "Sê conservador: na dúvida entre provável e coincidência, escolhe 'incerto'. " +
  "Responde APENAS com JSON: {\"verdict\":\"provavel|coincidencia|incerto\",\"confidence\":0..1,\"reasoning\":\"1-2 frases em português\"}.";

/** Constrói o prompt de utilizador a partir do lead (puro, testável). */
export function buildSanctionJudgeUser(input: SanctionJudgeInput): string {
  const lines = [
    `ENTIDADE PORTUGUESA (adjudicante): "${input.entityName}"`,
    input.nif ? `  NIF: ${input.nif}` : null,
    input.cae ? `  Setor (CAE/firma): ${input.cae}` : `  Setor: (desconhecido)`,
    `ENTIDADE SANCIONADA (match): "${input.sanctionName}"`,
    `  País(es): ${input.countries.length ? input.countries.map((c) => c.toUpperCase()).join(", ") : "(desconhecido)"}`,
    `  Listas: ${input.datasets.length ? input.datasets.join(", ") : "(n/d)"}`,
    `  Semelhança de nome: ${(input.similarity * 100).toFixed(0)}%`,
    "",
    "São a mesma entidade ou coincidência de nome?",
  ];
  return lines.filter(Boolean).join("\n");
}

/** Julga UM lead de sanção via LLM. Tolerante: erro/timeout → veredicto 'incerto'. */
export async function judgeSanctionLead(
  llm: LlmClient,
  input: SanctionJudgeInput,
): Promise<Verdict> {
  try {
    return await llm.complete({
      system: JUDGE_SYSTEM,
      user: buildSanctionJudgeUser(input),
      schema: VerdictSchema,
    });
  } catch (e: any) {
    return {
      verdict: "incerto",
      confidence: 0,
      reasoning: `juízo indisponível (${String(e?.message ?? e).slice(0, 80)})`,
    };
  }
}
