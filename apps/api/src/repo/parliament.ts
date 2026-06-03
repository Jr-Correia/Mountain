// Repositório de iniciativas parlamentares — INSERT ... ON CONFLICT DO UPDATE.
// Segue o padrão de src/repo/contracts.ts.

import { sql } from "../db/client";
import type { ParliamentInitiative } from "../sources/parlamento/initiatives";

export async function upsertInitiatives(rows: ParliamentInitiative[]): Promise<number> {
  // Dedupe por id dentro do lote (bulk INSERT não pode afetar a mesma linha 2×).
  const byId = new Map<string, ParliamentInitiative>();
  for (const r of rows) if (r.id) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  const values = batch.map((r) => ({
    id: r.id,
    legislature: r.legislature ?? null,
    number: r.number ?? null,
    type: r.type ?? null,
    title: r.title,
    author_party: r.authorParty ?? null,
    authors: r.authors,
    submitted_at: r.submittedAt ?? null,
    status: r.status ?? null,
    url: r.url ?? null,
    raw: sql.json(r.raw as any),
  }));

  await sql`
    INSERT INTO parliament_initiatives ${sql(values)}
    ON CONFLICT (id) DO UPDATE SET
      legislature  = EXCLUDED.legislature,
      number       = EXCLUDED.number,
      type         = EXCLUDED.type,
      title        = EXCLUDED.title,
      author_party = EXCLUDED.author_party,
      authors      = EXCLUDED.authors,
      submitted_at = EXCLUDED.submitted_at,
      status       = EXCLUDED.status,
      url          = EXCLUDED.url,
      raw          = EXCLUDED.raw,
      ingested_at  = now()`;

  return batch.length;
}
