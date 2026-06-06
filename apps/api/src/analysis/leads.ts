import { sql } from "../db/client";

/**
 * Leads de cruzamento — ligações entre as fontes internacionais
 * (GLEIF/OpenSanctions/TED) e as entidades/contratos nacionais, materializadas
 * em mv_lead_lei / mv_lead_sanction / mv_lead_ted (migração 046, populadas por
 * refresh-leads.ts). São PISTAS para investigação, não veredictos.
 *
 *  · sancao — adjudicatário nacional cujo nome casa (trgm ≥ 0.82) com uma
 *             empresa/organização SANCIONADA (OFAC/UE/ONU/…). Red flag forte.
 *  · ted    — adjudicatário nacional que também ganha procurement UE no TED.
 *  · lei    — entidade nacional com Legal Entity Identifier global (NIF↔LEI
 *             exato) → âncora para propriedade transfronteiriça.
 */

export type LeadKind = "sancao" | "ted" | "lei";
export type LeadSeverity = "alto" | "medio" | "baixo";

export interface Lead {
  id: string;
  kind: LeadKind;
  severity: LeadSeverity;
  score: number; // 0-100, para ordenação
  title: string;
  entityId: string;
  entityName: string;
  nif: string | null;
  matched: string; // nome externo / LEI / supplier que casou
  source: string; // OpenSanctions | TED | GLEIF
  similarity: number | null; // 0-1 (null nos exatos)
  exposure: number; // € adjudicado como contratante (proxy de risco)
  detail: string; // tópicos/países/LEI/etc — contexto legível
  url: string | null;
}

const sev = (score: number): LeadSeverity => (score >= 70 ? "alto" : score >= 45 ? "medio" : "baixo");
/** Boost 0-20 a partir da exposição (€ adjudicado), log-escalado. */
const expoBoost = (eur: number): number => (eur > 0 ? Math.min(20, Math.log10(eur + 1) * 3) : 0);
const eur0 = (v: number) =>
  new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

const MAX_PER_KIND = 500;

/** Sancionados ↔ contratantes nacionais (red flag forte). */
export async function leadsSancoes(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, sanction_id, sanction_name, topics,
           countries, datasets, sanction_url, sim::float AS sim, exposure::float AS exposure
    FROM mv_lead_sanction
    ORDER BY sim DESC, exposure DESC NULLS LAST
    LIMIT ${limit}`) as any[];
  return rows.map((r) => {
    const sim = Number(r.sim);
    const score = Math.round(75 + ((sim - 0.82) / 0.18) * 15 + expoBoost(r.exposure) * 0.5);
    const datasets = (r.datasets ?? []).slice(0, 3).join(", ");
    const countries = (r.countries ?? []).map((c: string) => c.toUpperCase()).join("/");
    return {
      id: `sancao:${r.entity_id}:${r.sanction_id}`,
      kind: "sancao" as const,
      severity: sev(score),
      score: Math.min(100, score),
      title: "Adjudicatário cruza com lista de sanções",
      entityId: r.entity_id,
      entityName: r.entity_name,
      nif: r.nif ?? null,
      matched: r.sanction_name,
      source: "OpenSanctions",
      similarity: sim,
      exposure: r.exposure ?? 0,
      detail:
        `casa com entidade sancionada "${r.sanction_name}"` +
        (countries ? ` (${countries})` : "") +
        (datasets ? ` — fontes: ${datasets}` : "") +
        ` · semelhança ${(sim * 100).toFixed(0)}%`,
      url: r.sanction_url ?? null,
    };
  });
}

/** Adjudicatários nacionais que também ganham procurement UE (TED). */
export async function leadsTed(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, ted_notices, ted_value::float AS ted_value,
           sim::float AS sim, exposure::float AS exposure
    FROM mv_lead_ted
    ORDER BY ted_value DESC NULLS LAST
    LIMIT ${limit}`) as any[];
  return rows.map((r) => {
    const score = Math.round(40 + Number(r.sim) * 15 + expoBoost(Number(r.ted_value)));
    return {
      id: `ted:${r.entity_id}`,
      kind: "ted" as const,
      severity: sev(score),
      score: Math.min(100, score),
      title: "Adjudicatário nacional também ganha no TED (UE)",
      entityId: r.entity_id,
      entityName: r.entity_name,
      nif: r.nif ?? null,
      matched: `${r.ted_notices} notices TED`,
      source: "TED",
      similarity: Number(r.sim),
      exposure: r.exposure ?? 0,
      detail: `${r.ted_notices} adjudicações UE no TED, ${eur0(Number(r.ted_value))} no total — também presente no BASE.gov nacional`,
      url: null,
    };
  });
}

/** Entidades nacionais com LEI global (NIF↔LEI exato) — enriquecimento. */
export async function leadsLei(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, lei, legal_name, legal_form, lei_status, exposure::float AS exposure
    FROM mv_lead_lei
    ORDER BY exposure DESC NULLS LAST
    LIMIT ${limit}`) as any[];
  return rows.map((r) => {
    const score = Math.round(25 + expoBoost(r.exposure));
    return {
      id: `lei:${r.entity_id}`,
      kind: "lei" as const,
      severity: sev(score),
      score: Math.min(100, score),
      title: "Entidade nacional com LEI global (GLEIF)",
      entityId: r.entity_id,
      entityName: r.entity_name,
      nif: r.nif ?? null,
      matched: r.lei,
      source: "GLEIF",
      similarity: null,
      exposure: r.exposure ?? 0,
      detail:
        `LEI ${r.lei}` +
        (r.legal_form ? ` · forma ${r.legal_form}` : "") +
        (r.lei_status ? ` · ${r.lei_status}` : "") +
        " — base para propriedade transfronteiriça",
      url: r.lei ? `https://search.gleif.org/#/record/${r.lei}` : null,
    };
  });
}

/** Todos os leads, ordenados por score desc. Tolerante: uma MV vazia/em falta
 * não derruba as restantes (ex.: refresh ainda não corrido). */
export async function getLeads(): Promise<Lead[]> {
  const results = await Promise.allSettled([leadsSancoes(), leadsTed(), leadsLei()]);
  const all: Lead[] = [];
  for (const r of results) if (r.status === "fulfilled") all.push(...r.value);
  return all.sort((a, b) => b.score - a.score);
}

/** Resumo por tipo (contagem + exposição) — contado DIRETAMENTE das MVs, por
 * isso reflete os totais REAIS (não o cap de MAX_PER_KIND da lista). Tolerante a
 * MV vazia/em falta. */
export async function getLeadsSummary(): Promise<{ kind: LeadKind; count: number; exposure: number }[]> {
  const q = async (kind: LeadKind, table: string, expoCol: string) => {
    try {
      const [r] = (await sql.unsafe(
        `SELECT count(*)::int AS count, COALESCE(sum(${expoCol}),0)::float AS exposure FROM ${table}`,
      )) as any[];
      return { kind, count: r.count as number, exposure: r.exposure as number };
    } catch {
      return { kind, count: 0, exposure: 0 };
    }
  };
  const out = await Promise.all([
    q("sancao", "mv_lead_sanction", "exposure"),
    q("ted", "mv_lead_ted", "ted_value"),
    q("lei", "mv_lead_lei", "exposure"),
  ]);
  return out.sort((a, b) => b.count - a.count);
}
