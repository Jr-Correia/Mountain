import type { Sql } from "postgres";
import { STATEMENT_TIMEOUT_MS, MAX_PLAN_COST } from "./constants";

/**
 * Corre SQL numa transação READ ONLY com statement_timeout e EXPLAIN-gate.
 * Lança se: a query escreve, referencia objetos inexistentes, excede o custo, ou expira.
 *
 * `params` (DIA-0 Foundry): valores SEMPRE por placeholder $n — nunca interpolados
 * na string. Com params, o gate usa EXPLAIN (GENERIC_PLAN) (PG16): valida o plano
 * sem fazer bind dos valores no EXPLAIN. `opts.maxCost` permite um teto mais
 * apertado para superfícies interativas (ex.: API de objetos) sem mexer no /ask.
 */
export async function runReadOnly(
  client: Sql,
  query: string,
  params: unknown[] = [],
  opts: { maxCost?: number } = {},
): Promise<Record<string, unknown>[]> {
  const maxCost = opts.maxCost ?? MAX_PLAN_COST;
  return client.begin(async (tx) => {
    await tx.unsafe("SET TRANSACTION READ ONLY");
    await tx.unsafe(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`);

    // EXPLAIN-gate: valida objetos reais + plano dentro do teto de custo.
    // GENERIC_PLAN só quando há params ($n sem bind é erro no EXPLAIN clássico).
    const explain = params.length > 0 ? "EXPLAIN (FORMAT JSON, GENERIC_PLAN)" : "EXPLAIN (FORMAT JSON)";
    const plan = (await tx.unsafe(`${explain} ${query}`)) as Array<{ "QUERY PLAN": any }>;
    const cost = plan?.[0]?.["QUERY PLAN"]?.[0]?.["Plan"]?.["Total Cost"];
    if (typeof cost === "number" && cost > maxCost) {
      throw new Error(`consulta demasiado pesada (custo estimado ${Math.round(cost)})`);
    }

    return (await tx.unsafe(query, params as any[])) as Record<string, unknown>[];
  });
}
