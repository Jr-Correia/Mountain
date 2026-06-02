import { sql } from "../db/client";
import type { Contract } from "../domain/contract";

export interface ContractFilters {
  q?: string;
  contractingAuthority?: string;
  contractor?: string;
  procedureType?: string;
  minValue?: number;
  maxValue?: number;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
}

export async function upsertContracts(rows: Contract[]): Promise<number> {
  let n = 0;
  for (const c of rows) {
    if (!c.id) continue;
    await sql`
      INSERT INTO contracts (id, source, publication_date, signing_date, contract_type, procedure_type,
        contracting_authority, contracting_authority_nif, contractor, contractor_nif,
        object_description, cpv, value_eur, final_value_eur, price_change_reason, execution_location, raw)
      VALUES (${c.id}, ${c.source}, ${c.publicationDate}, ${c.signingDate}, ${c.contractType}, ${c.procedureType},
        ${c.contractingAuthority}, ${c.contractingAuthorityNif}, ${c.contractor}, ${c.contractorNif},
        ${c.objectDescription}, ${c.cpv}, ${c.valueEur}, ${c.finalValueEur ?? null}, ${c.priceChangeReason ?? null},
        ${c.executionLocation}, ${sql.json(c.raw as any)})
      ON CONFLICT (id) DO UPDATE SET
        source = EXCLUDED.source, publication_date = EXCLUDED.publication_date, signing_date = EXCLUDED.signing_date,
        contract_type = EXCLUDED.contract_type, procedure_type = EXCLUDED.procedure_type,
        contracting_authority = EXCLUDED.contracting_authority, contracting_authority_nif = EXCLUDED.contracting_authority_nif,
        contractor = EXCLUDED.contractor, contractor_nif = EXCLUDED.contractor_nif,
        object_description = EXCLUDED.object_description, cpv = EXCLUDED.cpv, value_eur = EXCLUDED.value_eur,
        final_value_eur = EXCLUDED.final_value_eur, price_change_reason = EXCLUDED.price_change_reason,
        execution_location = EXCLUDED.execution_location, raw = EXCLUDED.raw, ingested_at = now()`;
    n++;
  }
  return n;
}

function buildWhere(f: ContractFilters) {
  const conds: any[] = [];
  if (f.q) conds.push(sql`to_tsvector('portuguese', coalesce(object_description,'') || ' ' || coalesce(contracting_authority,'') || ' ' || coalesce(contractor,'')) @@ plainto_tsquery('portuguese', ${f.q})`);
  if (f.contractingAuthority) conds.push(sql`contracting_authority ILIKE ${"%" + f.contractingAuthority + "%"}`);
  if (f.contractor) conds.push(sql`contractor ILIKE ${"%" + f.contractor + "%"}`);
  if (f.procedureType) conds.push(sql`procedure_type = ${f.procedureType}`);
  if (f.minValue != null) conds.push(sql`value_eur >= ${f.minValue}`);
  if (f.maxValue != null) conds.push(sql`value_eur <= ${f.maxValue}`);
  if (f.dateFrom) conds.push(sql`publication_date >= ${f.dateFrom}`);
  if (f.dateTo) conds.push(sql`publication_date <= ${f.dateTo}`);
  if (conds.length === 0) return sql``;
  let where = conds[0];
  for (let i = 1; i < conds.length; i++) where = sql`${where} AND ${conds[i]}`;
  return sql`WHERE ${where}`;
}

function toISODate(v: any): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function mapRow(r: any): Contract {
  return {
    id: r.id, source: r.source,
    publicationDate: toISODate(r.publication_date), signingDate: toISODate(r.signing_date),
    contractType: r.contract_type, procedureType: r.procedure_type,
    contractingAuthority: r.contracting_authority, contractingAuthorityNif: r.contracting_authority_nif,
    contractor: r.contractor, contractorNif: r.contractor_nif,
    objectDescription: r.object_description, cpv: r.cpv,
    valueEur: r.value_eur != null ? Number(r.value_eur) : null,
    finalValueEur: r.final_value_eur != null ? Number(r.final_value_eur) : null,
    priceChangeReason: r.price_change_reason ?? null,
    executionLocation: r.execution_location, raw: r.raw,
  };
}

export async function searchContracts(f: ContractFilters): Promise<Contract[]> {
  const where = buildWhere(f);
  const limit = Math.min(f.limit ?? 50, 500);
  const offset = f.offset ?? 0;
  const rows = await sql`SELECT * FROM contracts ${where}
    ORDER BY publication_date DESC NULLS LAST, value_eur DESC NULLS LAST
    LIMIT ${limit} OFFSET ${offset}`;
  return rows.map(mapRow);
}

export async function countContracts(f: ContractFilters): Promise<number> {
  const where = buildWhere(f);
  const [row] = await sql`SELECT count(*)::int AS n FROM contracts ${where}`;
  return row.n;
}

export async function getContract(id: string): Promise<Contract | null> {
  const [row] = await sql`SELECT * FROM contracts WHERE id = ${id}`;
  return row ? mapRow(row) : null;
}

export async function statsByProcedure(f: ContractFilters) {
  const where = buildWhere(f);
  return sql`SELECT coalesce(procedure_type,'(desconhecido)') AS procedure_type,
      count(*)::int AS count, coalesce(sum(value_eur),0)::float AS total_value
    FROM contracts ${where} GROUP BY 1 ORDER BY count DESC`;
}
