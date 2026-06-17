import { sources } from "./registry";
import { upsertEvents } from "./store";
import { sql } from "../db/client";
import { runIndicatorsIngest } from "../ingest-indicators";
import { ingestIneCatalogWave } from "../sources/ine/catalog";
import { runLeadsPipeline } from "../leads-pipeline";
import { runLoopDiscovery } from "../analysis/loop-run";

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
 * Indicadores Anual já ingeridos mas com só 1 ano na BD (Dim1=T em falta):
 * correr manualmente `bun run scripts/reingest-stale-annual.ts --all-themes --limit N`
 * com DATABASE_URL definido — ver flags em reingest-stale-annual.ts.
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

/** True se os leads ainda não foram processados ou o último juízo é antigo. */
async function leadsAreStale(maxAgeHours = 12): Promise<boolean> {
  try {
    const [row] = await sql`SELECT max(judged_at) AS last FROM lead_verdicts`;
    if (!(row as any)?.last) return true;
    return Date.now() - new Date((row as any).last).getTime() > maxAgeHours * 3_600_000;
  } catch {
    return true;
  }
}

/**
 * Agenda o pipeline de leads (refresh das MVs de cruzamento + juiz-IA incremental).
 * Pesado (refresh ~60s) → corre 1×/12h e, no arranque, só se estiver "stale"
 * (evita re-refrescar a cada reinício em dev). O withLock dentro do pipeline
 * evita corridas; um guard de re-entrada evita sobreposição entre ticks.
 */
export function startLeadsSchedule(
  intervalMs = Number(process.env.LEADS_SCHEDULE_MS) || 12 * 3_600_000,
): ReturnType<typeof setInterval> {
  let running = false;
  const run = async (force = false) => {
    if (running) { console.log("[leads-pipeline] corrida anterior em curso — saltado"); return; }
    if (!force && !(await leadsAreStale())) { console.log("[leads-pipeline] leads frescos — saltado"); return; }
    running = true;
    try {
      const r = await runLeadsPipeline();
      console.log("[leads-pipeline] ok:", JSON.stringify(r?.judge ?? r ?? {}));
    } catch (e: any) {
      console.error("[leads-pipeline] erro:", e?.message ?? e);
    } finally {
      running = false;
    }
  };
  void run();                              // arranque (guardado por staleness)
  return setInterval(() => void run(true), intervalMs); // tick periódico: força
}

/** True se não houve corrida recente do loop ou há pares candidatos frescos. */
async function loopIsStale(maxAgeHours = 6): Promise<boolean> {
  try {
    const [row] = await sql`SELECT max(finished_at) AS last FROM correlation_runs`;
    if (!(row as any)?.last) return true;
    return Date.now() - new Date((row as any).last).getTime() > maxAgeHours * 3_600_000;
  } catch {
    return true;
  }
}

/**
 * Agenda o loop auto-research (pré-seleção + relate + BH). Corre 1×/6h por defeito;
 * no arranque só se stale. Travão MAX_PAIRS_PER_RUN via env.
 */
export function startLoopSchedule(
  intervalMs = Number(process.env.LOOP_SCHEDULE_MS) || 6 * 3_600_000,
): ReturnType<typeof setInterval> {
  let running = false;
  const run = async (force = false) => {
    if (running) { console.log("[loop] corrida anterior em curso — saltado"); return; }
    if (!force && !(await loopIsStale())) { console.log("[loop] corrida recente — saltado"); return; }
    running = true;
    try {
      const r = await runLoopDiscovery();
      console.log("[loop] ok:", r ?? "ignorado (lock)");
    } catch (e: any) {
      console.error("[loop] erro:", e?.message ?? e);
    } finally {
      running = false;
    }
  };
  void run();
  return setInterval(() => void run(true), intervalMs);
}

// Entrypoint standalone de produção: `bun run apps/api/src/realtime/scheduler.ts`
if (import.meta.main) {
  console.log("[scheduler] a arrancar (realtime + indicadores + catalog-drain + leads)…");
  startScheduler();
  startIndicatorsSchedule();
  startCatalogDrainSchedule();
  startLeadsSchedule();
  startLoopSchedule();
}
