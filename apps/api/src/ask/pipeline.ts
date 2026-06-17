import type { LlmClient } from "./llm";
import type { CapabilityRegistry } from "./registry";
import type { AskResult, Plan } from "./types";
import { planQuestion } from "./planner";
import { executePlan, executeMultiPlan } from "./executor";
import { narrate } from "./narrator";
import { answerFreeQuery, AskDataGapError, AskLowConfidenceError } from "./sql/free-query";
import { buildSchemaCatalog } from "./sql/schema-catalog";
import { getSqlRo } from "./runtime";
import { recordGap } from "../repo/ask-gaps";

function suggestionsFrom(registry: CapabilityRegistry): string[] {
  return registry.list().flatMap((c) => c.examples ?? []).slice(0, 6);
}

/** AskResult de "não consigo responder" (sem dados, com razão e nota). */
function unanswerable(
  question: string,
  capabilityId: string | null,
  reason: string,
  note: string,
  suggestions: string[] = [],
): AskResult {
  return {
    question, capabilityId, narrative: "",
    summary: null, sources: [], viz: { kind: "kpi", data: null },
    unanswerable: { reason }, notes: [note], suggestions,
  };
}

/** Executa um plano já definido (ex.: COA). */
export async function answerFromPlan(
  question: string,
  plan: Plan,
  registry: CapabilityRegistry,
  llm: LlmClient,
): Promise<AskResult> {
  if (plan.mode === "multi" && plan.steps?.length) {
    let result;
    try {
      result = await executeMultiPlan(plan.steps, registry);
    } catch (err) {
      if (err && (err as { name?: string }).name === "ZodError") {
        return unanswerable(
          question, "multi",
          "Plano multi com parâmetros inválidos num passo.",
          "Parâmetros insuficientes para esta análise.",
          suggestionsFrom(registry),
        );
      }
      throw err;
    }
    const { narrative, revised } = await narrate({ question, summary: result.summary, llm });
    const notes = [...(result.notes ?? [])];
    if (revised) notes.push("Narrativa gerada de forma conservadora — confirma pelos dados e fontes.");
    return {
      question, capabilityId: "multi",
      summary: result.summary, sources: result.sources, viz: result.viz,
      narrative, notes,
    };
  }

  if (!plan.capabilityId) {
    return unanswerable(
      question, null,
      plan.unanswerableReason ?? "Sem capacidade para esta pergunta.",
      "Plano sem capacidade executável.",
      suggestionsFrom(registry),
    );
  }

  let result;
  try {
    result = await executePlan(plan, registry);
  } catch (err) {
    if (err && (err as { name?: string }).name === "ZodError") {
      return unanswerable(
        question, plan.capabilityId,
        `Parâmetros inválidos para "${plan.capabilityId}".`,
        "Parâmetros insuficientes para esta análise.",
        suggestionsFrom(registry),
      );
    }
    throw err;
  }

  const { narrative, revised } = await narrate({ question, summary: result.summary, llm });
  const notes = [...(result.notes ?? [])];
  if (revised) notes.push("Narrativa gerada de forma conservadora — confirma pelos dados e fontes.");
  return {
    question, capabilityId: plan.capabilityId,
    summary: result.summary, sources: result.sources, viz: result.viz,
    narrative, notes,
  };
}

/** Orquestra planner → executor → narrador. É o "cérebro" (puro: recebe registry + llm). */
export async function answerQuestion(
  question: string,
  registry: CapabilityRegistry,
  llm: LlmClient,
): Promise<AskResult> {
  const plan = await planQuestion(question, registry, llm);

  if (plan.mode === "multi" && plan.steps?.length) {
    return answerFromPlan(question, plan, registry, llm);
  }

  if (plan.mode === "generic" && !plan.capabilityId) {
    const roSql = getSqlRo();
    const catalogText = await buildSchemaCatalog(roSql);
    try {
      const result = await answerFreeQuery({ question, llm, sql: roSql, catalogText });
      const { narrative } = await narrate({ question, summary: result.summary, llm });
      return { question, capabilityId: "consulta_livre", summary: result.summary, sources: result.sources, viz: result.viz, narrative, notes: result.notes ?? [], presentation: result.presentation };
    } catch (err) {
      if (err instanceof AskLowConfidenceError) {
        return unanswerable(question, null, "Percebi a pergunta mas não tenho confiança suficiente numa consulta correta — reformula (indica ano, entidade ou região).", "Verificação interna não validou a query gerada.", suggestionsFrom(registry));
      }
      if (err instanceof AskDataGapError) {
        await recordGap(err.topic, question);
        return unanswerable(question, null, `Não temos dados sobre ${err.topic}.`, "Sem fonte para este tópico — candidato a nova fonte de dados.", suggestionsFrom(registry));
      }
      throw err;
    }
  }

  if (!plan.capabilityId) {
    return unanswerable(
      question, null,
      plan.unanswerableReason ?? "Sem capacidade para esta pergunta.",
      "Ainda não consigo responder a isto. Vê as capacidades em /ask/capabilities.",
      suggestionsFrom(registry),
    );
  }

  let result;
  try {
    result = await executePlan(plan, registry);
  } catch (err) {
    // Params extraídos pelo LLM que não passam o schema da capacidade (ZodError):
    // não é uma falha do sistema — é "não percebi os parâmetros". Degrada com elegância
    // em vez de marcar o job como failed. Outros erros (DB, etc.) propagam para diagnóstico.
    if (err && (err as { name?: string }).name === "ZodError") {
      return unanswerable(
        question, plan.capabilityId,
        `Percebi a pergunta mas não consegui extrair os parâmetros certos para "${plan.capabilityId}". Tenta reformular (ex.: indica o ano, a data ou a entidade).`,
        "Parâmetros insuficientes para esta análise.",
        suggestionsFrom(registry),
      );
    }
    throw err;
  }

  const { narrative, revised } = await narrate({ question, summary: result.summary, llm });
  const notes = [...(result.notes ?? [])];
  if (revised) notes.push("Narrativa gerada de forma conservadora — confirma pelos dados e fontes.");

  return {
    question, capabilityId: plan.capabilityId,
    summary: result.summary, sources: result.sources, viz: result.viz,
    narrative, notes,
  };
}
