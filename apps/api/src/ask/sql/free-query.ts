import type { Sql } from "postgres";
import type { LlmClient } from "../llm";
import type { CapabilityResult, VizSpec } from "../types";
import { generateSql } from "./generate";
import { guardSql } from "./guard";
import { runReadOnly } from "./execute";
import { verifySql } from "./verify";

/** Sinaliza que não há dados para o tópico (o pipeline transforma em "não sei" honesto). */
export class AskDataGapError extends Error {
  constructor(public topic: string) {
    super(`sem dados: ${topic}`);
    this.name = "AskDataGapError";
  }
}

/** A verificação não ganhou confiança suficiente na query. */
export class AskLowConfidenceError extends Error {
  constructor(public problems: string[]) {
    super(`sem confiança: ${problems.join("; ")}`);
    this.name = "AskLowConfidenceError";
  }
}

/** Infere a visualização a partir da forma das linhas. */
function inferViz(rows: Record<string, unknown>[]): VizSpec {
  if (rows.length === 0) return { kind: "table", data: [] };
  const cols = Object.keys(rows[0]);
  if (rows.length === 1 && cols.length === 1) return { kind: "kpi", data: rows[0][cols[0]] };
  if (cols.length === 2) return { kind: "bar", data: rows };
  return { kind: "table", data: rows };
}

export async function answerFreeQuery(opts: {
  question: string; llm: LlmClient; sql: Sql; catalogText: string; verify?: boolean;
}): Promise<CapabilityResult> {
  const gen = await generateSql(opts.question, opts.catalogText, opts.llm);
  if ("dataGap" in gen) throw new AskDataGapError(gen.dataGap);

  let chosenSql = gen.sql;
  if (opts.verify !== false) {
    let v = await verifySql({ question: opts.question, catalogText: opts.catalogText, sql: chosenSql, llm: opts.llm });
    if (!v.ok && v.correctedSql) {
      chosenSql = v.correctedSql;
      v = await verifySql({ question: opts.question, catalogText: opts.catalogText, sql: chosenSql, llm: opts.llm });
    }
    if (!v.ok) throw new AskLowConfidenceError(v.problems);
  }

  const guarded = guardSql(chosenSql);
  if (!guarded.ok) throw new Error(`SQL recusada: ${guarded.reason}`);

  const rows = await runReadOnly(opts.sql, guarded.sql);

  return {
    summary: { rows },
    sources: [{ kind: "query", id: "sql", label: "Consulta executada", meta: { sql: chosenSql } }],
    viz: inferViz(rows),
    notes: [`Resposta calculada com esta consulta SQL: ${chosenSql}`, `Limitado às primeiras linhas.`],
  };
}
