/**
 * Testes do parser PURO da Overpass API (OSM) — inventário de infraestrutura.
 *
 * Fonte: https://overpass-api.de/api/interpreter (POST body = Overpass QL).
 *
 * Fixture REAL capturada por uma query live (fire_station no distrito de Beja,
 * area["name"="Beja"][admin_level=6]): osm-infra-firestations-beja-sample.json
 *   → 18 elementos: 14 ways (com `center`, via `out center`) + 4 nodes.
 *   Todos amenity=fire_station. Alguns têm addr:city (município), outros não.
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  parseOverpass,
  mapOverpassElement,
  categoryFromTags,
  type OverpassResponse,
  type OverpassElement,
} from "../src/sources/osm-infra/parse";

const FIX = (name: string) =>
  JSON.parse(readFileSync(join(import.meta.dir, "fixtures", name), "utf-8")) as OverpassResponse;

const beja = FIX("osm-infra-firestations-beja-sample.json");

describe("parseOverpass — fixture real (fire_station, Beja)", () => {
  const rows = parseOverpass(beja);

  it("mapeia os 18 elementos (todos fire_station)", () => {
    expect(rows.length).toBe(18);
    expect(rows.every((r) => r.category === "fire_station")).toBe(true);
  });

  it("distingue node e way no osm_type / id", () => {
    const nodes = rows.filter((r) => r.osmType === "node");
    const ways = rows.filter((r) => r.osmType === "way");
    expect(nodes.length).toBe(4);
    expect(ways.length).toBe(14);
  });

  it("compõe o id determinístico 'osm:<type>:<id>'", () => {
    const node = rows.find((r) => r.osmId === 1256691734);
    expect(node?.id).toBe("osm:node:1256691734");
    const way = rows.find((r) => r.osmId === 235686084);
    expect(way?.id).toBe("osm:way:235686084");
  });

  it("usa lat/lon do node directamente", () => {
    const node = rows.find((r) => r.osmId === 1256691734)!;
    expect(node.lat).toBeCloseTo(38.2069016, 5);
    expect(node.lng).toBeCloseTo(-7.8038782, 5);
    expect(node.name).toBe("Bombeiros Voluntários de Vidigueira");
    expect(node.municipality).toBe("Vidigueira"); // de addr:city
  });

  it("usa o `center` dos ways como lat/lng", () => {
    // way 235686084 (Bombeiros Voluntários de Beja) center 38.0097796,-7.8650917
    const way = rows.find((r) => r.osmId === 235686084)!;
    expect(way.lat).toBeCloseTo(38.0097796, 5);
    expect(way.lng).toBeCloseTo(-7.8650917, 5);
    expect(way.name).toBe("Bombeiros Voluntários de Beja");
    expect(way.municipality).toBe("Beja"); // de addr:city
  });

  it("name é null quando a tag name está ausente (way 103638377)", () => {
    const way = rows.find((r) => r.osmId === 103638377)!;
    expect(way.name).toBeNull();
  });

  it("municipality é null quando não há addr:city", () => {
    // node 1615188108 (Serpa) só tem amenity+name, sem addr:city
    const node = rows.find((r) => r.osmId === 1615188108)!;
    expect(node.municipality).toBeNull();
  });

  it("preserva as tags OSM e o raw do elemento", () => {
    const node = rows.find((r) => r.osmId === 1256691734)!;
    expect(node.tags["amenity"]).toBe("fire_station");
    expect(node.tags["website"]).toBe("http://bvvidigueira.pt");
    expect(node.raw).toMatchObject({ source: "overpass-api.de", type: "node", id: 1256691734 });
  });

  it("conta 7 municípios distintos com addr:city presente", () => {
    const munis = new Set(rows.map((r) => r.municipality).filter(Boolean));
    // Vidigueira, Alvito, Beja, Mértola, Ourique, Aljustrel, Vila Nova de Milfontes
    expect(munis.size).toBe(7);
  });
});

describe("categoryFromTags — mapeamento de categorias", () => {
  it("amenity → categoria canónica", () => {
    expect(categoryFromTags({ amenity: "hospital" })).toBe("hospital");
    expect(categoryFromTags({ amenity: "police" })).toBe("police");
    expect(categoryFromTags({ amenity: "fire_station" })).toBe("fire_station");
    expect(categoryFromTags({ amenity: "pharmacy" })).toBe("pharmacy");
    expect(categoryFromTags({ amenity: "school" })).toBe("school");
    expect(categoryFromTags({ amenity: "shelter" })).toBe("shelter");
  });

  it("power=plant → power_plant", () => {
    expect(categoryFromTags({ power: "plant", "plant:source": "wind" })).toBe("power_plant");
  });

  it("emergency=shelter → shelter (variante)", () => {
    expect(categoryFromTags({ emergency: "shelter" })).toBe("shelter");
  });

  it("devolve null para tags sem categoria-alvo", () => {
    expect(categoryFromTags({ amenity: "restaurant" })).toBeNull();
    expect(categoryFromTags({})).toBeNull();
  });
});

describe("mapOverpassElement — casos isolados", () => {
  it("mapeia um power=plant (way com center, sem addr:city)", () => {
    const el: OverpassElement = {
      type: "way",
      id: 99887766,
      center: { lat: 41.5, lon: -8.2 },
      tags: { power: "plant", name: "Central Hidroelétrica X", "plant:source": "hydro" },
    };
    const row = mapOverpassElement(el)!;
    expect(row.id).toBe("osm:way:99887766");
    expect(row.category).toBe("power_plant");
    expect(row.name).toBe("Central Hidroelétrica X");
    expect(row.lat).toBe(41.5);
    expect(row.lng).toBe(-8.2);
    expect(row.municipality).toBeNull();
  });

  it("devolve null para elemento sem categoria-alvo", () => {
    expect(
      mapOverpassElement({ type: "node", id: 1, lat: 0, lon: 0, tags: { amenity: "cafe" } }),
    ).toBeNull();
  });

  it("devolve null para elemento inválido (sem id/type)", () => {
    expect(mapOverpassElement({} as any)).toBeNull();
    expect(mapOverpassElement({ type: "node" } as any)).toBeNull();
  });
});

describe("parseOverpass — robustez", () => {
  it("devolve [] para resposta vazia / nula", () => {
    expect(parseOverpass(null)).toEqual([]);
    expect(parseOverpass(undefined)).toEqual([]);
    expect(parseOverpass({})).toEqual([]);
    expect(parseOverpass({ elements: [] })).toEqual([]);
  });

  it("aceita tanto { elements } como o array directo", () => {
    const arr: OverpassElement[] = [
      { type: "node", id: 5, lat: 1, lon: 2, tags: { amenity: "pharmacy", name: "Farmácia Y" } },
    ];
    expect(parseOverpass(arr).length).toBe(1);
    expect(parseOverpass({ elements: arr }).length).toBe(1);
  });

  it("faz dedupe por id (mesmo elemento repetido)", () => {
    const el: OverpassElement = { type: "node", id: 7, lat: 0, lon: 0, tags: { amenity: "police" } };
    expect(parseOverpass({ elements: [el, el] }).length).toBe(1);
  });
});
