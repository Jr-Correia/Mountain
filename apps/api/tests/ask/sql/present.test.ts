import { test, expect } from "bun:test";
import { profileRows, generatePresentation } from "../../../src/ask/sql/present";
import { FakeLlm } from "../../../src/ask/llm";

test("profileRows perfila colunas (numérico em string é detetado)", () => {
  const { columns, sampleRows } = profileRows([{ g: "PS", n: "10" }, { g: "PSD", n: "20" }, { g: "PS", n: "5" }]);
  const g = columns.find((c) => c.name === "g")!;
  const n = columns.find((c) => c.name === "n")!;
  expect(g.type).toBe("string");
  expect(g.nDistinct).toBe(2);
  expect(n.type).toBe("number");   // "10"/"20"/"5" → numérico
  expect(n.min).toBe(5);
  expect(n.max).toBe(20);
  expect(sampleRows.length).toBe(3);
});

test("generatePresentation devolve html do LLM (sanity ok)", async () => {
  const llm = new FakeLlm({ complete: { html: "<svg width='100' height='40'></svg>" } });
  const r = await generatePresentation({ question: "x", rows: [{ n: 1 }], llm });
  expect(r?.html).toContain("<svg");
});

test("rows vazias → null (não chama o LLM)", async () => {
  const llm = new FakeLlm({ complete: { html: "<div>x</div>" } });
  expect(await generatePresentation({ question: "x", rows: [], llm })).toBeNull();
});

test("html sem tag de bloco → null (sanity de qualidade)", async () => {
  const llm = new FakeLlm({ complete: { html: "só texto sem tags" } });
  expect(await generatePresentation({ question: "x", rows: [{ n: 1 }], llm })).toBeNull();
});
