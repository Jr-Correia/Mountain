import { sql } from "../db/client";
import type { GeoScope } from "./geo-scope";
import { familyMembersForIndicator } from "./indicator-families";
import { censusCategoriesMatch } from "./census-category";
import {
  buildRegionGeocodMap, dicofreFromRegionCode, geocodForRegionCode, regionCodesForMuni,
} from "./muni-region-codes";

export interface IndicatorSlice {
  region_code: string;
  category: string;
  label: string;
  years: number;
  from: number | null;
  to: number | null;
}

const NATIONAL_CODES = ["PT", "1", "0", "00"];

/** Menor = preferido (Total nacional antes de subcategorias). */
export function categoryRank(category: string): number {
  if (!category) return 0;
  const norm = category.trim().toLowerCase();
  if (norm === "total" || norm === "total geral" || norm.startsWith("total ")) return 2;
  const c = category.trim();
  if (c === "HM") return 1;
  if (c === "TOTAL" || c === "T") return 2;
  if (c === "H") return 4;
  if (c === "M") return 5;
  return 50;
}

export function catLabel(category: string): string {
  if (!category) return "total";
  if (category === "HM") return "ambos sexos";
  if (category === "H") return "homens";
  if (category === "M") return "mulheres";
  return category;
}

export function regionLabel(code: string, muniNames?: Map<string, string>): string {
  if (NATIONAL_CODES.includes(code)) return "Portugal";
  if (muniNames?.has(code)) return muniNames.get(code)!;
  if (/^\d{4}$/.test(code)) return muniNames?.get(code) ?? code;
  const g = dicofreFromRegionCode(code);
  if (g && muniNames?.has(g)) return muniNames.get(g)!;
  return code;
}

export function sliceLabel(regionCode: string, category: string, muniNames?: Map<string, string>): string {
  return `${regionLabel(regionCode, muniNames)} · ${catLabel(category)}`;
}

function sliceSort(a: IndicatorSlice, b: IndicatorSlice): number {
  const ra = NATIONAL_CODES.indexOf(a.region_code);
  const rb = NATIONAL_CODES.indexOf(b.region_code);
  const rA = ra >= 0 ? ra : 100;
  const rB = rb >= 0 ? rb : 100;
  if (rA !== rB) return rA - rB;
  const cA = categoryRank(a.category);
  const cB = categoryRank(b.category);
  if (cA !== cB) return cA - cB;
  return b.years - a.years;
}

type SliceRow = { indicator_id: string; region_code: string; category: string; years: number; y0: number | null; y1: number | null };

async function fetchIndicatorSliceRows(
  indIds: string[],
  scope: GeoScope,
  limit: number,
  rowCapOverride?: number,
): Promise<SliceRow[]> {
  if (indIds.length === 0) return [];
  const rowCap = rowCapOverride ?? Math.min(limit * 3 * indIds.length, 240);
  if (scope.geo === "muni") {
    const geocod = String(scope.geocod).padStart(4, "0");
    const codes = await regionCodesForMuni(geocod);
    return sql<SliceRow[]>`
      SELECT indicator_id, region_code, category,
             count(DISTINCT period_year) FILTER (WHERE value IS NOT NULL AND period_year IS NOT NULL)::int AS years,
             min(period_year) AS y0, max(period_year) AS y1
      FROM indicator_values v
      WHERE indicator_id = ANY(${indIds}) AND value IS NOT NULL AND period_year IS NOT NULL
        AND v.region_code = ANY(${codes})
      GROUP BY 1, 2, 3
      HAVING count(DISTINCT period_year) > 0
      LIMIT ${rowCap}`;
  }
  return sql<SliceRow[]>`
    SELECT indicator_id, region_code, category,
           count(DISTINCT period_year) FILTER (WHERE value IS NOT NULL AND period_year IS NOT NULL)::int AS years,
           min(period_year) AS y0, max(period_year) AS y1
    FROM indicator_values
    WHERE indicator_id = ANY(${indIds}) AND value IS NOT NULL AND period_year IS NOT NULL
    GROUP BY 1, 2, 3
    HAVING count(DISTINCT period_year) > 0
    LIMIT ${rowCap}`;
}

async function rowsToSlices(
  rows: { region_code: string; category: string; years: number; y0: number | null; y1: number | null }[],
  limit: number,
): Promise<IndicatorSlice[]> {
  const geocods = new Set<string>();
  for (const r of rows) {
    if (/^\d{4}$/.test(r.region_code)) geocods.add(r.region_code);
    else {
      const g = dicofreFromRegionCode(r.region_code);
      if (g) geocods.add(g);
    }
  }
  const muniNames = geocods.size
    ? new Map(
        (await sql<{ geocod: string; municipio: string }[]>`
          SELECT geocod, municipio FROM muni_crosswalk WHERE geocod = ANY(${[...geocods]})`)
          .map((r) => [r.geocod, r.municipio]),
      )
    : undefined;

  const out: IndicatorSlice[] = rows.map((r) => ({
    region_code: r.region_code,
    category: r.category,
    label: sliceLabel(r.region_code, r.category, muniNames),
    years: Number(r.years),
    from: r.y0 != null ? Number(r.y0) : null,
    to: r.y1 != null ? Number(r.y1) : null,
  }));
  out.sort(sliceSort);
  return out.slice(0, limit);
}

export async function listIndicatorSlices(
  indId: string,
  scope: GeoScope,
  limit = 40,
): Promise<IndicatorSlice[]> {
  const rows = await fetchIndicatorSliceRows([indId], scope, limit);
  return rowsToSlices(rows, limit);
}

function mergedYearCount(
  a: { from: number | null; to: number | null; years: number },
  b: { from: number | null; to: number | null; years: number },
  from: number | null,
  to: number | null,
): number {
  if (from == null || to == null) return (a.years ?? 0) + (b.years ?? 0);
  if (a.from != null && a.to != null && b.from != null && b.to != null && b.from > a.to) {
    return (a.years ?? 0) + (b.years ?? 0);
  }
  return to - from + 1;
}

function sliceRegionKey(regionCode: string, geocodMap: Map<string, string>): string {
  if (NATIONAL_CODES.includes(regionCode)) return `nat:${regionCode}`;
  const g = geocodForRegionCode(regionCode, geocodMap);
  if (g) return `muni:${g}`;
  return `raw:${regionCode}`;
}

function preferRegionCode(a: string, b: string, geocodMap: Map<string, string>): string {
  if (/^\d{4}$/.test(a)) return a;
  if (/^\d{4}$/.test(b)) return b;
  const ga = geocodForRegionCode(a, geocodMap);
  const gb = geocodForRegionCode(b, geocodMap);
  if (ga && ga === gb && /^\d{4}$/.test(ga)) return ga;
  return a.length <= b.length ? a : b;
}

function mergeSliceLists(
  slices: IndicatorSlice[],
  geocodMap: Map<string, string>,
  muniNames?: Map<string, string>,
): IndicatorSlice[] {
  const merged: IndicatorSlice[] = [];
  for (const s of slices) {
    const sk = sliceRegionKey(s.region_code, geocodMap);
    const prev = merged.find(
      (m) => sliceRegionKey(m.region_code, geocodMap) === sk
        && censusCategoriesMatch(m.category, s.category),
    );
    if (!prev) {
      merged.push({ ...s });
      continue;
    }
    const from = prev.from != null && s.from != null ? Math.min(prev.from, s.from) : prev.from ?? s.from;
    const to = prev.to != null && s.to != null ? Math.max(prev.to, s.to) : prev.to ?? s.to;
    prev.years = mergedYearCount(prev, s, from, to);
    prev.from = from;
    prev.to = to;
    prev.region_code = preferRegionCode(prev.region_code, s.region_code, geocodMap);
  }
  for (const m of merged) {
    m.label = sliceLabel(m.region_code, m.category, muniNames);
  }
  return merged;
}

/** Recortes fundidos entre ondas de censos (mesma região+categoria, anos somados). */
export async function listFamilyIndicatorSlices(
  indId: string,
  scope: GeoScope,
  limit = 40,
): Promise<IndicatorSlice[]> {
  const members = await familyMembersForIndicator(indId);
  // Uma query com LIMIT global cortava recortes do membro «antigo» (ex. CAE Rev. 2.1).
  const rowCapPerMember = Math.max(limit * 4, 400);
  const rows: SliceRow[] = [];
  for (const mid of members) {
    rows.push(...(await fetchIndicatorSliceRows([mid], scope, limit, rowCapPerMember)));
  }
  const sliceLimit = limit * Math.max(members.length, 1);
  const slices = await rowsToSlices(rows, sliceLimit);
  const geocodMap = await buildRegionGeocodMap(slices.map((s) => s.region_code));
  const geocods = new Set(
    [...geocodMap.values(), ...slices.map((s) => geocodForRegionCode(s.region_code, geocodMap)).filter(Boolean)],
  );
  const muniNames = geocods.size
    ? new Map(
        (await sql<{ geocod: string; municipio: string }[]>`
          SELECT geocod, municipio FROM muni_crosswalk WHERE geocod = ANY(${[...geocods] as string[]})`)
          .map((r) => [r.geocod, r.municipio]),
      )
    : undefined;
  let out = mergeSliceLists(slices, geocodMap, muniNames);
  if (scope.geo === "muni" && scope.geocod) {
    const want = String(scope.geocod).padStart(4, "0");
    out = out.filter((s) => geocodForRegionCode(s.region_code, geocodMap) === want);
  }
  out.sort(sliceSort);
  return out.slice(0, limit);
}

/** Agrupa recortes para acções «separar por sexo» / «separar por região». */
export function sliceGroups(slices: IndicatorSlice[]): {
  primary: IndicatorSlice | null;
  byCategory: IndicatorSlice[];
  byRegion: IndicatorSlice[];
} {
  if (slices.length === 0) return { primary: null, byCategory: [], byRegion: [] };
  const primary = slices[0]!;
  const byCategory = slices.filter((s) => s.region_code === primary.region_code);
  const byRegion = slices.filter((s) => s.category === primary.category);
  return { primary, byCategory, byRegion };
}
