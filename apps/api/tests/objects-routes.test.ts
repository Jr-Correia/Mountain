// Rotas genéricas de objetos (Foundry SP1) — testes a nível HTTP via app.request
// (Hono in-memory). Reusa os seeds do resolver via import direto do módulo de seed.
import { beforeAll, describe, expect, it } from "bun:test";
import { sql } from "../src/db/client";
import { cacheInvalidateAll } from "../src/cache";
import { app } from "../src/app";

async function seedMinimal() {
  await sql`TRUNCATE contracts`;
  await sql`TRUNCATE entities`;
  await sql`DELETE FROM muni_crosswalk`;
  await sql`INSERT INTO muni_crosswalk ${sql([
    { geocod: "0101", municipio: "Águeda", distrito: "Aveiro", nuts3: null, nuts2: "Centro", raw: sql.json({}) },
  ])}`;
  await sql`INSERT INTO entities ${sql([{
    id: "nif:500000001", nif: "500000001", name: "Câmara Municipal de Águeda",
    num_contracts: 2, as_authority_count: 2, as_authority_value: 3000,
    as_contractor_count: 0, as_contractor_value: 0, source: "test", raw: sql.json({}),
  }])}`;
  await sql`INSERT INTO contracts ${sql([
    {
      id: "r1", source: "test", publication_date: "2021-05-01", contract_type: "Aquisição de serviços",
      procedure_type: "Ajuste Direto", contracting_authority: "CM Águeda", contracting_authority_nif: "500000001",
      contractor: "X", contractor_nif: null, object_description: "Pavimentação", cpv: null,
      value_eur: 1000, execution_location: null, geocod: "0101", raw: sql.json({}),
    },
    {
      id: "r2", source: "test", publication_date: "2022-06-01", contract_type: "Empreitada",
      procedure_type: "Concurso público", contracting_authority: "CM Águeda", contracting_authority_nif: "500000001",
      contractor: "Y", contractor_nif: null, object_description: "Escola", cpv: null,
      value_eur: 2000, execution_location: null, geocod: "0101", raw: sql.json({}),
    },
  ])}`;
  await sql`REFRESH MATERIALIZED VIEW mv_series_contracts_muni`;
  await cacheInvalidateAll();
}

beforeAll(seedMinimal);

describe("GET /ontology", () => {
  it("devolve versão, tipos com props meta e links com estado", async () => {
    const res = await app.request("/ontology");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(typeof body.version).toBe("string");
    const ids = body.types.map((t: any) => t.id).sort();
    expect(ids).toEqual(["contrato", "entidade", "municipio"]);
    const muni = body.types.find((t: any) => t.id === "municipio");
    expect(muni.links.some((l: any) => l.id === "localizado-em")).toBe(true);
    expect(muni.props.some((p: any) => p.name === "municipio")).toBe(true);
  });
});

describe("GET /objects/:type", () => {
  it("lista municípios", async () => {
    const res = await app.request("/objects/municipio");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items.length).toBe(1);
    expect(body.items[0].title).toBe("Águeda");
  });

  it("filtros via querystring f.<prop> e f.<prop>.<op>", async () => {
    const res = await app.request("/objects/contrato?f.procedureType=Ajuste%20Direto&f.valueEur.gte=500");
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.items.length).toBe(1);
    expect(body.items[0].id).toBe("r1");
  });

  it("tipo inválido → 400 com tipos válidos", async () => {
    const res = await app.request("/objects/banana");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/válidos/);
  });

  it("filtro inválido → 400 com filtráveis", async () => {
    const res = await app.request("/objects/contrato?f.raw=x");
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/filtráveis/);
  });
});

describe("GET /objects/:type/:id", () => {
  it("município com count da MV e buckets", async () => {
    const res = await app.request("/objects/municipio/0101");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.object.title).toBe("Águeda");
    const loc = body.links.find((l: any) => l.id === "localizado-em");
    expect(loc.count).toBe(2);
    expect(loc.buckets.length).toBe(2);
  });

  it("inexistente → 404", async () => {
    const res = await app.request("/objects/municipio/9999");
    expect(res.status).toBe(404);
  });
});

describe("GET /objects/:type/:id/links/:linkId", () => {
  it("município → contratos com paginação por cursor", async () => {
    const res = await app.request("/objects/municipio/0101/links/localizado-em?limit=1");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items.length).toBe(1);
    expect(body.nextCursor).toBeTruthy();
    const res2 = await app.request(
      `/objects/municipio/0101/links/localizado-em?limit=1&cursor=${encodeURIComponent(body.nextCursor)}`,
    );
    const body2 = await res2.json();
    expect(body2.items.length).toBe(1);
    expect(body2.items[0].id).not.toBe(body.items[0].id);
  });

  it("contrato → adjudicante (toOne)", async () => {
    const res = await app.request("/objects/contrato/r1/links/adjudicou");
    const body = await res.json();
    expect(body.items.length).toBe(1);
    expect(body.items[0].title).toBe("Câmara Municipal de Águeda");
  });

  it("link errado → 400", async () => {
    const res = await app.request("/objects/municipio/0101/links/adjudicou");
    expect(res.status).toBe(400);
  });
});
