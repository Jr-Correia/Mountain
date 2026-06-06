import type { Sql } from "postgres";
import { annotationFor } from "./annotations";
import { ASK_CATALOG_RICH } from "./constants";

const HIDDEN = new Set([
  "_migrations", "ask_jobs", "ask_gaps", "ingestion_runs",
  "pg_stat_statements", "pg_stat_statements_info",
  "spatial_ref_sys", "geography_columns", "geometry_columns",
]);

/** Top valores de uma coluna categórica via pg_stats (sem varrer a tabela). */
async function topValues(client: Sql, table: string, col: string): Promise<string | null> {
  try {
    const [row] = (await client`
      SELECT most_common_vals::text AS vals
      FROM pg_stats WHERE schemaname = 'public' AND tablename = ${table} AND attname = ${col}
    `) as Array<{ vals: string | null }>;
    if (!row?.vals) return null;
    // most_common_vals chega como '{a,b,c}'
    const inner = row.vals.replace(/^\{|\}$/g, "").trim();
    return inner ? inner : null;
  } catch {
    return null;
  }
}

/** Linhas de vistas materializadas (pg_catalog — information_schema não as inclui). */
async function matviewLines(client: Sql): Promise<string[]> {
  const rows = (await client`
    SELECT c.relname AS mv, a.attname, format_type(a.atttypid, a.atttypmod) AS data_type
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid
    WHERE c.relkind = 'm' AND n.nspname = 'public' AND a.attnum > 0 AND NOT a.attisdropped
    ORDER BY c.relname, a.attnum
  `) as Array<{ mv: string; attname: string; data_type: string }>;
  const byMv = new Map<string, string[]>();
  for (const r of rows) {
    if (!byMv.has(r.mv)) byMv.set(r.mv, []);
    byMv.get(r.mv)!.push(`${r.attname} ${r.data_type}`);
  }
  const lines: string[] = [];
  for (const [mv, cols] of byMv) {
    const ann = annotationFor(mv);
    let line = `${mv}(${cols.join(", ")})  -- VISTA MATERIALIZADA (pré-agregada: usa para agregações grandes em vez de varrer a tabela)`;
    if (ann?.description) line = `# ${ann.description}\n${line}`;
    lines.push(line);
  }
  return lines;
}

/**
 * Catálogo do schema para o prompt: uma linha por tabela com colunas/tipos.
 * Com ASK_CATALOG_RICH (default on), enriquece com descrição anotada e valores
 * reais de colunas categóricas (via pg_stats — sem scans).
 */
export async function buildSchemaCatalog(client: Sql): Promise<string> {
  const rows = (await client`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
    ORDER BY table_name, ordinal_position
  `) as Array<{ table_name: string; column_name: string; data_type: string }>;

  const byTable = new Map<string, string[]>();
  for (const r of rows) {
    if (HIDDEN.has(r.table_name)) continue;
    if (!byTable.has(r.table_name)) byTable.set(r.table_name, []);
    byTable.get(r.table_name)!.push(`${r.column_name} ${r.data_type}`);
  }

  const lines: string[] = [];
  for (const [table, cols] of byTable) {
    let line = `${table}(${cols.join(", ")})`;
    if (ASK_CATALOG_RICH) {
      const ann = annotationFor(table);
      if (ann?.description) line = `# ${ann.description}\n${line}`;
      for (const col of ann?.categorical ?? []) {
        const vals = await topValues(client, table, col);
        if (vals) line += `\n   ${col} ∈ {${vals}}`;
      }
    }
    lines.push(line);
  }
  lines.push(...(await matviewLines(client)));
  return lines.join("\n");
}
