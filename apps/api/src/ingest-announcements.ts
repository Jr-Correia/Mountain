import { sql } from "./db/client";
import { dadosGovAnnouncementsSource, parseAnnouncement } from "./sources/dados-gov/announcements";
import { upsertAnnouncements } from "./repo/announcements";
import type { Announcement } from "./domain/announcement";

/** Ingere os anúncios de procedimento de um ano (JSON do dados.gov.pt / IMPIC). */
export async function ingestAnnouncementsYear(year: number) {
  const sourceName = `dados.gov.pt/portal-base/anuncios/${year}`;
  const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES (${sourceName}) RETURNING id`;
  let seen = 0, upserted = 0;
  try {
    let batch: Announcement[] = [];
    for await (const raw of dadosGovAnnouncementsSource(year).records()) {
      seen++;
      const a = parseAnnouncement(raw);
      if (!a.id) continue;
      batch.push(a);
      if (batch.length >= 1000) { upserted += await upsertAnnouncements(batch); batch = []; }
    }
    if (batch.length) upserted += await upsertAnnouncements(batch);
    await sql`UPDATE ingestion_runs SET finished_at = now(), records_seen = ${seen},
      records_upserted = ${upserted}, status = 'done' WHERE id = ${run.id}`;
    return { seen, upserted };
  } catch (e: any) {
    await sql`UPDATE ingestion_runs SET finished_at = now(), status = 'error',
      error = ${String(e?.message ?? e)} WHERE id = ${run.id}`;
    throw e;
  }
}

if (import.meta.main) {
  const a = Number(process.argv[2] ?? new Date().getFullYear());
  const b = process.argv[3] ? Number(process.argv[3]) : a;
  const [from, to] = a <= b ? [a, b] : [b, a];
  for (let y = from; y <= to; y++) {
    console.log(`a ingerir anúncios ${y} de dados.gov.pt…`);
    try {
      const res = await ingestAnnouncementsYear(y);
      console.log(`  ${y}:`, res);
    } catch (e: any) {
      console.error(`  ${y}: ERRO`, e?.message ?? e);
    }
  }
  await sql.end();
}
