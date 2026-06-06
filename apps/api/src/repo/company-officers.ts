import { sql } from "../db/client";

// ── tipos ─────────────────────────────────────────────────────────────────────

export interface CompanyOfficer {
  id: string;                   // hash estável: sha256(nif+person+actType+startDate)
  companyNif: string | null;    // NIPC/NIF da empresa (9 dígitos)
  companyName: string | null;   // designação social
  personName: string;           // nome da pessoa (gerente/administrador)
  role: string | null;          // "gerente" | "administrador" | etc.
  actType: string | null;       // "Nomeação" | "Cessação" | "Alteração de gerência" | …
  startDate: string | null;     // ISO date "YYYY-MM-DD"
  endDate: string | null;       // ISO date "YYYY-MM-DD"
  publicationId: string | null; // lngIdPublicacao na fonte
  url: string | null;
  raw: Record<string, unknown>;
}

// ── escrita ──────────────────────────────────────────────────────────────────

const CHUNK = 500;

/**
 * Upsert em lotes de 500 registos.
 * Dedupe por id dentro do lote.
 * Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertCompanyOfficers(officers: CompanyOfficer[]): Promise<number> {
  const byId = new Map<string, CompanyOfficer>();
  for (const o of officers) byId.set(o.id, o);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((o) => ({
      id:             o.id,
      company_nif:    o.companyNif    ?? null,
      company_name:   o.companyName   ?? null,
      person_name:    o.personName,
      role:           o.role          ?? null,
      act_type:       o.actType       ?? null,
      start_date:     o.startDate     ?? null,
      end_date:       o.endDate       ?? null,
      publication_id: o.publicationId ?? null,
      url:            o.url           ?? null,
      raw:            sql.json(o.raw as any),
    }));

    await sql`
      INSERT INTO company_officers ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        company_nif    = EXCLUDED.company_nif,
        company_name   = EXCLUDED.company_name,
        person_name    = EXCLUDED.person_name,
        role           = EXCLUDED.role,
        act_type       = EXCLUDED.act_type,
        start_date     = EXCLUDED.start_date,
        end_date       = EXCLUDED.end_date,
        publication_id = EXCLUDED.publication_id,
        url            = EXCLUDED.url,
        raw            = EXCLUDED.raw,
        ingested_at    = now()`;
    total += chunk.length;
  }
  return total;
}
