// Bancada — compor séries tempo×valor seleccionadas pelo utilizador (país ou município).
import { sql } from "../db/client";
import { getGeoSeries, type CountrySerie, type GeoScope } from "../repo/series";
import { correlate } from "./correlate";

export interface WorkbenchFieldRef {
  id: string;
  label: string;
  unit: string | null;
  source: string;
  group: string;
}

export interface WorkbenchMunicipio {
  geocod: string;
  municipio: string;
  distrito: string;
}

const CONTRACT_FIELDS: WorkbenchFieldRef[] = [
  { id: "contracts:total_value", label: "Despesa total em contratos (€/ano)", unit: "€", source: "BASE", group: "Contratos" },
  { id: "contracts:n_contracts", label: "Número de contratos por ano", unit: "contratos", source: "BASE", group: "Contratos" },
];

export type WorkbenchGeo = "pais" | "muni";

/** Campos disponíveis para a bancada. */
export async function listWorkbenchFields(opts: {
  theme?: string;
  q?: string;
  geo?: WorkbenchGeo;
  geocod?: string;
} = {}): Promise<WorkbenchFieldRef[]> {
  const theme = opts.theme?.trim();
  const q = opts.q?.trim().toLowerCase();
  const geo = opts.geo ?? "pais";
  const geocod = opts.geocod?.trim().padStart(4, "0");

  let rows: { id: string; name: string; unit: string | null; source: string; theme: string | null }[];
  if (geo === "muni" && geocod) {
    rows = await sql`
      SELECT DISTINCT i.id, i.name, i.unit, i.source, i.theme
      FROM indicators i
      JOIN indicator_values v ON v.indicator_id = i.id
      WHERE v.region_code = ${geocod} AND v.period_year IS NOT NULL
      ORDER BY coalesce(i.theme, ''), i.name`;
  } else {
    rows = await sql`
      SELECT id, name, unit, source, theme
      FROM indicators
      WHERE geo_level = 'país'
         OR EXISTS (SELECT 1 FROM indicator_values v
                    WHERE v.indicator_id = indicators.id AND v.region_code IN ('PT','1','0'))
      ORDER BY coalesce(theme, ''), name`;
  }

  if (theme) rows = rows.filter((r) => (r.theme ?? "(sem tema)") === theme);
  const inds: WorkbenchFieldRef[] = rows.map((r) => ({
    id: `ind:${r.id}`,
    label: r.name,
    unit: r.unit,
    source: r.source,
    group: r.theme ?? "Estatística",
  }));
  let out = [...CONTRACT_FIELDS, ...inds];
  if (q) out = out.filter((f) => f.label.toLowerCase().includes(q) || f.group.toLowerCase().includes(q) || f.source.toLowerCase().includes(q));
  return out;
}

export async function workbenchThemes(opts: { geo?: WorkbenchGeo; geocod?: string } = {}): Promise<{ theme: string; count: number }[]> {
  const fields = await listWorkbenchFields(opts);
  const counts = new Map<string, number>();
  for (const f of fields) counts.set(f.group, (counts.get(f.group) ?? 0) + 1);
  return [...counts.entries()].map(([theme, count]) => ({ theme, count })).sort((a, b) => b.count - a.count);
}

export async function searchWorkbenchMunicipios(q: string, limit = 25): Promise<WorkbenchMunicipio[]> {
  const ql = q.trim();
  if (!ql) return [];
  const like = `%${ql}%`;
  const geocod = /^\d{1,4}$/.test(ql) ? ql.padStart(4, "0") : null;
  const rows = await sql<{ geocod: string; municipio: string; distrito: string }[]>`
    SELECT geocod, municipio, distrito FROM muni_crosswalk
    WHERE municipio ILIKE ${like}
       ${geocod ? sql`OR geocod = ${geocod}` : sql``}
    ORDER BY municipio
    LIMIT ${limit}`;
  return rows;
}

export interface WorkbenchComposeResult {
  geo: WorkbenchGeo;
  geocod: string | null;
  municipio: string | null;
  series: CountrySerie[];
  aligned: { year: number; [key: string]: number | null }[];
}

function geoScope(geo: WorkbenchGeo, geocod?: string): GeoScope {
  if (geo === "muni") {
    if (!geocod) throw new Error("geocod obrigatório para nível município");
    return { geo: "muni", geocod };
  }
  return { geo: "pais" };
}

/** Alinha séries por ano (união de todos os anos presentes). */
export async function composeWorkbench(
  fieldIds: string[],
  opts: { geo?: WorkbenchGeo; geocod?: string } = {},
): Promise<WorkbenchComposeResult> {
  const geo = opts.geo ?? "pais";
  const scope = geoScope(geo, opts.geocod);
  const geocod = geo === "muni" ? String(opts.geocod).padStart(4, "0") : null;
  let municipio: string | null = null;
  if (geocod) {
    const [row] = await sql`SELECT municipio FROM muni_crosswalk WHERE geocod = ${geocod}`;
    municipio = row?.municipio ?? null;
  }

  const unique = [...new Set(fieldIds)].slice(0, 8);
  const series: CountrySerie[] = [];
  for (const id of unique) {
    const s = await getGeoSeries(id, scope);
    if (s && s.points.length > 0) series.push(s);
  }
  const years = new Set<number>();
  for (const s of series) for (const p of s.points) years.add(p.year);
  const sortedYears = [...years].sort((a, b) => a - b);
  const aligned = sortedYears.map((year) => {
    const row: { year: number; [key: string]: number | null } = { year };
    for (const s of series) {
      const p = s.points.find((pt) => pt.year === year);
      row[s.id] = p?.value ?? null;
    }
    return row;
  });
  return { geo, geocod, municipio, series, aligned };
}

export interface WorkbenchMeshEdge {
  x: string;
  y: string;
  xLabel: string;
  yLabel: string;
  rDiff: number | null;
  verdict: string;
}

export interface WorkbenchMeshResult {
  nodes: { id: string; label: string }[];
  edges: WorkbenchMeshEdge[];
}

/** Correlação entre todos os pares de séries fixadas (malha de relações). */
export async function workbenchMesh(
  fieldIds: string[],
  opts: { geo?: WorkbenchGeo; geocod?: string } = {},
): Promise<WorkbenchMeshResult> {
  const scope = geoScope(opts.geo ?? "pais", opts.geocod);
  const unique = [...new Set(fieldIds)].slice(0, 8);
  const series: CountrySerie[] = [];
  for (const id of unique) {
    const s = await getGeoSeries(id, scope);
    if (s && s.points.length > 0) series.push(s);
  }
  const edges: WorkbenchMeshEdge[] = [];
  for (let i = 0; i < series.length; i++) {
    for (let j = i + 1; j < series.length; j++) {
      const a = series[i]!;
      const b = series[j]!;
      const r = correlate(
        { id: a.id, label: a.label, points: a.points },
        { id: b.id, label: b.label, points: b.points },
      );
      edges.push({
        x: a.id, y: b.id, xLabel: a.label, yLabel: b.label,
        rDiff: r.rDiff, verdict: r.verdict,
      });
    }
  }
  return { nodes: series.map((s) => ({ id: s.id, label: s.label })), edges };
}
