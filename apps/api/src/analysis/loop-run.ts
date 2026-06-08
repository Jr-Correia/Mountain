// Orquestrador do loop auto-research (Sub-projeto 4). Sem LLM na v1 — só crivo estatístico + BH.
import { withLock, cacheInvalidateAll } from "../cache";
import { relate } from "./relate";
import { benjaminiHochberg } from "./stats";
import { pValueFromCorrelate } from "./loop-pvalue";
import { selectLoopPairs } from "./loop-select";
import {
  insertCorrelationRun, finishCorrelationRun, upsertHypothesisPair,
  insertLoopJob, finishLoopJob,
} from "../repo/hypothesis-pairs";

export interface LoopRunResult {
  runId: string;
  pairsTested: number;
  pairsSurvived: number;
  dry: boolean;
}

export async function runLoopDiscovery(opts: {
  maxPairs?: number; alpha?: number; geoLevel?: string; timeGrain?: string;
} = {}): Promise<LoopRunResult | null> {
  const maxPairs = opts.maxPairs ?? (Number(process.env.MAX_PAIRS_PER_RUN) || 20);
  const alpha = opts.alpha ?? (Number(process.env.LOOP_ALPHA) || 0.10);
  const geoLevel = opts.geoLevel ?? "país";
  const timeGrain = opts.timeGrain ?? "anual";

  return withLock("loop-run", 1800, async () => {
    const runId = `loop-${Date.now()}`;
    const jobId = await insertLoopJob(runId, "running");

    try {
      const pairs = await selectLoopPairs(maxPairs, geoLevel, timeGrain);
      if (pairs.length === 0) {
        if (jobId != null) await finishLoopJob(jobId, "done", { dry: true, pairsTested: 0 });
        return { runId, pairsTested: 0, pairsSurvived: 0, dry: true };
      }

      await insertCorrelationRun({ runId, familySize: pairs.length, geoLevel, timeGrain, alpha });

      const tested: {
        x: string; y: string; p: number;
        rel: Awaited<ReturnType<typeof relate>>;
      }[] = [];

      for (const { x, y } of pairs) {
        try {
          const rel = await relate(x, y);
          tested.push({ x, y, p: pValueFromCorrelate(rel.correlate), rel });
        } catch (e) {
          console.warn(`[loop] par ${x}×${y} ignorado:`, e instanceof Error ? e.message : e);
        }
      }

      const qValues = benjaminiHochberg(tested.map((t) => t.p));
      let survived = 0;

      for (let i = 0; i < tested.length; i++) {
        const t = tested[i]!;
        const q = qValues[i]!;
        const c = t.rel.correlate;
        const status = c.verdict === "valido" && q <= alpha ? "survived" : "tested";
        if (status === "survived") survived++;

        await upsertHypothesisPair({
          xId: t.x, yId: t.y, geoLevel, timeGrain,
          nObs: c.n, rDiff: c.rDiff, pValue: t.p, qValue: q,
          correlateVerdict: c.verdict, status, runId,
          result: {
            xLabel: t.rel.x.label, yLabel: t.rel.y.label,
            xSource: t.rel.sources[0]?.kind ?? "",
            ySource: t.rel.sources[1]?.kind ?? "",
            avisos: c.avisos,
            ciDiff: c.ciDiff,
          },
        });
      }

      await finishCorrelationRun(runId, tested.length, survived);
      if (jobId != null) await finishLoopJob(jobId, "done", { pairsTested: tested.length, pairsSurvived: survived });
      await cacheInvalidateAll();
      console.log(`[loop] ${runId}: ${tested.length} testados, ${survived} sobreviveram (α=${alpha})`);
      return { runId, pairsTested: tested.length, pairsSurvived: survived, dry: false };
    } catch (e) {
      if (jobId != null) await finishLoopJob(jobId, "error", { error: String(e) });
      throw e;
    }
  });
}
