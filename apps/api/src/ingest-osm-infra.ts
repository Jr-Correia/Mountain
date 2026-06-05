// Ingestão do inventário físico de infraestrutura (OSM via Overpass API).
// Fonte: https://overpass-api.de/api/interpreter — hospitais, polícia, quartéis
// de bombeiros, farmácias, centrais elétricas, escolas, abrigos — restrito a PT.
//
// Liga o território físico aos dados de contratação:
//   municipality ↔ muni_crosswalk ; name ↔ entities/contracts (contracting_authority).
//
// Lock: "ingest:osm-infra" (3600 s). Servidor Overpass é partilhado/rate-limited:
// o conetor faz UMA query por categoria com delay e timeout de 120 s (educado).

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestOsmInfra } from "./sources/osm-infra/connector";

export async function runOsmInfraIngest(opts: { categories?: string[] } = {}) {
  const result = await withLock("ingest:osm-infra", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('osm-infra') RETURNING id`;
    try {
      const r = await ingestOsmInfra(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${r.categoriesQueried},
            records_upserted = ${r.rows},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[osm-infra] ingestion_runs #${run.id}: ` +
          `${r.categoriesQueried} categorias OK, ${r.categoriesFailed} falhadas, ` +
          `${r.rows} POIs (${JSON.stringify(r.perCategory)})`,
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
    console.warn("[osm-infra] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  // Subconjunto opcional via env: OSM_CATEGORIES="hospital,fire_station"
  const cats = process.env.OSM_CATEGORIES
    ? process.env.OSM_CATEGORIES.split(",").map((s) => s.trim()).filter(Boolean)
    : undefined;
  console.log("a ingerir inventário OSM de infraestrutura (Overpass)…", cats ?? "todas as categorias");
  const res = await runOsmInfraIngest({ categories: cats });
  console.log("osm-infra concluído", res);
  await sql.end();
}
