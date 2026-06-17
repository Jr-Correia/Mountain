import type { PlanStep } from "../ask/types";
import type { DiscoveryRowLite, QueueItem } from "./types";

/** Passo directo relate() — não é capability Ask. */
export interface CoaRelateStep {
  kind: "relate";
  xId: string;
  yId: string;
  label: string;
}

export type CoaTemplateStep = PlanStep | CoaRelateStep;

function govRef(item: QueueItem): string {
  if (item.occurredAt && /^\d{4}/.test(item.occurredAt)) return item.occurredAt.slice(0, 4);
  return "2024";
}

function sinaisStep(label: string, params: { tipo?: string; entidade?: string }): PlanStep {
  return { capabilityId: "sinais", params, label };
}

function redesStep(item: QueueItem): PlanStep {
  return {
    capabilityId: "redes_decisor_beneficiario",
    params: { governo: govRef(item) },
    label: "Mapear anéis decisor-beneficiário no mandato",
  };
}

function quemGovernavaStep(item: QueueItem): PlanStep {
  const ref = item.occurredAt?.slice(0, 10) ?? `${govRef(item)}-07-01`;
  return {
    capabilityId: "quem_governava",
    params: { date: ref },
    label: "Identificar quem governava na altura",
  };
}

function resolveSignalSteps(item: QueueItem): CoaTemplateStep[] {
  const tipo = item.payloadKind || undefined;
  const entidade = item.entityNif ?? item.authority ?? item.contractor;
  const params: { tipo?: string; entidade?: string } = {};
  if (tipo) params.tipo = tipo;
  if (entidade) params.entidade = entidade;
  return [
    sinaisStep(`Rever sinais${tipo ? ` de ${tipo}` : ""}`, params),
    redesStep(item),
  ];
}

function resolveLeadSteps(item: QueueItem): CoaTemplateStep[] {
  switch (item.payloadKind) {
    case "sancao": {
      const entidade = item.entityNif ?? item.entityId ?? item.title;
      return [
        sinaisStep("Cruzar sinais na entidade sancionada", { entidade }),
        quemGovernavaStep(item),
      ];
    }
    case "eleito":
      return [redesStep(item)];
    case "media":
      return [sinaisStep("Rever sinais na entidade de media", { entidade: item.entityNif ?? item.title })];
    default:
      return resolveFallback(item);
  }
}

function resolveDiscoverySteps(item: QueueItem): CoaTemplateStep[] {
  const d = item.payload as DiscoveryRowLite | undefined;
  if (!d?.x_id || !d?.y_id) {
    return resolveFallback(item);
  }
  return [{
    kind: "relate",
    xId: d.x_id,
    yId: d.y_id,
    label: `Correlacionar séries ${d.x_id} ↔ ${d.y_id}`,
  }];
}

function resolveFallback(item: QueueItem): CoaTemplateStep[] {
  const entidade = item.authority ?? item.contractor ?? item.entityNif;
  const params: { entidade?: string } = {};
  if (entidade) params.entidade = entidade;
  return [sinaisStep("Rever sinais relacionados", params)];
}

/** Mapa kind/payloadKind → passos COA (capabilities Ask ou relate directo). */
export function resolveCoaTemplate(item: QueueItem): CoaTemplateStep[] {
  if (item.kind === "discovery") return resolveDiscoverySteps(item);
  if (item.kind === "lead") return resolveLeadSteps(item);
  if (item.kind === "signal") return resolveSignalSteps(item);
  return resolveFallback(item);
}

/** Apenas passos Ask (exclui relate) — para Plan.mode=multi. */
export function askStepsFromTemplate(item: QueueItem): PlanStep[] {
  return resolveCoaTemplate(item).filter((s): s is PlanStep => !("kind" in s && s.kind === "relate"));
}

/** Passo relate se existir no template. */
export function relateStepFromTemplate(item: QueueItem): CoaRelateStep | null {
  const step = resolveCoaTemplate(item).find((s): s is CoaRelateStep => "kind" in s && s.kind === "relate");
  return step ?? null;
}
