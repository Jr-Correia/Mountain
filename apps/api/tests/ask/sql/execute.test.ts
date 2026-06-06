import { test, expect, beforeAll } from "bun:test";
import { sql } from "../../../src/db/client";
import { runReadOnly } from "../../../src/ask/sql/execute";
import { guardSql } from "../../../src/ask/sql/guard";

beforeAll(async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, raw, value_eur) VALUES ('c1','t','{}',10), ('c2','t','{}',20)`;
});

test("corre SELECT e devolve linhas", async () => {
  const rows = await runReadOnly(sql, "SELECT count(*)::int AS n FROM contracts");
  expect(rows).toEqual([{ n: 2 }]);
});

test("rejeita escrita (transação READ ONLY)", async () => {
  await expect(runReadOnly(sql, "INSERT INTO contracts (id, source, raw) VALUES ('x','t','{}')")).rejects.toThrow();
});

test("rejeita tabela inexistente (EXPLAIN falha)", async () => {
  await expect(runReadOnly(sql, "SELECT * FROM tabela_que_nao_existe")).rejects.toThrow();
});

test("query com comentário final corre após a guarda (I-1)", async () => {
  const g = guardSql("SELECT 1 AS n -- comentário");
  expect(g.ok).toBe(true);
  if (g.ok) {
    const rows = await runReadOnly(sql, g.sql);
    expect(rows).toEqual([{ n: 1 }]);
  }
});
