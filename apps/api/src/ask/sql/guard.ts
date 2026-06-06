import { ROW_CAP } from "./constants";

const FORBIDDEN =
  /\b(insert|update|delete|drop|alter|create|grant|revoke|truncate|copy|vacuum|analyze|reindex|cluster|pg_sleep|dblink|pg_read_file|pg_ls_dir|lo_import|lo_export)\b/i;

/** Valida e prepara SQL do LLM para execução read-only. Pura — não toca na BD. */
export function guardSql(raw: string): { ok: true; sql: string } | { ok: false; reason: string } {
  const trimmed = raw.trim().replace(/;+\s*$/, "");
  if (!trimmed) return { ok: false, reason: "vazio" };
  if (trimmed.includes(";")) return { ok: false, reason: "múltiplos statements não permitidos" };
  if (!/^(select|with)\b/i.test(trimmed)) return { ok: false, reason: "só SELECT/WITH" };
  if (FORBIDDEN.test(trimmed)) return { ok: false, reason: "palavra-chave proibida" };
  return { ok: true, sql: `SELECT * FROM (\n${trimmed}\n) _mq LIMIT ${ROW_CAP}` };
}
