import type { CapabilityRegistry } from "./registry";
import type { CapabilityResult, Plan } from "./types";

/** Corre a capacidade do plano. Valida os params contra o schema da capacidade. */
export async function executePlan(plan: Plan, registry: CapabilityRegistry): Promise<CapabilityResult> {
  if (!plan.capabilityId) throw new Error("plano sem capacidade");
  const cap = registry.get(plan.capabilityId);
  if (!cap) throw new Error(`capacidade desconhecida: ${plan.capabilityId}`);
  const params = cap.params.parse(plan.params); // lança ZodError em params inválidos
  return cap.run(params);
}
