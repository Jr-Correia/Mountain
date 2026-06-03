import { test, expect } from "bun:test";
import { z } from "zod";
import { FakeLlm } from "../../src/ask/llm";

test("FakeLlm.complete devolve o objeto programado, validado pelo schema", async () => {
  const llm = new FakeLlm({ complete: { capabilityId: "teste", params: { ano: 2017 } } });
  const schema = z.object({ capabilityId: z.string().nullable(), params: z.any() });
  const out = await llm.complete({ system: "", user: "", schema });
  expect(out.capabilityId).toBe("teste");
});

test("FakeLlm.narrate devolve o texto programado", async () => {
  const llm = new FakeLlm({ narrate: "olá" });
  expect(await llm.narrate({ system: "", user: "" })).toBe("olá");
});
