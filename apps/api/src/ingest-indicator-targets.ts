import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { upsertIndicatorTarget, countIndicatorTargets } from "./repo/indicator-targets";
import { fetchAllOfficialTargets } from "./sources/indicator-targets/official";

export async function runIndicatorTargetsIngest() {
  return withLock("ingest:targets", 600, async () => {
    const targets = await fetchAllOfficialTargets();
    for (const t of targets) await upsertIndicatorTarget(t);
    await cacheInvalidateAll();
    const total = await countIndicatorTargets();
    console.log(`[targets] ${targets.length} novos/atualizados; ${total} total na BD`);
    return { upserted: targets.length, total };
  });
}

if (import.meta.main) {
  console.log("[ingest:targets] a buscar metas oficiais…");
  runIndicatorTargetsIngest()
    .then((r) => console.log("[ingest:targets] concluído:", r ?? "ignorado (lock)"))
    .finally(() => sql.end());
}
