import { sources } from "./registry";
import { upsertEvents } from "./store";
import { sql } from "../db/client";
import { runIndicatorsIngest } from "../ingest-indicators";
import { ingestIneCatalogWave } from "../sources/ine/catalog";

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

/**
 * Drena a fila ine_catalog (entradas com values_ingested_at IS NULL) em vagas
 * periódicas. Protegido por guard de re-entrada: se a vaga anterior ainda
 * estiver em curso quando o timer disparar, o tick é ignorado.
 *
 * @param intervalMs  Intervalo entre vagas (default 5 min).
 * @param limit       Número máximo de indicadores por vaga (default 150).
 * @returns           O handle do setInterval (para poder limpar em testes).
 */
export function startCatalogDrainSchedule(
  intervalMs = 300_000,
  limit = 150,
): ReturnType<typeof setInterval> {
  let running = false;

  const run = async () => {
    if (running) {
      console.log("[catalog-drain] vaga anterior ainda em curso — saltado");
      return;
    }
    running = true;
    try {
      const [row] = await sql<[{ n: number }]>`
        SELECT count(*)::int AS n FROM ine_catalog WHERE values_ingested_at IS NULL`;
      const n = row?.n ?? 0;

      if (n === 0) {
        console.log("[catalog-drain] catálogo drenado — sem pendentes");
        return;
      }

      const r = await ingestIneCatalogWave({ limit });
      console.log(
        `[catalog-drain] ${r.indicators} ind, ${r.values} val (restam ~${n - r.indicators})`,
      );
    } catch (e: any) {
      console.error("[catalog-drain] erro:", e?.message ?? e);
    } finally {
      running = false;
    }
  };

  void run();
  return setInterval(run, intervalMs);
}

// Entrypoint standalone de produção: `bun run apps/api/src/realtime/scheduler.ts`
if (import.meta.main) {
  console.log("[scheduler] a arrancar (realtime + indicadores + catalog-drain)…");
  startScheduler();
  startIndicatorsSchedule();
  startCatalogDrainSchedule();
}
