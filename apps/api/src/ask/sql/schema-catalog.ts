import type { Sql } from "postgres";
import { annotationFor } from "./annotations";
import { ASK_CATALOG_RICH } from "./constants";

const HIDDEN = new Set(["_migrations", "ask_jobs", "ask_gaps", "ingestion_runs"]);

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
  return lines.join("\n");
}
