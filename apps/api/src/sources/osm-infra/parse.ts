/**
 * Parser PURO (sem IO, import-free) da resposta JSON da Overpass API
 * (OpenStreetMap) para o inventário físico de infraestrutura.
 *
 * Fonte: https://overpass-api.de/api/interpreter  (POST body = Overpass QL).
 *   Query restrita a Portugal: area["ISO3166-1"="PT"][admin_level=2]->.pt;
 *   ( node(area.pt)[amenity~"hospital|police|fire_station|pharmacy"];
 *     node(area.pt)[power=plant];
 *     way (area.pt)[amenity~"hospital|police|fire_station"]; );
 *   out center tags;
 *
 * Cada elemento Overpass é:
 *   - node: { type:"node", id, lat, lon, tags }
 *   - way : { type:"way",  id, center:{lat,lon}, tags }   (graças a `out center`)
 *   - relation: { type:"relation", id, center?, tags }
 *
 * mapOverpassElement() converte UM elemento em InfraPoiRow (ou null se não houver
 * categoria reconhecível). parseOverpass() percorre a resposta completa.
 *
 * Saída: InfraPoiRow[] — uma linha por equipamento físico (POI).
 *   id = "osm:<type>:<id>"; municipality vem de tags addr:city (quando presente);
 *   category é derivada das tags (amenity/power/...).
 */

// ── tipos da resposta Overpass (subconjunto usado) ──────────────────────────
export interface OverpassElement {
  type: string; // "node" | "way" | "relation"
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface OverpassResponse {
  elements?: OverpassElement[];
}

export interface InfraPoiRow {
  id: string; // "osm:<type>:<id>"
  osmType: string; // node | way | relation
  osmId: number;
  category: string; // hospital|police|fire_station|pharmacy|power_plant|school|shelter
  name: string | null;
  municipality: string | null;
  lat: number | null;
  lng: number | null;
  tags: Record<string, string>;
  raw: Record<string, unknown>;
}

/**
 * Deriva a categoria canónica a partir das tags OSM.
 * Devolve null quando nenhuma categoria-alvo corresponde (o elemento é ignorado).
 *
 * Mapeamento:
 *   amenity=hospital      → hospital
 *   amenity=police        → police
 *   amenity=fire_station  → fire_station
 *   amenity=pharmacy      → pharmacy
 *   amenity=school        → school
 *   amenity=shelter       → shelter
 *   power=plant           → power_plant
 *   emergency=shelter     → shelter   (variante)
 */
export function categoryFromTags(tags: Record<string, string>): string | null {
  if (!tags) return null;

  const amenity = tags["amenity"];
  switch (amenity) {
    case "hospital":
      return "hospital";
    case "police":
      return "police";
    case "fire_station":
      return "fire_station";
    case "pharmacy":
      return "pharmacy";
    case "school":
      return "school";
    case "shelter":
      return "shelter";
  }

  if (tags["power"] === "plant") return "power_plant";

  // Abrigos de proteção civil mapeados via emergency=shelter.
  if (tags["emergency"] === "shelter") return "shelter";

  return null;
}

/**
 * Extrai o município das tags. Preferência: addr:city; fallback addr:town,
 * addr:municipality, is_in:municipality (variações no OSM). Devolve null se
 * nenhuma estiver presente.
 */
function municipalityFromTags(tags: Record<string, string>): string | null {
  const candidates = [
    tags["addr:city"],
    tags["addr:town"],
    tags["addr:municipality"],
    tags["is_in:municipality"],
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) return c.trim();
  }
  return null;
}

/** Extrai lat/lng de um elemento (node usa lat/lon; way/relation usam center). */
function coordsOf(el: OverpassElement): { lat: number | null; lng: number | null } {
  if (typeof el.lat === "number" && typeof el.lon === "number") {
    return { lat: el.lat, lng: el.lon };
  }
  if (el.center && typeof el.center.lat === "number" && typeof el.center.lon === "number") {
    return { lat: el.center.lat, lng: el.center.lon };
  }
  return { lat: null, lng: null };
}

/**
 * Converte UM elemento Overpass numa InfraPoiRow.
 * Devolve null quando:
 *   - o elemento não tem tipo/id válidos, ou
 *   - não há categoria-alvo reconhecível nas tags.
 */
export function mapOverpassElement(el: OverpassElement): InfraPoiRow | null {
  if (!el || typeof el.type !== "string" || typeof el.id !== "number") return null;

  const tags = el.tags ?? {};
  const category = categoryFromTags(tags);
  if (!category) return null;

  const { lat, lng } = coordsOf(el);
  const name = typeof tags["name"] === "string" && tags["name"].trim() ? tags["name"].trim() : null;
  const municipality = municipalityFromTags(tags);

  return {
    id: `osm:${el.type}:${el.id}`,
    osmType: el.type,
    osmId: el.id,
    category,
    name,
    municipality,
    lat,
    lng,
    tags,
    raw: {
      source: "overpass-api.de",
      type: el.type,
      id: el.id,
      lat: el.lat ?? el.center?.lat ?? null,
      lon: el.lon ?? el.center?.lon ?? null,
      tags,
    },
  };
}

/**
 * Percorre uma resposta Overpass completa e devolve as linhas mapeadas.
 * Elementos sem categoria-alvo são descartados. Faz dedupe por id (o último
 * elemento vence) — um node e um way podem partilhar tags mas nunca o mesmo id.
 *
 * Aceita tanto o objeto { elements: [...] } como já o array de elementos.
 */
export function parseOverpass(
  resp: OverpassResponse | OverpassElement[] | null | undefined,
): InfraPoiRow[] {
  if (!resp) return [];
  const elements: OverpassElement[] = Array.isArray(resp) ? resp : resp.elements ?? [];
  if (!Array.isArray(elements) || elements.length === 0) return [];

  const byId = new Map<string, InfraPoiRow>();
  for (const el of elements) {
    const row = mapOverpassElement(el);
    if (row) byId.set(row.id, row);
  }
  return [...byId.values()];
}
