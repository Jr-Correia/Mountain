import { CapabilityRegistry } from "./registry";
import { makeLlm } from "./llm";
import type { LlmClient } from "./llm";
import { sqlRo } from "../db/client";
export function getSqlRo() { return sqlRo; }
import { quemGovernava, gastoPorGoverno } from "./capabilities/power";
import { sinais } from "./capabilities/signals";
import { coligacoes } from "./capabilities/coalitions";
import { riscoGeografia, impactoMunicipio } from "./capabilities/society";
import { decisorBeneficiario } from "./capabilities/decisor-beneficiario";

let _registry: CapabilityRegistry | null = null;
export function getRegistry(): CapabilityRegistry {
  if (_registry) return _registry;
  const r = new CapabilityRegistry();
  for (const cap of [quemGovernava, gastoPorGoverno, sinais, coligacoes, riscoGeografia, impactoMunicipio, decisorBeneficiario]) {
    r.register(cap);
  }
  _registry = r;
  return r;
}

let _llm: LlmClient | null = null;
export function getLlm(): LlmClient {
  return (_llm ??= makeLlm());
}
