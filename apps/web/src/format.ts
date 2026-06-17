export const eur = (v: number | null | undefined) =>
  v == null ? "—" : new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

export const eurFull = (v: number | null | undefined) =>
  v == null ? "—" : new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(v);

export const num = (v: number | null | undefined) =>
  v == null ? "—" : new Intl.NumberFormat("pt-PT").format(v);

/** Números grandes para topbar (2,1M · 208k). */
export const numCompact = (v: number | null | undefined) => {
  if (v == null) return "…";
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1).replace(".", ",")}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1).replace(".", ",")}M`;
  if (a >= 1e4) return `${Math.round(v / 1000)}k`;
  return new Intl.NumberFormat("pt-PT").format(v);
};

export const dateLabel = (s: string | null | undefined) => {
  if (!s) return "—";
  // aceita "YYYY-MM-DD" e ISO completo "YYYY-MM-DDTHH:mm:ss.sssZ"
  const [y, m, d] = s.slice(0, 10).split("-");
  return d && m && y ? `${d}/${m}/${y}` : s;
};

/** Remove o prefixo "NIF - " de uma string de entidade, deixando o nome. */
export const entityLabel = (s: string | null | undefined) => {
  if (!s) return "";
  const m = s.match(/^\d{9}\s*-\s*(.+)$/);
  return m ? m[1] : s;
};

/** Cor/estilo de badge por tipo de procedimento. */
export function procedureStyle(p: string | null | undefined): { label: string; cls: string } {
  const label = p ?? "Desconhecido";
  const k = (p ?? "").toLowerCase();
  if (k.includes("ajuste")) return { label, cls: "border-flag/40 bg-flag-soft text-flag" };
  if (k.includes("concurso")) return { label, cls: "border-teal/30 bg-teal/10 text-teal" };
  return { label, cls: "border-line bg-surface-2 text-muted" };
}

/** Estilo por gravidade de sinal. */
export function severityStyle(s: string): { label: string; pill: string; stripe: string } {
  if (s === "alto") return { label: "Alto", pill: "border-flag/40 bg-flag-soft text-flag", stripe: "bg-flag" };
  if (s === "medio") return { label: "Médio", pill: "border-gold/40 bg-gold-soft text-gold", stripe: "bg-gold" };
  return { label: "Baixo", pill: "border-line bg-surface-2 text-muted", stripe: "bg-faint" };
}

export const signalTypeLabel: Record<string, string> = {
  fracionamento: "Fracionamento",
  concentracao: "Concentração",
  predominancia_ajuste: "Predominância de ajuste direto",
  perto_limite: "Valor junto ao limite",
  derrapagem: "Derrapagem de custos",
  fim_de_ano: "Concentração de fim de ano",
  captura_fornecedor: "Captura de fornecedor",
  anomalia_temporal: "Celebrado antes de adjudicado",
  aditamentos: "Aditamentos sucessivos",
  janela_curta: "Janela de submissão curta",
};
