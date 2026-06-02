import { sql } from "./db/client";
import { fileJsonSource } from "./sources/base-gov/source";
import { parseBaseContract } from "./sources/base-gov/parse";
import { upsertContracts } from "./repo/contracts";
import type { Contract } from "./domain/contract";

export interface RecordSource {
  records(): AsyncIterable<any>;
}
export interface IngestOptions {
  sourceName?: string;
  parse?: (raw: any) => Contract;
}

export async function runIngest(source: RecordSource, opts: IngestOptions = {}) {
  const sourceName = opts.sourceName ?? "base.gov.pt";
  const parse = opts.parse ?? parseBaseContract;
  const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES (${sourceName}) RETURNING id`;
  let seen = 0, upserted = 0;
  try {
    let batch: Contract[] = [];
    for await (const raw of source.records()) {
      seen++;
      const c = parse(raw);
      if (!c.id) continue;
      batch.push(c);
      if (batch.length >= 500) { upserted += await upsertContracts(batch); batch = []; }
    }
    if (batch.length) upserted += await upsertContracts(batch);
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
  const path = process.argv[2] ?? "./apps/api/data/base-export.json";
  console.log("a ingerir de", path);
  const res = await runIngest(fileJsonSource(path));
  console.log("ingestão concluída", res);
  await sql.end();
}
