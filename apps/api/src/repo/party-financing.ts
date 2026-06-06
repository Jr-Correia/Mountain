import { sql } from "../db/client";

/**
 * Repositório do "Financiamento dos Partidos" (ECFP / Tribunal Constitucional).
 *
 * Uma linha por rubrica de financiamento de um partido num ano:
 *   - subvenções públicas (anual / regionais),
 *   - donativos (total agregado),
 *   - contribuições/quotas de filiados e candidatos.
 *
 * donor_name / donor_nif ficam normalmente NULL nesta fonte (a ECFP deixou de
 * divulgar a identidade dos doadores; ver migration 041 e data-catalog.md). Os
 * campos existem para fontes futuras e para o cruzamento doador↔adjudicatário.
 */
export interface PartyFinancing {
  id: string;
  party: string | null;          // sigla normalizada (→ parties.id)
  year: number | null;           // ano do exercício
  kind: string | null;           // 'donativo' | 'subvencao-publica' | 'contribuicao' | 'outro'
  donorName: string | null;      // nome do doador (NULL nesta fonte)
  donorNif: string | null;       // NIF do doador (NULL nesta fonte)
  amount: number | null;         // montante em euros
  sourceDoc: string | null;      // nome do PDF de origem
  url: string | null;            // URL na ECFP
  raw: Record<string, unknown>;
}

const CHUNK = 1000;

/**
 * Upsert em lotes (postgres.js bulk INSERT + ON CONFLICT). Dedupe por id dentro
 * do lote (o último vence) — um bulk INSERT não pode tocar a mesma linha 2×.
 * Idempotente. Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertPartyFinancing(
  rows: PartyFinancing[],
): Promise<number> {
  const byId = new Map<string, PartyFinancing>();
  for (const r of rows) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((r) => ({
      id: r.id,
      party: r.party ?? null,
      year: r.year ?? null,
      kind: r.kind ?? null,
      donor_name: r.donorName ?? null,
      donor_nif: r.donorNif ?? null,
      amount: r.amount ?? null,
      source_doc: r.sourceDoc ?? null,
      url: r.url ?? null,
      raw: sql.json(r.raw as any),
    }));
    await sql`
      INSERT INTO party_financing ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        party       = EXCLUDED.party,
        year        = EXCLUDED.year,
        kind        = EXCLUDED.kind,
        donor_name  = EXCLUDED.donor_name,
        donor_nif   = EXCLUDED.donor_nif,
        amount      = EXCLUDED.amount,
        source_doc  = EXCLUDED.source_doc,
        url         = EXCLUDED.url,
        raw         = EXCLUDED.raw,
        ingested_at = now()`;
    total += chunk.length;
  }
  return total;
}

/** Contagem total (útil para testes e relatórios). */
export async function countPartyFinancing(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM party_financing`;
  return count as number;
}

/** Linhas de financiamento de um partido (todos os anos). */
export async function byParty(party: string): Promise<PartyFinancing[]> {
  const rows = await sql`
    SELECT id, party, year, kind, donor_name, donor_nif, amount,
           source_doc, url, raw
    FROM party_financing
    WHERE lower(party) = lower(${party})
    ORDER BY year DESC, kind`;
  return rows.map(mapRow);
}

/** Doadores que também são adjudicatários (cruzamento por NIF). */
export async function donorsWhoAreContractors(): Promise<
  Array<{ donorNif: string; party: string | null; year: number | null; amount: number | null }>
> {
  const rows = await sql`
    SELECT pf.donor_nif, pf.party, pf.year, pf.amount
    FROM party_financing pf
    JOIN contracts c ON c.contractor_nif = pf.donor_nif
    WHERE pf.donor_nif IS NOT NULL
    GROUP BY pf.donor_nif, pf.party, pf.year, pf.amount`;
  return rows.map((r: any) => ({
    donorNif: r.donor_nif,
    party: r.party ?? null,
    year: r.year ?? null,
    amount: r.amount == null ? null : Number(r.amount),
  }));
}

function mapRow(r: any): PartyFinancing {
  return {
    id: r.id,
    party: r.party ?? null,
    year: r.year ?? null,
    kind: r.kind ?? null,
    donorName: r.donor_name ?? null,
    donorNif: r.donor_nif ?? null,
    amount: r.amount == null ? null : Number(r.amount),
    sourceDoc: r.source_doc ?? null,
    url: r.url ?? null,
    raw: r.raw ?? {},
  };
}
