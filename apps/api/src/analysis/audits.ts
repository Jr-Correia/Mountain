import { sql } from "../db/client";

// ── Tipos exportados ──────────────────────────────────────────────────────

export interface AuditRow {
  id: string;
  title: string;
  reportNum: string | null;
  date: string | null;
  entity: string | null;
  category: string | null;
  summary: string | null;
  url: string | null;
}

export interface AuditFilters {
  entity?: string;
  q?: string;
  from?: string;   // YYYY-MM-DD
  limit?: number;
}

export interface AuditStat {
  year: string;
  count: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────

function toISODate(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function mapRow(r: any): AuditRow {
  return {
    id: r.id,
    title: r.title,
    reportNum: r.report_num ?? null,
    date: toISODate(r.date),
    entity: r.entity ?? null,
    category: r.category ?? null,
    summary: r.summary ?? null,
    url: r.url ?? null,
  };
}

// ── Queries ───────────────────────────────────────────────────────────────

/**
 * Lista auditorias com filtros opcionais.
 * Ordenação: date DESC NULLS LAST.
 */
export async function listAudits(f: AuditFilters = {}): Promise<AuditRow[]> {
  const limit = Math.min(f.limit ?? 50, 500);

  const conds: any[] = [];
  if (f.entity) conds.push(sql`entity ILIKE ${"%" + f.entity + "%"}`);
  if (f.from) conds.push(sql`date >= ${f.from}`);
  if (f.q) conds.push(sql`to_tsvector('portuguese', coalesce(title,'') || ' ' || coalesce(summary,'')) @@ plainto_tsquery('portuguese', ${f.q})`);

  let where = sql``;
  if (conds.length > 0) {
    let combined = conds[0];
    for (let i = 1; i < conds.length; i++) combined = sql`${combined} AND ${conds[i]}`;
    where = sql`WHERE ${combined}`;
  }

  const rows = await sql`
    SELECT id, title, report_num,
           to_char(date, 'YYYY-MM-DD') AS date,
           entity, category, summary, url
    FROM audit_reports
    ${where}
    ORDER BY date DESC NULLS LAST
    LIMIT ${limit}`;

  return rows.map(mapRow);
}

/**
 * Contagem de auditorias por ano.
 */
export async function auditStats(): Promise<AuditStat[]> {
  const rows = await sql`
    SELECT to_char(date, 'YYYY') AS year, count(*)::int AS count
    FROM audit_reports
    WHERE date IS NOT NULL
    GROUP BY 1
    ORDER BY 1 DESC`;

  return rows.map((r: any) => ({ year: String(r.year), count: Number(r.count) }));
}
