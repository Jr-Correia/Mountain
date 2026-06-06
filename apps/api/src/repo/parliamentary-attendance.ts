import { sql } from "../db/client";

export interface ParliamentaryAttendance {
  id: string;
  legislatura: string | null;
  sessionDate: string | null;   // ISO "YYYY-MM-DD"
  sessionId: string | null;
  sessionType: string | null;
  deputyId: string | null;
  deputyName: string | null;
  party: string | null;
  status: string;
  reason: string | null;
  raw: Record<string, unknown>;
}

const CHUNK = 1000;

/**
 * Upsert em lotes de 1 000 registos.
 * Dedupe por id dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
 * Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertParliamentaryAttendance(
  rows: ParliamentaryAttendance[],
): Promise<number> {
  const byId = new Map<string, ParliamentaryAttendance>();
  for (const r of rows) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((r) => ({
      id: r.id,
      legislatura: r.legislatura ?? null,
      session_date: r.sessionDate ?? null,
      session_id: r.sessionId ?? null,
      session_type: r.sessionType ?? null,
      deputy_id: r.deputyId ?? null,
      deputy_name: r.deputyName ?? null,
      party: r.party ?? null,
      status: r.status,
      reason: r.reason ?? null,
      raw: sql.json(r.raw as any),
    }));
    await sql`
      INSERT INTO parliamentary_attendance ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        legislatura  = EXCLUDED.legislatura,
        session_date = EXCLUDED.session_date,
        session_id   = EXCLUDED.session_id,
        session_type = EXCLUDED.session_type,
        deputy_id    = EXCLUDED.deputy_id,
        deputy_name  = EXCLUDED.deputy_name,
        party        = EXCLUDED.party,
        status       = EXCLUDED.status,
        reason       = EXCLUDED.reason,
        raw          = EXCLUDED.raw,
        ingested_at  = now()`;
    total += chunk.length;
  }
  return total;
}
