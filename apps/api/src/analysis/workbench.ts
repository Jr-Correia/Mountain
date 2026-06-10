// Bancada — compor séries tempo×valor seleccionadas pelo utilizador (país ou município).
import { sql } from "../db/client";
import { getGeoSeries, listIndicatorSlices, listFamilyIndicatorSlices, sliceGroups, type CountrySerie, type GeoScope } from "../repo/series";
import { encodeFieldId, indicatorIdFromField, parseFieldId } from "../repo/field-id";
import { regionCodesForMuni } from "../repo/muni-region-codes";
import {
  groupIndicatorRowsWithSpans, indicatorFamilyLabel, indicatorDisplayLabel, indicatorFamilyKey,
  familyFieldIdForIndicator, familyKindFromName, expandIndicatorRowsWithFamilyMembers,
  familyKeyByIndicatorId,
  type FamilyKind,
} from "../repo/indicator-families";
import { sliceLabel, type IndicatorSlice } from "../repo/indicator-slices";
import { correlate } from "./correlate";

export interface WorkbenchFieldRef {
  id: string;
  label: string;
  unit: string | null;
  source: string;
  group: string;
  sliceLabel?: string;
  /** Série com histórico real (2+ anos/ondas fundidas). */
  censusFamily?: boolean;
  familyKind?: FamilyKind | null;
  /** Intervalo fundido (ex. 2001–2021, 3 ondas). */
  familySpan?: { from: number | null; to: number | null; years: number; waves: number };
}

export type { IndicatorSlice };
export { sliceGroups };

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

const DEFAULT_FIELD_LIMIT = 80;
const MAX_FIELD_LIMIT = 500;
const MAX_THEME_FIELD_LIMIT = 900;

function contractFieldsFiltered(q?: string): WorkbenchFieldRef[] {
  if (!q) return CONTRACT_FIELDS;
  const ql = q.toLowerCase();
  return CONTRACT_FIELDS.filter(
    (f) => f.label.toLowerCase().includes(ql) || f.group.toLowerCase().includes(ql) || f.source.toLowerCase().includes(ql),
  );
}

/** Contratos BASE só entram no catálogo quando o tema pedido é Contratos (ou não há tema). */
function contractFieldsForCatalog(opts: { theme?: string; q?: string; offset?: number }): WorkbenchFieldRef[] {
  if ((opts.offset ?? 0) !== 0) return [];
  const theme = opts.theme?.trim();
  if (theme && theme !== "Contratos") return [];
  return contractFieldsFiltered(opts.q);
}

/** Resolve campos por id (deep links) sem carregar o catálogo inteiro. */
export async function resolveWorkbenchFields(ids: string[]): Promise<WorkbenchFieldRef[]> {
  const unique = [...new Set(ids)].slice(0, 8);
  const upgraded = await Promise.all(unique.map(upgradeToFamilyFieldId));
  const out: WorkbenchFieldRef[] = [];
  const indLookup = new Map<string, { fullId: string; slice: ReturnType<typeof parseFieldId>["slice"]; family: boolean }>();
  for (const id of upgraded) {
    const c = CONTRACT_FIELDS.find((f) => f.id === id);
    if (c) { out.push(c); continue; }
    const { baseId, slice, family } = parseFieldId(id);
    const indId = indicatorIdFromField(baseId);
    if (indId) indLookup.set(indId, { fullId: id, slice, family });
  }
  if (indLookup.size) {
    const rows = await sql<{ id: string; name: string; unit: string | null; source: string; theme: string | null }[]>`
      SELECT id, name, unit, source, theme FROM indicators WHERE id = ANY(${[...indLookup.keys()]})`;
    for (const r of rows) {
      const meta = indLookup.get(r.id)!;
      const sl = meta.slice ? sliceLabel(meta.slice.region, meta.slice.category) : undefined;
      const baseLabel = meta.family ? indicatorFamilyLabel(r.name) : indicatorDisplayLabel(r.name);
      const ref: WorkbenchFieldRef = {
        id: meta.fullId,
        label: sl ? `${baseLabel} (${sl})` : baseLabel,
        unit: r.unit,
        source: r.source,
        group: r.theme ?? "Estatística",
        sliceLabel: sl,
        censusFamily: meta.family,
      };
      if (meta.family) {
        const { familySpanForMembers, familyMembersForIndicator } = await import("../repo/indicator-families");
        const members = await familyMembersForIndicator(r.id);
        ref.familySpan = await familySpanForMembers(members);
      }
      out.push(ref);
    }
  }
  return out;
}

const NATIONAL_REGION_CODES = ["PT", "1", "0", "00"];

/** Em âmbito país, devolve só agregados nacionais quando existem (evita 40+ municípios no picker). */
function preferNationalSlices(slices: IndicatorSlice[], geo: WorkbenchGeo): IndicatorSlice[] {
  if (geo !== "pais") return slices;
  const national = slices.filter((s) => NATIONAL_REGION_CODES.includes(s.region_code));
  return national.length > 0 ? national : slices;
}

export async function workbenchSlices(
  fieldId: string,
  opts: { geo?: WorkbenchGeo; geocod?: string } = {},
): Promise<{ slices: IndicatorSlice[]; groups: ReturnType<typeof sliceGroups> }> {
  fieldId = await upgradeToFamilyFieldId(fieldId);
  const { baseId, family } = parseFieldId(fieldId);
  const indId = indicatorIdFromField(baseId);
  if (!indId) return { slices: [], groups: sliceGroups([]) };
  const geo = opts.geo ?? "pais";
  const scope = geoScope(geo, opts.geocod);
  let slices = family
    ? await listFamilyIndicatorSlices(indId, scope)
    : await listIndicatorSlices(indId, scope);
  slices = preferNationalSlices(slices, geo);
  return { slices, groups: sliceGroups(slices) };
}

/** Converte id de onda isolada para `@family` quando existe família de censos. */
export async function upgradeToFamilyFieldId(fieldId: string): Promise<string> {
  if (fieldId.includes("@family") || !fieldId.startsWith("ind:")) return fieldId;
  const { baseId, slice } = parseFieldId(fieldId);
  const indId = indicatorIdFromField(baseId);
  if (!indId) return fieldId;
  const familyBase = await familyFieldIdForIndicator(indId);
  if (!familyBase) return fieldId;
  if (slice) return encodeFieldId(familyBase, slice);
  return familyBase;
}

export function fieldFromSlice(base: WorkbenchFieldRef, slice: IndicatorSlice): WorkbenchFieldRef {
  const id = encodeFieldId(parseFieldId(base.id).baseId.startsWith("ind:") ? parseFieldId(base.id).baseId : base.id, {
    region: slice.region_code,
    category: slice.category,
  });
  return {
    ...base,
    id,
    label: `${base.label} (${slice.label})`,
    sliceLabel: slice.label,
  };
}

type IndicatorRow = { id: string; name: string; unit: string | null; source: string; theme: string | null };

/** Indicadores disponíveis no âmbito geo (país ou município) — base do catálogo agrupado. */
export async function fetchWorkbenchIndicatorRows(opts: {
  theme?: string;
  q?: string;
  geo?: WorkbenchGeo;
  geocod?: string;
  cap?: number;
} = {}): Promise<IndicatorRow[]> {
  const theme = opts.theme?.trim();
  const q = opts.q?.trim().toLowerCase();
  const geo = opts.geo ?? "pais";
  const geocod = opts.geocod?.trim().padStart(4, "0");
  const cap = opts.cap ?? 5000;

  let rows: IndicatorRow[];
  if (geo === "muni" && geocod) {
    const codes = await regionCodesForMuni(geocod);
    // Pré-passo por índice (region_code, indicator_id) — evita loop join sobre indicator_values.
    rows = await sql<IndicatorRow[]>`
      WITH ids AS (
        SELECT DISTINCT v.indicator_id
        FROM indicator_values v
        WHERE v.region_code = ANY(${codes}) AND v.period_year IS NOT NULL
      )
      SELECT i.id, i.name, i.unit, i.source, i.theme
      FROM indicators i
      JOIN ids ON ids.indicator_id = i.id
      WHERE TRUE
        ${theme ? sql`AND coalesce(i.theme, '(sem tema)') = ${theme}` : sql``}
        ${q ? sql`AND (i.name ILIKE ${"%" + q + "%"} OR i.source ILIKE ${"%" + q + "%"} OR coalesce(i.theme, '') ILIKE ${"%" + q + "%"})` : sql``}
      ORDER BY i.theme, i.name
      LIMIT ${cap}`;
  } else {
    rows = await sql<IndicatorRow[]>`
      SELECT id, name, unit, source, theme
      FROM indicators
      WHERE (geo_level = 'país'
         OR EXISTS (SELECT 1 FROM indicator_values v
                    WHERE v.indicator_id = indicators.id AND v.region_code IN ('PT','1','0')))
        ${theme ? sql`AND coalesce(theme, '(sem tema)') = ${theme}` : sql``}
        ${q ? sql`AND (name ILIKE ${"%" + q + "%"} OR source ILIKE ${"%" + q + "%"} OR coalesce(theme, '') ILIKE ${"%" + q + "%"})` : sql``}
      ORDER BY coalesce(theme, ''), name
      LIMIT ${cap}`;
  }
  return expandIndicatorRowsWithFamilyMembers(rows);
}

function indicatorCoreId(fieldId: string): string {
  const indId = fieldId.replace(/^ind:/, "").replace(/@family$/, "").split("|")[0]!;
  return indId.includes(":") ? indId : `ine:${indId}`;
}

function catalogDedupeKey(f: WorkbenchFieldRef, rowById: Map<string, IndicatorRow>): string {
  const indId = f.id.replace(/^ind:/, "").replace(/@family$/, "").split("|")[0]!;
  const row = rowById.get(indId);
  return indicatorFamilyKey(row?.name ?? f.label);
}

/** Esconde variantes vintage quando existe `@family` para a mesma métrica (como preferNationalSlices). */
async function preferFamilyFields(
  catalog: WorkbenchFieldRef[],
  rowById: Map<string, IndicatorRow>,
): Promise<WorkbenchFieldRef[]> {
  const keyById = await familyKeyByIndicatorId();
  const familyGlobalKeys = new Set<string>();
  for (const f of catalog) {
    if (!f.id.includes("@family")) continue;
    familyGlobalKeys.add(catalogDedupeKey(f, rowById));
    const gkey = keyById.get(indicatorCoreId(f.id));
    if (gkey) familyGlobalKeys.add(gkey);
  }
  return catalog.filter((f) => {
    if (!f.id.startsWith("ind:") || f.id.includes("@family")) return true;
    if (familyGlobalKeys.has(catalogDedupeKey(f, rowById))) return false;
    const gkey = keyById.get(indicatorCoreId(f.id));
    return gkey == null || !familyGlobalKeys.has(gkey);
  });
}

function pickBetterCatalogField(a: WorkbenchFieldRef, b: WorkbenchFieldRef): WorkbenchFieldRef {
  const aw = a.familySpan?.waves ?? 0;
  const bw = b.familySpan?.waves ?? 0;
  if (aw !== bw) return aw > bw ? a : b;
  if (a.id.includes("@family") && !b.id.includes("@family")) return a;
  if (b.id.includes("@family") && !a.id.includes("@family")) return b;
  return a;
}

async function buildWorkbenchCatalog(rows: IndicatorRow[]): Promise<WorkbenchFieldRef[]> {
  const rowById = new Map(rows.map((r) => [r.id, r]));
  const { families, singles } = await groupIndicatorRowsWithSpans(rows);
  const catalog: WorkbenchFieldRef[] = [
    ...families.map((f) => {
      const anchorName = rows.find((r) => r.id === f.anchorId)?.name ?? f.label;
      return {
        id: `ind:${f.anchorId}@family`,
        label: f.label,
        unit: f.unit,
        source: f.source,
        group: f.theme ?? "Estatística",
        censusFamily: (f.span?.waves ?? 0) >= 2,
        familyKind: familyKindFromName(anchorName),
        familySpan: f.span,
      };
    }),
    ...singles.map((r) => ({
      id: `ind:${r.id}`,
      label: indicatorDisplayLabel(r.name),
      unit: r.unit,
      source: r.source,
      group: r.theme ?? "Estatística",
    })),
  ];
  const deduped = new Map<string, WorkbenchFieldRef>();
  for (const f of catalog) {
    const k = catalogDedupeKey(f, rowById);
    const prev = deduped.get(k);
    deduped.set(k, prev ? pickBetterCatalogField(prev, f) : f);
  }
  const familyKeys = new Set(
    [...deduped.values()].filter((f) => f.id.includes("@family")).map((f) => catalogDedupeKey(f, rowById)),
  );
  let out = [...deduped.values()].filter((f) => {
    if (!f.id.startsWith("ind:") || f.id.includes("@family")) return true;
    return !familyKeys.has(catalogDedupeKey(f, rowById));
  });
  out = await preferFamilyFields(out, rowById);
  out.sort((a, b) => a.label.localeCompare(b.label));
  return out;
}

/** Campos disponíveis para a bancada (paginado — não devolve o catálogo inteiro). */
export async function listWorkbenchFields(opts: {
  theme?: string;
  q?: string;
  geo?: WorkbenchGeo;
  geocod?: string;
  limit?: number;
  offset?: number;
  ids?: string[];
} = {}): Promise<WorkbenchFieldRef[]> {
  if (opts.ids?.length) return resolveWorkbenchFields(opts.ids);

  const q = opts.q?.trim().toLowerCase();
  const cap = opts.theme || q ? MAX_THEME_FIELD_LIMIT : MAX_FIELD_LIMIT;
  const limit = Math.min(Math.max(opts.limit ?? DEFAULT_FIELD_LIMIT, 1), cap);
  const offset = Math.max(opts.offset ?? 0, 0);
  const contracts = contractFieldsForCatalog(opts);
  const rows = await fetchWorkbenchIndicatorRows({
    theme: opts.theme,
    q: opts.q,
    geo: opts.geo,
    geocod: opts.geocod,
  });
  let catalog = await buildWorkbenchCatalog(rows);
  if (q) {
    catalog = catalog.filter(
      (f) =>
        f.label.toLowerCase().includes(q) ||
        f.group.toLowerCase().includes(q) ||
        f.source.toLowerCase().includes(q),
    );
  }
  const inds = catalog.slice(offset, offset + limit);
  return [...contracts, ...inds];
}

/** Temas com contagem de campos agrupados (famílias de censos = 1 campo). */
export async function workbenchThemes(opts: { geo?: WorkbenchGeo; geocod?: string } = {}): Promise<{ theme: string; count: number }[]> {
  // Passagem única: todas as linhas do âmbito + um só catálogo, contado por tema.
  // (Antes: 1 query + 1 catálogo POR tema — ~30s a frio num concelho grande.)
  const rows = await fetchWorkbenchIndicatorRows({ geo: opts.geo, geocod: opts.geocod, cap: 25000 });
  const catalog = await buildWorkbenchCatalog(rows);
  const byTheme = new Map<string, number>();
  for (const f of catalog) {
    const t = f.group?.trim() || "(sem tema)";
    byTheme.set(t, (byTheme.get(t) ?? 0) + 1);
  }
  const out = [...byTheme.entries()].map(([theme, count]) => ({ theme, count }));
  const contractCount = CONTRACT_FIELDS.length;
  const ci = out.findIndex((t) => t.theme === "Contratos");
  if (ci >= 0) out[ci]!.count += contractCount;
  else out.unshift({ theme: "Contratos", count: contractCount });
  return out.sort((a, b) => b.count - a.count);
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
  /** IDs efectivos após upgrade para `@family`. */
  resolvedIds: string[];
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

  const upgraded = await Promise.all(fieldIds.map(upgradeToFamilyFieldId));
  const unique = [...new Set(upgraded)].slice(0, 8);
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
  return { geo, geocod, municipio, series, aligned, resolvedIds: unique };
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
  const upgraded = await Promise.all(fieldIds.map(upgradeToFamilyFieldId));
  const unique = [...new Set(upgraded)].slice(0, 8);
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
