import type { CapabilityRegistry } from "./registry";
import type { LlmClient } from "./llm";
import { dequeue } from "./queue";
import { getJob, markRunning, finishJob } from "../repo/ask-jobs";
import { answerQuestion, answerFromPlan } from "./pipeline";
import { buildCoaResult } from "../maven/coa";

const COA_PREFIX = "COA:";

/** Processa um job da fila (se houver). Devolve o id processado, ou null se vazio. */
export async function processNext(registry: CapabilityRegistry, llm: LlmClient): Promise<string | null> {
  const id = await dequeue();
  if (!id) return null;
  const job = await getJob(id);
  if (!job) return null;
  await markRunning(id);
  try {
    let result;
    let plan = job.plan ?? undefined;
    if (job.question.startsWith(COA_PREFIX)) {
      result = await buildCoaResult(job, registry, llm);
      plan = job.plan ?? plan;
    } else if (job.plan) {
      result = await answerFromPlan(job.question, job.plan, registry, llm);
    } else {
      result = await answerQuestion(job.question, registry, llm);
      plan = { capabilityId: result.capabilityId, params: {} };
    }
    await finishJob(id, { plan, result });
  } catch (err) {
    await finishJob(id, { error: (err as Error).message });
  }
  return id;
}

let running = false;
/**
 * Loop contínuo: processa 1 job de cada vez (concorrência 1 = seguro p/ limites do
 * Ollama-cloud). Para escalar, arrancar N loops. Dorme 500ms quando a fila está vazia.
 */
export async function runWorker(registry: CapabilityRegistry, llm: LlmClient): Promise<void> {
  if (running) return;
  running = true;
  while (running) {
    let processed: string | null = null;
    try { processed = await processNext(registry, llm); }
    catch (err) { console.error("[ask:worker]", (err as Error).message); }
    if (!processed) await Bun.sleep(500);
  }
}
export function stopWorker(): void { running = false; }
