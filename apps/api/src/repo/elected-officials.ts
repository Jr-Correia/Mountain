import { sql } from "../db/client";

export interface ElectedOfficial {
  id: string;
  personName: string | null;
  party: string | null;
  office: string | null;
  municipality: string | null;
  parish: string | null;
  district: string | null;
  electionType: string | null;
  mandateStart: string | null; // ISO "YYYY-MM-DD"
  mandateEnd: string | null;   // ISO "YYYY-MM-DD"
  url: string | null;
  raw: Record<string, unknown>;
}

const CHUNK = 1000;

/**
 * Upsert em lotes de 1 000 registos (postgres.js bulk INSERT + ON CONFLICT).
 * Dedupe por id dentro do lote (o último vence) — um bulk INSERT não pode tocar
 * a mesma linha 2×. Idempotente. Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertElectedOfficials(
  officials: ElectedOfficial[],
): Promise<number> {
  const byId = new Map<string, ElectedOfficial>();
  for (const o of officials) byId.set(o.id, o);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((o) => ({
      id: o.id,
      person_name: o.personName ?? null,
      party: o.party ?? null,
      office: o.office ?? null,
      municipality: o.municipality ?? null,
      parish: o.parish ?? null,
      district: o.district ?? null,
      election_type: o.electionType ?? null,
      mandate_start: o.mandateStart ?? null,
      mandate_end: o.mandateEnd ?? null,
      url: o.url ?? null,
      raw: sql.json(o.raw as any),
    }));
    await sql`
      INSERT INTO elected_officials ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        person_name   = EXCLUDED.person_name,
        party         = EXCLUDED.party,
        office        = EXCLUDED.office,
        municipality  = EXCLUDED.municipality,
        parish        = EXCLUDED.parish,
        district      = EXCLUDED.district,
        election_type = EXCLUDED.election_type,
        mandate_start = EXCLUDED.mandate_start,
        mandate_end   = EXCLUDED.mandate_end,
        url           = EXCLUDED.url,
        raw           = EXCLUDED.raw,
        ingested_at   = now()`;
    total += chunk.length;
  }
  return total;
}

/** Contagem total (útil para testes e relatórios). */
export async function countElectedOfficials(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM elected_officials`;
  return count as number;
}

/** Lookup por município (join key principal para conflito de interesses). */
export async function byMunicipality(municipality: string): Promise<ElectedOfficial[]> {
  const rows = await sql`
    SELECT id, person_name, party, office, municipality, parish, district,
           election_type, mandate_start, mandate_end, url, raw
    FROM elected_officials
    WHERE lower(municipality) = lower(${municipality})
    ORDER BY office, parish NULLS FIRST, person_name`;
  return rows.map(mapRow);
}

function mapRow(r: any): ElectedOfficial {
  return {
    id: r.id,
    personName: r.person_name ?? null,
    party: r.party ?? null,
    office: r.office ?? null,
    municipality: r.municipality ?? null,
    parish: r.parish ?? null,
    district: r.district ?? null,
    electionType: r.election_type ?? null,
    mandateStart: r.mandate_start
      ? new Date(r.mandate_start).toISOString().slice(0, 10)
      : null,
    mandateEnd: r.mandate_end
      ? new Date(r.mandate_end).toISOString().slice(0, 10)
      : null,
    url: r.url ?? null,
    raw: r.raw ?? {},
  };
}
