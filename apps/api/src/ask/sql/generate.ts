import { z } from "zod";
import type { LlmClient } from "../llm";

const genSchema = z.object({
  sql: z.string().nullable(),
  dataGap: z.string().nullable(),
});

const SYSTEM = `És um analista de dados públicos portugueses que escreve UMA query SQL
PostgreSQL de leitura para responder à pergunta, usando SÓ as tabelas/colunas do schema dado.
REGRAS:
- Devolve APENAS JSON: {"sql": "<SELECT…>" | null, "dataGap": "<tópico>" | null}.
- A query tem de ser um único SELECT (ou WITH … SELECT). NUNCA INSERT/UPDATE/DELETE/DDL.
- Usa só nomes de tabelas/colunas que existem no schema. Não inventes.
- Dá um alias ÚNICO e descritivo a cada coluna do SELECT (evita nomes repetidos).
- Se o schema NÃO tiver dados para a pergunta, devolve sql=null e dataGap com o tópico em falta.
- Prefere agregação e filtros; evita devolver milhões de linhas.`;

export type GenResult = { sql: string } | { dataGap: string };

/** Pergunta + catálogo de schema → SQL de leitura, ou sinal de lacuna de dados. */
export async function generateSql(question: string, catalogText: string, llm: LlmClient): Promise<GenResult> {
  const user = `Schema (tabela(coluna tipo, …)):\n${catalogText}\n\nPergunta: ${question}`;
  const raw = await llm.complete({ system: SYSTEM, user, schema: genSchema });
  if (raw.sql && raw.sql.trim()) return { sql: raw.sql.trim() };
  return { dataGap: raw.dataGap?.trim() || "desconhecido" };
}
