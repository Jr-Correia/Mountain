import type { Sql } from "postgres";
import type { LlmClient } from "../llm";
import type { CapabilityResult, VizSpec } from "../types";
import { generateSql } from "./generate";
import { guardSql } from "./guard";
import { runReadOnly } from "./execute";

/** Sinaliza que não há dados para o tópico (o pipeline transforma em "não sei" honesto). */
export class AskDataGapError extends Error {
  constructor(public topic: string) {
    super(`sem dados: ${topic}`);
    this.name = "AskDataGapError";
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
  question: string; llm: LlmClient; sql: Sql; catalogText: string;
}): Promise<CapabilityResult> {
  const gen = await generateSql(opts.question, opts.catalogText, opts.llm);
  if ("dataGap" in gen) throw new AskDataGapError(gen.dataGap);

  const guarded = guardSql(gen.sql);
  if (!guarded.ok) throw new Error(`SQL recusada: ${guarded.reason}`);

  const rows = await runReadOnly(opts.sql, guarded.sql);

  return {
    summary: { rows },
    sources: [{ kind: "query", id: "sql", label: "Consulta executada", meta: { sql: gen.sql } }],
    viz: inferViz(rows),
    notes: [`Resposta calculada com esta consulta SQL: ${gen.sql}`, `Limitado às primeiras linhas.`],
  };
}
