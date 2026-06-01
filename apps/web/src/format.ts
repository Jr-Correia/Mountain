export const eur = (v: number | null | undefined) =>
  v == null ? "—" : new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

export const eurFull = (v: number | null | undefined) =>
  v == null ? "—" : new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(v);

export const num = (v: number | null | undefined) =>
  v == null ? "—" : new Intl.NumberFormat("pt-PT").format(v);

export const dateLabel = (s: string | null | undefined) => {
  if (!s) return "—";
  const [y, m, d] = s.split("-");
  return d && m && y ? `${d}/${m}/${y}` : s;
};

/** Cor/estilo de badge por tipo de procedimento. */
export function procedureStyle(p: string | null | undefined): { label: string; cls: string } {
  const label = p ?? "Desconhecido";
  const k = (p ?? "").toLowerCase();
  if (k.includes("ajuste")) return { label, cls: "border-flag/40 bg-flag-soft text-flag" };
  if (k.includes("concurso")) return { label, cls: "border-teal/30 bg-teal/10 text-teal" };
  return { label, cls: "border-line bg-surface-2 text-muted" };
}
