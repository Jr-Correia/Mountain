import { test, expect } from "bun:test";
import { generateSql } from "../../../src/ask/sql/generate";
import { FakeLlm } from "../../../src/ask/llm";

const catalog = "contracts(id text, value_eur numeric)";

test("devolve SQL quando o LLM responde com sql", async () => {
  const llm = new FakeLlm({ complete: { sql: "SELECT count(*) FROM contracts", dataGap: null } });
  const r = await generateSql("quantos contratos há?", catalog, llm);
  expect(r).toEqual({ sql: "SELECT count(*) FROM contracts" });
});

test("devolve dataGap quando o LLM diz que não há dados", async () => {
  const llm = new FakeLlm({ complete: { sql: null, dataGap: "greves" } });
  const r = await generateSql("quantas greves houve?", catalog, llm);
  expect(r).toEqual({ dataGap: "greves" });
});
