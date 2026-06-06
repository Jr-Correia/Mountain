// Pipeline de leads de cruzamento — o "loop" completo, num só comando:
//   1. refresca as MVs (re-materializa os cruzamentos com os dados atuais)
//   2. corre o juiz-IA sobre os leads de sanção AINDA não julgados (incremental)
//
// Pensado para correr após (re)ingerir fontes, ou periodicamente (cron /
// scheduler / Tarefas Agendadas). Cada passo tem o seu próprio lock e é
// tolerante; o juízo é incremental (não re-julga o que já julgou, salvo FORCE=1).
//
// Uso:
//   bun run apps/api/src/leads-pipeline.ts
//   bun run leads:pipeline

import { sql } from "./db/client";
import { runLeadsRefresh } from "./refresh-leads";
import { runJudgeLeads } from "./judge-leads";

export async function runLeadsPipeline() {
  const t0 = Date.now();
  console.log("[pipeline] 1/2 — a refrescar MVs de leads…");
  const refresh = await runLeadsRefresh();

  console.log("[pipeline] 2/2 — a julgar leads de sanção novos…");
  const judge = await runJudgeLeads();

  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const summary = { refresh, judge, secs };
  console.log("[pipeline] concluído:", summary);
  return summary;
}

if (import.meta.main) {
  console.log("pipeline de leads de cruzamento (refresh + juiz-IA)…");
  await runLeadsPipeline();
  await sql.end();
}
