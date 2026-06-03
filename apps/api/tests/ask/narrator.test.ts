import { test, expect } from "bun:test";
import { FakeLlm } from "../../src/ask/llm";
import { narrate } from "../../src/ask/narrator";

test("usa o texto do LLM quando os números batem com os dados", async () => {
  const llm = new FakeLlm({ narrate: "O total foi 1500 euros em 2017." });
  const out = await narrate({ question: "?", summary: { total: 1500 }, llm });
  expect(out.narrative).toContain("1500");
  expect(out.revised).toBe(false);
});

test("revê para template quando o LLM inventa um número fora dos dados", async () => {
  const llm = new FakeLlm({ narrate: "O total foi 9999 euros." });
  const out = await narrate({ question: "?", summary: { total: 1500 }, llm });
  expect(out.revised).toBe(true);
  expect(out.narrative).not.toContain("9999");
});
