// Refresca as materialized views de leads de cruzamento (GLEIF/OpenSanctions/TED
// ↔ entidades/contratos nacionais). Pesado (joins trgm) — correr depois de
// (re)ingerir essas fontes, ou periodicamente. Lock próprio + invalida cache.
//
// Uso:
//   bun run apps/api/src/refresh-leads.ts
//   bun run leads:refresh

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { refreshLeadMatViews } from "./matviews";

export async function runLeadsRefresh() {
  const result = await withLock("refresh:leads", 3600, async () => {
    const t0 = Date.now();
    await refreshLeadMatViews();
    const counts = await sql`
      SELECT
        (SELECT count(*) FROM mv_lead_lei)::int      AS lei,
        (SELECT count(*) FROM mv_lead_sanction)::int AS sancao,
        (SELECT count(*) FROM mv_lead_ted)::int      AS ted`;
    await cacheInvalidateAll();
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`[leads] MVs refrescadas em ${secs}s:`, counts[0]);
    return counts[0];
  });
  if (result === null) {
    console.warn("[leads] refresh já a decorrer — ignorado");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a refrescar MVs de leads de cruzamento…");
  const res = await runLeadsRefresh();
  console.log("leads refresh concluído", res);
  await sql.end();
}
