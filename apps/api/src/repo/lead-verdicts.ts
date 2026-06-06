import { sql } from "../db/client";

export interface LeadVerdict {
  leadId: string;
  kind: string;
  entityId: string | null;
  verdict: "provavel" | "coincidencia" | "incerto";
  confidence: number; // 0..1
  reasoning: string | null;
  model: string | null;
}

/** Upsert em lote de veredictos (dedupe por leadId no lote, último vence). */
export async function upsertLeadVerdicts(rows: LeadVerdict[]): Promise<number> {
  const byId = new Map<string, LeadVerdict>();
  for (const r of rows) byId.set(r.leadId, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;
  const values = batch.map((r) => ({
    lead_id: r.leadId,
    kind: r.kind,
    entity_id: r.entityId ?? null,
    verdict: r.verdict,
    confidence: r.confidence,
    reasoning: r.reasoning ?? null,
    model: r.model ?? null,
  }));
  await sql`
    INSERT INTO lead_verdicts ${sql(values)}
    ON CONFLICT (lead_id) DO UPDATE SET
      kind       = EXCLUDED.kind,
      entity_id  = EXCLUDED.entity_id,
      verdict    = EXCLUDED.verdict,
      confidence = EXCLUDED.confidence,
      reasoning  = EXCLUDED.reasoning,
      model      = EXCLUDED.model,
      judged_at  = now()`;
  return batch.length;
}

/** Devolve um Map leadId → veredicto. Sem args, todos. Tolerante a tabela em falta. */
export async function getLeadVerdicts(leadIds?: string[]): Promise<Map<string, LeadVerdict>> {
  const m = new Map<string, LeadVerdict>();
  try {
    const rows =
      leadIds && leadIds.length > 0
        ? await sql`SELECT * FROM lead_verdicts WHERE lead_id = ANY(${leadIds})`
        : await sql`SELECT * FROM lead_verdicts`;
    for (const r of rows as any[]) {
      m.set(r.lead_id, {
        leadId: r.lead_id,
        kind: r.kind,
        entityId: r.entity_id ?? null,
        verdict: r.verdict,
        confidence: Number(r.confidence),
        reasoning: r.reasoning ?? null,
        model: r.model ?? null,
      });
    }
  } catch {
    /* tabela ainda não migrada → sem veredictos */
  }
  return m;
}

/** Conjunto de leadIds já julgados (para juízo incremental). */
export async function judgedLeadIds(): Promise<Set<string>> {
  const s = new Set<string>();
  try {
    const rows = await sql`SELECT lead_id FROM lead_verdicts`;
    for (const r of rows as any[]) s.add(r.lead_id);
  } catch {
    /* tabela ainda não migrada */
  }
  return s;
}
