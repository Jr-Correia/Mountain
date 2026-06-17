import type { CapabilityRegistry } from "./registry";
import type { CapabilityResult, Plan, PlanStep, Source } from "./types";

function dedupeSources(sources: Source[]): Source[] {
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const s of sources) {
    const key = `${s.kind}:${s.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

/** Corre a capacidade do plano. Valida os params contra o schema da capacidade. */
export async function executePlan(plan: Plan, registry: CapabilityRegistry): Promise<CapabilityResult> {
  if (!plan.capabilityId) throw new Error("plano sem capacidade");
  const cap = registry.get(plan.capabilityId);
  if (!cap) throw new Error(`capacidade desconhecida: ${plan.capabilityId}`);
  const params = cap.params.parse(plan.params); // lança ZodError em params inválidos
  return cap.run(params);
}

/** Corre steps sequencialmente; funde sources/summary/viz. */
export async function executeMultiPlan(steps: PlanStep[], registry: CapabilityRegistry): Promise<CapabilityResult> {
  const summaries: { label: string; capabilityId: string; summary: unknown }[] = [];
  let sources: Source[] = [];
  let viz: CapabilityResult["viz"] = { kind: "kpi", data: null };
  const notes: string[] = [];

  for (const step of steps) {
    const cap = registry.get(step.capabilityId);
    if (!cap) throw new Error(`capacidade desconhecida: ${step.capabilityId}`);
    const params = cap.params.parse(step.params);
    const result = await cap.run(params);
    summaries.push({ label: step.label, capabilityId: step.capabilityId, summary: result.summary });
    sources = dedupeSources([...sources, ...result.sources]);
    if (result.viz?.data != null) viz = result.viz;
    if (result.notes?.length) notes.push(...result.notes);
  }

  return {
    summary: summaries,
    sources,
    viz,
    notes: notes.length ? notes : undefined,
  };
}
