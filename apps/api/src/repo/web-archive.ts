import { sql } from "../db/client";
import type { WebArchiveSnapshot } from "../sources/arquivo-pt/parse";

export type { WebArchiveSnapshot } from "../sources/arquivo-pt/parse";

const CHUNK = 1000;

/**
 * Upsert em lotes de snapshots do arquivo web.
 * Dedupe por id dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
 * Devolve o total de linhas enviadas ao Postgres (após deduplicação).
 */
export async function upsertWebArchiveSnapshots(snaps: WebArchiveSnapshot[]): Promise<number> {
  // Dedupe por id (último vence — alinhado com os restantes repos)
  const byId = new Map<string, WebArchiveSnapshot>();
  for (const s of snaps) byId.set(s.id, s);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((s) => ({
      id: s.id,
      original_url: s.originalUrl,
      domain: s.domain ?? null,
      archive_url: s.archiveUrl ?? null,
      tstamp: s.tstamp,
      snapshot_date: s.snapshotDate ?? null,
      title: s.title ?? null,
      snippet: s.snippet ?? null,
      extracted_text_url: s.extractedTextUrl ?? null,
      screenshot_url: s.screenshotUrl ?? null,
      digest: s.digest ?? null,
      mime_type: s.mimeType ?? null,
      query: s.query ?? null,
      raw: sql.json(s.raw as any),
    }));
    await sql`
      INSERT INTO web_archive_snapshots ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        original_url       = EXCLUDED.original_url,
        domain             = EXCLUDED.domain,
        archive_url        = EXCLUDED.archive_url,
        tstamp             = EXCLUDED.tstamp,
        snapshot_date      = EXCLUDED.snapshot_date,
        title              = EXCLUDED.title,
        snippet            = EXCLUDED.snippet,
        extracted_text_url = EXCLUDED.extracted_text_url,
        screenshot_url     = EXCLUDED.screenshot_url,
        digest             = EXCLUDED.digest,
        mime_type          = EXCLUDED.mime_type,
        query              = EXCLUDED.query,
        raw                = EXCLUDED.raw,
        ingested_at        = now()`;
    total += chunk.length;
  }
  return total;
}

// ── leitura ──────────────────────────────────────────────────────────────────

export async function countWebArchiveSnapshots(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM web_archive_snapshots`;
  return count as number;
}

export interface WebArchiveFilter {
  domain?: string;
  query?: string;
  q?: string; // pesquisa textual em title/snippet
  limit?: number;
}

export async function listWebArchiveSnapshots(f: WebArchiveFilter = {}) {
  const conds: any[] = [];
  if (f.domain) conds.push(sql`domain = ${f.domain}`);
  if (f.query) conds.push(sql`query = ${f.query}`);
  if (f.q) conds.push(sql`(title ILIKE ${"%" + f.q + "%"} OR snippet ILIKE ${"%" + f.q + "%"})`);
  let where = sql``;
  if (conds.length) {
    let w = conds[0];
    for (let i = 1; i < conds.length; i++) w = sql`${w} AND ${conds[i]}`;
    where = sql`WHERE ${w}`;
  }
  const limit = Math.min(f.limit ?? 200, 2000);
  return sql`
    SELECT id, original_url, domain, archive_url, tstamp, snapshot_date::text,
           title, snippet, extracted_text_url, screenshot_url, digest, mime_type, query
    FROM web_archive_snapshots ${where}
    ORDER BY tstamp DESC LIMIT ${limit}`;
}
