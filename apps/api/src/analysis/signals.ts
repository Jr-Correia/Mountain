import { sql } from "../db/client";

export type SignalType = "fracionamento" | "concentracao" | "predominancia_ajuste" | "perto_limite";
export type Severity = "alto" | "medio" | "baixo";

export interface Signal {
  id: string;
  type: SignalType;
  severity: Severity;
  score: number; // 0-100, para ordenação
  title: string;
  description: string;
  authority: string | null;
  contractor: string | null;
  contractCount: number;
  totalValue: number;
  contractIds: string[];
}

const sev = (score: number): Severity => (score >= 70 ? "alto" : score >= 40 ? "medio" : "baixo");
const fmt = (v: number) =>
  new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

/** Mesmo fornecedor, vários ajustes diretos da mesma entidade, todos abaixo do limite, em pouco tempo. */
export async function detectFracionamento(): Promise<Signal[]> {
  const rows = await sql`
    SELECT contracting_authority AS authority, contractor,
      count(*)::int AS n, sum(value_eur)::float AS total,
      (max(publication_date) - min(publication_date))::int AS span_days,
      array_agg(id) AS ids
    FROM contracts
    WHERE procedure_type ILIKE '%ajuste%' AND value_eur IS NOT NULL
    GROUP BY contracting_authority, contractor
    HAVING count(*) >= 3
      AND bool_and(value_eur < 75000)
      AND sum(value_eur) >= 75000
      AND (max(publication_date) - min(publication_date)) <= 180`;
  return rows.map((r: any) => {
    const score = Math.min(100, 45 + r.n * 9);
    return {
      id: `frac:${r.authority}:${r.contractor}`,
      type: "fracionamento" as const,
      severity: sev(score), score,
      title: "Possível fracionamento de contratos",
      description: `${r.contractor} recebeu ${r.n} ajustes diretos de ${r.authority}, ${fmt(r.total)} no total, em ${r.span_days} dias — todos abaixo do limite legal. Padrão a investigar.`,
      authority: r.authority, contractor: r.contractor,
      contractCount: r.n, totalValue: r.total, contractIds: r.ids.map(String),
    };
  });
}

/** Um fornecedor concentra grande percentagem do valor adjudicado por uma entidade. */
export async function detectConcentracao(): Promise<Signal[]> {
  const rows = await sql`
    WITH per_pair AS (
      SELECT contracting_authority AS authority, contractor,
        count(*)::int AS n, sum(value_eur)::float AS total, array_agg(id) AS ids
      FROM contracts WHERE value_eur IS NOT NULL
      GROUP BY contracting_authority, contractor
    ), per_auth AS (
      SELECT contracting_authority AS authority, sum(value_eur)::float AS auth_total
      FROM contracts WHERE value_eur IS NOT NULL GROUP BY contracting_authority
    )
    SELECT p.authority, p.contractor, p.n, p.total, p.ids, a.auth_total
    FROM per_pair p JOIN per_auth a USING (authority)
    WHERE a.auth_total >= 100000
      AND p.n >= 2
      AND p.total / NULLIF(a.auth_total, 0) >= 0.6
    ORDER BY p.total / NULLIF(a.auth_total, 0) DESC`;
  return rows.map((r: any) => {
    const pct = Math.round((r.total / r.auth_total) * 100);
    const score = Math.min(100, pct);
    return {
      id: `conc:${r.authority}:${r.contractor}`,
      type: "concentracao" as const,
      severity: sev(score), score,
      title: "Concentração de fornecedor",
      description: `${r.contractor} concentra ${pct}% do valor adjudicado por ${r.authority} (${fmt(r.total)} de ${fmt(r.auth_total)}), em ${r.n} contratos.`,
      authority: r.authority, contractor: r.contractor,
      contractCount: r.n, totalValue: r.total, contractIds: r.ids.map(String),
    };
  });
}

/** Entidades onde o ajuste direto domina (pouca concorrência). */
export async function detectPredominanciaAjuste(): Promise<Signal[]> {
  const rows = await sql`
    SELECT contracting_authority AS authority,
      count(*)::int AS n,
      count(*) FILTER (WHERE procedure_type ILIKE '%ajuste%')::int AS n_ajuste,
      sum(value_eur) FILTER (WHERE procedure_type ILIKE '%ajuste%')::float AS total_ajuste,
      array_agg(id) FILTER (WHERE procedure_type ILIKE '%ajuste%') AS ids
    FROM contracts WHERE value_eur IS NOT NULL
    GROUP BY contracting_authority
    HAVING count(*) >= 4
      AND count(*) FILTER (WHERE procedure_type ILIKE '%ajuste%')::float / count(*) >= 0.7`;
  return rows.map((r: any) => {
    const pct = Math.round((r.n_ajuste / r.n) * 100);
    const score = Math.min(100, pct - 20);
    return {
      id: `pred:${r.authority}`,
      type: "predominancia_ajuste" as const,
      severity: sev(score), score,
      title: "Predominância de ajuste direto",
      description: `${r.authority}: ${pct}% dos contratos são ajustes diretos (${r.n_ajuste} de ${r.n}). Pouca concorrência.`,
      authority: r.authority, contractor: null,
      contractCount: r.n_ajuste, totalValue: r.total_ajuste ?? 0, contractIds: (r.ids ?? []).map(String),
    };
  });
}

/** Contratos por ajuste direto com valor mesmo abaixo de um limiar legal. */
export async function detectPertoLimite(): Promise<Signal[]> {
  const rows = await sql`
    SELECT id, contracting_authority AS authority, contractor, value_eur::float AS value
    FROM contracts
    WHERE value_eur IS NOT NULL AND procedure_type ILIKE '%ajuste%'
      AND ( (value_eur >= 19000 AND value_eur < 20000)
         OR (value_eur >= 28500 AND value_eur < 30000)
         OR (value_eur >= 71250 AND value_eur < 75000) )
    ORDER BY value_eur DESC`;
  return rows.map((r: any) => {
    const limite = r.value < 20000 ? 20000 : r.value < 30000 ? 30000 : 75000;
    const score = 55;
    return {
      id: `limite:${r.id}`,
      type: "perto_limite" as const,
      severity: sev(score), score,
      title: "Valor próximo do limite legal",
      description: `Contrato de ${fmt(r.value)} (${r.contractor}, ${r.authority}) — mesmo abaixo do limite de ${fmt(limite)} para ajuste direto. Pode indicar valor 'ajustado'.`,
      authority: r.authority, contractor: r.contractor,
      contractCount: 1, totalValue: r.value, contractIds: [String(r.id)],
    };
  });
}

/** Corre todos os detetores e devolve os sinais ordenados por gravidade. */
export async function getSignals(): Promise<Signal[]> {
  const all = (
    await Promise.all([
      detectFracionamento(),
      detectConcentracao(),
      detectPredominanciaAjuste(),
      detectPertoLimite(),
    ])
  ).flat();
  return all.sort((a, b) => b.score - a.score);
}
