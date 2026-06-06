import { test, expect, beforeAll } from "bun:test";
import { sql } from "../../../src/db/client";
import { FakeLlm } from "../../../src/ask/llm";
import { ScriptedLlm } from "../_helpers";
import { answerFreeQuery, AskDataGapError, AskLowConfidenceError } from "../../../src/ask/sql/free-query";
import { buildSrcdoc } from "../../../src/ask/sql/iframe";

beforeAll(async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, raw, value_eur) VALUES ('c1','t','{}',10),('c2','t','{}',20),('c3','t','{}',30)`;
});

const catalog = "contracts(id text, source text, value_eur numeric)";

test("gera, guarda, executa e molda resultado com a SQL como fonte", async () => {
  const llm = new FakeLlm({ complete: { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null, ok: true, problems: [] } });
  const r = await answerFreeQuery({ question: "quantos contratos?", llm, sql, catalogText: catalog });
  expect(r.summary).toEqual({ rows: [{ n: 3 }] });
  expect(r.sources.some((s) => s.kind === "query")).toBe(true);
  expect(r.viz.kind).toBe("kpi"); // 1 linha, 1 coluna → kpi
});

test("SQL maliciosa é bloqueada pela guarda (lança)", async () => {
  const llm = new FakeLlm({ complete: { sql: "DELETE FROM contracts", dataGap: null, ok: true, problems: [] } });
  await expect(answerFreeQuery({ question: "apaga tudo", llm, sql, catalogText: catalog })).rejects.toThrow();
});

test("lacuna de dados lança AskDataGapError com o tópico", async () => {
  const llm = new FakeLlm({ complete: { sql: null, dataGap: "greves" } });
  await expect(answerFreeQuery({ question: "quantas greves?", llm, sql, catalogText: catalog })).rejects.toMatchObject({ topic: "greves" });
});

test("verificação rejeita, corrige e re-verifica com sucesso", async () => {
  const llm = new ScriptedLlm([
    { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null },
    { ok: false, problems: ["x"], correctedSql: "SELECT count(*)::int AS n FROM contracts" },
    { ok: true, problems: [], correctedSql: null },
  ]);
  const r = await answerFreeQuery({ question: "quantos?", llm, sql, catalogText: catalog });
  expect(r.summary).toEqual({ rows: [{ n: 3 }] });
});

test("verificação sem confiança lança AskLowConfidenceError", async () => {
  const llm = new ScriptedLlm([
    { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null },
    { ok: false, problems: ["join errado"], correctedSql: null },
  ]);
  await expect(answerFreeQuery({ question: "quantos?", llm, sql, catalogText: catalog })).rejects.toBeInstanceOf(AskLowConfidenceError);
});

test("anexa presentation (irmão de summary) quando a IA gera", async () => {
  const llm = new FakeLlm({ complete: { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null, ok: true, problems: [], html: "<svg></svg>" } });
  const r = await answerFreeQuery({ question: "quantos?", llm, sql, catalogText: catalog });
  expect(r.presentation?.html).toContain("window.DATA=");   // veio embrulhado por buildSrcdoc
  expect(r.presentation?.html).toContain("<svg></svg>");
  expect((r.summary as any).presentation).toBeUndefined();   // NUNCA dentro de summary
});

test("sem presentation quando a geração falha (fallback)", async () => {
  // html inválido (sem tag de bloco) → generatePresentation devolve null
  const llm = new FakeLlm({ complete: { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null, ok: true, problems: [], html: "texto" } });
  const r = await answerFreeQuery({ question: "quantos?", llm, sql, catalogText: catalog });
  expect(r.presentation).toBeUndefined();
  expect(r.summary).toEqual({ rows: [{ n: 3 }] });           // resposta intacta
});
