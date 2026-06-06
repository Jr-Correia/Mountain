import { z } from "zod";
import type { LlmClient } from "../llm";

const verifySchema = z.object({
  ok: z.boolean(),
  problems: z.array(z.string()).default([]),
  correctedSql: z.string().nullable().optional(),
});

export type VerifyResult = { ok: boolean; problems: string[]; correctedSql?: string | null };

const SYSTEM = `És um revisor CÉTICO de SQL PostgreSQL para dados públicos portugueses.
Recebes a pergunta do utilizador, o schema, e uma query SQL. Diz se a query responde
FIELMENTE à pergunta. Procura ERROS: join errado, dupla-contagem, filtro em falta,
semântica de datas trocada, unidades erradas, agregação sobre a coluna errada.
Por omissão sê cético: se tens dúvidas, ok=false.
Responde APENAS com JSON: {"ok": bool, "problems": [string], "correctedSql": "<SELECT…>"|null}.
Se ok=false e souberes corrigir, devolve correctedSql (um único SELECT/WITH); senão null.`;

/** 2ª passagem: a query gerada responde fielmente à pergunta? */
export async function verifySql(opts: {
  question: string; catalogText: string; sql: string; llm: LlmClient;
}): Promise<VerifyResult> {
  const user = `Schema:\n${opts.catalogText}\n\nPergunta: ${opts.question}\n\nSQL:\n${opts.sql}`;
  const raw = await opts.llm.complete({ system: SYSTEM, user, schema: verifySchema });
  return { ok: raw.ok, problems: raw.problems, correctedSql: raw.correctedSql ?? null };
}
