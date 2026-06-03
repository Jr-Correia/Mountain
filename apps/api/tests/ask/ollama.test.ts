// apps/api/tests/ask/ollama.test.ts
import { test, expect, afterEach } from "bun:test";
import { z } from "zod";
import { OllamaClient } from "../../src/ask/llm";

const orig = globalThis.fetch;
afterEach(() => { globalThis.fetch = orig; });
function mockChat(content: string) {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ choices: [{ message: { content } }] }),
      { headers: { "content-type": "application/json" } })) as any;
}

test("complete parseia JSON (mesmo embrulhado em texto) e valida com schema", async () => {
  mockChat('aqui tens: {"capabilityId":"x","params":{}} fim');
  const c = new OllamaClient({ baseUrl: "http://x", apiKey: "k", model: "m" });
  const out = await c.complete({ system: "", user: "", schema: z.object({ capabilityId: z.string(), params: z.any() }) });
  expect(out.capabilityId).toBe("x");
});

test("narrate devolve o texto do modelo", async () => {
  mockChat("olá mundo");
  const c = new OllamaClient({ baseUrl: "http://x", apiKey: "k", model: "m" });
  expect(await c.narrate({ system: "", user: "" })).toBe("olá mundo");
});
