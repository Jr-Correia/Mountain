// Análise de iniciativas parlamentares — queries de leitura.
// Datas lidas com to_char para evitar que o postgres.js devolva objetos Date.

import { sql } from "../db/client";
import { cached, ANALYSIS_TTL } from "../cache";

export interface InitiativeFilter {
  party?: string;
  q?: string;
  from?: string;   // YYYY-MM-DD
  limit?: number;
}

export interface InitiativeRow {
  id: string;
  legislature: string | null;
  number: string | null;
  type: string | null;
  title: string;
  authorParty: string | null;
  authors: string[];
  submittedAt: string | null;
  status: string | null;
  url: string | null;
}

export interface PartyStatRow {
  party: string;
  count: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function mapRow(r: any): InitiativeRow {
  return {
    id: r.id,
    legislature: r.legislature ?? null,
    number: r.number ?? null,
    type: r.type ?? null,
    title: r.title,
    authorParty: r.author_party ?? null,
    authors: r.authors ?? [],
    submittedAt: r.submitted_at ?? null,
    status: r.status ?? null,
    url: r.url ?? null,
  };
}

function buildWhere(f: InitiativeFilter) {
  const conds: any[] = [];

  if (f.party) conds.push(sql`author_party ILIKE ${"%" + f.party + "%"}`);
  if (f.q) conds.push(sql`to_tsvector('portuguese', coalesce(title,'')) @@ plainto_tsquery('portuguese', ${f.q})`);
  if (f.from) conds.push(sql`submitted_at >= ${f.from}::date`);

  if (conds.length === 0) return sql``;
  let where = conds[0];
  for (let i = 1; i < conds.length; i++) where = sql`${where} AND ${conds[i]}`;
  return sql`WHERE ${where}`;
}

// Colunas de listagem — sem `raw` (pesado).
const LIST_COLS = sql`
  id, legislature, number, type, title, author_party, authors,
  to_char(submitted_at, 'YYYY-MM-DD') AS submitted_at,
  status, url`;

// ─── Funções públicas ─────────────────────────────────────────────────────────

export async function listInitiatives(filter: InitiativeFilter = {}): Promise<InitiativeRow[]> {
  const where = buildWhere(filter);
  const limit = Math.min(filter.limit ?? 50, 500);
  const rows = await sql`
    SELECT ${LIST_COLS}
    FROM parliament_initiatives
    ${where}
    ORDER BY submitted_at DESC NULLS LAST
    LIMIT ${limit}`;
  return rows.map(mapRow);
}

export async function partyStats(): Promise<PartyStatRow[]> {
  return cached("parliament:partyStats", ANALYSIS_TTL, async () => {
    const rows = await sql`
      SELECT
        coalesce(author_party, '(desconhecido)') AS party,
        count(*)::int AS count
      FROM parliament_initiatives
      GROUP BY 1
      ORDER BY count DESC`;
    return rows.map((r: any) => ({ party: r.party as string, count: Number(r.count) }));
  });
}
