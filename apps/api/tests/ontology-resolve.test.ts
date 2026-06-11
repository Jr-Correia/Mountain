// Resolvers da ontologia (Foundry SP1): listObjects (filtros allowlist + keyset
// + search), getObject (props explícitas + counts/buckets/previews) e listLinked
// (ambas as direções). Seeds com NIFs/geocods cruzados sobre a DB de teste.
import { beforeAll, describe, expect, it } from "bun:test";
import { sql } from "../src/db/client";
import { cacheInvalidateAll } from "../src/cache";
import { listObjects, getObject, listLinked } from "../src/ontology/resolve";

// ── seeds ───────────────────────────────────────────────────────────────────
// 2 municípios; 2 entidades (1 com NIF, 1 sem); 30 contratos no geocod 0101
// (anos/valores variados, 3 sem publication_date → testa NULLS LAST no keyset)
// + 1 contrato sem geocod ('').
async function seed() {
  await sql`TRUNCATE contracts`;
  await sql`TRUNCATE entities`;
  await sql`DELETE FROM muni_crosswalk`;

  await sql`INSERT INTO muni_crosswalk ${sql([
    { geocod: "0101", municipio: "Águeda", distrito: "Aveiro", nuts3: "Região de Aveiro", nuts2: "Centro", raw: sql.json({}) },
    { geocod: "1106", municipio: "Lisboa", distrito: "Lisboa", nuts3: "A.M. Lisboa", nuts2: "Lisboa", raw: sql.json({}) },
  ])}`;

  await sql`INSERT INTO entities ${sql([
    {
      id: "nif:500000001", nif: "500000001", name: "Câmara Municipal de Águeda",
      num_contracts: 27, as_authority_count: 27, as_authority_value: 999999,
      as_contractor_count: 0, as_contractor_value: 0, source: "test", raw: sql.json({}),
    },
    {
      id: "name:fornecedor-sa", nif: null, name: "Fornecedor SA (sem NIF)",
      num_contracts: 27, as_authority_count: 0, as_authority_value: 0,
      as_contractor_count: 27, as_contractor_value: 555555, source: "test", raw: sql.json({}),
    },
  ])}`;

  const rows: any[] = [];
  for (let i = 0; i < 30; i++) {
    rows.push({
      id: `c${String(i).padStart(3, "0")}`,
      source: "test",
      publication_date: i < 3 ? null : `20${10 + (i % 15)}-0${(i % 9) + 1}-15`,
      contract_type: i % 2 === 0 ? "Aquisição de serviços" : "Empreitada",
      procedure_type: i % 3 === 0 ? "Ajuste Direto" : "Concurso público",
      contracting_authority: "Câmara Municipal de Águeda",
      contracting_authority_nif: "500000001",
      contractor: "Fornecedor SA",
      contractor_nif: null,
      object_description: `Obra número ${i} em Águeda`,
      cpv: "45000000-7 - Construção",
      value_eur: 1000 * (i + 1),
      execution_location: "Portugal, Aveiro, Águeda",
      geocod: "0101",
      raw: sql.json({ i }),
    });
  }
  rows.push({
    id: "c-sem-geo", source: "test", publication_date: "2020-01-01",
    contract_type: "Aquisição de serviços", procedure_type: "Ajuste Direto",
    contracting_authority: "Câmara Municipal de Águeda", contracting_authority_nif: "500000001",
    contractor: "Outro", contractor_nif: null, object_description: "Sem geocodificação",
    cpv: null, value_eur: 50, execution_location: null, geocod: "",
    raw: sql.json({}),
  });
  await sql`INSERT INTO contracts ${sql(rows)}`;
  await sql`REFRESH MATERIALIZED VIEW mv_series_contracts_muni`;
  await sql`ANALYZE contracts`;
  await cacheInvalidateAll();
}

beforeAll(seed);

// ── listObjects ─────────────────────────────────────────────────────────────
describe("listObjects", () => {
  it("lista com sort por omissão e devolve título/subtítulo", async () => {
    const r = await listObjects("municipio", {});
    expect(r.items.length).toBe(2);
    expect(r.items[0]!.title).toBe("Águeda"); // asc por municipio
    expect(r.items[0]!.subtitle).toBe("Aveiro");
  });

  it("filtro eq + in funcionam e são parametrizados", async () => {
    const eq = await listObjects("contrato", { filters: [{ prop: "procedureType", op: "eq", value: "Ajuste Direto" }] });
    expect(eq.items.length).toBeGreaterThan(0);
    const inOp = await listObjects("municipio", { filters: [{ prop: "geocod", op: "in", value: "0101,1106" }] });
    expect(inOp.items.length).toBe(2);
  });

  it("filtro gte/lte em número", async () => {
    const r = await listObjects("contrato", {
      filters: [
        { prop: "valueEur", op: "gte", value: "29000" },
        { prop: "valueEur", op: "lte", value: "30000" },
      ],
    });
    expect(r.items.length).toBe(2); // 29 000 e 30 000
  });

  it("like é escapado (wildcards do utilizador ficam literais)", async () => {
    const r = await listObjects("municipio", { filters: [{ prop: "municipio", op: "like", value: "%gued%" }] });
    expect(r.items.length).toBe(0); // '%' literal não existe no nome
    const ok = await listObjects("municipio", { filters: [{ prop: "municipio", op: "like", value: "gued" }] });
    expect(ok.items.length).toBe(1);
  });

  it("filtro fora da allowlist → erro com lista de válidos", async () => {
    await expect(
      listObjects("contrato", { filters: [{ prop: "raw", op: "eq", value: "x" }] }),
    ).rejects.toThrow(/filtráveis/);
    await expect(
      listObjects("contrato", { filters: [{ prop: "procedureType", op: "gte", value: "x" }] }),
    ).rejects.toThrow(/operador/i);
  });

  it("tipo desconhecido → erro", async () => {
    await expect(listObjects("nao-existe", {})).rejects.toThrow(/tipo/);
  });

  it("keyset: páginas estáveis, sem repetidos, NULLS LAST no fim", async () => {
    const seen = new Set<string>();
    let cursor: string | undefined;
    let pages = 0;
    let lastBatchHadNullDates = false;
    for (;;) {
      const r = await listObjects("contrato", { limit: 12, cursor });
      pages++;
      for (const it of r.items) {
        expect(seen.has(it.id)).toBe(false); // sem duplicados entre páginas
        seen.add(it.id);
      }
      lastBatchHadNullDates = r.items.some((it: any) => it.props.publicationDate == null);
      if (!r.nextCursor) break;
      cursor = r.nextCursor;
    }
    expect(seen.size).toBe(31); // 30 + o sem-geocod
    expect(pages).toBe(3);
    expect(lastBatchHadNullDates).toBe(true); // os null vêm na última página (NULLS LAST)
  });

  it("search por termo usa a cláusula do tipo", async () => {
    const r = await listObjects("entidade", { q: "Águeda" });
    expect(r.items.length).toBe(1);
    expect(r.items[0]!.title).toContain("Águeda");
  });

  it("limit é capado a 100", async () => {
    const r = await listObjects("contrato", { limit: 5000 });
    expect(r.items.length).toBeLessThanOrEqual(100);
  });
});

// ── getObject ───────────────────────────────────────────────────────────────
describe("getObject", () => {
  it("entidade: props explícitas + counts pré-computados nos links", async () => {
    const o = await getObject("entidade", "nif:500000001");
    expect(o).not.toBeNull();
    expect(o!.object.title).toBe("Câmara Municipal de Águeda");
    const adj = o!.links.find((l) => l.id === "adjudicou")!;
    expect(adj.direction).toBe("one→many");
    expect(adj.count).toBe(27); // precomputed, NUNCA count(*) live
    const forn = o!.links.find((l) => l.id === "forneceu")!;
    expect(forn.count).toBe(0);
  });

  it("entidade sem NIF: count existe mas nota de cobertura presente", async () => {
    const o = await getObject("entidade", "name:fornecedor-sa");
    const adj = o!.links.find((l) => l.id === "adjudicou")!;
    expect(adj.coverage).toMatch(/NIF/);
  });

  it("município: count + buckets vindos da matview", async () => {
    const o = await getObject("municipio", "0101");
    const loc = o!.links.find((l) => l.id === "localizado-em")!;
    expect(loc.count).toBe(27); // 30 - 3 sem publication_date (fora da MV)
    expect(loc.buckets!.length).toBeGreaterThan(3);
    const total = loc.buckets!.reduce((s, b) => s + b.n, 0);
    expect(total).toBe(27);
  });

  it("contrato: previews toOne (adjudicante, município); fornecedor sem NIF → preview null", async () => {
    const o = await getObject("contrato", "c004");
    const adj = o!.links.find((l) => l.id === "adjudicou")!;
    expect(adj.direction).toBe("many→one");
    expect(adj.preview?.[0]?.title).toBe("Câmara Municipal de Águeda");
    const loc = o!.links.find((l) => l.id === "localizado-em")!;
    expect(loc.preview?.[0]?.title).toBe("Águeda");
    const forn = o!.links.find((l) => l.id === "forneceu")!;
    expect(forn.preview).toBeNull(); // contractor_nif null → sem match, honesto
  });

  it("id inexistente → null", async () => {
    expect(await getObject("municipio", "9999")).toBeNull();
  });
});

// ── listLinked ──────────────────────────────────────────────────────────────
describe("listLinked", () => {
  it("município → contratos (one-side), paginado e a excluir sentinela ''", async () => {
    const p1 = await listLinked("municipio", "0101", "localizado-em", { limit: 20 });
    expect(p1.items.length).toBe(20);
    const p2 = await listLinked("municipio", "0101", "localizado-em", { limit: 20, cursor: p1.nextCursor! });
    expect(p1.items.length + p2.items.length).toBe(30); // c-sem-geo ('') excluído
    expect(p2.nextCursor).toBeUndefined();
  });

  it("filtro year corta por ano", async () => {
    const all = await listLinked("municipio", "0101", "localizado-em", { limit: 100 });
    const years = new Set(all.items.map((i: any) => String(i.props.publicationDate ?? "").slice(0, 4)));
    const someYear = [...years].find((y) => y.startsWith("20"))!;
    const filtered = await listLinked("municipio", "0101", "localizado-em", { limit: 100, year: Number(someYear) });
    expect(filtered.items.length).toBeGreaterThan(0);
    expect(filtered.items.every((i: any) => String(i.props.publicationDate).startsWith(someYear))).toBe(true);
  });

  it("contrato → adjudicante (many-side) devolve o one como item único", async () => {
    const r = await listLinked("contrato", "c004", "adjudicou", {});
    expect(r.items.length).toBe(1);
    expect(r.items[0]!.title).toBe("Câmara Municipal de Águeda");
    expect(r.nextCursor).toBeUndefined();
  });

  it("entidade → contratos adjudicados (one-side por NIF)", async () => {
    const r = await listLinked("entidade", "nif:500000001", "adjudicou", { limit: 100 });
    expect(r.items.length).toBe(31); // inclui o c-sem-geo (link é por NIF, não geocod)
  });

  it("link que não pertence ao tipo → erro", async () => {
    await expect(listLinked("municipio", "0101", "adjudicou", {})).rejects.toThrow(/link/);
  });
});
