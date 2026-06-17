// Adaptador: projeta indicadores e contratos numa CountrySerie (tempo×valor).
import { sql } from "../db/client";
import { byGeocod } from "./muni-crosswalk";
import { muniSliceForIndicator, regionCodesForMuni } from "./muni-region-codes";
import { parseFieldId, indicatorIdFromField } from "./field-id";
import { familyMembersForIndicator, indicatorDisplayLabel, indicatorFamilyLabel } from "./indicator-families";
import { censusCategoriesMatch } from "./census-category";
import {
  listIndicatorSlices, listFamilyIndicatorSlices, sliceLabel, catLabel, regionLabel, categoryRank,
} from "./indicator-slices";
import type { GeoScope } from "./geo-scope";

export type { GeoScope } from "./geo-scope";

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

const NATIONAL_CODES = ["PT", "1", "0", "00"];

async function countryIndicators(opts: { q?: string; limit?: number } = {}): Promise<{ id: string; name: string; unit: string | null; source: string }[]> {
  const q = opts.q?.trim();
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const rows = await sql`
    SELECT DISTINCT i.id, i.name, i.unit, i.source
    FROM indicators i
    WHERE (i.geo_level = 'país'
       OR EXISTS (SELECT 1 FROM indicator_values v
                  WHERE v.indicator_id = i.id AND v.region_code IN ('PT','1','0')))
      ${q ? sql`AND (i.name ILIKE ${"%" + q + "%"} OR i.source ILIKE ${"%" + q + "%"})` : sql``}
    ORDER BY i.source, i.name
    LIMIT ${limit}`;
  return rows as { id: string; name: string; unit: string | null; source: string }[];
}

export async function listCountrySeries(opts: { q?: string; limit?: number } = {}): Promise<CountrySerie[]> {
  const out: CountrySerie[] = [];
  const q = opts.q?.trim().toLowerCase();
  const contractKeys = Object.keys(CONTRACT_SERIES).filter((key) => {
    if (!q) return true;
    const m = CONTRACT_SERIES[key]!;
    return key.includes(q) || m.label.toLowerCase().includes(q);
  });
  for (const key of contractKeys) {
    const s = await getCountrySeries(key);
    if (s) out.push(s);
  }
  const indLimit = Math.max((opts.limit ?? 40) - out.length, 0);
  if (indLimit > 0) {
    for (const ind of await countryIndicators({ q: opts.q, limit: indLimit })) {
      out.push({ id: `ind:${ind.id}`, label: ind.name, unit: ind.unit, source: ind.source, points: [], span: { from: null, to: null } });
    }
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

export async function getGeoSeries(id: string, scope: GeoScope): Promise<CountrySerie | null> {
  if (scope.geo === "pais") return getCountrySeries(id);
  return getMuniSeries(id, scope.geocod);
}

function sliceSuffix(regionCode: string, category: string): string {
  if (!category && NATIONAL_CODES.includes(regionCode)) return "";
  return ` (${sliceLabel(regionCode, category)})`;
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
    const cA = categoryRank(a.category);
    const cB = categoryRank(b.category);
    if (cA !== cB) return cA - cB;
    return b.years - a.years;
  });
  const top = rows[0]!;
  return { region_code: top.region_code, category: top.category };
}

async function pointsAtSlice(
  indId: string,
  region_code: string,
  category: string | null | undefined,
): Promise<{ year: number; value: number }[]> {
  const cat = category ?? "";
  const rows = await sql`
    SELECT period_year, value::float8 AS value
    FROM indicator_values
    WHERE indicator_id = ${indId}
      AND region_code = ${region_code}
      AND category = ${cat}
      AND value IS NOT NULL AND period_year IS NOT NULL
    ORDER BY period_year`;
  return rows.map((r) => ({ year: Number(r.period_year), value: Number(r.value) }));
}

async function indicatorPoints(
  indId: string,
  regionCodes: string[],
  explicit?: { region: string; category: string },
  opts: { localOnly?: boolean } = {},
): Promise<{ points: { year: number; value: number }[]; region_code: string; category: string } | null> {
  if (explicit) {
    const points = await pointsAtSlice(indId, explicit.region, explicit.category);
    if (points.length > 0) return { points, region_code: explicit.region, category: explicit.category };
  }
  const slice = await bestSlice(indId, regionCodes);
  if (!slice && !opts.localOnly) {
    const [fallback] = await sql<{ region_code: string; category: string }[]>`
      SELECT region_code, category
      FROM indicator_values
      WHERE indicator_id = ${indId} AND value IS NOT NULL AND period_year IS NOT NULL
      GROUP BY 1, 2
      ORDER BY count(DISTINCT period_year) DESC
      LIMIT 1`;
    if (!fallback) return null;
    const points = await pointsAtSlice(indId, fallback.region_code, fallback.category);
    if (points.length === 0) return null;
    return { points, region_code: fallback.region_code, category: fallback.category };
  }
  if (!slice) return null;
  const points = await pointsAtSlice(indId, slice.region_code, slice.category);
  if (points.length === 0) return null;
  return { points, region_code: slice.region_code, category: slice.category };
}

type SliceRef = { region: string; category: string };

function normalizeSliceRef(
  s: { region?: string; region_code?: string; category?: string | null } | null,
): SliceRef | null {
  if (!s) return null;
  const region = s.region ?? s.region_code;
  if (!region) return null;
  return { region, category: s.category ?? "" };
}

function pickMemberSlice(
  rows: { region_code: string; category: string | null }[],
  explicit: { region: string; category: string },
): { region: string; category: string } | null {
  const wantCat = explicit.category ?? "";
  for (const r of rows) {
    const cat = r.category ?? "";
    if (r.region_code === explicit.region && censusCategoriesMatch(wantCat, cat)) {
      return { region: r.region_code, category: cat };
    }
  }
  for (const r of rows) {
    const cat = r.category ?? "";
    if (censusCategoriesMatch(wantCat, cat)) {
      return { region: r.region_code, category: cat };
    }
  }
  return null;
}

async function resolveSliceForMember(
  mid: string,
  scope: GeoScope,
  explicit: { region: string; category: string },
): Promise<{ region: string; category: string } | null> {
  if (scope.geo === "muni") {
    const muniSlice = await muniSliceForIndicator(scope.geocod, mid);
    if (muniSlice) return { region: muniSlice.region_code, category: muniSlice.category };
  }
  const regions = scope.geo === "muni"
    ? await regionCodesForMuni(scope.geocod)
    : [explicit.region, ...NATIONAL_CODES];
  const uniqRegions = [...new Set([explicit.region, ...regions])];
  const rows = await sql<{ region_code: string; category: string }[]>`
    SELECT DISTINCT region_code, category
    FROM indicator_values
    WHERE indicator_id = ${mid}
      AND region_code = ANY(${uniqRegions})
      AND value IS NOT NULL AND period_year IS NOT NULL`;
  return pickMemberSlice(rows, explicit);
}

async function resolveSliceForMembersBatch(
  memberIds: string[],
  scope: GeoScope,
  explicit: { region: string; category: string },
): Promise<Map<string, { region: string; category: string }>> {
  if (memberIds.length === 0) return new Map();
  const regions = scope.geo === "muni"
    ? await regionCodesForMuni(scope.geocod)
    : [explicit.region, ...NATIONAL_CODES];
  const uniqRegions = [...new Set([explicit.region, ...regions])];
  const rows = await sql<{ indicator_id: string; region_code: string; category: string }[]>`
    SELECT DISTINCT indicator_id, region_code, category
    FROM indicator_values
    WHERE indicator_id = ANY(${memberIds})
      AND region_code = ANY(${uniqRegions})
      AND value IS NOT NULL AND period_year IS NOT NULL`;
  const byMember = new Map<string, { region_code: string; category: string }[]>();
  for (const r of rows) {
    const list = byMember.get(r.indicator_id) ?? [];
    list.push({ region_code: r.region_code, category: r.category });
    byMember.set(r.indicator_id, list);
  }
  const out = new Map<string, { region: string; category: string }>();
  for (const mid of memberIds) {
    const picked = pickMemberSlice(byMember.get(mid) ?? [], explicit);
    if (picked) out.set(mid, picked);
    else if (scope.geo === "muni") {
      const muniSlice = await muniSliceForIndicator(scope.geocod, mid);
      if (muniSlice) out.set(mid, { region: muniSlice.region_code, category: muniSlice.category });
    }
  }
  return out;
}

function mergePointsByYear(chunks: { year: number; value: number }[][]): { year: number; value: number }[] {
  const byYear = new Map<number, number>();
  for (const pts of chunks) {
    for (const p of pts) byYear.set(p.year, p.value);
  }
  return [...byYear.entries()].sort((a, b) => a[0] - b[0]).map(([year, value]) => ({ year, value }));
}

async function indicatorSerie(
  fieldId: string,
  scope: GeoScope,
  labelSuffix = "",
): Promise<CountrySerie | null> {
  const { baseId, slice, family } = parseFieldId(fieldId);
  const indId = indicatorIdFromField(baseId);
  if (!indId) return null;
  const [ind] = await sql`SELECT id, name, unit, source FROM indicators WHERE id = ${indId}`;
  if (!ind) return null;

  const regionCodes = scope.geo === "muni"
    ? await regionCodesForMuni(scope.geocod)
    : NATIONAL_CODES;
  const localOnly = scope.geo === "muni";

  let explicit = slice ? { region: slice.region, category: slice.category } : undefined;

  if (family) {
    if (!explicit) {
      if (scope.geo === "muni") {
        const anchor = normalizeSliceRef(await muniSliceForIndicator(scope.geocod, indId));
        if (anchor) explicit = anchor;
      }
      if (!explicit) {
        const familySlices = await listFamilyIndicatorSlices(indId, scope);
        const primary = scope.geo === "muni"
          ? (familySlices.find((s) => categoryRank(s.category) <= 2) ?? familySlices[0])
          : (familySlices.find((s) => categoryRank(s.category) <= 2 && NATIONAL_CODES.includes(s.region_code))
            ?? familySlices.find((s) => categoryRank(s.category) <= 2)
            ?? familySlices[0]);
        if (primary) explicit = { region: primary.region_code, category: primary.category };
      }
    }
    const members = await familyMembersForIndicator(indId);
    const memberSliceById = explicit
      ? await resolveSliceForMembersBatch(members, scope, explicit)
      : null;
    const chunks: { year: number; value: number }[][] = [];
    let region_code = explicit?.region ?? "PT";
    let category = explicit?.category ?? "";
    for (const mid of members) {
      const memberSlice = normalizeSliceRef(
        memberSliceById?.get(mid)
          ?? (scope.geo === "muni" ? await muniSliceForIndicator(scope.geocod, mid) : null),
      );
      const resolved = memberSlice
        ? await indicatorPoints(mid, regionCodes, memberSlice, { localOnly })
        : await indicatorPoints(mid, regionCodes, explicit, { localOnly });
      if (resolved?.points.length) {
        chunks.push(resolved.points);
        region_code = resolved.region_code;
        category = resolved.category;
      }
    }
    const points = mergePointsByYear(chunks);
    const label = indicatorDisplayLabel(ind.name) + sliceSuffix(region_code, category) + labelSuffix;
    return {
      id: fieldId,
      label,
      unit: ind.unit,
      source: ind.source,
      points,
      span: spanOf(points),
    };
  }

  const muniSlice = scope.geo === "muni" && !explicit
    ? normalizeSliceRef(await muniSliceForIndicator(scope.geocod, indId))
    : null;
  let resolved = await indicatorPoints(
    indId,
    regionCodes,
    explicit ?? muniSlice ?? undefined,
    { localOnly },
  );

  if (!resolved) {
    return { id: fieldId, label: indicatorDisplayLabel(ind.name) + labelSuffix, unit: ind.unit, source: ind.source, points: [], span: spanOf([]) };
  }
  const sl = sliceSuffix(resolved.region_code, resolved.category);
  return {
    id: fieldId,
    label: indicatorDisplayLabel(ind.name) + sl + labelSuffix,
    unit: ind.unit,
    source: ind.source,
    points: resolved.points,
    span: spanOf(resolved.points),
  };
}

async function getMuniSeries(id: string, geocod: string): Promise<CountrySerie | null> {
  const g = String(geocod).trim().padStart(4, "0");
  const cross = await byGeocod(g);
  const suffix = cross ? ` (${cross.municipio})` : "";

  if (id in CONTRACT_SERIES || parseFieldId(id).baseId in CONTRACT_SERIES) {
    const base = parseFieldId(id).baseId;
    const { label, col, unit } = CONTRACT_SERIES[base]!;
    const rows = col === "total_value"
      ? await sql`SELECT period_year, total_value::float8 AS value FROM mv_series_contracts_muni WHERE geocod = ${g} AND period_year IS NOT NULL ORDER BY period_year`
      : await sql`SELECT period_year, n_contracts::float8 AS value FROM mv_series_contracts_muni WHERE geocod = ${g} AND period_year IS NOT NULL ORDER BY period_year`;
    const points = rows.map((r) => ({ year: Number(r.period_year), value: Number(r.value) }));
    return { id, label: label + suffix, unit, source: "BASE", points, span: spanOf(points) };
  }
  if (id.startsWith("ind:") || parseFieldId(id).baseId.startsWith("ind:")) {
    return indicatorSerie(id, { geo: "muni", geocod: g }, suffix);
  }
  return null;
}

export async function getCountrySeries(id: string): Promise<CountrySerie | null> {
  const { baseId } = parseFieldId(id);
  if (baseId in CONTRACT_SERIES) {
    const { label, col, unit } = CONTRACT_SERIES[baseId]!;
    const rows = await contractSeriesRows(col);
    const points = rows.map((r) => ({ year: Number(r.period_year), value: Number(r.value) }));
    return { id, label, unit, source: "BASE", points, span: spanOf(points) };
  }
  if (baseId.startsWith("ind:")) {
    return indicatorSerie(id, { geo: "pais" });
  }
  return null;
}

function spanOf(points: { year: number }[]): { from: number | null; to: number | null } {
  if (points.length === 0) return { from: null, to: null };
  return { from: points[0]!.year, to: points[points.length - 1]!.year };
}

// Re-export para workbench
export {
  listIndicatorSlices, listFamilyIndicatorSlices, sliceGroups, sliceLabel, catLabel, regionLabel,
} from "./indicator-slices";
