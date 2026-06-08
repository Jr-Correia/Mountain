// Adaptador: projeta indicadores e contratos numa CountrySerie (tempo×valor).
import { sql } from "../db/client";
import { byGeocod } from "./muni-crosswalk";

export interface CountrySerie {
  id: string;
  label: string;
  unit: string | null;
  source: string;
  points: { year: number; value: number }[];
  span: { from: number | null; to: number | null };
}

const CONTRACT_SERIES: Record<string, { label: string; col: "total_value" | "n_contracts"; unit: string }> = {
  "contracts:total_value": { label: "Despesa total em contratos (€/ano)", col: "total_value", unit: "€" },
  "contracts:n_contracts": { label: "Número de contratos por ano", col: "n_contracts", unit: "contratos" },
};

async function countryIndicators(): Promise<{ id: string; name: string; unit: string | null; source: string }[]> {
  const rows = await sql`
    SELECT DISTINCT i.id, i.name, i.unit, i.source
    FROM indicators i
    WHERE i.geo_level = 'país'
       OR EXISTS (SELECT 1 FROM indicator_values v
                  WHERE v.indicator_id = i.id AND v.region_code IN ('PT','1','0'))
    ORDER BY i.source, i.name`;
  return rows as { id: string; name: string; unit: string | null; source: string }[];
}

export async function listCountrySeries(): Promise<CountrySerie[]> {
  const out: CountrySerie[] = [];
  for (const key of Object.keys(CONTRACT_SERIES)) {
    const s = await getCountrySeries(key);
    if (s) out.push(s);
  }
  for (const ind of await countryIndicators()) {
    out.push({ id: `ind:${ind.id}`, label: ind.name, unit: ind.unit, source: ind.source, points: [], span: { from: null, to: null } });
  }
  return out;
}

async function contractSeriesRows(col: "total_value" | "n_contracts") {
  if (col === "total_value") {
    return sql`
      SELECT period_year, total_value::float8 AS value
      FROM mv_series_contracts WHERE period_year IS NOT NULL ORDER BY period_year`;
  }
  return sql`
    SELECT period_year, n_contracts::float8 AS value
    FROM mv_series_contracts WHERE period_year IS NOT NULL ORDER BY period_year`;
}

export type GeoScope = { geo: "pais" } | { geo: "muni"; geocod: string };

export async function getGeoSeries(id: string, scope: GeoScope): Promise<CountrySerie | null> {
  if (scope.geo === "pais") return getCountrySeries(id);
  return getMuniSeries(id, scope.geocod);
}

const NATIONAL_CODES = ["PT", "1", "0", "00"];
const CAT_RANK: Record<string, number> = { "": 0, HM: 1, TOTAL: 2, T: 3, H: 4, M: 5 };

function catLabel(category: string): string {
  if (!category) return "total";
  if (category === "HM") return "ambos sexos";
  if (category === "H") return "homens";
  if (category === "M") return "mulheres";
  return category;
}

function regionLabel(code: string): string {
  if (NATIONAL_CODES.includes(code)) return "Portugal";
  return code;
}

function sliceSuffix(regionCode: string, category: string): string {
  if (!category && NATIONAL_CODES.includes(regionCode)) return "";
  return ` (${regionLabel(regionCode)} · ${catLabel(category)})`;
}

async function bestSlice(
  indId: string,
  regionCodes: string[],
): Promise<{ region_code: string; category: string } | null> {
  const rows = await sql<{ region_code: string; category: string; years: number }[]>`
    SELECT region_code, category,
           count(DISTINCT period_year) FILTER (WHERE value IS NOT NULL AND period_year IS NOT NULL)::int AS years
    FROM indicator_values
    WHERE indicator_id = ${indId} AND value IS NOT NULL AND period_year IS NOT NULL
      AND region_code = ANY(${regionCodes})
    GROUP BY 1, 2
    HAVING count(DISTINCT period_year) > 0`;
  if (rows.length === 0) return null;
  rows.sort((a, b) => {
    const ra = NATIONAL_CODES.indexOf(a.region_code);
    const rb = NATIONAL_CODES.indexOf(b.region_code);
    const rA = ra >= 0 ? ra : 100;
    const rB = rb >= 0 ? rb : 100;
    if (rA !== rB) return rA - rB;
    const cA = CAT_RANK[a.category] ?? 50;
    const cB = CAT_RANK[b.category] ?? 50;
    if (cA !== cB) return cA - cB;
    return b.years - a.years;
  });
  const top = rows[0]!;
  return { region_code: top.region_code, category: top.category };
}

async function indicatorPoints(
  indId: string,
  regionCodes: string[],
): Promise<{ points: { year: number; value: number }[]; region_code: string; category: string } | null> {
  let slice = await bestSlice(indId, regionCodes);
  if (!slice) {
    const [fallback] = await sql<{ region_code: string; category: string }[]>`
      SELECT region_code, category
      FROM indicator_values
      WHERE indicator_id = ${indId} AND value IS NOT NULL AND period_year IS NOT NULL
      GROUP BY 1, 2
      ORDER BY count(DISTINCT period_year) DESC
      LIMIT 1`;
    slice = fallback ?? null;
  }
  if (!slice) return null;

  const rows = await sql`
    SELECT period_year, value::float8 AS value
    FROM indicator_values
    WHERE indicator_id = ${indId}
      AND region_code = ${slice.region_code}
      AND category = ${slice.category}
      AND value IS NOT NULL AND period_year IS NOT NULL
    ORDER BY period_year`;
  const points = rows.map((r) => ({ year: Number(r.period_year), value: Number(r.value) }));
  if (points.length === 0) return null;
  return { points, region_code: slice.region_code, category: slice.category };
}

async function getMuniSeries(id: string, geocod: string): Promise<CountrySerie | null> {
  const g = String(geocod).trim().padStart(4, "0");
  const cross = await byGeocod(g);
  const suffix = cross ? ` (${cross.municipio})` : "";

  if (id in CONTRACT_SERIES) {
    const { label, col, unit } = CONTRACT_SERIES[id]!;
    const rows = col === "total_value"
      ? await sql`SELECT period_year, total_value::float8 AS value FROM mv_series_contracts_muni WHERE geocod = ${g} AND period_year IS NOT NULL ORDER BY period_year`
      : await sql`SELECT period_year, n_contracts::float8 AS value FROM mv_series_contracts_muni WHERE geocod = ${g} AND period_year IS NOT NULL ORDER BY period_year`;
    const points = rows.map((r) => ({ year: Number(r.period_year), value: Number(r.value) }));
    return { id, label: label + suffix, unit, source: "BASE", points, span: spanOf(points) };
  }
  if (id.startsWith("ind:")) {
    const indId = id.slice(4);
    const [ind] = await sql`SELECT id, name, unit, source FROM indicators WHERE id = ${indId}`;
    if (!ind) return null;
    let resolved = await indicatorPoints(indId, [g]);
    if (!resolved && cross) {
      const byName = await sql<{ region_code: string }[]>`
        SELECT DISTINCT region_code FROM indicator_values
        WHERE indicator_id = ${indId} AND region ILIKE ${cross.municipio} LIMIT 5`;
      if (byName.length) resolved = await indicatorPoints(indId, byName.map((r) => r.region_code));
    }
    if (!resolved) return { id, label: ind.name + suffix, unit: ind.unit, source: ind.source, points: [], span: spanOf([]) };
    const sl = sliceSuffix(resolved.region_code, resolved.category);
    return {
      id, label: ind.name + sl + suffix, unit: ind.unit, source: ind.source,
      points: resolved.points, span: spanOf(resolved.points),
    };
  }
  return null;
}

export async function getCountrySeries(id: string): Promise<CountrySerie | null> {
  if (id in CONTRACT_SERIES) {
    const { label, col, unit } = CONTRACT_SERIES[id]!;
    const rows = await contractSeriesRows(col);
    const points = rows.map((r) => ({ year: Number(r.period_year), value: Number(r.value) }));
    return { id, label, unit, source: "BASE", points, span: spanOf(points) };
  }
  if (id.startsWith("ind:")) {
    const indId = id.slice(4);
    const [ind] = await sql`SELECT id, name, unit, source FROM indicators WHERE id = ${indId}`;
    if (!ind) return null;
    const resolved = await indicatorPoints(indId, NATIONAL_CODES);
    if (!resolved) return { id, label: ind.name, unit: ind.unit, source: ind.source, points: [], span: spanOf([]) };
    const sl = sliceSuffix(resolved.region_code, resolved.category);
    return {
      id, label: ind.name + sl, unit: ind.unit, source: ind.source,
      points: resolved.points, span: spanOf(resolved.points),
    };
  }
  return null;
}

function spanOf(points: { year: number }[]): { from: number | null; to: number | null } {
  if (points.length === 0) return { from: null, to: null };
  return { from: points[0]!.year, to: points[points.length - 1]!.year };
}
