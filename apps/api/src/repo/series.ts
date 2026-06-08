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
    let rows = await sql`
      SELECT period_year, value::float8 AS value
      FROM indicator_values
      WHERE indicator_id = ${indId} AND region_code = ${g} AND value IS NOT NULL
        AND category = '' AND period_year IS NOT NULL
      ORDER BY period_year`;
    if (rows.length === 0 && cross) {
      rows = await sql`
        SELECT period_year, value::float8 AS value
        FROM indicator_values
        WHERE indicator_id = ${indId} AND region ILIKE ${cross.municipio} AND value IS NOT NULL
          AND category = '' AND period_year IS NOT NULL
        ORDER BY period_year`;
    }
    const points = rows.map((r) => ({ year: Number(r.period_year), value: Number(r.value) }));
    return { id, label: ind.name + suffix, unit: ind.unit, source: ind.source, points, span: spanOf(points) };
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
    const rows = await sql`
      SELECT period_year, value::float8 AS value
      FROM indicator_values
      WHERE indicator_id = ${indId} AND region_code IN ('PT','1','0') AND value IS NOT NULL
        AND category = '' AND period_year IS NOT NULL
      ORDER BY period_year`;
    const points = rows.map((r) => ({ year: Number(r.period_year), value: Number(r.value) }));
    return { id, label: ind.name, unit: ind.unit, source: ind.source, points, span: spanOf(points) };
  }
  return null;
}

function spanOf(points: { year: number }[]): { from: number | null; to: number | null } {
  if (points.length === 0) return { from: null, to: null };
  return { from: points[0]!.year, to: points[points.length - 1]!.year };
}
