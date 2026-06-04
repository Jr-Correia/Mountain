import type { Sql } from "postgres";

// Tabelas operacionais que não são dados de domínio (não interessam ao LLM).
const HIDDEN = new Set(["_migrations", "ask_jobs", "ingestion_runs"]);

/**
 * Catálogo compacto do schema para o prompt: uma linha por tabela com as colunas
 * e tipos. Gerado por introspeção de information_schema (auto-sincroniza com a BD).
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

  return [...byTable.entries()]
    .map(([t, cols]) => `${t}(${cols.join(", ")})`)
    .join("\n");
}
