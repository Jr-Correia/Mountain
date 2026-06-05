import { test, expect, describe, beforeEach } from "bun:test";
import { resetInfrastructurePoi } from "./helpers/db";
import {
  upsertInfraPoi,
  countInfraPoi,
  countInfraPoiByCategory,
  byCategory,
  byMunicipality,
  type InfraPoi,
} from "../src/repo/infrastructure-poi";
import { sql } from "../src/db/client";

const mk = (over: Partial<InfraPoi> = {}): InfraPoi => ({
  id: "osm:node:1256691734",
  osmType: "node",
  osmId: 1256691734,
  category: "fire_station",
  name: "Bombeiros Voluntários de Vidigueira",
  municipality: "Vidigueira",
  lat: 38.2069016,
  lng: -7.8038782,
  tags: { amenity: "fire_station", name: "Bombeiros Voluntários de Vidigueira" },
  raw: { source: "overpass-api.de", type: "node", id: 1256691734 },
  ...over,
});

describe("upsertInfraPoi — round-trip DB", () => {
  beforeEach(async () => {
    await resetInfrastructurePoi();
  });

  test("insere 2 POIs e devolve a contagem", async () => {
    const n = await upsertInfraPoi([
      mk({ id: "osm:node:1", osmId: 1 }),
      mk({ id: "osm:way:2", osmType: "way", osmId: 2, category: "hospital", name: "Hospital X", municipality: "Beja" }),
    ]);
    expect(n).toBe(2);
    expect(await countInfraPoi()).toBe(2);
  });

  test("upsert idempotente — segunda chamada não duplica", async () => {
    const p = mk({ id: "osm:node:idem" });
    await upsertInfraPoi([p]);
    await upsertInfraPoi([p]);
    expect(await countInfraPoi()).toBe(1);
  });

  test("dedupe por id dentro do lote (o último vence)", async () => {
    const n = await upsertInfraPoi([
      mk({ id: "osm:node:dup", name: "Antigo" }),
      mk({ id: "osm:node:dup", name: "Novo" }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT name FROM infrastructure_poi WHERE id = 'osm:node:dup'`;
    expect(row.name).toBe("Novo");
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertInfraPoi([mk({ id: "osm:node:upd", category: "fire_station" })]);
    await upsertInfraPoi([mk({ id: "osm:node:upd", category: "police", name: "Esquadra" })]);
    const [row] = await sql`SELECT category, name FROM infrastructure_poi WHERE id = 'osm:node:upd'`;
    expect(row.category).toBe("police");
    expect(row.name).toBe("Esquadra");
  });

  test("lê de volta todos os campos críticos (incl. tags/raw jsonb, osm_id bigint)", async () => {
    await upsertInfraPoi([mk({ id: "osm:node:full" })]);
    const [row] = await sql`SELECT * FROM infrastructure_poi WHERE id = 'osm:node:full'`;
    expect(row.osm_type).toBe("node");
    expect(Number(row.osm_id)).toBe(1256691734);
    expect(row.category).toBe("fire_station");
    expect(row.name).toBe("Bombeiros Voluntários de Vidigueira");
    expect(row.municipality).toBe("Vidigueira");
    expect(Number(row.lat)).toBeCloseTo(38.2069016, 5);
    expect(Number(row.lng)).toBeCloseTo(-7.8038782, 5);
    expect(row.tags).toMatchObject({ amenity: "fire_station" });
    expect(row.raw).toMatchObject({ source: "overpass-api.de" });
  });

  test("name e municipality nulos são aceites", async () => {
    const n = await upsertInfraPoi([
      mk({ id: "osm:way:nullish", osmType: "way", osmId: 103638377, name: null, municipality: null }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT name, municipality FROM infrastructure_poi WHERE id = 'osm:way:nullish'`;
    expect(row.name).toBeNull();
    expect(row.municipality).toBeNull();
  });

  test("countInfraPoiByCategory agrupa por categoria", async () => {
    await upsertInfraPoi([
      mk({ id: "osm:node:a", category: "fire_station" }),
      mk({ id: "osm:node:b", category: "fire_station" }),
      mk({ id: "osm:node:c", category: "hospital" }),
    ]);
    const counts = await countInfraPoiByCategory();
    expect(counts).toMatchObject({ fire_station: 2, hospital: 1 });
  });

  test("byCategory devolve os POIs de uma categoria", async () => {
    await upsertInfraPoi([
      mk({ id: "osm:node:h1", category: "hospital", name: "Hospital A", municipality: "Beja" }),
      mk({ id: "osm:node:f1", category: "fire_station" }),
    ]);
    const hospitals = await byCategory("hospital");
    expect(hospitals.length).toBe(1);
    expect(hospitals[0].name).toBe("Hospital A");
  });

  test("byMunicipality devolve os POIs do município (case-insensitive)", async () => {
    await upsertInfraPoi([
      mk({ id: "osm:node:m1", municipality: "Beja", category: "hospital", name: "Hospital de Beja" }),
      mk({ id: "osm:node:m2", municipality: "Beja", category: "fire_station", name: "Bombeiros de Beja" }),
      mk({ id: "osm:node:m3", municipality: "Évora", category: "police" }),
    ]);
    const found = await byMunicipality("beja");
    expect(found.length).toBe(2);
    expect(found.map((r) => r.category).sort()).toEqual(["fire_station", "hospital"]);
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertInfraPoi([])).toBe(0);
  });
});
