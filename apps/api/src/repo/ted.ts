import { sql } from "../db/client";

export interface TedNotice {
  id: string;                    // "ted:<publication-number>"
  noticeId: string | null;       // publication-number nativo
  title: string | null;
  buyerName: string | null;
  buyerCountry: string | null;   // ISO3 (ex: PRT)
  supplierName: string | null;
  valueEur: number | null;
  currency: string | null;
  cpv: string | null;
  procedureType: string | null;
  publicationDate: string | null; // ISO date "YYYY-MM-DD"
  url: string | null;
  raw: Record<string, unknown>;
}

const CHUNK = 500;

/**
 * Upsert em lotes (ON CONFLICT (id) DO UPDATE).
 * Dedupe por id dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
 * Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertTedNotices(notices: TedNotice[]): Promise<number> {
  // Dedupe por id dentro do lote
  const byId = new Map<string, TedNotice>();
  for (const n of notices) byId.set(n.id, n);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((n) => ({
      id: n.id,
      notice_id: n.noticeId ?? null,
      title: n.title ?? null,
      buyer_name: n.buyerName ?? null,
      buyer_country: n.buyerCountry ?? null,
      supplier_name: n.supplierName ?? null,
      value_eur: n.valueEur ?? null,
      currency: n.currency ?? null,
      cpv: n.cpv ?? null,
      procedure_type: n.procedureType ?? null,
      publication_date: n.publicationDate ?? null,
      url: n.url ?? null,
      raw: sql.json(n.raw as any),
    }));
    await sql`
      INSERT INTO ted_notices ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        notice_id        = EXCLUDED.notice_id,
        title            = EXCLUDED.title,
        buyer_name       = EXCLUDED.buyer_name,
        buyer_country    = EXCLUDED.buyer_country,
        supplier_name    = EXCLUDED.supplier_name,
        value_eur        = EXCLUDED.value_eur,
        currency         = EXCLUDED.currency,
        cpv              = EXCLUDED.cpv,
        procedure_type   = EXCLUDED.procedure_type,
        publication_date = EXCLUDED.publication_date,
        url              = EXCLUDED.url,
        raw              = EXCLUDED.raw,
        ingested_at      = now()`;
    total += chunk.length;
  }
  return total;
}
