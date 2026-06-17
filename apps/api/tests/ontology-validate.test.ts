// Validação de boot da ontologia (Foundry SP1): a ontologia nunca mente sobre
// o schema NEM sobre a volumetria. Corre contra a DB de teste (migrações aplicadas
// pelo preload → schema completo; tabelas vazias → links "experimental").
import { describe, expect, it } from "bun:test";
import { sql } from "../src/db/client";
import { buildOntology, getOntology } from "../src/ontology";
import { OntologyRegistry } from "../src/ontology/registry";
import { validateOntology } from "../src/ontology/validate";

describe("validateOntology", () => {
  it("a ontologia real valida contra o schema da DB (ok=true)", async () => {
    const report = await validateOntology(sql, getOntology());
    expect(report.problems).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("calcula estados por volumetria (DB de teste ~vazia → experimental)", async () => {
    // truncar contracts garante reltuples baixo/0 para o lado many
    await sql`TRUNCATE contracts`;
    await sql`ANALYZE contracts`;
    const report = await validateOntology(sql, getOntology());
    // contracts a 0 → todos os links que o envolvem ficam experimental
    expect(report.states["adjudicou"]).toBe("experimental");
    expect(report.states["forneceu"]).toBe("experimental");
    expect(report.states["localizado-em"]).toBe("experimental");
    expect(report.counts["contrato"]).toBe(0);
  });

  it("tipo com coluna inexistente → problem e ok=false", async () => {
    const r = new OntologyRegistry();
    r.registerType({
      id: "fantasma", label: "F", labelPlural: "Fs",
      table: "contracts", pk: "id", titleProp: "x",
      props: [{ name: "x", col: "coluna_que_nao_existe", type: "text", label: "X" }],
      defaultSort: { prop: "x", dir: "asc" },
    });
    const report = await validateOntology(sql, r);
    expect(report.ok).toBe(false);
    expect(report.problems.join(" ")).toMatch(/coluna_que_nao_existe/);
  });

  it("tabela inexistente e índice exigido em falta → problems", async () => {
    const r = new OntologyRegistry();
    r.registerType({
      id: "t1", label: "T", labelPlural: "Ts",
      table: "tabela_que_nao_existe", pk: "id", titleProp: "a",
      props: [{ name: "a", col: "a", type: "text", label: "A" }],
      defaultSort: { prop: "a", dir: "asc" },
    });
    r.registerType({
      id: "t2", label: "T2", labelPlural: "T2s",
      table: "entities", pk: "id", titleProp: "name",
      props: [{ name: "name", col: "name", type: "text", label: "Nome" }],
      defaultSort: { prop: "name", dir: "asc" },
      requiredIndexes: ["idx_que_nao_existe"],
    });
    const report = await validateOntology(sql, r);
    expect(report.ok).toBe(false);
    expect(report.problems.join(" ")).toMatch(/tabela_que_nao_existe/);
    expect(report.problems.join(" ")).toMatch(/idx_que_nao_existe/);
  });

  it("matview referenciada no count/buckets é verificada (existe e populada)", async () => {
    const report = await validateOntology(sql, buildOntology());
    // mv_series_contracts_muni existe na DB de teste (migração 052/055); pode
    // não estar populada (WITH NO DATA nunca acontece via migração — REFRESH ok)
    expect(report.problems.filter((p) => p.includes("mv_series_contracts_muni") && p.includes("não existe"))).toEqual([]);
  });

  it("tipo em indicator_values → problem (aggregate-only)", async () => {
    const r = new OntologyRegistry();
    r.registerType({
      id: "valores", label: "V", labelPlural: "Vs",
      table: "indicator_values", pk: "indicator_id", titleProp: "region",
      props: [{ name: "region", col: "region", type: "text", label: "Região" }],
      defaultSort: { prop: "region", dir: "asc" },
    });
    const report = await validateOntology(sql, r);
    expect(report.ok).toBe(false);
    expect(report.problems.join(" ")).toMatch(/indicator_values.*proibida/);
  });
});
