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

// ── Juiz TED: a mesma entidade ou homónimo? ──────────────────────────────────

export interface TedJudgeInput {
  entityName: string; // contratante PT (BASE.gov)
  nif: string | null;
  cae: string | null;
  tedSupplier: string; // nome do adjudicatário no TED que casou
  tedNotices: number; // nº de adjudicações UE
  tedValueEur: number; // valor total UE
  similarity: number; // 0..1 trgm
}

export const TED_JUDGE_SYSTEM =
  "És um analista OSINT de contratação pública. Recebes uma ENTIDADE adjudicante de contratos públicos PORTUGUESES (BASE.gov) e o nome de um ADJUDICATÁRIO do TED (procurement da UE) cujo NOME é semelhante (match aproximado). " +
  "Decide se são A MESMA entidade jurídica ou um HOMÓNIMO/coincidência. Critérios: " +
  "(1) DISTINTIVIDADE — nomes próprios distintos (marcas, S.A./Lda com firma específica) que coincidem são fortes; nomes genéricos coincidem por acaso. " +
  "(2) FORMA JURÍDICA e variações (S.A. vs SA, acentos, abreviaturas) NÃO impedem que seja a mesma. " +
  "(3) Como ambos operam em contratação pública (PT e UE), uma firma portuguesa com nome próprio igual ao adjudicatário TED é tipicamente a MESMA empresa. " +
  "Na dúvida, 'incerto'. Responde APENAS JSON: {\"verdict\":\"provavel|coincidencia|incerto\",\"confidence\":0..1,\"reasoning\":\"1-2 frases em português\"}.";

export function buildTedJudgeUser(input: TedJudgeInput): string {
  return [
    `ENTIDADE PORTUGUESA (BASE.gov): "${input.entityName}"`,
    input.nif ? `  NIF: ${input.nif}` : null,
    input.cae ? `  Setor (CAE/firma): ${input.cae}` : null,
    `ADJUDICATÁRIO TED (UE): "${input.tedSupplier}"`,
    `  Adjudicações UE: ${input.tedNotices} · Valor total: ${Math.round(input.tedValueEur)} €`,
    `  Semelhança de nome: ${(input.similarity * 100).toFixed(0)}%`,
    "",
    "São a mesma entidade jurídica ou homónimo?",
  ].filter(Boolean).join("\n");
}

/** Julga UM lead TED via LLM. Tolerante: erro/timeout → 'incerto'. */
export async function judgeTedLead(llm: LlmClient, input: TedJudgeInput): Promise<Verdict> {
  try {
    return await llm.complete({ system: TED_JUDGE_SYSTEM, user: buildTedJudgeUser(input), schema: VerdictSchema });
  } catch (e: any) {
    return { verdict: "incerto", confidence: 0, reasoning: `juízo indisponível (${String(e?.message ?? e).slice(0, 80)})` };
  }
}

// ── Juiz de identidade para leads casados por NOME (media/interesses/eleito) ──
// Estes leads vêm de junções trgm (sem NIF) → risco de homónimo. O LLM decide se
// a entidade adjudicante é REALMENTE a contraparte (provavel) ou coincidência de
// nome (coincidencia). Cada tipo tem o seu enquadramento; partilham o esquema.

export type NameLeadKind = "media" | "interesses" | "eleito";

const NAME_JUDGE_SYSTEM: Record<NameLeadKind, string> = {
  media:
    "És um analista OSINT anti-corrupção. Recebes uma ENTIDADE adjudicante de contratos públicos PORTUGUESES e a indicação de que (por correspondência de nome) controla órgãos de comunicação social no registo da ERC. " +
    "Decide se a entidade adjudicante É REALMENTE a dona/operadora desses órgãos (provavel) ou uma COINCIDÊNCIA/homónimo de nome (coincidencia). " +
    "Critérios: marcas/nomes próprios distintos de empresas de media que batem certo são fortes (ex.: MEO↔Sapo, SIC↔SIC Notícias); coerência entre a empresa e os órgãos listados; nomes genéricos coincidem por acaso. " +
    "Responde APENAS JSON: {\"verdict\":\"provavel|coincidencia|incerto\",\"confidence\":0..1,\"reasoning\":\"1-2 frases em português\"}.",
  interesses:
    "És um analista OSINT anti-corrupção. Recebes uma ENTIDADE adjudicante de contratos públicos PORTUGUESES e a indicação de que (por correspondência de nome) está no Registo de Interesses de deputado(s) da Assembleia da República. " +
    "Decide se a entidade adjudicante é REALMENTE a mesma entidade declarada no registo (provavel) ou um homónimo/coincidência (coincidencia). " +
    "Critérios: firma específica (S.A./Lda com nome próprio) que bate certo é forte; coerência com a categoria do interesse (participação social/atividade/cargo); nomes genéricos coincidem. " +
    "Responde APENAS JSON: {\"verdict\":\"provavel|coincidencia|incerto\",\"confidence\":0..1,\"reasoning\":\"1-2 frases em português\"}.",
  eleito:
    "És um analista OSINT anti-corrupção. Recebes uma ENTIDADE adjudicante de contratos públicos PORTUGUESES que ganhou contratos EM NOME PRÓPRIO (provavelmente pessoa singular/empresário) e um ELEITO local cujo nome é semelhante. " +
    "Decide se são A MESMA PESSOA (provavel) ou HOMÓNIMOS/pessoas diferentes (coincidencia). " +
    "Critérios: DISTINTIVIDADE do nome — nomes comuns ('José Silva', 'Maria Santos') são provavelmente pessoas diferentes; nomes completos raros são mais fortes. COERÊNCIA geográfica — reforça se os contratos forem na zona do mandato do eleito. " +
    "Sê CONSERVADOR: na dúvida entre provável e coincidência, escolhe 'incerto'. " +
    "Responde APENAS JSON: {\"verdict\":\"provavel|coincidencia|incerto\",\"confidence\":0..1,\"reasoning\":\"1-2 frases em português\"}.",
};

export interface NameJudgeInput {
  entityName: string;
  nif: string | null;
  cae: string | null;
  context: string; // linha(s) de contexto específicas do tipo (outlets / deputados / cargos)
  similarity: number;
}

export function buildNameJudgeUser(input: NameJudgeInput): string {
  return [
    `ENTIDADE ADJUDICANTE (PT): "${input.entityName}"`,
    input.nif ? `  NIF: ${input.nif}` : null,
    input.cae ? `  Setor (CAE/firma): ${input.cae}` : null,
    input.context,
    `  Semelhança de nome: ${(input.similarity * 100).toFixed(0)}%`,
    "",
    "É a mesma entidade/pessoa ou uma coincidência de nome?",
  ].filter(Boolean).join("\n");
}

/** Julga UM lead casado por nome (media/interesses/eleito). Tolerante → 'incerto'. */
export async function judgeNameMatchLead(
  llm: LlmClient,
  kind: NameLeadKind,
  input: NameJudgeInput,
): Promise<Verdict> {
  try {
    return await llm.complete({ system: NAME_JUDGE_SYSTEM[kind], user: buildNameJudgeUser(input), schema: VerdictSchema });
  } catch (e: any) {
    return { verdict: "incerto", confidence: 0, reasoning: `juízo indisponível (${String(e?.message ?? e).slice(0, 80)})` };
  }
}
