// Bancada — compor séries país×ano seleccionadas pelo utilizador.
import { sql } from "../db/client";
import { getCountrySeries, type CountrySerie } from "../repo/series";

export interface WorkbenchFieldRef {
  id: string;
  label: string;
  unit: string | null;
  source: string;
  group: string;
}

const CONTRACT_FIELDS: WorkbenchFieldRef[] = [
  { id: "contracts:total_value", label: "Despesa total em contratos (€/ano)", unit: "€", source: "BASE", group: "Contratos" },
  { id: "contracts:n_contracts", label: "Número de contratos por ano", unit: "contratos", source: "BASE", group: "Contratos" },
];

/** Campos disponíveis para a bancada (séries país×ano). */
export async function listWorkbenchFields(opts: { theme?: string; q?: string } = {}): Promise<WorkbenchFieldRef[]> {
  const theme = opts.theme?.trim();
  const q = opts.q?.trim().toLowerCase();
  let rows = await sql<{ id: string; name: string; unit: string | null; source: string; theme: string | null }[]>`
    SELECT id, name, unit, source, theme
    FROM indicators
    WHERE geo_level = 'país'
       OR EXISTS (SELECT 1 FROM indicator_values v
                  WHERE v.indicator_id = indicators.id AND v.region_code IN ('PT','1','0'))
    ORDER BY coalesce(theme, ''), name`;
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

export async function workbenchThemes(): Promise<{ theme: string; count: number }[]> {
  const rows = await sql<{ theme: string; n: number }[]>`
    SELECT coalesce(nullif(btrim(theme), ''), '(sem tema)') AS theme, count(*)::int AS n
    FROM indicators
    WHERE geo_level = 'país'
       OR EXISTS (SELECT 1 FROM indicator_values v
                  WHERE v.indicator_id = indicators.id AND v.region_code IN ('PT','1','0'))
    GROUP BY 1 ORDER BY n DESC`;
  return [{ theme: "Contratos", count: CONTRACT_FIELDS.length }, ...rows.map((r) => ({ theme: r.theme, count: r.n }))];
}

export interface WorkbenchComposeResult {
  series: CountrySerie[];
  aligned: { year: number; [key: string]: number | null }[];
}

/** Alinha séries por ano (união de todos os anos presentes). */
export async function composeWorkbench(fieldIds: string[]): Promise<WorkbenchComposeResult> {
  const unique = [...new Set(fieldIds)].slice(0, 8);
  const series: CountrySerie[] = [];
  for (const id of unique) {
    const s = await getCountrySeries(id);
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
  return { series, aligned };
}
