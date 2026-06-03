import { test, expect } from "bun:test";
import { z } from "zod";
import { CapabilityRegistry } from "../../src/ask/registry";
import type { Capability } from "../../src/ask/capability";

const fake: Capability<{ ano: number }> = {
  id: "teste",
  description: "Capacidade de teste",
  params: z.object({ ano: z.number() }),
  examples: ["pergunta exemplo"],
  async run(p) {
    return { summary: { ano: p.ano }, sources: [], viz: { kind: "kpi", data: p.ano } };
  },
};

test("regista e devolve capacidades", () => {
  const r = new CapabilityRegistry();
  r.register(fake);
  expect(r.get("teste")).toBe(fake);
  expect(r.get("inexistente")).toBeNull();
  expect(r.list().map((c) => c.id)).toEqual(["teste"]);
});

test("catalogText inclui id, descrição e exemplo (para o planner)", () => {
  const r = new CapabilityRegistry();
  r.register(fake);
  const txt = r.catalogText();
  expect(txt).toContain("teste");
  expect(txt).toContain("Capacidade de teste");
  expect(txt).toContain("pergunta exemplo");
});
