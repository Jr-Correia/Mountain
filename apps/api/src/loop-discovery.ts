// Loop auto-research Observatório (Sub-projeto 4).
//   bun run loop:discovery
//   bun run apps/api/src/loop-discovery.ts

import { sql } from "./db/client";
import { runLoopDiscovery } from "./analysis/loop-run";

if (import.meta.main) {
  console.log("[loop:discovery] a arrancar…");
  const r = await runLoopDiscovery();
  console.log("[loop:discovery] concluído:", r ?? "ignorado (lock)");
  await sql.end();
}
