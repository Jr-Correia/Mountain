// Ingestão dos estabelecimentos LICENCIADOS do Turismo de Portugal (ArcGIS Hub):
// Alojamento Local, Empreendimentos Turísticos, Agências de Viagens (RNAVT),
// Casinos e Bingos → tourism_establishments.
//
// Uso:
//   bun run ingest:turismo
//   # overrides (env):
//   TURISMO_PAGE_SIZE=1000 TURISMO_MAX_PAGES=50 TURISMO_TIMEOUT_MS=30000 bun run ingest:turismo

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestTurismo } from "./sources/turismo/connector";

export async function runTurismoIngest() {
  const result = await withLock("ingest:turismo", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('turismo-portugal') RETURNING id`;
    try {
      const pageSize = process.env["TURISMO_PAGE_SIZE"]
        ? parseInt(process.env["TURISMO_PAGE_SIZE"], 10)
        : undefined;
      const maxPages = process.env["TURISMO_MAX_PAGES"]
        ? parseInt(process.env["TURISMO_MAX_PAGES"], 10)
        : undefined;
      const timeoutMs = process.env["TURISMO_TIMEOUT_MS"]
        ? parseInt(process.env["TURISMO_TIMEOUT_MS"], 10)
        : undefined;

      const res = await ingestTurismo({ pageSize, maxPages, timeoutMs });

      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(),
            records_seen = ${res.featuresSeen},
            records_upserted = ${res.upserted},
            status = ${res.failed.length === res.datasets ? "error" : "done"}
        WHERE id = ${run.id}`;

      await cacheInvalidateAll();
      console.log(
        `[ingest:turismo] concluído — ${res.upserted} estabelecimentos de ${res.datasets} datasets ` +
        `(${res.failed.length} falhas: ${res.failed.join(", ") || "nenhuma"})`,
      );
      return res;
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[ingest:turismo] outra ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("[ingest:turismo] a iniciar ingestão do Turismo de Portugal…");
  const res = await runTurismoIngest();
  console.log("[ingest:turismo] resultado:", res);
  await sql.end();
}
