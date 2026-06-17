import { sql } from "../db/client";
import type { Indicator, IndicatorValue } from "../domain/indicator";
import { refreshIndicatorYearSpans } from "./indicator-year-spans";
import { parseNum, yearOf } from "../utils/parse-num";

// ── utilidades partilhadas pelos conectores ───────────────────────────────
// Definições movidas para utils/parse-num.ts para quebrar a dependência
// transitiva sobre db/client nos parsers puros. Re-exportadas aqui para
// retrocompatibilidade com quaisquer importadores de repo/indicators.
export { parseNum, yearOf } from "../utils/parse-num";

// ── escrita ────────────────────────────────────────────────────────────────

export async function upsertIndicator(ind: Indicator): Promise<void> {
  await sql`
    INSERT INTO indicators ${sql({
      id: ind.id, source: ind.source, code: ind.code, name: ind.name,
      theme: ind.theme ?? null, unit: ind.unit ?? null, geo_level: ind.geoLevel ?? null,
      periodicity: ind.periodicity ?? null, source_url: ind.sourceUrl ?? null,
      last_period: ind.lastPeriod ?? null,
      meta: ind.meta != null ? sql.json(ind.meta as any) : null,
    })}
    ON CONFLICT (id) DO UPDATE SET
      source = EXCLUDED.source, code = EXCLUDED.code, name = EXCLUDED.name, theme = EXCLUDED.theme,
      unit = EXCLUDED.unit, geo_level = EXCLUDED.geo_level, periodicity = EXCLUDED.periodicity,
      source_url = EXCLUDED.source_url, last_period = EXCLUDED.last_period, meta = EXCLUDED.meta,
      updated_at = now()`;
}

export async function upsertIndicatorValues(rows: IndicatorValue[]): Promise<number> {
  // Dedupe por chave composta dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
  const byKey = new Map<string, IndicatorValue>();
  for (const r of rows) {
    const cat = r.category ?? "";
    byKey.set(`${r.indicatorId}|${r.regionCode ?? ""}|${r.period}|${cat}`, r);
  }
  const batch = [...byKey.values()];
  if (batch.length === 0) return 0;

  const values = batch.map((r) => ({
    indicator_id: r.indicatorId, region_code: r.regionCode ?? "", region: r.region ?? null,
    period: r.period, period_year: r.periodYear ?? yearOf(r.period), category: r.category ?? "",
    value: r.value,
    dims: r.dims != null ? sql.json(r.dims as any) : null,
  }));

  // Em pedaços para não exceder o limite de parâmetros do Postgres.
  const CHUNK = 1000;
  let n = 0;
  const touched = new Set<string>();
  for (let i = 0; i < values.length; i += CHUNK) {
    const slice = values.slice(i, i + CHUNK);
    await sql`
      INSERT INTO indicator_values ${sql(slice)}
      ON CONFLICT (indicator_id, region_code, period, category) DO UPDATE SET
        region = EXCLUDED.region, period_year = EXCLUDED.period_year, value = EXCLUDED.value,
        dims = EXCLUDED.dims`;
    n += slice.length;
    for (const row of slice) touched.add(row.indicator_id);
  }
  await refreshIndicatorYearSpans([...touched]);
  await upsertRegionCodeDim(values);
  return n;
}

/** Mantém a dimensão region_code_dim (consultada por regionCodesForMuni). */
async function upsertRegionCodeDim(
  values: { region_code: string; region: string | null; value: number | null }[],
): Promise<void> {
  const pairs = new Map<string, { region_code: string; region_norm: string; rc_len: number }>();
  for (const v of values) {
    if (v.value == null) continue;
    const code = v.region_code;
    if (!code || !/^[0-9A-Za-z]/.test(code)) continue;
    const norm = (v.region ?? "").trim().toLowerCase();
    const key = `${code}|${norm}`;
    if (!pairs.has(key)) pairs.set(key, { region_code: code, region_norm: norm, rc_len: code.length });
  }
  if (pairs.size === 0) return;
  const rows = [...pairs.values()];
  const CHUNK = 2000;
  for (let i = 0; i < rows.length; i += CHUNK) {
    await sql`
      INSERT INTO region_code_dim ${sql(rows.slice(i, i + CHUNK))}
      ON CONFLICT DO NOTHING`;
  }
}

// ── leitura ──────────────────────────────────────────────────────────────

export interface IndicatorFilter { theme?: string; source?: string; q?: string; limit?: number; offset?: number; }

const DEFAULT_IND_LIMIT = 120;
const MAX_IND_LIMIT = 500;

export async function listIndicators(f: IndicatorFilter = {}): Promise<Indicator[]> {
  const conds: any[] = [];
  if (f.theme) conds.push(sql`theme = ${f.theme}`);
  if (f.source) conds.push(sql`source = ${f.source}`);
  if (f.q) conds.push(sql`name ILIKE ${"%" + f.q + "%"}`);
  let where = sql``;
  if (conds.length) {
    let w = conds[0];
    for (let i = 1; i < conds.length; i++) w = sql`${w} AND ${conds[i]}`;
    where = sql`WHERE ${w}`;
  }
  const hasFilter = !!(f.theme || f.source || f.q);
  const limit = Math.min(Math.max(f.limit ?? (hasFilter ? MAX_IND_LIMIT : DEFAULT_IND_LIMIT), 1), MAX_IND_LIMIT);
  const offset = Math.max(f.offset ?? 0, 0);
  const rows = await sql`
    SELECT id, source, code, name, theme, unit, geo_level, periodicity, source_url, last_period
    FROM indicators ${where} ORDER BY theme NULLS LAST, name
    LIMIT ${limit} OFFSET ${offset}`;
  return rows.map(mapIndicator);
}

export async function indicatorThemes(): Promise<{ theme: string; count: number }[]> {
  const rows = await sql`
    SELECT coalesce(theme, '(sem tema)') AS theme, count(*)::int AS count
    FROM indicators GROUP BY 1 ORDER BY count DESC`;
  return rows as any;
}

export interface SeriesOpts { region?: string; fromYear?: number; toYear?: number; limit?: number; }

export async function getIndicatorSeries(id: string, o: SeriesOpts = {}) {
  const [ind] = await sql`
    SELECT id, source, code, name, theme, unit, geo_level, periodicity, source_url, last_period
    FROM indicators WHERE id = ${id}`;
  if (!ind) return null;
  const conds: any[] = [sql`indicator_id = ${id}`];
  if (o.region) conds.push(sql`(region_code = ${o.region} OR region ILIKE ${o.region})`);
  if (o.fromYear != null) conds.push(sql`period_year >= ${o.fromYear}`);
  if (o.toYear != null) conds.push(sql`period_year <= ${o.toYear}`);
  let w = conds[0];
  for (let i = 1; i < conds.length; i++) w = sql`${w} AND ${conds[i]}`;
  const limit = Math.min(o.limit ?? 5000, 20000);
  const values = await sql`
    SELECT region_code, region, period, period_year, category, value
    FROM indicator_values WHERE ${w} ORDER BY period_year NULLS LAST, region, category LIMIT ${limit}`;
  return { indicator: mapIndicator(ind), values };
}

function mapIndicator(r: any): Indicator {
  return {
    id: r.id, source: r.source, code: r.code, name: r.name,
    theme: r.theme ?? null, unit: r.unit ?? null, geoLevel: r.geo_level ?? null,
    periodicity: r.periodicity ?? null, sourceUrl: r.source_url ?? null, lastPeriod: r.last_period ?? null,
  };
}
