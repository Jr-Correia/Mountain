// Repositório de relatórios/auditorias do Tribunal de Contas.
// Segue o padrão de src/repo/parliament.ts (sql.json para jsonb, bulk INSERT).

import { sql } from "../db/client";
import type { AuditRecord } from "../sources/tribunal-contas/reports";

/** Alias público usado por ingestTC e testes. */
export const upsertAuditReports = upsertAudits;

export async function upsertAudits(rows: AuditRecord[]): Promise<number> {
  // Dedupe por id dentro do lote (bulk INSERT não pode afetar a mesma linha 2×).
  const byId = new Map<string, AuditRecord>();
  for (const r of rows) if (r.id) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  const values = batch.map((r) => ({
    id: r.id,
    title: r.title,
    report_num: r.reportNum ?? null,
    date: r.date ?? null,
    entity: r.entity ?? null,
    category: r.category ?? null,
    summary: r.summary ?? null,
    url: r.url ?? null,
    raw: sql.json(r.raw as any),
  }));

  await sql`
    INSERT INTO audit_reports ${sql(values)}
    ON CONFLICT (id) DO UPDATE SET
      title       = EXCLUDED.title,
      report_num  = EXCLUDED.report_num,
      date        = EXCLUDED.date,
      entity      = EXCLUDED.entity,
      category    = EXCLUDED.category,
      summary     = EXCLUDED.summary,
      url         = EXCLUDED.url,
      raw         = EXCLUDED.raw,
      ingested_at = now()`;

  return batch.length;
}
