import { test, expect } from "bun:test";
import { CapabilityRegistry } from "../../src/ask/registry";
import { FakeLlm } from "../../src/ask/llm";
import { planQuestion } from "../../src/ask/planner";
import { fakeCap } from "./_helpers";

test("planQuestion devolve o plano do LLM quando a capacidade existe", async () => {
  const reg = new CapabilityRegistry(); reg.register(fakeCap);
  const llm = new FakeLlm({ complete: { capabilityId: "teste", params: { ano: 2017 } } });
  const plan = await planQuestion("o que houve em 2017?", reg, llm);
  expect(plan.capabilityId).toBe("teste");
  expect(plan.params).toEqual({ ano: 2017 });
});

test("planQuestion marca unanswerable quando a capacidade não existe", async () => {
  const reg = new CapabilityRegistry();
  const llm = new FakeLlm({ complete: { capabilityId: "inexistente", params: {} } });
  const plan = await planQuestion("xpto?", reg, llm);
  expect(plan.capabilityId).toBeNull();
  expect(plan.unanswerableReason).toBeTruthy();
});

test("mode=generic quando o LLM não escolhe capacidade mas há dados", async () => {
  const reg = new CapabilityRegistry();
  reg.register(fakeCap);
  const llm = new FakeLlm({ complete: { capabilityId: null, mode: "generic", params: {} } });
  const plan = await planQuestion("pergunta da cauda longa", reg, llm);
  expect(plan.mode).toBe("generic");
  expect(plan.capabilityId).toBeNull();
});

test("capacidade desconhecida com mode=generic preserva o mode (fallback)", async () => {
  const reg = new CapabilityRegistry();
  reg.register(fakeCap);
  const llm = new FakeLlm({ complete: { capabilityId: "inexistente", mode: "generic", params: {} } });
  const plan = await planQuestion("x", reg, llm);
  expect(plan.capabilityId).toBeNull();
  expect(plan.mode).toBe("generic");
});
