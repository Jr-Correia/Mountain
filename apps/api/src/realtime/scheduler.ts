import { sources } from "./registry";
import { upsertEvents } from "./store";
import { sql } from "../db/client";
import { runIndicatorsIngest } from "../ingest-indicators";

/** Scheduler in-process: corre cada fonte ao arranque e depois no seu intervalo. */
export function startScheduler() {
  for (const s of sources) {
    const run = async () => {
      try {
        const n = await upsertEvents(await s.run());
        console.log(`[scheduler] ${s.name}: ${n} eventos`);
      } catch (e: any) {
        console.error(`[scheduler] ${s.name} erro:`, e?.message ?? e);
      }
    };
    void run();
    setInterval(run, s.intervalMs);
  }
}

/** True se a última ingestão de indicadores concluída for mais antiga que maxAgeHours. */
async function indicatorsAreStale(maxAgeHours = 20): Promise<boolean> {
  const [row] = await sql`
    SELECT max(finished_at) AS last FROM ingestion_runs
    WHERE source = 'indicators' AND status = 'done'`;
  if (!row?.last) return true;
  return Date.now() - new Date(row.last).getTime() > maxAgeHours * 3_600_000;
}

/**
 * Agenda a ingestão de indicadores (INE/Eurostat/BPstat). Dados estatísticos mudam
 * devagar → 1×/dia, e só se estiverem "stale" (evita martelar as APIs externas a cada
 * reinício do servidor em dev). O withLock dentro de runIndicatorsIngest evita corridas.
 */
export function startIndicatorsSchedule() {
  const DAY = 24 * 60 * 60 * 1000;
  const run = async () => {
    try {
      if (await indicatorsAreStale()) {
        const r = await runIndicatorsIngest();
        console.log("[scheduler] indicadores:", r ? `${r.indicators} ind, ${r.values} val` : "ignorado (lock)");
      } else {
        console.log("[scheduler] indicadores: dados ainda frescos — saltado");
      }
    } catch (e: any) {
      console.error("[scheduler] indicadores erro:", e?.message ?? e);
    }
  };
  void run();
  setInterval(run, DAY);
}

// Entrypoint standalone de produção: `bun run apps/api/src/realtime/scheduler.ts`
if (import.meta.main) {
  console.log("[scheduler] a arrancar (realtime + indicadores)…");
  startScheduler();
  startIndicatorsSchedule();
}
