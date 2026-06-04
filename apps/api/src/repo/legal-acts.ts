import { sql } from "../db/client";

// ── domínio ───────────────────────────────────────────────────────────────────

export interface LegalAct {
  id: string;
  eli?: string | null;
  type?: string | null;
  number?: string | null;
  date?: string | null; // ISO "YYYY-MM-DD" ou null
  series?: string | null;
  issuer?: string | null;
  summary?: string | null;
  fullText?: string | null;
  url?: string | null;
  raw: Record<string, unknown>;
}

// ── escrita ───────────────────────────────────────────────────────────────────

const CHUNK = 1000;

/**
 * Upsert em lote de atos legais.
 * Dedupe por id dentro do lote antes de enviar ao Postgres.
 * Retorna o número de linhas enviadas (após deduplicação).
 */
export async function upsertLegalActs(acts: LegalAct[]): Promise<number> {
  if (acts.length === 0) return 0;

  // Dedupe por id (o último vence, tal como noutros repos)
  const byId = new Map<string, LegalAct>();
  for (const a of acts) byId.set(a.id, a);
  const batch = [...byId.values()];

  const rows = batch.map((a) => ({
    id: a.id,
    eli: a.eli ?? null,
    type: a.type ?? null,
    number: a.number ?? null,
    date: a.date ?? null,
    series: a.series ?? null,
    issuer: a.issuer ?? null,
    summary: a.summary ?? null,
    full_text: a.fullText ?? null,
    url: a.url ?? null,
    raw: sql.json(a.raw as any),
  }));

  let n = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    await sql`
      INSERT INTO legal_acts ${sql(slice)}
      ON CONFLICT (id) DO UPDATE SET
        eli        = EXCLUDED.eli,
        type       = EXCLUDED.type,
        number     = EXCLUDED.number,
        date       = EXCLUDED.date,
        series     = EXCLUDED.series,
        issuer     = EXCLUDED.issuer,
        summary    = EXCLUDED.summary,
        full_text  = EXCLUDED.full_text,
        url        = EXCLUDED.url,
        raw        = EXCLUDED.raw,
        ingested_at = now()`;
    n += slice.length;
  }
  return n;
}

// ── leitura ───────────────────────────────────────────────────────────────────

export async function getLegalAct(id: string): Promise<LegalAct | null> {
  const [row] = await sql`
    SELECT id, eli, type, number, date::text, series, issuer, summary, full_text, url, raw
    FROM legal_acts WHERE id = ${id}`;
  if (!row) return null;
  return mapRow(row);
}

export async function countLegalActs(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM legal_acts`;
  return count as number;
}

function mapRow(r: any): LegalAct {
  return {
    id: r.id,
    eli: r.eli ?? null,
    type: r.type ?? null,
    number: r.number ?? null,
    date: r.date ?? null,
    series: r.series ?? null,
    issuer: r.issuer ?? null,
    summary: r.summary ?? null,
    fullText: r.full_text ?? null,
    url: r.url ?? null,
    raw: r.raw ?? {},
  };
}
