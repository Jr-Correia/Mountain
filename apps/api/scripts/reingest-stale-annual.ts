/**
 * Re-ingere indicadores INE «Anual» que só têm 1 ano na BD (ingestão antiga sem Dim1=T).
 *
 * Uso:
 *   bun run scripts/reingest-stale-annual.ts [--theme Saúde] [--limit 200] [--batch 150]
 *   bun run scripts/reingest-stale-annual.ts --all-themes [--limit 5000] [--delay 175]
 *   bun run scripts/reingest-stale-annual.ts --reset-catalog   # limpa values_ingested_at dos stale
 *   bun run scripts/reingest-stale-annual.ts --count-only
 *
 * Requer DATABASE_URL (ex.: postgres://mountain:mountain@localhost:5433/mountain)
 */
import { sql } from "../src/db/client";
import { cacheInvalidateAll } from "../src/cache";
import { ingestOneIne } from "../src/sources/ine/connector";
import { markCatalogIngested } from "../src/repo/ine-catalog";
import { getIndicatorYearCount, refreshIndicatorYearSpans } from "../src/repo/indicator-year-spans";

// Temas por impacto utilizador (ordem de drenagem com --all-themes)
const THEME_PRIORITY = [
  "Saúde",
  "Mercado de trabalho",
  "População",
  "Habitação",
  "Justiça e segurança",
  "Educação",
  "Ambiente",
  "Economia",
  "Empresas",
  "Inovação e conhecimento",
  "Finanças públicas",
  "Proteção social",
  "Agricultura, floresta e pescas",
  "Cultura, desporto e lazer",
  "Ciência, tecnologia e inovação",
  "Turismo",
  "Transportes",
  "Agricultura, silvicultura e pescas",
  "Indústria",
  "Comércio",
  "Construção",
  "Energia",
  "Cultura",
  "Desporto",
  "Agricultura, silvicultura e pescas",
];

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

const themeArg = arg("--theme");
const limit = Number(arg("--limit") ?? "200");
const batchSize = Number(arg("--batch") ?? "150");
const delayMs = Number(arg("--delay") ?? "175");
const allThemes = hasFlag("--all-themes");
const countOnly = hasFlag("--count-only");
const resetCatalog = hasFlag("--reset-catalog");

let spansTableCached: boolean | null = null;

async function spansTableReady(): Promise<boolean> {
  if (spansTableCached !== null) return spansTableCached;
  const [row] = await sql<{ ok: number }[]>`
    SELECT 1 AS ok FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'indicator_year_spans'`;
  if (!row) {
    spansTableCached = false;
    return false;
  }
  const [pop] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM indicator_year_spans`;
  spansTableCached = (pop?.n ?? 0) > 0;
  return spansTableCached;
}

async function countStale(theme?: string): Promise<number> {
  const themeCond = theme ? sql`AND i.theme = ${theme}` : sql``;
  if (await spansTableReady()) {
    const [row] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n
      FROM indicators i
      JOIN indicator_year_spans s ON s.indicator_id = i.id AND s.year_count = 1
      WHERE i.source = 'INE' AND i.name ILIKE '%anual%' ${themeCond}`;
    return row?.n ?? 0;
  }
  const [row] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n
    FROM indicators i
    JOIN (
      SELECT indicator_id
      FROM indicator_values WHERE period_year IS NOT NULL
      GROUP BY 1 HAVING count(DISTINCT period_year) = 1
    ) s ON s.indicator_id = i.id
    WHERE i.source = 'INE' AND i.name ILIKE '%anual%' ${themeCond}`;
  return row?.n ?? 0;
}

async function listThemes(): Promise<{ theme: string; n: number }[]> {
  if (await spansTableReady()) {
    return sql<{ theme: string; n: number }[]>`
      SELECT coalesce(i.theme, '(sem tema)') AS theme, count(*)::int AS n
      FROM indicators i
      JOIN indicator_year_spans s ON s.indicator_id = i.id AND s.year_count = 1
      WHERE i.source = 'INE' AND i.name ILIKE '%anual%'
      GROUP BY i.theme ORDER BY n DESC`;
  }
  return sql<{ theme: string; n: number }[]>`
    SELECT coalesce(i.theme, '(sem tema)') AS theme, count(*)::int AS n
    FROM indicators i
    JOIN (
      SELECT indicator_id
      FROM indicator_values WHERE period_year IS NOT NULL
      GROUP BY 1 HAVING count(DISTINCT period_year) = 1
    ) s ON s.indicator_id = i.id
    WHERE i.source = 'INE' AND i.name ILIKE '%anual%'
    GROUP BY i.theme ORDER BY n DESC`;
}

async function fetchStaleBatch(theme: string | undefined, batch: number): Promise<
  { varcd: string; name: string; rows: number; theme: string | null }[]
> {
  const themeCond = theme ? sql`AND i.theme = ${theme}` : sql``;
  if (await spansTableReady()) {
    return sql`
      SELECT replace(i.id, 'ine:', '') AS varcd, i.name, s.value_rows::int AS rows, i.theme
      FROM indicators i
      JOIN indicator_year_spans s ON s.indicator_id = i.id AND s.year_count = 1
      WHERE i.source = 'INE' AND i.name ILIKE '%anual%' ${themeCond}
      ORDER BY s.value_rows DESC
      LIMIT ${batch}`;
  }
  return sql`
    SELECT replace(i.id, 'ine:', '') AS varcd, i.name, s.rows::int AS rows, i.theme
    FROM indicators i
    JOIN (
      SELECT indicator_id, count(*)::int AS rows
      FROM indicator_values WHERE period_year IS NOT NULL
      GROUP BY 1 HAVING count(DISTINCT period_year) = 1
    ) s ON s.indicator_id = i.id
    WHERE i.source = 'INE' AND i.name ILIKE '%anual%' ${themeCond}
    ORDER BY s.rows DESC
    LIMIT ${batch}`;
}

async function yearSpan(varcd: string): Promise<number> {
  return getIndicatorYearCount("ine:" + varcd);
}

async function resetStaleCatalog(): Promise<number> {
  if (await spansTableReady()) {
    const r = await sql`
      UPDATE ine_catalog c
      SET values_ingested_at = NULL,
          value_count = NULL,
          needs_full_history_reingest = true
      FROM indicators i
      JOIN indicator_year_spans s ON s.indicator_id = i.id AND s.year_count = 1
      WHERE c.varcd = replace(i.id, 'ine:', '')
        AND i.source = 'INE' AND i.name ILIKE '%anual%'`;
    return r.count;
  }
  const fallback = await sql`
    UPDATE ine_catalog c
    SET values_ingested_at = NULL,
        value_count = NULL,
        needs_full_history_reingest = true
    FROM indicators i
    JOIN (
      SELECT indicator_id FROM indicator_values WHERE period_year IS NOT NULL
      GROUP BY 1 HAVING count(DISTINCT period_year) = 1
    ) s ON s.indicator_id = i.id
    WHERE c.varcd = replace(i.id, 'ine:', '')
      AND i.source = 'INE' AND i.name ILIKE '%anual%'`;
  return fallback.count;
}

function orderedThemes(themes: { theme: string; n: number }[]): string[] {
  const byName = new Map(themes.map((t) => [t.theme, t.n]));
  const out: string[] = [];
  for (const t of THEME_PRIORITY) {
    if ((byName.get(t) ?? 0) > 0) out.push(t);
  }
  for (const t of themes) {
    if (!out.includes(t.theme) && t.theme !== "(sem tema)") out.push(t.theme);
  }
  if ((byName.get("(sem tema)") ?? 0) > 0) out.push("(sem tema)");
  return out;
}

interface BatchStats {
  processed: number;
  skipped: number;
  ok: number;
  expanded: number;
  empty: number;
  failed: number;
}

async function processBatch(
  theme: string | undefined,
  batch: number,
  globalOffset: number,
  globalTotal: number,
): Promise<{ stats: BatchStats; rows: Awaited<ReturnType<typeof fetchStaleBatch>> }> {
  const rows = await fetchStaleBatch(theme, batch);
  const stats: BatchStats = {
    processed: 0,
    skipped: 0,
    ok: 0,
    expanded: 0,
    empty: 0,
    failed: 0,
  };
  const reingested: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    stats.processed++;

    const beforeYears = await yearSpan(r.varcd);
    if (beforeYears > 1) {
      stats.skipped++;
      continue;
    }

    if (i > 0) await new Promise((res) => setTimeout(res, delayMs));

    const idx = globalOffset + i + 1;
    try {
      const [cat] = await sql<{ theme: string | null }[]>`
        SELECT theme FROM ine_catalog WHERE varcd = ${r.varcd}`;
      const { values } = await ingestOneIne({
        varcd: r.varcd,
        theme: cat?.theme ?? r.theme ?? undefined,
        fetch: { timeoutMs: 120_000, retries: 2, backoffMs: 2_500 },
      });

      if (values === 0) {
        stats.empty++;
        if (idx <= globalOffset + 3 || stats.empty <= 3) {
          console.warn(`  [${idx}/${globalTotal}] ${r.varcd} empty (0 values)`);
        }
        continue;
      }

      await markCatalogIngested(r.varcd, values);
      reingested.push("ine:" + r.varcd);
      const afterYears = await yearSpan(r.varcd);
      stats.ok++;
      if (afterYears > 1) stats.expanded++;

      if (stats.expanded <= 5 || idx % 25 === 0) {
        console.log(
          `  [${idx}/${globalTotal}] ${r.varcd} → ${afterYears}a (${values} vals) ${r.name.slice(0, 60)}`,
        );
      }
    } catch (e) {
      stats.failed++;
      console.warn(`  [${idx}/${globalTotal}] ${r.varcd} FAIL`, e);
    }
  }

  if (reingested.length > 0) {
    await refreshIndicatorYearSpans(reingested);
    console.log(`  Refreshed year spans for ${reingested.length} indicators`);
  }

  return { stats, rows };
}

// ── main ─────────────────────────────────────────────────────────────────────

if (resetCatalog) {
  const n = await resetStaleCatalog();
  console.log(`Reset values_ingested_at for ${n} stale Anual catalog entries`);
  await sql.end();
  process.exit(0);
}

const themes = await listThemes();
const totalStale = themes.reduce((s, t) => s + t.n, 0);

console.log(`Stale Anual (1 year in DB): ${totalStale}`);
console.log(
  "Top themes:",
  themes
    .slice(0, 8)
    .map((t) => `${t.theme}=${t.n}`)
    .join(", "),
);

if (countOnly) {
  await sql.end();
  process.exit(0);
}

const themeQueue = themeArg
  ? [themeArg]
  : allThemes
    ? orderedThemes(themes)
    : [undefined as string | undefined];

let remaining = limit;
let globalDone = 0;
const totals: BatchStats = {
  processed: 0,
  skipped: 0,
  ok: 0,
  expanded: 0,
  empty: 0,
  failed: 0,
};

for (const theme of themeQueue) {
  if (remaining <= 0) break;

  const themeLabel = theme ?? "(all themes)";
  const themeStale = theme ? (themes.find((t) => t.theme === theme)?.n ?? 0) : totalStale;
  if (theme && themeStale === 0) continue;

  console.log(`\n── Theme: ${themeLabel} (${themeStale} stale) ──`);

  while (remaining > 0) {
    const batch = Math.min(batchSize, remaining);
    const batchNum = Math.floor(globalDone / batchSize) + 1;
    console.log(`Batch ${batchNum}: up to ${batch} indicators...`);

    const { stats, rows } = await processBatch(theme, batch, globalDone, limit);
    for (const k of Object.keys(totals) as (keyof BatchStats)[]) {
      totals[k] += stats[k];
    }
    globalDone += rows.length;
    remaining -= rows.length;

    console.log(
      `  batch summary: ok=${stats.ok} expanded=${stats.expanded} skipped=${stats.skipped} empty=${stats.empty} failed=${stats.failed}`,
    );

    if (stats.ok > 0) {
      console.log("  Invalidating analysis cache (workbench compose, etc.)…");
      await cacheInvalidateAll();
    }

    if (rows.length < batch) break; // theme exhausted
    if (remaining <= 0) break;
  }

  if (!allThemes && !themeArg) break; // single default pass without --all-themes
}

const after = await countStale();
console.log("\n═══════════════════════════════════════");
console.log(
  `Done: processed=${totals.processed} ok=${totals.ok} expanded=${totals.expanded} skipped=${totals.skipped} empty=${totals.empty} failed=${totals.failed}`,
);
console.log(`Remaining stale Anual: ${after} (was ${totalStale})`);
console.log("═══════════════════════════════════════");

await sql.end();
process.exit(totals.failed > 0 ? 1 : 0);
