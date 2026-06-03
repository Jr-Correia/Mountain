import { sql } from "../db/client";
import type { Amendment } from "../domain/amendment";

export async function upsertAmendments(rows: Amendment[]): Promise<number> {
  const byId = new Map<string, Amendment>();
  for (const a of rows) if (a.id && a.contractId) byId.set(a.id, a);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;
  const values = batch.map((a) => ({
    id: a.id, contract_id: a.contractId, reason: a.reason, act_type: a.actType,
    amendment_date: a.amendmentDate, publication_date: a.publicationDate,
    altered_price: a.alteredPrice, execution_deadline: a.executionDeadline, year: a.year,
    raw: sql.json(a.raw as any),
  }));
  await sql`
    INSERT INTO contract_amendments ${sql(values)}
    ON CONFLICT (id) DO UPDATE SET
      contract_id = EXCLUDED.contract_id, reason = EXCLUDED.reason, act_type = EXCLUDED.act_type,
      amendment_date = EXCLUDED.amendment_date, publication_date = EXCLUDED.publication_date,
      altered_price = EXCLUDED.altered_price, execution_deadline = EXCLUDED.execution_deadline,
      year = EXCLUDED.year, raw = EXCLUDED.raw, ingested_at = now()`;
  return batch.length;
}

function mapRow(r: any): Amendment {
  const iso = (v: any) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
  return {
    id: r.id, contractId: r.contract_id, reason: r.reason, actType: r.act_type,
    amendmentDate: iso(r.amendment_date), publicationDate: iso(r.publication_date),
    alteredPrice: r.altered_price != null ? Number(r.altered_price) : null,
    executionDeadline: r.execution_deadline != null ? Number(r.execution_deadline) : null,
    year: r.year != null ? Number(r.year) : null, raw: r.raw,
  };
}

/** Modificações de um contrato, por ordem cronológica. */
export async function amendmentsForContract(contractId: string): Promise<Amendment[]> {
  const rows = await sql`
    SELECT * FROM contract_amendments WHERE contract_id = ${contractId}
    ORDER BY amendment_date ASC NULLS LAST`;
  return rows.map(mapRow);
}

/** Contratos com mais modificações (scope creep) — junta o valor inicial do contrato. */
export async function mostAmendedContracts(limit = 50) {
  return sql`
    SELECT a.contract_id,
      count(*)::int AS n_amendments,
      max(a.altered_price)::float AS max_altered_price,
      c.value_eur::float AS original_value,
      c.contracting_authority, c.contractor, c.object_description
    FROM contract_amendments a
    LEFT JOIN contracts c ON c.id = a.contract_id
    GROUP BY a.contract_id, c.value_eur, c.contracting_authority, c.contractor, c.object_description
    ORDER BY count(*) DESC, max(a.altered_price) DESC NULLS LAST
    LIMIT ${Math.min(limit, 200)}`;
}
