import { test, expect } from "bun:test";
import { z } from "zod";
import { CapabilityRegistry } from "../src/ask/registry";
import type { Capability } from "../src/ask/capability";
import { executeMultiPlan } from "../src/ask/executor";
import { answerFromPlan, answerQuestion } from "../src/ask/pipeline";
import { planMultiQuestion } from "../src/ask/planner";
import { FakeLlm } from "../src/ask/llm";

function mockCap(id: string, tag: string): Capability<{ tag: string }> {
  return {
    id,
    description: `Mock ${id}`,
    params: z.object({ tag: z.string() }),
    async run(p) {
      return {
        summary: { cap: id, tag: p.tag },
        sources: [{ kind: "query", id: `${id}-src`, label: `${id} source` }],
        viz: { kind: "kpi", data: id },
      };
    },
  };
}

test("executeMultiPlan corre steps sequencialmente e funde sources", async () => {
  const reg = new CapabilityRegistry();
  reg.register(mockCap("alpha", "a"));
  reg.register(mockCap("beta", "b"));

  const res = await executeMultiPlan([
    { capabilityId: "alpha", params: { tag: "one" }, label: "Passo A" },
    { capabilityId: "beta", params: { tag: "two" }, label: "Passo B" },
  ], reg);

  expect(Array.isArray(res.summary)).toBe(true);
  expect((res.summary as unknown[]).length).toBe(2);
  expect(res.sources.length).toBe(2);
  expect(res.viz.data).toBe("beta");
});

test("executeMultiPlan deduplica sources por kind+id", async () => {
  const dupCap: Capability<{ n: number }> = {
    id: "dup",
    description: "dup",
    params: z.object({ n: z.number() }),
    async run(p) {
      return {
        summary: { n: p.n },
        sources: [{ kind: "query", id: "same", label: "shared" }],
        viz: { kind: "kpi", data: p.n },
      };
    },
  };
  const reg = new CapabilityRegistry();
  reg.register(dupCap);

  const res = await executeMultiPlan([
    { capabilityId: "dup", params: { n: 1 }, label: "1" },
    { capabilityId: "dup", params: { n: 2 }, label: "2" },
  ], reg);
  expect(res.sources.length).toBe(1);
});

test("answerFromPlan executa plano multi com narrador mock", async () => {
  const reg = new CapabilityRegistry();
  reg.register(mockCap("alpha", "a"));
  reg.register(mockCap("beta", "b"));
  const llm = new FakeLlm({ narrate: "Roteiro com passos alpha e beta." });

  const res = await answerFromPlan("investigar X", {
    capabilityId: null,
    mode: "multi",
    params: {},
    steps: [
      { capabilityId: "alpha", params: { tag: "x" }, label: "Alpha" },
      { capabilityId: "beta", params: { tag: "y" }, label: "Beta" },
    ],
  }, reg, llm);

  expect(res.capabilityId).toBe("multi");
  expect(res.sources.length).toBe(2);
  expect(res.narrative).toContain("alpha");
});

test("answerQuestion segue branch multi quando planner devolve mode=multi", async () => {
  const reg = new CapabilityRegistry();
  reg.register(mockCap("alpha", "a"));
  const llm = new FakeLlm({
    complete: {
      capabilityId: null,
      mode: "multi",
      steps: [{ capabilityId: "alpha", params: { tag: "z" }, label: "Só alpha" }],
    },
    narrate: "Resposta multi.",
  });
  const res = await answerQuestion("pergunta composta?", reg, llm);
  expect(res.capabilityId).toBe("multi");
  expect(res.narrative).toContain("multi");
});

test("planMultiQuestion valida steps contra catálogo", async () => {
  const reg = new CapabilityRegistry();
  reg.register(mockCap("alpha", "a"));
  const llm = new FakeLlm({
    complete: {
      capabilityId: null,
      mode: "multi",
      steps: [
        { capabilityId: "alpha", params: { tag: "a" }, label: "A" },
        { capabilityId: "missing", params: {}, label: "Bad" },
      ],
    },
  });
  const plan = await planMultiQuestion("complexa?", reg, llm);
  expect(plan.unanswerableReason).toContain("desconhecida");
});
