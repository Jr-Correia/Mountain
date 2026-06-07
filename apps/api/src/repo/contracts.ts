import { sql } from "../db/client";
import type { Contract } from "../domain/contract";
import { listMuniCrosswalk, type MuniCrosswalk } from "./muni-crosswalk";
import { geocodForContract } from "../analysis/contract-geocod";

let geocodLookupCache: MuniCrosswalk[] | null = null;

export async function geocodLookup(): Promise<MuniCrosswalk[]> {
  if (!geocodLookupCache) geocodLookupCache = await listMuniCrosswalk();
  return geocodLookupCache;
}

export function invalidateGeocodLookup(): void {
  geocodLookupCache = null;
}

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
  // Dedupe por id dentro do lote (um INSERT bulk não pode afetar a mesma linha 2×).
  const byId = new Map<string, Contract>();
  for (const c of rows) if (c.id) byId.set(c.id, c);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  const lookup = await geocodLookup();
  const values = batch.map((c) => ({
    id: c.id, source: c.source,
    publication_date: c.publicationDate, signing_date: c.signingDate,
    adjudication_date: c.adjudicationDate ?? null,
    contract_type: c.contractType, procedure_type: c.procedureType,
    contracting_authority: c.contractingAuthority, contracting_authority_nif: c.contractingAuthorityNif,
    contractor: c.contractor, contractor_nif: c.contractorNif,
    object_description: c.objectDescription, cpv: c.cpv,
    value_eur: c.valueEur, final_value_eur: c.finalValueEur ?? null,
    price_change_reason: c.priceChangeReason ?? null, execution_location: c.executionLocation,
    geocod: c.geocod ?? geocodForContract(c.executionLocation, c.contractingAuthority, lookup),
    raw: sql.json(c.raw as any),
  }));

  await sql`
    INSERT INTO contracts ${sql(values)}
    ON CONFLICT (id) DO UPDATE SET
      source = EXCLUDED.source, publication_date = EXCLUDED.publication_date, signing_date = EXCLUDED.signing_date,
      adjudication_date = EXCLUDED.adjudication_date,
      contract_type = EXCLUDED.contract_type, procedure_type = EXCLUDED.procedure_type,
      contracting_authority = EXCLUDED.contracting_authority, contracting_authority_nif = EXCLUDED.contracting_authority_nif,
      contractor = EXCLUDED.contractor, contractor_nif = EXCLUDED.contractor_nif,
      object_description = EXCLUDED.object_description, cpv = EXCLUDED.cpv, value_eur = EXCLUDED.value_eur,
      final_value_eur = EXCLUDED.final_value_eur, price_change_reason = EXCLUDED.price_change_reason,
      execution_location = EXCLUDED.execution_location,
      geocod = COALESCE(EXCLUDED.geocod, contracts.geocod),
      raw = EXCLUDED.raw, ingested_at = now()`;
  return batch.length;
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
    adjudicationDate: r.adjudication_date != null ? toISODate(r.adjudication_date) : undefined,
    contractType: r.contract_type, procedureType: r.procedure_type,
    contractingAuthority: r.contracting_authority, contractingAuthorityNif: r.contracting_authority_nif,
    contractor: r.contractor, contractorNif: r.contractor_nif,
    objectDescription: r.object_description, cpv: r.cpv,
    valueEur: r.value_eur != null ? Number(r.value_eur) : null,
    finalValueEur: r.final_value_eur != null ? Number(r.final_value_eur) : null,
    priceChangeReason: r.price_change_reason ?? null,
    executionLocation: r.execution_location,
    geocod: r.geocod ?? null,
    raw: r.raw,
  };
}

// Colunas das listagens — exclui o jsonb `raw` (pesado e não usado nas listas).
// Exportado para reuso (ex.: contratos de uma entidade) — nenhuma listagem deve
// trazer o `raw`, que só é servido no detalhe (/contracts/:id).
export const CONTRACT_LIST_COLS = sql`id, source, publication_date, signing_date, contract_type, procedure_type,
  contracting_authority, contracting_authority_nif, contractor, contractor_nif,
  object_description, cpv, value_eur, final_value_eur, price_change_reason, execution_location`;

export async function searchContracts(f: ContractFilters): Promise<Contract[]> {
  const where = buildWhere(f);
  const limit = Math.min(f.limit ?? 50, 500);
  const offset = f.offset ?? 0;
  const rows = await sql`SELECT ${CONTRACT_LIST_COLS} FROM contracts ${where}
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
