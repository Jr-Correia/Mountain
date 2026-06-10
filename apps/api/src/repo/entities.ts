import { sql } from "../db/client";
import type { Entity } from "../domain/entity";
import { CONTRACT_LIST_COLS } from "./contracts";

export interface EntityFilters {
  q?: string;
  countryCode?: string;
  minContracts?: number;
  role?: "contractor" | "authority"; // ordena/filtra pelo papel dominante
  sort?: "contracts" | "contractorValue" | "authorityValue";
  limit?: number;
  offset?: number;
}

export async function upsertEntities(rows: Entity[]): Promise<number> {
  // Dedupe por id dentro do lote (entidades estrangeiras sem NIF podem colidir no hash).
  const byId = new Map<string, Entity>();
  for (const e of rows) if (e.id) byId.set(e.id, e);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  const values = batch.map((e) => ({
    id: e.id, nif: e.nif, name: e.name, country_code: e.countryCode, country: e.country,
    num_contracts: e.numContracts,
    as_contractor_count: e.asContractorCount, as_contractor_value: e.asContractorValue,
    as_authority_count: e.asAuthorityCount, as_authority_value: e.asAuthorityValue,
    source: e.source, raw: sql.json(e.raw as any),
  }));

  await sql`
    INSERT INTO entities ${sql(values)}
    ON CONFLICT (id) DO UPDATE SET
      nif = EXCLUDED.nif, name = EXCLUDED.name, country_code = EXCLUDED.country_code,
      country = EXCLUDED.country, num_contracts = EXCLUDED.num_contracts,
      as_contractor_count = EXCLUDED.as_contractor_count, as_contractor_value = EXCLUDED.as_contractor_value,
      as_authority_count = EXCLUDED.as_authority_count, as_authority_value = EXCLUDED.as_authority_value,
      source = EXCLUDED.source, raw = EXCLUDED.raw, ingested_at = now()`;
  return batch.length;
}

function buildWhere(f: EntityFilters) {
  const conds: any[] = [];
  if (f.q) conds.push(sql`to_tsvector('portuguese', coalesce(name,'') || ' ' || coalesce(nif,'')) @@ plainto_tsquery('portuguese', ${f.q})`);
  if (f.countryCode) conds.push(sql`country_code = ${f.countryCode}`);
  if (f.minContracts != null) conds.push(sql`num_contracts >= ${f.minContracts}`);
  if (f.role === "contractor") conds.push(sql`as_contractor_count > 0`);
  if (f.role === "authority") conds.push(sql`as_authority_count > 0`);
  if (conds.length === 0) return sql``;
  let where = conds[0];
  for (let i = 1; i < conds.length; i++) where = sql`${where} AND ${conds[i]}`;
  return sql`WHERE ${where}`;
}

function orderBy(f: EntityFilters) {
  switch (f.sort) {
    case "contractorValue": return sql`ORDER BY as_contractor_value DESC NULLS LAST`;
    case "authorityValue": return sql`ORDER BY as_authority_value DESC NULLS LAST`;
    default: return sql`ORDER BY num_contracts DESC NULLS LAST`;
  }
}

function mapRow(r: any): Entity {
  return {
    id: r.id, nif: r.nif, name: r.name, countryCode: r.country_code, country: r.country,
    numContracts: Number(r.num_contracts),
    asContractorCount: Number(r.as_contractor_count), asContractorValue: Number(r.as_contractor_value),
    asAuthorityCount: Number(r.as_authority_count), asAuthorityValue: Number(r.as_authority_value),
    source: r.source, raw: r.raw,
  };
}

// Listagens excluem o jsonb `raw`.
const LIST_COLS = sql`id, nif, name, country_code, country, num_contracts,
  as_contractor_count, as_contractor_value, as_authority_count, as_authority_value, source`;

export async function searchEntities(f: EntityFilters): Promise<Entity[]> {
  const where = buildWhere(f);
  const limit = Math.min(f.limit ?? 50, 500);
  const offset = f.offset ?? 0;
  const rows = await sql`SELECT ${LIST_COLS} FROM entities ${where} ${orderBy(f)} LIMIT ${limit} OFFSET ${offset}`;
  return rows.map(mapRow);
}

export async function countEntities(f: EntityFilters): Promise<number> {
  const where = buildWhere(f);
  const [row] = await sql`SELECT count(*)::int AS n FROM entities ${where}`;
  return row.n;
}

export async function getEntity(id: string): Promise<Entity | null> {
  const [row] = await sql`SELECT * FROM entities WHERE id = ${id} OR nif = ${id}`;
  return row ? mapRow(row) : null;
}

/** Top entidades por valor (adjudicatário ou adjudicante) — fallback dos rankings ZSET. */
export async function topEntitiesByValue(role: "contractor" | "authority", limit = 20) {
  const col = role === "authority" ? sql`as_authority_value` : sql`as_contractor_value`;
  const rows = await sql`SELECT name, ${col} AS value FROM entities WHERE ${col} > 0 ORDER BY ${col} DESC LIMIT ${Math.min(limit, 100)}`;
  return rows.map((r: any) => ({ name: r.name as string, value: Number(r.value) }));
}

export interface EntityContractOpts {
  limit?: number;
  offset?: number;
  year?: number;
}

/** Contratos ligados a uma entidade (por NIF, paginado). Lista —
 * exclui o jsonb `raw` (só servido no detalhe /contracts/:id). */
export async function entityContracts(nif: string, opts: EntityContractOpts = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 40, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const yearClause = opts.year != null
    ? sql`AND extract(year from publication_date)::int = ${opts.year}`
    : sql``;
  return sql`SELECT ${CONTRACT_LIST_COLS} FROM contracts
    WHERE (contracting_authority_nif = ${nif} OR contractor_nif = ${nif}) ${yearClause}
    ORDER BY publication_date DESC NULLS LAST
    LIMIT ${limit} OFFSET ${offset}`;
}

export async function entityContractsCount(nif: string, year?: number): Promise<number> {
  const yearClause = year != null
    ? sql`AND extract(year from publication_date)::int = ${year}`
    : sql``;
  const [row] = await sql`SELECT count(*)::int AS n FROM contracts
    WHERE (contracting_authority_nif = ${nif} OR contractor_nif = ${nif}) ${yearClause}`;
  return row?.n ?? 0;
}

/** Histograma anual leve — evita carregar todos os contratos para a cronologia. */
export async function entityContractBuckets(nif: string): Promise<{ year: number; count: number; value: number }[]> {
  const rows = await sql<{ year: number; count: number; value: number }[]>`
    SELECT extract(year from publication_date)::int AS year,
           count(*)::int AS count,
           coalesce(sum(value_eur), 0)::float AS value
    FROM contracts
    WHERE (contracting_authority_nif = ${nif} OR contractor_nif = ${nif})
      AND publication_date IS NOT NULL
    GROUP BY 1 ORDER BY 1`;
  if (rows.length === 0) return [];
  const lo = rows[0]!.year;
  const hi = rows[rows.length - 1]!.year;
  const m = new Map(rows.map((r) => [r.year, r]));
  const out: { year: number; count: number; value: number }[] = [];
  for (let y = lo; y <= hi; y++) {
    out.push(m.get(y) ?? { year: y, count: 0, value: 0 });
  }
  return out;
}
