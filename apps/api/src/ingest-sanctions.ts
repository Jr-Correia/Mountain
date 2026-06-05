// Ingestão de sanções consolidadas + PEP (OpenSanctions) → sanctions_pep.
// Fonte: https://data.opensanctions.org/ (CC-BY-NC 4.0, uso não-comercial/OSINT).
// Lock próprio. Invalida cache no fim para refletir cruzamentos
// name ↔ entities / politicians / contracts (gin_trgm).
//
// Uso:
//   bun run apps/api/src/ingest-sanctions.ts                 # sanctions, cap 50k
//   OS_COLLECTION=peps bun run .../ingest-sanctions.ts       # coleção peps
//   OS_LIMIT=0 bun run .../ingest-sanctions.ts               # sem cap (tudo)

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestOpenSanctions } from "./sources/opensanctions/connector";

export async function runSanctionsIngest() {
  const collection = process.env.OS_COLLECTION || "sanctions";
  const rawLimit = process.env.OS_LIMIT;
  // OS_LIMIT=0 → sem cap (Infinity); ausente → default do conector (50 000).
  const limit =
    rawLimit == null ? undefined : rawLimit === "0" ? Infinity : Number(rawLimit);

  const result = await withLock("ingest:sanctions", 7200, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('sanctions') RETURNING id`;
    try {
      const r = await ingestOpenSanctions({ collection, limit });
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), records_seen = ${r.seen},
            records_upserted = ${r.ingested}, status = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[sanctions] ingestão_runs #${run.id}: ${r.ingested} entidades ` +
        `(${r.seen} lidas, ${r.skipped} skipped, capped=${r.capped})`,
      );
      return r;
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[sanctions] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir sanções + PEP (OpenSanctions)…");
  const res = await runSanctionsIngest();
  console.log("sanctions concluído", res);
  await sql.end();
}
