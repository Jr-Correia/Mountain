import { test, expect } from "bun:test";
import { sql } from "../../../src/db/client";
import { buildSchemaCatalog } from "../../../src/ask/sql/schema-catalog";

test("lista tabelas conhecidas e respetivas colunas", async () => {
  const text = await buildSchemaCatalog(sql);
  expect(text).toContain("contracts(");
  expect(text).toContain("value_eur");
  expect(text).toContain("governments(");
  // não deve incluir tabelas operacionais internas
  expect(text).not.toContain("_migrations(");
});
