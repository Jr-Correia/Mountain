/**
 * Backfill inicial de indicator_year_spans (corre em paralelo com re-ingest).
 * Só lê indicator_values e escreve na tabela nova — não interfere com upserts.
 *
 *   bun run scripts/backfill-indicator-year-spans.ts [--batch 500]
 */
import { sql } from "../src/db/client";
import { refreshIndicatorYearSpans } from "../src/repo/indicator-year-spans";

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const batch = Number(arg("--batch") ?? "500");

const [totalRow] = await sql<{ n: number }[]>`
  SELECT count(*)::int AS n FROM indicators`;
const total = totalRow?.n ?? 0;
console.log(`Backfill indicator_year_spans — ${total} indicators, batch=${batch}`);

let offset = 0;
let done = 0;
const t0 = Date.now();

while (offset < total) {
  const ids = await sql<{ id: string }[]>`
    SELECT id FROM indicators ORDER BY id LIMIT ${batch} OFFSET ${offset}`;
  if (ids.length === 0) break;
  await refreshIndicatorYearSpans(ids.map((r) => r.id));
  done += ids.length;
  offset += ids.length;
  if (done % (batch * 10) === 0 || ids.length < batch) {
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`  ${done}/${total} (${elapsed}s)`);
  }
}

const [spans] = await sql<{ n: number; single: number }[]>`
  SELECT count(*)::int AS n,
         count(*) FILTER (WHERE year_count = 1)::int AS single
  FROM indicator_year_spans`;
console.log(`Done: ${spans?.n ?? 0} spans (${spans?.single ?? 0} single-year)`);

// Marca catálogo INE stale (1 ano) para re-ingestão futura
const flagged = await sql`
  UPDATE ine_catalog c
  SET needs_full_history_reingest = true
  FROM indicator_year_spans s
  JOIN indicators i ON i.id = s.indicator_id
  WHERE c.varcd = replace(i.id, 'ine:', '')
    AND s.year_count = 1
    AND i.source = 'INE'
    AND i.name ILIKE '%anual%'`;
console.log(`Flagged needs_full_history_reingest: ${flagged.count}`);

await sql.end();
