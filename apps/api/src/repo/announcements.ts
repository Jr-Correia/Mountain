import { sql } from "../db/client";
import type { Announcement } from "../domain/announcement";

export async function upsertAnnouncements(rows: Announcement[]): Promise<number> {
  const byId = new Map<string, Announcement>();
  for (const a of rows) if (a.id) byId.set(a.id, a);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;
  const values = batch.map((a) => ({
    id: a.id, n_anuncio: a.nAnuncio, entity_nif: a.entityNif, entity_name: a.entityName,
    description: a.description, type_act: a.typeAct, procedure_model: a.procedureModel,
    base_price: a.basePrice, submission_deadline_days: a.submissionDeadlineDays,
    publication_date: a.publicationDate, deadline_date: a.deadlineDate, year: a.year, url: a.url,
    raw: sql.json(a.raw as any),
  }));
  await sql`
    INSERT INTO announcements ${sql(values)}
    ON CONFLICT (id) DO UPDATE SET
      n_anuncio = EXCLUDED.n_anuncio, entity_nif = EXCLUDED.entity_nif, entity_name = EXCLUDED.entity_name,
      description = EXCLUDED.description, type_act = EXCLUDED.type_act, procedure_model = EXCLUDED.procedure_model,
      base_price = EXCLUDED.base_price, submission_deadline_days = EXCLUDED.submission_deadline_days,
      publication_date = EXCLUDED.publication_date, deadline_date = EXCLUDED.deadline_date,
      year = EXCLUDED.year, url = EXCLUDED.url, raw = EXCLUDED.raw, ingested_at = now()`;
  return batch.length;
}

function mapRow(r: any): Announcement {
  const iso = (v: any) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
  return {
    id: r.id, nAnuncio: r.n_anuncio, entityNif: r.entity_nif, entityName: r.entity_name,
    description: r.description, typeAct: r.type_act, procedureModel: r.procedure_model,
    basePrice: r.base_price != null ? Number(r.base_price) : null,
    submissionDeadlineDays: r.submission_deadline_days != null ? Number(r.submission_deadline_days) : null,
    publicationDate: iso(r.publication_date), deadlineDate: iso(r.deadline_date),
    year: r.year != null ? Number(r.year) : null, url: r.url, raw: r.raw,
  };
}

/**
 * Anúncio(s) ligado(s) a um contrato pelo número. O nº não é único (reutilizado
 * entre entidades/anos), por isso filtra-se também pelo NIF do adjudicante quando
 * disponível, para apanhar o anúncio certo.
 */
export async function announcementsByNumber(nAnuncio: string, nif?: string): Promise<Announcement[]> {
  if (!nAnuncio) return [];
  const rows = nif
    ? await sql`SELECT * FROM announcements WHERE n_anuncio = ${nAnuncio} AND entity_nif = ${nif} LIMIT 10`
    : await sql`SELECT * FROM announcements WHERE n_anuncio = ${nAnuncio} LIMIT 10`;
  return rows.map(mapRow);
}

/**
 * Concursos com janela de submissão demasiado curta — red flag de Fazekas
 * (pouco tempo para concorrer = possível vencedor pré-determinado). Inclui prazos
 * negativos (prazo anterior à publicação = impossibilidade).
 */
export async function shortWindowAnnouncements(maxDays = 3, limit = 100): Promise<Announcement[]> {
  const rows = await sql`
    SELECT * FROM announcements
    WHERE procedure_model ILIKE '%concurso%'
      AND submission_deadline_days IS NOT NULL
      AND submission_deadline_days <= ${maxDays}
    ORDER BY base_price DESC NULLS LAST
    LIMIT ${Math.min(limit, 500)}`;
  return rows.map(mapRow);
}
