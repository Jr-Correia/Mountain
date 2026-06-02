import { sql } from "../db/client";

// ─── Tipos ─────────────────────────────────────────────────────────────────────

export interface JurisFilter {
  court?: string;
  q?: string;
  crime?: string;
  limit?: number;
}

export interface JurisRow {
  id: string;
  court: string;
  processNum: string;
  date: string | null;
  descriptors: string[];
  crimeTags: string[];
  summary: string | null;
  url: string | null;
}

export interface CrimeStat {
  crime: string;
  count: number;
}

// ─── Mapeamento de linha DB → domínio ─────────────────────────────────────────

function mapRow(r: any): JurisRow {
  return {
    id:          r.id,
    court:       r.court,
    processNum:  r.process_num,
    date:        r.date ?? null,   // já vem formatado pelo to_char
    descriptors: r.descriptors ?? [],
    crimeTags:   r.crime_tags ?? [],
    summary:     r.summary ?? null,
    url:         r.url ?? null,
  };
}

// ─── Queries ───────────────────────────────────────────────────────────────────

/**
 * Lista acórdãos com filtros opcionais.
 * Datas lidas com to_char para garantir string "YYYY-MM-DD".
 */
export async function listJurisprudence(f: JurisFilter = {}): Promise<JurisRow[]> {
  const limit = Math.min(f.limit ?? 50, 500);

  // Construção dinâmica de condições (mesma técnica do contracts.ts)
  const conds: any[] = [];

  if (f.court) {
    conds.push(sql`court = ${f.court}`);
  }
  if (f.crime) {
    conds.push(sql`${f.crime} = ANY(crime_tags)`);
  }
  if (f.q) {
    conds.push(
      sql`to_tsvector('portuguese', coalesce(summary,'')) @@ plainto_tsquery('portuguese', ${f.q})`,
    );
  }

  let where = sql``;
  if (conds.length > 0) {
    let acc = conds[0];
    for (let i = 1; i < conds.length; i++) acc = sql`${acc} AND ${conds[i]}`;
    where = sql`WHERE ${acc}`;
  }

  const rows = await sql`
    SELECT
      id, court, process_num,
      to_char(date, 'YYYY-MM-DD') AS date,
      descriptors, crime_tags, summary, url
    FROM jurisprudence
    ${where}
    ORDER BY date DESC NULLS LAST
    LIMIT ${limit}
  `;

  return rows.map(mapRow);
}

/**
 * Contagem de acórdãos por crime_tag (unnest do array).
 */
export async function crimeStats(): Promise<CrimeStat[]> {
  const rows = await sql`
    SELECT tag AS crime, count(*)::int AS count
    FROM jurisprudence, unnest(crime_tags) AS tag
    GROUP BY tag
    ORDER BY count DESC
  `;
  return rows.map((r: any) => ({ crime: r.crime, count: r.count }));
}
