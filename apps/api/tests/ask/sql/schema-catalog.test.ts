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

test("catálogo rico inclui descrição e valores categóricos (via pg_stats)", async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, raw, procedure_type) VALUES
    ('a','t','{}','Ajuste Direto'),('b','t','{}','Concurso público'),('c','t','{}','Ajuste Direto')`;
  await sql`ANALYZE contracts`;
  const text = await buildSchemaCatalog(sql);
  expect(text).toMatch(/Contratos públicos/);            // descrição anotada
  expect(text).toMatch(/Ajuste Direto|Concurso público/); // valor categórico real
});

test("catálogo inclui vistas materializadas e esconde ruído de extensões", async () => {
  const text = await buildSchemaCatalog(sql);
  expect(text).toMatch(/mv_authority_totals|mv_pair_totals/); // matview presente
  expect(text).not.toContain("pg_stat_statements");          // ruído escondido
});
