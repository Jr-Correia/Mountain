import { sql } from "../db/client";
import type { JurisRecord } from "../sources/dgsi/acordaos";

// ─── Upsert ────────────────────────────────────────────────────────────────────

export async function upsertJurisprudence(rows: JurisRecord[]): Promise<number> {
  // Dedupe por id dentro do lote
  const byId = new Map<string, JurisRecord>();
  for (const r of rows) if (r.id) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  for (const r of batch) {
    await sql`
      INSERT INTO jurisprudence
        (id, court, process_num, date, descriptors, crime_tags, summary, url, raw)
      VALUES (
        ${r.id},
        ${r.court},
        ${r.processNum},
        ${r.date ?? null},
        ${r.descriptors as any}::text[],
        ${r.crimeTags as any}::text[],
        ${r.summary ?? null},
        ${r.url ?? null},
        ${JSON.stringify(r.raw)}::jsonb
      )
      ON CONFLICT (id) DO UPDATE SET
        court       = EXCLUDED.court,
        process_num = EXCLUDED.process_num,
        date        = EXCLUDED.date,
        descriptors = EXCLUDED.descriptors,
        crime_tags  = EXCLUDED.crime_tags,
        summary     = EXCLUDED.summary,
        url         = EXCLUDED.url,
        raw         = EXCLUDED.raw,
        ingested_at = now()
    `;
  }

  return batch.length;
}
