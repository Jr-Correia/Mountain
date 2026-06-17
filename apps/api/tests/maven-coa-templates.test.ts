import { test, expect } from "bun:test";
import { resolveCoaTemplate, askStepsFromTemplate, relateStepFromTemplate } from "../src/maven/coa-templates";
import type { QueueItem } from "../src/maven/types";

function baseItem(overrides: Partial<QueueItem>): QueueItem {
  return {
    id: "signal:fracionamento:abc",
    kind: "signal",
    score: 50,
    scoreBreakdown: { base: 50, severity: 0, exposure: 0, recency: 0, confidence: 0, kind: 0 },
    severity: "alto",
    title: "Test signal",
    summary: "summary",
    sources: [],
    payloadKind: "fracionamento",
    ...overrides,
  };
}

test("signal:fracionamento → sinais + redes_decisor_beneficiario", () => {
  const item = baseItem({ payloadKind: "fracionamento", authority: "Câmara X" });
  const steps = askStepsFromTemplate(item);
  expect(steps.length).toBe(2);
  expect(steps[0].capabilityId).toBe("sinais");
  expect(steps[0].params).toMatchObject({ tipo: "fracionamento", entidade: "Câmara X" });
  expect(steps[1].capabilityId).toBe("redes_decisor_beneficiario");
});

test("signal:concentracao → sinais + redes", () => {
  const item = baseItem({ id: "signal:concentracao:x", payloadKind: "concentracao" });
  const steps = askStepsFromTemplate(item);
  expect(steps[0].params).toMatchObject({ tipo: "concentracao" });
  expect(steps[1].capabilityId).toBe("redes_decisor_beneficiario");
});

test("lead:sancao → sinais (NIF) + quem_governava", () => {
  const item: QueueItem = {
    ...baseItem({ kind: "lead", id: "lead:sancao:ent:1", payloadKind: "sancao" }),
    entityNif: "123456789",
    occurredAt: "2019-06-01",
  };
  const steps = askStepsFromTemplate(item);
  expect(steps.length).toBe(2);
  expect(steps[0]).toMatchObject({ capabilityId: "sinais", params: { entidade: "123456789" } });
  expect(steps[1]).toMatchObject({ capabilityId: "quem_governava" });
});

test("lead:eleito → redes_decisor_beneficiario", () => {
  const item = baseItem({ kind: "lead", id: "lead:eleito:e1", payloadKind: "eleito" });
  const steps = askStepsFromTemplate(item);
  expect(steps.length).toBe(1);
  expect(steps[0].capabilityId).toBe("redes_decisor_beneficiario");
});

test("lead:media → sinais", () => {
  const item = baseItem({ kind: "lead", id: "lead:media:m1", payloadKind: "media", entityNif: "999888777" });
  const steps = askStepsFromTemplate(item);
  expect(steps.length).toBe(1);
  expect(steps[0].capabilityId).toBe("sinais");
});

test("discovery:* → passo relate directo (não Ask)", () => {
  const item: QueueItem = {
    ...baseItem({ kind: "discovery", id: "discovery:hp1", payloadKind: "hypothesis" }),
    payload: { id: "hp1", x_id: "series-a", y_id: "series-b", n_obs: 10, r_diff: 0.5, q_value: 0.01, result: null },
  };
  const template = resolveCoaTemplate(item);
  expect(template.length).toBe(1);
  expect(template[0]).toMatchObject({ kind: "relate", xId: "series-a", yId: "series-b" });
  expect(askStepsFromTemplate(item).length).toBe(0);
  expect(relateStepFromTemplate(item)?.xId).toBe("series-a");
});

test("fallback usa sinais com filtro authority", () => {
  const item = baseItem({ kind: "lead", payloadKind: "ted", authority: "Entidade Y" });
  const steps = askStepsFromTemplate(item);
  expect(steps.length).toBe(1);
  expect(steps[0].capabilityId).toBe("sinais");
  expect(steps[0].params).toMatchObject({ entidade: "Entidade Y" });
});
