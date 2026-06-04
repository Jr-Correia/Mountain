import { test, expect, beforeAll } from "bun:test";
import { sql } from "../../../src/db/client";
import { FakeLlm } from "../../../src/ask/llm";
import { answerFreeQuery } from "../../../src/ask/sql/free-query";

beforeAll(async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, raw, value_eur) VALUES ('c1','t','{}',10),('c2','t','{}',20),('c3','t','{}',30)`;
});

const catalog = "contracts(id text, source text, value_eur numeric)";

test("gera, guarda, executa e molda resultado com a SQL como fonte", async () => {
  const llm = new FakeLlm({ complete: { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null } });
  const r = await answerFreeQuery({ question: "quantos contratos?", llm, sql, catalogText: catalog });
  expect(r.summary).toEqual({ rows: [{ n: 3 }] });
  expect(r.sources.some((s) => s.kind === "query")).toBe(true);
  expect(r.viz.kind).toBe("kpi"); // 1 linha, 1 coluna → kpi
});

test("SQL maliciosa é bloqueada pela guarda (lança)", async () => {
  const llm = new FakeLlm({ complete: { sql: "DELETE FROM contracts", dataGap: null } });
  await expect(answerFreeQuery({ question: "apaga tudo", llm, sql, catalogText: catalog })).rejects.toThrow();
});

test("lacuna de dados lança AskDataGapError com o tópico", async () => {
  const llm = new FakeLlm({ complete: { sql: null, dataGap: "greves" } });
  await expect(answerFreeQuery({ question: "quantas greves?", llm, sql, catalogText: catalog })).rejects.toMatchObject({ topic: "greves" });
});
