/**
 * Utilitários de parsing numérico — 100% puros (sem IO, sem BD).
 * Exportados aqui para que os parsers de fontes possam importá-los sem
 * puxar transitivamente o cliente de BD (apps/api/src/db/client).
 */

/** Parse numérico tolerante: "12,5" | "12.5" | "1 234" | "..." → number | null. */
export function parseNum(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(/\s/g, "").replace(",", ".");
  if (s === "" || s === "..." || s === "-" || s === ":" || s.toLowerCase() === "null") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Extrai o ano de um período ("2022" | "2022-Q1" | "2022-03" | "2022M03") → int | null. */
export function yearOf(period: string): number | null {
  const m = /(\d{4})/.exec(period);
  return m ? Number(m[1]) : null;
}
