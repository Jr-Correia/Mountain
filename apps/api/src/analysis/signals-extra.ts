// Detetores adicionais de indícios de corrupção — Pilar P2.
// Segue exatamente o mesmo contrato de signals.ts: cada detetor devolve Signal[],
// usa SQL set-based e linguagem sempre cautelosa ("possível", "padrão a investigar").

import { sql } from "../db/client";
import type { Signal } from "./signals";

// ── utilidades locais (espelham as de signals.ts) ──────────────────────────

/** Classifica severity a partir do score. Exportado para testes de funções puras. */
export const sev = (score: number): Signal["severity"] =>
  score >= 70 ? "alto" : score >= 40 ? "medio" : "baixo";

/** Formata valor em euros (pt-PT). Exportado para testes. */
export const fmt = (v: number) =>
  new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(v);

// ── funções puras de scoring (testáveis sem DB) ────────────────────────────

/**
 * Score para "concorrente único": cresce com o nº de contratos e com o valor total.
 * n = nº de contratos não-ajuste; total = valor agregado em euros.
 * Exportada para testes.
 */
export function scoreConcorrenteUnico(n: number, total: number): number {
  // base 40, +5 por contrato acima de 3, bónus de valor
  const byCount = Math.min(30, (n - 3) * 5);
  const byValue = total >= 1_000_000 ? 20 : total >= 500_000 ? 12 : total >= 200_000 ? 6 : 0;
  return Math.min(100, 40 + byCount + byValue);
}

/**
 * Score para "prazo curto": contratos com prazo publication→signing muito apertado.
 * gap = nº de dias entre publication_date e signing_date.
 */
export function scorePrazoCurto(gap: number, value: number): number {
  // gap=0 → máximo; gap=3 → mínimo elegível
  const byGap = gap === 0 ? 30 : gap === 1 ? 20 : gap === 2 ? 10 : 0;
  const byValue =
    value >= 500_000 ? 25 : value >= 200_000 ? 15 : value >= 100_000 ? 8 : 0;
  return Math.min(100, 45 + byGap + byValue);
}

/**
 * Score para "reincidência" (fornecedor omnipresente por ajuste).
 * nAuthorities = nº de entidades adjudicantes distintas; total = valor agregado.
 */
export function scoreReincidencia(nAuthorities: number, total: number): number {
  const byAuth = Math.min(35, (nAuthorities - 3) * 7);
  const byValue = total >= 1_000_000 ? 20 : total >= 500_000 ? 12 : total >= 200_000 ? 5 : 0;
  return Math.min(100, 40 + byAuth + byValue);
}

/**
 * Score para "valor redondo": valores negociados em vez de concorrenciais.
 * roundness = value_eur % 10000 === 0 já garantido pela query; score cresce com valor.
 */
export function scoreValorRedondo(value: number): number {
  // Quanto maior, mais suspeito (maior valor negociado sem concurso)
  const byValue =
    value >= 200_000 ? 30 : value >= 100_000 ? 20 : value >= 50_000 ? 8 : 0;
  return Math.min(100, 45 + byValue);
}

/**
 * Score para "CPV genérico": ausência de CPV em contratos de alto valor.
 * pct = percentagem de contratos sem CPV; total = valor total afetado.
 */
export function scoreCpvGenerico(pct: number, total: number): number {
  const byPct = Math.min(25, Math.round(pct * 0.25));
  const byValue = total >= 500_000 ? 20 : total >= 200_000 ? 10 : total >= 50_000 ? 4 : 0;
  return Math.min(100, 35 + byPct + byValue);
}

/**
 * Score para "monopólio de concelho": concentração de valor numa zona por um fornecedor.
 * pct = percentagem do valor da zona detida pelo fornecedor; total = valor do fornecedor nessa zona.
 */
export function scoreMonopolioConcelho(pct: number, total: number): number {
  const byPct = Math.min(30, Math.round(pct * 0.3));
  const byValue = total >= 1_000_000 ? 25 : total >= 500_000 ? 15 : total >= 200_000 ? 7 : 0;
  return Math.min(100, 35 + byPct + byValue);
}

// ── detetores ─────────────────────────────────────────────────────────────

/**
 * Detetor 1 — Concorrente único em procedimentos formais.
 * Pares autoridade+fornecedor com ≥3 contratos NOT ajuste direto onde o mesmo
 * fornecedor é sempre escolhido — possível concorrência de fachada.
 */
export async function detectConcorrenteUnico(): Promise<Signal[]> {
  const rows = await sql`
    SELECT
      contracting_authority AS authority,
      contractor,
      count(*)::int                AS n,
      sum(value_eur)::float        AS total,
      array_agg(id)                AS ids,
      count(DISTINCT extract(year FROM publication_date))::int AS n_anos
    FROM contracts
    WHERE procedure_type IS NOT NULL
      AND procedure_type NOT ILIKE '%ajuste%'
      AND value_eur IS NOT NULL
      AND contractor IS NOT NULL
      AND contracting_authority IS NOT NULL
    GROUP BY contracting_authority, contractor
    HAVING count(*) >= 3
      AND sum(value_eur) >= 100000
    ORDER BY sum(value_eur) DESC
    LIMIT 300`;

  return rows.map((r: any) => {
    const score = scoreConcorrenteUnico(r.n, r.total);
    return {
      id: `concorr:${r.authority}:${r.contractor}`,
      type: "concentracao" as Signal["type"],
      severity: sev(score),
      score,
      title: "Possível concorrente único em concursos formais",
      description:
        `${r.contractor} foi sempre escolhido pela ${r.authority} em ${r.n} procedimentos formais (não-ajuste), ` +
        `totalizando ${fmt(r.total)} em ${r.n_anos} ano(s). Possível ausência real de concorrência. Padrão a investigar.`,
      authority: r.authority,
      contractor: r.contractor,
      contractCount: r.n,
      totalValue: r.total,
      contractIds: (r.ids as string[]).slice(0, 100).map(String),
    };
  });
}

/**
 * Detetor 2 — Prazo demasiado curto entre publicação e celebração.
 * signing_date - publication_date ≤ 3 dias em contratos >50k: possível concurso de fachada
 * onde a decisão já estava tomada antes da publicação.
 */
export async function detectPrazoCurto(): Promise<Signal[]> {
  const rows = await sql`
    SELECT
      id,
      contracting_authority AS authority,
      contractor,
      procedure_type,
      value_eur::float         AS value,
      publication_date,
      signing_date,
      (signing_date - publication_date)::int AS gap_days
    FROM contracts
    WHERE publication_date IS NOT NULL
      AND signing_date IS NOT NULL
      AND signing_date >= publication_date
      AND (signing_date - publication_date) <= 3
      AND value_eur >= 50000
    ORDER BY value_eur DESC
    LIMIT 200`;

  return rows.map((r: any) => {
    const score = scorePrazoCurto(r.gap_days, r.value);
    const diasStr = r.gap_days === 0 ? "no próprio dia" : `apenas ${r.gap_days} dia(s) depois`;
    return {
      id: `prazo:${r.id}`,
      type: "anomalia_temporal" as Signal["type"],
      severity: sev(score),
      score,
      title: "Prazo suspeito entre publicação e celebração",
      description:
        `Contrato de ${fmt(r.value)} com ${r.contractor} (${r.authority}) foi celebrado ${diasStr} da publicação. ` +
        `Período demasiado curto para concorrência real. Indício, não veredicto.`,
      authority: r.authority,
      contractor: r.contractor,
      contractCount: 1,
      totalValue: r.value,
      contractIds: [String(r.id)],
    };
  });
}

/**
 * Detetor 3 — Reincidência: fornecedor omnipresente por ajuste direto.
 * Empresas que acumulam ajustes diretos de MUITAS autoridades distintas — padrão
 * de fornecedor "de eleição" do setor público, independentemente da entidade.
 */
export async function detectReincidencia(): Promise<Signal[]> {
  const rows = await sql`
    SELECT
      contractor,
      count(DISTINCT contracting_authority)::int AS n_authorities,
      count(*)::int                              AS n,
      sum(value_eur)::float                     AS total,
      array_agg(id)                             AS ids
    FROM contracts
    WHERE procedure_type ILIKE '%ajuste%'
      AND value_eur IS NOT NULL
      AND contractor IS NOT NULL
    GROUP BY contractor
    HAVING count(DISTINCT contracting_authority) >= 3
      AND sum(value_eur) >= 200000
    ORDER BY count(DISTINCT contracting_authority) DESC, sum(value_eur) DESC
    LIMIT 300`;

  return rows.map((r: any) => {
    const score = scoreReincidencia(r.n_authorities, r.total);
    return {
      id: `reinc:${r.contractor}`,
      type: "predominancia_ajuste" as Signal["type"],
      severity: sev(score),
      score,
      title: "Fornecedor omnipresente em ajustes diretos",
      description:
        `${r.contractor} recebeu ${r.n} ajustes diretos de ${r.n_authorities} entidades distintas, ` +
        `totalizando ${fmt(r.total)}. Padrão de fornecedor de eleição. A investigar.`,
      authority: null,
      contractor: r.contractor,
      contractCount: r.n,
      totalValue: r.total,
      contractIds: (r.ids as string[]).slice(0, 100).map(String),
    };
  });
}

/**
 * Detetor 4 — Valor redondo em ajuste direto.
 * Contratos por ajuste com valor_eur divisível por 10 000 e ≥50k: valor
 * claramente negociado/estimado, típico de procedimentos sem referência de mercado.
 */
export async function detectValorRedondo(): Promise<Signal[]> {
  const rows = await sql`
    SELECT
      id,
      contracting_authority AS authority,
      contractor,
      value_eur::float AS value,
      procedure_type
    FROM contracts
    WHERE procedure_type ILIKE '%ajuste%'
      AND value_eur IS NOT NULL
      AND value_eur >= 50000
      AND MOD(value_eur::numeric, 10000) = 0
    ORDER BY value_eur DESC
    LIMIT 300`;

  return rows.map((r: any) => {
    const score = scoreValorRedondo(r.value);
    return {
      id: `redondo:${r.id}`,
      type: "perto_limite" as Signal["type"],
      severity: sev(score),
      score,
      title: "Valor redondo em ajuste direto",
      description:
        `Contrato de exatamente ${fmt(r.value)} com ${r.contractor} (${r.authority}) por ajuste direto. ` +
        `Valor claramente negociado (múltiplo de 10 000 €) sem referência de mercado. Indício, não veredicto.`,
      authority: r.authority,
      contractor: r.contractor,
      contractCount: 1,
      totalValue: r.value,
      contractIds: [String(r.id)],
    };
  });
}

/**
 * Detetor 5 — CPV genérico ou ausente em contratos de alto valor.
 * Autoridades que habitualmente omitem o CPV em contratos de valor elevado —
 * possível tentativa de dificultar a rastreabilidade e cruzamento de dados.
 */
export async function detectCpvGenerico(): Promise<Signal[]> {
  const rows = await sql`
    SELECT
      contracting_authority                                           AS authority,
      count(*)::int                                                   AS n,
      count(*) FILTER (WHERE cpv IS NULL OR length(trim(cpv)) < 4)::int AS n_sem_cpv,
      sum(value_eur) FILTER (WHERE cpv IS NULL OR length(trim(cpv)) < 4)::float AS total_sem_cpv,
      array_agg(id) FILTER (WHERE cpv IS NULL OR length(trim(cpv)) < 4)         AS ids
    FROM contracts
    WHERE value_eur >= 50000
    GROUP BY contracting_authority
    HAVING count(*) >= 3
      AND count(*) FILTER (WHERE cpv IS NULL OR length(trim(cpv)) < 4)::float / count(*) >= 0.5
    ORDER BY sum(value_eur) FILTER (WHERE cpv IS NULL OR length(trim(cpv)) < 4) DESC NULLS LAST
    LIMIT 300`;

  return rows.map((r: any) => {
    const pct = Math.round((r.n_sem_cpv / r.n) * 100);
    const score = scoreCpvGenerico(pct, r.total_sem_cpv ?? 0);
    return {
      id: `cpv:${r.authority}`,
      type: "concentracao" as Signal["type"],
      severity: sev(score),
      score,
      title: "CPV ausente em contratos de alto valor",
      description:
        `${r.authority}: ${pct}% dos contratos de alto valor (≥50k) não têm CPV válido ` +
        `(${r.n_sem_cpv} de ${r.n}), ${fmt(r.total_sem_cpv ?? 0)} afetados. ` +
        `Dificulta a rastreabilidade. Padrão a investigar.`,
      authority: r.authority,
      contractor: null,
      contractCount: r.n_sem_cpv,
      totalValue: r.total_sem_cpv ?? 0,
      contractIds: (r.ids ?? []).slice(0, 100).map(String),
    };
  });
}

/**
 * Detetor 6 — Monopólio de concelho / zona geográfica.
 * Por execution_location, um fornecedor que concentra ≥60% do valor total adjudicado
 * nessa zona — possível captura territorial do mercado público local.
 */
export async function detectMonopolioConcelho(): Promise<Signal[]> {
  const rows = await sql`
    WITH por_zona_fornecedor AS (
      SELECT
        execution_location                           AS zona,
        contractor,
        count(*)::int                                AS n,
        sum(value_eur)::float                       AS total,
        array_agg(id)                               AS ids
      FROM contracts
      WHERE execution_location IS NOT NULL
        AND contractor IS NOT NULL
        AND value_eur IS NOT NULL
      GROUP BY execution_location, contractor
    ), por_zona AS (
      SELECT execution_location AS zona, sum(value_eur)::float AS zona_total
      FROM contracts
      WHERE execution_location IS NOT NULL AND value_eur IS NOT NULL
      GROUP BY execution_location
    )
    SELECT
      zf.zona, zf.contractor, zf.n, zf.total, zf.ids,
      z.zona_total
    FROM por_zona_fornecedor zf
    JOIN por_zona z USING (zona)
    WHERE z.zona_total >= 100000
      AND zf.n >= 2
      AND zf.total / NULLIF(z.zona_total, 0) >= 0.6
    ORDER BY zf.total / NULLIF(z.zona_total, 0) DESC
    LIMIT 300`;

  return rows.map((r: any) => {
    const pct = Math.round((r.total / r.zona_total) * 100);
    const score = scoreMonopolioConcelho(pct, r.total);
    return {
      id: `mono:${r.zona}:${r.contractor}`,
      type: "concentracao" as Signal["type"],
      severity: sev(score),
      score,
      title: "Monopólio de fornecedor numa zona geográfica",
      description:
        `${r.contractor} concentra ${pct}% do valor adjudicado em "${r.zona}" ` +
        `(${fmt(r.total)} de ${fmt(r.zona_total)}, ${r.n} contratos). ` +
        `Possível captura territorial do mercado público local. Indício, não veredicto.`,
      authority: null,
      contractor: r.contractor,
      contractCount: r.n,
      totalValue: r.total,
      contractIds: (r.ids as string[]).slice(0, 100).map(String),
    };
  });
}

// ── agregador ─────────────────────────────────────────────────────────────

/** Corre todos os detetores extra em paralelo e devolve achatado por score desc. */
export async function getExtraSignals(): Promise<Signal[]> {
  const all = (
    await Promise.all([
      detectConcorrenteUnico(),
      detectPrazoCurto(),
      detectReincidencia(),
      detectValorRedondo(),
      detectCpvGenerico(),
      detectMonopolioConcelho(),
    ])
  ).flat();
  return all.sort((a, b) => b.score - a.score);
}
