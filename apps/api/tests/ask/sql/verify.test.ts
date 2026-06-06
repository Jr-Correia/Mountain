import { test, expect } from "bun:test";
import { verifySql } from "../../../src/ask/sql/verify";
import { FakeLlm } from "../../../src/ask/llm";

const catalog = "contracts(id text, value_eur numeric)";
const args = { question: "qual o total?", catalogText: catalog, sql: "SELECT sum(value_eur) FROM contracts" };

test("ok=true quando o verificador aprova", async () => {
  const llm = new FakeLlm({ complete: { ok: true, problems: [], correctedSql: null } });
  const r = await verifySql({ ...args, llm });
  expect(r.ok).toBe(true);
  expect(r.problems).toEqual([]);
});

test("ok=false com problemas e correção", async () => {
  const llm = new FakeLlm({ complete: { ok: false, problems: ["falta filtro de ano"], correctedSql: "SELECT sum(value_eur) FROM contracts WHERE ..." } });
  const r = await verifySql({ ...args, llm });
  expect(r.ok).toBe(false);
  expect(r.problems).toEqual(["falta filtro de ano"]);
  expect(r.correctedSql).toContain("WHERE");
});
