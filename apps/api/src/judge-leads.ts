// Juiz-IA dos leads de cruzamento. Pede a um LLM (Ollama-cloud) que classifique
// cada lead em provável-mesma-entidade vs coincidência, e persiste em
// lead_verdicts. Cobre SANÇÕES (todas) e TED (os de maior valor, até
// TED_JUDGE_LIMIT). Incremental por defeito (só julga novos); FORCE=1 re-julga.
//
// Uso:
//   bun run apps/api/src/judge-leads.ts          # julga só os novos
//   FORCE=1 bun run apps/api/src/judge-leads.ts  # re-julga tudo
//   TED_JUDGE_LIMIT=300 bun run …                # mais leads TED por corrida
//   bun run leads:judge

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { makeLlm } from "./ask/llm";
import { judgeSanctionLead, judgeTedLead } from "./analysis/lead-judge";
import { upsertLeadVerdicts, judgedLeadIds, type LeadVerdict } from "./repo/lead-verdicts";

const MODEL = () => process.env.OLLAMA_MODEL ?? null;

export async function runJudgeLeads() {
  const force = process.env.FORCE === "1";
  const tedLimit = process.env.TED_JUDGE_LIMIT ? parseInt(process.env.TED_JUDGE_LIMIT, 10) : 150;

  const result = await withLock("judge:leads", 3600, async () => {
    const llm = makeLlm();
    const already = force ? new Set<string>() : await judgedLeadIds();
    const out: LeadVerdict[] = [];

    // ── Sanções (todas) ──────────────────────────────────────────────────────
    const sancRows = (await sql`
      SELECT s.entity_id, s.entity_name, s.nif, s.sanction_id, s.sanction_name,
             s.countries, s.datasets, s.sim::float AS sim, c.cae_principal, c.firma
      FROM mv_lead_sanction s LEFT JOIN entity_cae c ON c.nif = s.nif`) as any[];
    let sancJudged = 0;
    for (const r of sancRows) {
      const leadId = `sancao:${r.entity_id}:${r.sanction_id}`;
      if (already.has(leadId)) continue;
      const cae = r.cae_principal ? `${r.cae_principal}${r.firma ? ` — ${r.firma}` : ""}` : null;
      const v = await judgeSanctionLead(llm, {
        entityName: r.entity_name, nif: r.nif ?? null, cae, sanctionName: r.sanction_name,
        countries: r.countries ?? [], datasets: r.datasets ?? [], similarity: Number(r.sim),
      });
      out.push({ leadId, kind: "sancao", entityId: r.entity_id, verdict: v.verdict, confidence: v.confidence, reasoning: v.reasoning, model: MODEL() });
      sancJudged++;
      console.log(`[judge] ${leadId} → ${v.verdict} (${(v.confidence * 100).toFixed(0)}%) — ${r.entity_name} ~ ${r.sanction_name}`);
    }

    // ── TED (os de maior valor, até tedLimit) ────────────────────────────────
    const tedRows = (await sql`
      SELECT t.entity_id, t.entity_name, t.nif, t.supplier_sample, t.ted_notices,
             t.ted_value::float AS ted_value, t.sim::float AS sim, c.cae_principal, c.firma
      FROM mv_lead_ted t LEFT JOIN entity_cae c ON c.nif = t.nif
      WHERE t.supplier_sample IS NOT NULL
      ORDER BY t.ted_value DESC NULLS LAST
      LIMIT ${tedLimit}`) as any[];
    let tedJudged = 0;
    for (const r of tedRows) {
      const leadId = `ted:${r.entity_id}`;
      if (already.has(leadId)) continue;
      const cae = r.cae_principal ? `${r.cae_principal}${r.firma ? ` — ${r.firma}` : ""}` : null;
      const v = await judgeTedLead(llm, {
        entityName: r.entity_name, nif: r.nif ?? null, cae, tedSupplier: r.supplier_sample,
        tedNotices: Number(r.ted_notices), tedValueEur: Number(r.ted_value), similarity: Number(r.sim),
      });
      out.push({ leadId, kind: "ted", entityId: r.entity_id, verdict: v.verdict, confidence: v.confidence, reasoning: v.reasoning, model: MODEL() });
      tedJudged++;
      console.log(`[judge] ${leadId} → ${v.verdict} (${(v.confidence * 100).toFixed(0)}%) — ${r.entity_name} ~ ${r.supplier_sample}`);
    }

    const saved = await upsertLeadVerdicts(out);
    await cacheInvalidateAll();
    console.log(`[judge] concluído — sanções: ${sancJudged} julgadas; TED: ${tedJudged} julgados (de ${tedRows.length} candidatos, cap ${tedLimit}); ${saved} guardados.`);
    return { sancaoJudged: sancJudged, tedJudged, saved };
  });
  if (result === null) {
    console.warn("[judge] juízo já a decorrer — ignorado");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("juiz-IA dos leads de cruzamento (sanções + TED)…");
  const res = await runJudgeLeads();
  console.log("judge concluído", res);
  await sql.end();
}
