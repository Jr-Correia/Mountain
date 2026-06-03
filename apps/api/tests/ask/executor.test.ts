import { test, expect } from "bun:test";
import { CapabilityRegistry } from "../../src/ask/registry";
import { executePlan } from "../../src/ask/executor";
import { fakeCap } from "./_helpers";

test("executePlan corre a capacidade e devolve o resultado", async () => {
  const reg = new CapabilityRegistry(); reg.register(fakeCap);
  const res = await executePlan({ capabilityId: "teste", params: { ano: 2017 } }, reg);
  expect(res.summary).toEqual({ ano: 2017, total: 1500 });
  expect(res.sources.length).toBe(1);
});

test("executePlan lança se a capacidade não existe", async () => {
  const reg = new CapabilityRegistry();
  expect(executePlan({ capabilityId: "nope", params: {} }, reg)).rejects.toThrow();
});

test("executePlan lança em params inválidos", async () => {
  const reg = new CapabilityRegistry(); reg.register(fakeCap);
  expect(executePlan({ capabilityId: "teste", params: { ano: "x" } }, reg)).rejects.toThrow();
});
