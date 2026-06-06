/**
 * Conector OSM Overpass — inventário físico de infraestrutura de Portugal.
 *
 * Fonte: https://overpass-api.de/api/interpreter  (POST body = Overpass QL).
 *   Servidor PARTILHADO e rate-limited → ser educado:
 *     - UMA query por categoria (queries pequenas, não um monólito),
 *     - delay entre queries,
 *     - AbortSignal.timeout(120 s) (Overpass é lento),
 *     - User-Agent identificável,
 *     - NÃO martelar (sem retries agressivos).
 *
 * Recolha restrita a Portugal pela área ISO3166-1=PT (admin_level=2):
 *   [out:json][timeout:120];
 *   area["ISO3166-1"="PT"][admin_level=2]->.pt;
 *   ( node(area.pt)[<seletor>]; way(area.pt)[<seletor>]; );
 *   out center tags;
 *
 * Fluxo (tolerante; um erro numa categoria não interrompe as restantes):
 *   1. Para cada categoria: POST da query → archiveRaw (snapshot do JSON).
 *   2. parseOverpass() — parser puro sobre a resposta.
 *   3. upsertInfraPoi().
 */

import { archiveRaw } from "../../repo/source-files";
import { parseOverpass, type InfraPoiRow } from "./parse";
import { upsertInfraPoi, type InfraPoi } from "../../repo/infrastructure-poi";

const SOURCE = "overpass-api.de";
const ENDPOINT =
  process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";
const TIMEOUT_MS = 120_000; // Overpass é lento
const DELAY_MS = 5_000; // educado: 5 s entre queries no servidor partilhado
const QUERY_TIMEOUT_S = 120; // [timeout:N] dentro do Overpass QL

const DEFAULT_HEADERS = {
  "User-Agent": "MountainOSINT/1.0 (civic-tech; PT public infrastructure inventory)",
  "Content-Type": "application/x-www-form-urlencoded",
  Accept: "application/json",
};

/**
 * Definição de cada categoria-alvo: o(s) seletor(es) Overpass a aplicar.
 * Cada `selectors` é uma lista de filtros que serão expandidos para node+way.
 * (power=plant também ocorre em ways/relations — incluímos node+way.)
 */
interface CategoryQuery {
  category: string;
  selectors: string[]; // ex.: ['["amenity"="hospital"]']
}

const CATEGORIES: CategoryQuery[] = [
  { category: "hospital", selectors: ['["amenity"="hospital"]'] },
  { category: "police", selectors: ['["amenity"="police"]'] },
  { category: "fire_station", selectors: ['["amenity"="fire_station"]'] },
  { category: "pharmacy", selectors: ['["amenity"="pharmacy"]'] },
  { category: "power_plant", selectors: ['["power"="plant"]'] },
  { category: "school", selectors: ['["amenity"="school"]'] },
  { category: "shelter", selectors: ['["amenity"="shelter"]', '["emergency"="shelter"]'] },
];

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Constrói a Overpass QL para uma categoria. node+way para cada seletor,
 * restrito à área de Portugal; `out center tags` devolve o `center` dos ways.
 */
export function buildQuery(selectors: string[]): string {
  const lines = selectors
    .flatMap((sel) => [`  node(area.pt)${sel};`, `  way(area.pt)${sel};`])
    .join("\n");
  return [
    `[out:json][timeout:${QUERY_TIMEOUT_S}];`,
    `area["ISO3166-1"="PT"][admin_level=2]->.pt;`,
    `(`,
    lines,
    `);`,
    `out center tags;`,
  ].join("\n");
}

function toRepoRow(r: InfraPoiRow): InfraPoi {
  return {
    id: r.id,
    osmType: r.osmType,
    osmId: r.osmId,
    category: r.category,
    name: r.name,
    municipality: r.municipality,
    lat: r.lat,
    lng: r.lng,
    tags: r.tags,
    raw: r.raw,
  };
}

export interface IngestOsmInfraResult {
  rows: number;
  categoriesQueried: number; // queries Overpass respondidas com sucesso
  categoriesFailed: number;
  perCategory: Record<string, number>; // POIs parseados por categoria
}

/**
 * Ingestão principal do inventário OSM de infraestrutura.
 *
 * @param opts.categories  subconjunto de categorias a recolher (default: todas).
 *        Útil para correr uma só categoria sem martelar o servidor.
 */
export async function ingestOsmInfra(
  opts: { categories?: string[] } = {},
): Promise<IngestOsmInfraResult> {
  const wanted = opts.categories
    ? CATEGORIES.filter((c) => opts.categories!.includes(c.category))
    : CATEGORIES;

  let categoriesQueried = 0;
  let categoriesFailed = 0;
  const perCategory: Record<string, number> = {};
  const toUpsert: InfraPoi[] = [];

  for (let i = 0; i < wanted.length; i++) {
    const cat = wanted[i];
    // Delay educado ANTES de cada query (exceto a primeira) — não martelar.
    if (i > 0) await sleep(DELAY_MS);

    const query = buildQuery(cat.selectors);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: DEFAULT_HEADERS,
        body: new URLSearchParams({ data: query }).toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        categoriesFailed++;
        console.warn(`[osm-infra] ${cat.category}: HTTP ${res.status}`);
        continue;
      }
      const text = await res.text();

      // Snapshot do JSON cru (independência de terceiros).
      await archiveRaw(
        {
          source: SOURCE,
          kind: "json",
          fileName: `overpass-${cat.category}.json`,
          url: ENDPOINT,
          meta: { category: cat.category, selectors: cat.selectors },
        },
        Buffer.from(text, "utf-8"),
      );

      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        categoriesFailed++;
        console.warn(`[osm-infra] ${cat.category}: resposta não-JSON (rate-limit/HTML?)`);
        continue;
      }

      const parsed = parseOverpass(json as any);
      // A query por seletor pode trazer elementos de outras categorias-alvo
      // (ex.: nada esperado aqui), mas filtramos para a categoria pretendida
      // por segurança — exceto 'shelter' cujos 2 seletores mapeiam ambos a 'shelter'.
      const rowsForCat = parsed.filter((p) => p.category === cat.category);
      perCategory[cat.category] = rowsForCat.length;
      categoriesQueried++;
      console.log(`[osm-infra] ${cat.category}: ${rowsForCat.length} POIs`);
      for (const p of rowsForCat) toUpsert.push(toRepoRow(p));
    } catch (err) {
      categoriesFailed++;
      console.warn(`[osm-infra] ${cat.category} erro:`, (err as any)?.message ?? err);
    }
  }

  let rows = 0;
  if (toUpsert.length > 0) {
    rows = await upsertInfraPoi(toUpsert);
  }

  return { rows, categoriesQueried, categoriesFailed, perCategory };
}
