import type { Sql } from "postgres";
import { STATEMENT_TIMEOUT_MS, MAX_PLAN_COST } from "./constants";

/**
 * Corre SQL numa transação READ ONLY com statement_timeout e EXPLAIN-gate.
 * Lança se: a query escreve, referencia objetos inexistentes, excede o custo, ou expira.
 */
export async function runReadOnly(client: Sql, query: string): Promise<Record<string, unknown>[]> {
  return client.begin(async (tx) => {
    await tx.unsafe("SET TRANSACTION READ ONLY");
    await tx.unsafe(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`);

    // EXPLAIN-gate: valida objetos reais + plano dentro do teto de custo.
    const plan = (await tx.unsafe(`EXPLAIN (FORMAT JSON) ${query}`)) as Array<{ "QUERY PLAN": any }>;
    const cost = plan?.[0]?.["QUERY PLAN"]?.[0]?.["Plan"]?.["Total Cost"];
    if (typeof cost === "number" && cost > MAX_PLAN_COST) {
      throw new Error(`consulta demasiado pesada (custo estimado ${Math.round(cost)})`);
    }

    return (await tx.unsafe(query)) as Record<string, unknown>[];
  });
}
