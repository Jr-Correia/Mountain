// Juiz-IA dos leads de cruzamento (sanções). Para cada lead em mv_lead_sanction
// ainda não julgado, pede a um LLM (Ollama-cloud) que classifique se é
// provavelmente a mesma entidade ou coincidência de nome, e persiste o veredicto
// em lead_verdicts. Incremental por defeito (só julga novos); FORCE=1 re-julga.
//
// Uso:
//   bun run apps/api/src/judge-leads.ts        # julga só os novos
//   FORCE=1 bun run apps/api/src/judge-leads.ts # re-julga tudo
//   bun run leads:judge

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { makeLlm } from "./ask/llm";
import { judgeSanctionLead } from "./analysis/lead-judge";
import { upsertLeadVerdicts, judgedLeadIds, type LeadVerdict } from "./repo/lead-verdicts";

export async function runJudgeLeads() {
  const force = process.env.FORCE === "1";
  const result = await withLock("judge:leads", 3600, async () => {
    const llm = makeLlm();
    const already = force ? new Set<string>() : await judgedLeadIds();

    const rows = (await sql`
      SELECT s.entity_id, s.entity_name, s.nif, s.sanction_id, s.sanction_name,
             s.countries, s.datasets, s.sim::float AS sim,
             c.cae_principal, c.firma
      FROM mv_lead_sanction s
      LEFT JOIN entity_cae c ON c.nif = s.nif`) as any[];

    let judged = 0;
    const out: LeadVerdict[] = [];
    for (const r of rows) {
      const leadId = `sancao:${r.entity_id}:${r.sanction_id}`;
      if (already.has(leadId)) continue;
      const cae = r.cae_principal
        ? `${r.cae_principal}${r.firma ? ` — ${r.firma}` : ""}`
        : null;
      const v = await judgeSanctionLead(llm, {
        entityName: r.entity_name,
        nif: r.nif ?? null,
        cae,
        sanctionName: r.sanction_name,
        countries: r.countries ?? [],
        datasets: r.datasets ?? [],
        similarity: Number(r.sim),
      });
      out.push({
        leadId,
        kind: "sancao",
        entityId: r.entity_id,
        verdict: v.verdict,
        confidence: v.confidence,
        reasoning: v.reasoning,
        model: process.env.OLLAMA_MODEL ?? null,
      });
      judged++;
      console.log(`[judge] ${leadId} → ${v.verdict} (${(v.confidence * 100).toFixed(0)}%) — ${r.entity_name} ~ ${r.sanction_name}`);
    }

    const saved = await upsertLeadVerdicts(out);
    await cacheInvalidateAll();
    console.log(`[judge] concluído — ${rows.length} leads de sanção, ${judged} julgados agora, ${saved} guardados.`);
    return { total: rows.length, judged, saved };
  });
  if (result === null) {
    console.warn("[judge] juízo já a decorrer — ignorado");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("juiz-IA dos leads de cruzamento (sanções)…");
  const res = await runJudgeLeads();
  console.log("judge concluído", res);
  await sql.end();
}
