import { sql } from "../db/client";

/**
 * Linha normalizada de uma entidade OpenSanctions (sanção e/ou PEP).
 * Ver migração 043_sanctions_pep.sql e parser sources/opensanctions/parse.ts.
 */
export interface SanctionsPep {
  id: string;                         // id estável OpenSanctions (FtM entity id) — PK
  schema: string | null;             // Person | Company | Organization | LegalEntity | ...
  name: string | null;               // nome de exibição
  aliases: string[];                 // nomes alternativos (sem o principal)
  countries: string[];               // ISO2 minúsculas (country + nationality)
  topics: string[];                  // sanction | role.pep | crime | debarment | ...
  datasets: string[];                // fontes OpenSanctions (us_ofac_sdn, eu_fsf, ...)
  birthDate: string | null;          // texto ("1969-09-26" | "1969")
  url: string | null;                // ficha / sourceUrl
  raw: Record<string, unknown>;      // entidade FtM crua completa
}

const CHUNK = 1000;

/**
 * Upsert em lotes de 1 000 registos.
 * Dedupe por id dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
 * Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertSanctionsPep(rows: SanctionsPep[]): Promise<number> {
  // Dedupe por id dentro do lote (último vence).
  const byId = new Map<string, SanctionsPep>();
  for (const r of rows) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((r) => ({
      id: r.id,
      schema: r.schema ?? null,
      name: r.name ?? null,
      aliases: r.aliases ?? [],
      countries: r.countries ?? [],
      topics: r.topics ?? [],
      datasets: r.datasets ?? [],
      birth_date: r.birthDate ?? null,
      url: r.url ?? null,
      raw: sql.json(r.raw as any),
    }));
    await sql`
      INSERT INTO sanctions_pep ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        schema      = EXCLUDED.schema,
        name        = EXCLUDED.name,
        aliases     = EXCLUDED.aliases,
        countries   = EXCLUDED.countries,
        topics      = EXCLUDED.topics,
        datasets    = EXCLUDED.datasets,
        birth_date  = EXCLUDED.birth_date,
        url         = EXCLUDED.url,
        raw         = EXCLUDED.raw,
        ingested_at = now()`;
    total += chunk.length;
  }
  return total;
}
