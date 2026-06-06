/**
 * Round-trip BD do repositório infra_network (rede da Infraestruturas de Portugal).
 * Usa a BD de testes isolada (mountain_test) configurada em tests/setup.ts.
 * NÃO chama sql.end() — a conexão é partilhada pela suite.
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { resetInfraNetwork } from "./helpers/db";
import {
  upsertInfraNetwork,
  countInfraNetwork,
  countInfraNetworkByKind,
  byMunicipality,
  byLine,
} from "../src/repo/infra-network";
import type { InfraNetworkRow } from "../src/sources/infra-pt/parse";
import { sql } from "../src/db/client";

const mk = (over: Partial<InfraNetworkRow> = {}): InfraNetworkRow => ({
  id: "ip:estacoes:estacao:maceda:linha-do-norte",
  source: "infraestruturas-portugal",
  dataset: "estacoes-e-apeadeiros",
  kind: "estação",
  name: "Maceda",
  line: "Linha do Norte",
  status: "Com Exploração",
  parish: "Maceda",
  municipality: "OVAR",
  district: "AVEIRO",
  lat: null,
  lng: null,
  raw: { "Designação": "Maceda", "Designação Linha": "Linha do Norte" },
  ...over,
});

describe("upsertInfraNetwork — round-trip BD", () => {
  beforeEach(async () => {
    await resetInfraNetwork();
  });

  test("insere 2 nós e devolve a contagem", async () => {
    const n = await upsertInfraNetwork([
      mk(),
      mk({
        id: "ip:estacoes:apeadeiro:paraimo:linha-do-norte",
        kind: "apeadeiro",
        name: "Paraimo",
        municipality: "ANADIA",
      }),
    ]);
    expect(n).toBe(2);
    expect(await countInfraNetwork()).toBe(2);
  });

  test("upsert idempotente — segunda chamada não duplica", async () => {
    const r = mk();
    await upsertInfraNetwork([r]);
    await upsertInfraNetwork([r]);
    expect(await countInfraNetwork()).toBe(1);
  });

  test("dedupe por id dentro do lote (o último vence)", async () => {
    const n = await upsertInfraNetwork([
      mk({ name: "Antigo" }),
      mk({ name: "Novo" }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT name FROM infra_network WHERE id = ${mk().id}`;
    expect(row.name).toBe("Novo");
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertInfraNetwork([mk({ status: "Com Exploração" })]);
    await upsertInfraNetwork([mk({ status: "Desativada", municipality: "PORTO" })]);
    const [row] = await sql`SELECT status, municipality FROM infra_network WHERE id = ${mk().id}`;
    expect(row.status).toBe("Desativada");
    expect(row.municipality).toBe("PORTO");
  });

  test("countInfraNetworkByKind agrupa por tipo", async () => {
    await upsertInfraNetwork([
      mk({ id: "a", kind: "estação" }),
      mk({ id: "b", kind: "estação", name: "Gaia" }),
      mk({ id: "c", kind: "apeadeiro", name: "Paraimo" }),
    ]);
    const byKind = await countInfraNetworkByKind();
    expect(byKind["estação"]).toBe(2);
    expect(byKind["apeadeiro"]).toBe(1);
  });

  test("byMunicipality é case-insensitive (join key)", async () => {
    await upsertInfraNetwork([mk()]);
    const rows = await byMunicipality("ovar");
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("Maceda");
    expect(rows[0].raw["Designação"]).toBe("Maceda");
  });

  test("byLine devolve os nós de uma linha", async () => {
    await upsertInfraNetwork([
      mk({ id: "a", name: "Maceda" }),
      mk({ id: "b", name: "Gaia", municipality: "VILA NOVA DE GAIA" }),
      mk({ id: "c", name: "Tadim", line: "Ramal de Braga" }),
    ]);
    const rows = await byLine("Linha do Norte");
    expect(rows.map((r) => r.name).sort()).toEqual(["Gaia", "Maceda"]);
  });

  test("preserva lat/lng a null (sem geometria no XLSX)", async () => {
    await upsertInfraNetwork([mk()]);
    const [row] = await sql`SELECT lat, lng FROM infra_network WHERE id = ${mk().id}`;
    expect(row.lat).toBeNull();
    expect(row.lng).toBeNull();
  });
});
