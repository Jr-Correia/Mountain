import { nsInvalidate } from "../cache";
import { runLeadsRefresh } from "../refresh-leads";

/** Fontes que alteram contratos/entidades — invalidam cache de objetos Foundry. */
export const CONTRACT_SOURCES = new Set([
  "base",
  "contracts",
  "base-gov",
  "base.gov",
  "entidades",
  "entities",
  "eleito",
  "elected",
]);

/** Fontes de cruzamento de leads — disparam refresh assíncrono das MVs de leads. */
export const LEAD_SOURCES = new Set([
  "sanctions",
  "gleif",
  "ted",
  "eu-grants",
  "opensanctions",
]);

function isContractSource(source: string): boolean {
  return [...CONTRACT_SOURCES].some((s) => source.includes(s));
}

function isLeadSource(source: string): boolean {
  return [...LEAD_SOURCES].some((s) => source.includes(s));
}

/** Invalida cache Maven após ingestão bem-sucedida. Não bloqueia o caller. */
export function mavenRefresh(source: string): void {
  void nsInvalidate("queue");
  if (isContractSource(source)) void nsInvalidate("obj");
  if (isLeadSource(source)) {
    void runLeadsRefresh().catch((e) =>
      console.error("[maven] leads refresh falhou:", e?.message ?? e),
    );
  }
}
