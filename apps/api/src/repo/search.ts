import { sql } from "../db/client";

export interface SearchHit {
  entities: { id: string; nif: string | null; name: string; numContracts: number }[];
  contracts: { id: string; object: string | null; authority: string | null; contractor: string | null; value: number | null; date: string | null }[];
}

/** Pesquisa global: entidades (trigram por nome / prefixo de NIF) + contratos (full-text). */
export async function searchAll(q: string): Promise<SearchHit> {
  const term = q.trim();
  if (term.length < 2) return { entities: [], contracts: [] };
  const isNum = /^\d+$/.test(term);
  const [entities, contracts] = await Promise.all([
    sql`SELECT id, nif, name, num_contracts
        FROM entities
        WHERE name ILIKE ${"%" + term + "%"} ${isNum ? sql`OR nif LIKE ${term + "%"}` : sql``}
        ORDER BY num_contracts DESC LIMIT 6`,
    sql`SELECT id, object_description, contracting_authority, contractor, value_eur::float AS value, publication_date
        FROM contracts
        WHERE to_tsvector('portuguese',
          coalesce(object_description,'') || ' ' || coalesce(contracting_authority,'') || ' ' || coalesce(contractor,''))
          @@ plainto_tsquery('portuguese', ${term})
        ORDER BY value_eur DESC NULLS LAST LIMIT 6`,
  ]);
  return {
    entities: (entities as any[]).map((e) => ({ id: e.id, nif: e.nif, name: e.name, numContracts: Number(e.num_contracts) })),
    contracts: (contracts as any[]).map((r) => ({
      id: r.id,
      object: r.object_description,
      authority: r.contracting_authority,
      contractor: r.contractor,
      value: r.value != null ? Number(r.value) : null,
      date: r.publication_date ? String(r.publication_date).slice(0, 10) : null,
    })),
  };
}
