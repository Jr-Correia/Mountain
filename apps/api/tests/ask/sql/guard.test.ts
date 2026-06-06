import { test, expect } from "bun:test";
import { guardSql } from "../../../src/ask/sql/guard";
import { ROW_CAP } from "../../../src/ask/sql/constants";

test("aceita SELECT e envolve com LIMIT", () => {
  const r = guardSql("SELECT count(*) FROM contracts");
  expect(r.ok).toBe(true);
  if (r.ok) expect(r.sql).toBe(`SELECT * FROM (\nSELECT count(*) FROM contracts\n) _mq LIMIT ${ROW_CAP}`);
});

test("aceita WITH (CTE)", () => {
  expect(guardSql("WITH x AS (SELECT 1 AS n) SELECT n FROM x").ok).toBe(true);
});

test("rejeita statement que não começa por SELECT/WITH", () => {
  const r = guardSql("TABLE contracts");
  expect(r.ok).toBe(false);
});

test("rejeita múltiplos statements", () => {
  const r = guardSql("SELECT 1; DROP TABLE contracts");
  expect(r.ok).toBe(false);
});

test("rejeita palavras proibidas (DML/DDL)", () => {
  for (const bad of ["DELETE FROM contracts", "SELECT pg_sleep(10)", "SELECT 1 FROM x; INSERT INTO y VALUES(1)"]) {
    expect(guardSql(bad).ok).toBe(false);
  }
});

test("tira ; final e mantém SELECT válido", () => {
  expect(guardSql("SELECT 1 ;").ok).toBe(true);
});

test("comentário final não engole o LIMIT (wrapper em nova linha)", () => {
  const r = guardSql("SELECT 1 AS n -- explicação");
  expect(r.ok).toBe(true);
  if (r.ok) expect(r.sql.endsWith(`) _mq LIMIT ${ROW_CAP}`)).toBe(true);
});
