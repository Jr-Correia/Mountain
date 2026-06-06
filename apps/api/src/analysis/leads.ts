import { sql } from "../db/client";
import { getLeadVerdicts } from "../repo/lead-verdicts";

/**
 * Leads de cruzamento — ligações entre as fontes internacionais
 * (GLEIF/OpenSanctions/TED) e as entidades/contratos nacionais, materializadas
 * em mv_lead_lei / mv_lead_sanction / mv_lead_ted (migração 046, populadas por
 * refresh-leads.ts). São PISTAS para investigação, não veredictos.
 *
 *  · sancao   — adjudicatário nacional cujo nome casa (trgm ≥ 0.82) com uma
 *               empresa/organização SANCIONADA (OFAC/UE/ONU/…). Red flag forte.
 *  · ted      — adjudicatário nacional que também ganha procurement UE no TED.
 *  · lei      — entidade nacional com Legal Entity Identifier global (NIF↔LEI
 *               exato) → âncora para propriedade transfronteiriça.
 *  · subsidio — recebe subsídios EU/PAC (eu_grants) E ganha contratos públicos
 *               (NIF exato) → concentração/captura de dinheiro público.
 *  · media    — dono/operador de órgão de comunicação (ERC) que adjudica
 *               (nome trgm) → captura mediática / conflito de imprensa.
 *  · interesses — entidade no registo de interesses de deputado que adjudica
 *               (nome trgm) → conflito de interesse.
 *  · certificada — formadora certificada DGERT que adjudica (NIF exato).
 *  · eleito   — eleito local cujo nome casa com um adjudicatário (nome trgm)
 *               → possível conflito de interesses; PISTA p/ juiz-IA.
 */

export type LeadKind =
  | "sancao" | "ted" | "lei" | "subsidio" | "media" | "interesses" | "certificada" | "eleito";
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
  // Veredicto do juiz-IA (só presente nos leads já julgados — sobretudo sanções).
  verdict?: "provavel" | "coincidencia" | "incerto" | null;
  confidence?: number | null; // 0..1
  reasoning?: string | null;
}

const sev = (score: number): LeadSeverity => (score >= 70 ? "alto" : score >= 45 ? "medio" : "baixo");
/** Boost 0-20 a partir da exposição (€ adjudicado), log-escalado. */
const expoBoost = (eur: number): number => (eur > 0 ? Math.min(20, Math.log10(eur + 1) * 3) : 0);
const eur0 = (v: number) =>
  new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

const MAX_PER_KIND = 500;

// ── Mappers puros (linha da MV → Lead) ───────────────────────────────────────
function mapSancao(r: any): Lead {
  const sim = Number(r.sim);
  const score = Math.round(75 + ((sim - 0.82) / 0.18) * 15 + expoBoost(r.exposure) * 0.5);
  const datasets = (r.datasets ?? []).slice(0, 3).join(", ");
  const countries = (r.countries ?? []).map((c: string) => c.toUpperCase()).join("/");
  return {
    id: `sancao:${r.entity_id}:${r.sanction_id}`, kind: "sancao", severity: sev(score), score: Math.min(100, score),
    title: "Adjudicatário cruza com lista de sanções", entityId: r.entity_id, entityName: r.entity_name, nif: r.nif ?? null,
    matched: r.sanction_name, source: "OpenSanctions", similarity: sim, exposure: r.exposure ?? 0,
    detail: `casa com entidade sancionada "${r.sanction_name}"` + (countries ? ` (${countries})` : "") +
      (datasets ? ` — fontes: ${datasets}` : "") + ` · semelhança ${(sim * 100).toFixed(0)}%`,
    url: r.sanction_url ?? null,
  };
}
function mapTed(r: any): Lead {
  const supplier: string | null = r.supplier_sample ?? null;
  const score = Math.round(40 + Number(r.sim) * 15 + expoBoost(Number(r.ted_value)));
  return {
    id: `ted:${r.entity_id}`, kind: "ted", severity: sev(score), score: Math.min(100, score),
    title: "Adjudicatário nacional também ganha no TED (UE)", entityId: r.entity_id, entityName: r.entity_name, nif: r.nif ?? null,
    matched: supplier ?? `${r.ted_notices} notices TED`, source: "TED", similarity: Number(r.sim), exposure: r.exposure ?? 0,
    detail: (supplier ? `ganha no TED como "${supplier}" — ` : "") +
      `${r.ted_notices} adjudicações UE, ${eur0(Number(r.ted_value))} no total — também no BASE.gov nacional`,
    url: null,
  };
}
function mapLei(r: any): Lead {
  const score = Math.round(25 + expoBoost(r.exposure));
  return {
    id: `lei:${r.entity_id}`, kind: "lei", severity: sev(score), score: Math.min(100, score),
    title: "Entidade nacional com LEI global (GLEIF)", entityId: r.entity_id, entityName: r.entity_name, nif: r.nif ?? null,
    matched: r.lei, source: "GLEIF", similarity: null, exposure: r.exposure ?? 0,
    detail: `LEI ${r.lei}` + (r.legal_form ? ` · forma ${r.legal_form}` : "") +
      (r.lei_status ? ` · ${r.lei_status}` : "") + " — base para propriedade transfronteiriça",
    url: r.lei ? `https://search.gleif.org/#/record/${r.lei}` : null,
  };
}
function mapSubsidio(r: any): Lead {
  const paid = Number(r.subsidy_paid) || 0;
  const approved = Number(r.subsidy_approved) || 0;
  const subsidy = paid || approved;
  const contracts = Number(r.exposure) || 0;
  // "Captura" = AMBOS altos. Pontua/ordena pelo mínimo dos dois → um organismo que
  // só gere fundos (subsídio enorme, ~0 contratos) afunda; quem soma os dois canais sobe.
  const both = Math.min(subsidy, contracts);
  const s = Math.min(100, Math.round(30 + expoBoost(both) * 2.5));
  const progs = (r.programmes ?? []).filter(Boolean).join(", ");
  return {
    id: `subsidio:${r.entity_id}`, kind: "subsidio", severity: sev(s), score: s,
    title: "Recebe subsídios públicos e ganha contratos", entityId: r.entity_id, entityName: r.entity_name, nif: r.nif ?? null,
    matched: `${r.grant_count} subsídios`, source: "eu_grants", similarity: null, exposure: contracts,
    detail: `${r.grant_count} subsídios (${eur0(subsidy)} ${paid ? "pagos" : "aprovados"}` +
      (progs ? `, ${progs}` : "") + `) + ${eur0(contracts)} em contratos — concentração de fundos públicos`,
    url: null,
  };
}
function mapMedia(r: any): Lead {
  const sim = Number(r.sim) || 0;
  const outlets = (r.media_outlets ?? []).filter(Boolean);
  const roles = (r.roles ?? []).filter(Boolean).join("/");
  let s = Math.min(100, Math.round(35 + expoBoost(r.exposure) * 2.5 + Math.min(Number(r.media_count) || 0, 10) * 1.5));
  if (sim < 1) s = Math.round(s * 0.9);
  return {
    id: `media:${r.entity_id}`, kind: "media", severity: sev(s), score: s,
    title: "Controla órgãos de comunicação e ganha contratos", entityId: r.entity_id, entityName: r.entity_name, nif: r.nif ?? null,
    matched: `${r.media_count} órgão(s) de media`, source: "ERC (media)", similarity: sim, exposure: Number(r.exposure) || 0,
    detail: `dono/${roles || "operador"} de ${r.media_count} órgão(s) de comunicação` +
      (outlets.length ? ` (${outlets.slice(0, 3).join(", ")}${Number(r.media_count) > 3 ? ", …" : ""})` : "") +
      ` + ${eur0(Number(r.exposure) || 0)} em contratos — possível captura mediática` + (sim < 1 ? ` · match por nome ${(sim * 100).toFixed(0)}%` : ""),
    url: null,
  };
}
function mapInteresses(r: any): Lead {
  const sim = Number(r.sim) || 0;
  const deputies = (r.deputies ?? []).filter(Boolean);
  const cats = (r.categories ?? []).filter(Boolean);
  const isPub = !!r.is_public_org;
  const isBiz = cats.some((c: string) => c === "participacao-social" || c === "atividade");
  let s = 30 + expoBoost(r.exposure) * 2.5;
  if (isBiz) s += 15;
  if (isPub) s -= 25;
  if (sim < 1) s -= 5;
  s = Math.max(5, Math.min(100, Math.round(s)));
  return {
    id: `interesses:${r.entity_id}`, kind: "interesses", severity: sev(s), score: s,
    title: "No registo de interesses de deputado e ganha contratos", entityId: r.entity_id, entityName: r.entity_name, nif: r.nif ?? null,
    matched: `${r.deputy_count} deputado(s)`, source: "Registo de Interesses (AR)", similarity: sim, exposure: Number(r.exposure) || 0,
    detail: `${r.deputy_count} deputado(s)` + (deputies.length ? ` (${deputies.slice(0, 2).join(", ")})` : "") +
      ` declara(m) interesse${cats.length ? ` [${cats.join("/")}]` : ""} + ${eur0(Number(r.exposure) || 0)} em contratos` +
      (isPub ? " · organismo público (cargo, não interesse privado)" : ""),
    url: null,
  };
}
function mapCertificada(r: any): Lead {
  const areas = (r.areas ?? []).filter(Boolean);
  const s = Math.min(100, Math.round(28 + expoBoost(r.exposure) * 2.2));
  return {
    id: `certificada:${r.entity_id}`, kind: "certificada", severity: sev(s), score: s,
    title: "Entidade formadora certificada (DGERT) que ganha contratos", entityId: r.entity_id, entityName: r.entity_name, nif: r.nif ?? null,
    matched: r.certifier || "DGERT", source: "DGERT", similarity: null, exposure: Number(r.exposure) || 0,
    detail: `entidade certificada (${r.certifier || "DGERT"}${r.cert_status ? `, ${r.cert_status}` : ""}` +
      (areas.length ? `, áreas ${areas.slice(0, 3).join("/")}` : "") +
      `) + ${eur0(Number(r.exposure) || 0)} em contratos — formação financiada por fundos públicos`,
    url: null,
  };
}
function mapEleito(r: any): Lead {
  const sim = Number(r.sim) || 0;
  const person = (r.matched_names ?? [])[0] ?? "";
  const office = ((r.offices ?? [])[0] ?? "").replace(/_/g, " ");
  const muni = (r.municipalities ?? [])[0] ?? "";
  const party = (r.parties ?? [])[0] ?? "";
  const s = Math.min(100, Math.round(40 + expoBoost(r.exposure) * 2.0 + (sim >= 0.999 ? 8 : 0)));
  return {
    id: `eleito:${r.entity_id}`, kind: "eleito", severity: sev(s), score: s,
    title: "Eleito local com nome de adjudicatário (possível conflito)", entityId: r.entity_id, entityName: r.entity_name, nif: r.nif ?? null,
    matched: person || `${r.official_count} eleito(s)`, source: "Eleitos (SGMAI)", similarity: sim, exposure: Number(r.exposure) || 0,
    detail: `${person}${office || muni || party ? ` (${[office, muni, party].filter(Boolean).join(" · ")})` : ""}` +
      ` casa (${(sim * 100).toFixed(0)}%) com adjudicatário de ${eur0(Number(r.exposure) || 0)} — pista de conflito, confirmar identidade`,
    url: null,
  };
}

/** Sancionados ↔ contratantes nacionais (red flag forte). */
export async function leadsSancoes(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, sanction_id, sanction_name, topics,
           countries, datasets, sanction_url, sim::float AS sim, exposure::float AS exposure
    FROM mv_lead_sanction
    ORDER BY sim DESC, exposure DESC NULLS LAST
    LIMIT ${limit}`) as any[];
  return rows.map(mapSancao);
}

/** Adjudicatários nacionais que também ganham procurement UE (TED). */
export async function leadsTed(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, ted_notices, ted_value::float AS ted_value,
           supplier_sample, sim::float AS sim, exposure::float AS exposure
    FROM mv_lead_ted
    ORDER BY ted_value DESC NULLS LAST
    LIMIT ${limit}`) as any[];
  return rows.map(mapTed);
}

/** Entidades nacionais com LEI global (NIF↔LEI exato) — enriquecimento. */
export async function leadsLei(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, lei, legal_name, legal_form, lei_status, exposure::float AS exposure
    FROM mv_lead_lei
    ORDER BY exposure DESC NULLS LAST
    LIMIT ${limit}`) as any[];
  return rows.map(mapLei);
}

/** Subsídio + contrato (NIF exato) — concentração de fundos públicos. Só
 * entidades que ganham contratos COMO ADJUDICATÁRIO (exposure>0), ordenadas pelo
 * mínimo entre subsídio e contratos (a magnitude da "captura"). */
export async function leadsSubsidio(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, grant_count, subsidy_approved::float AS subsidy_approved,
           subsidy_paid::float AS subsidy_paid, programmes, exposure::float AS exposure
    FROM mv_lead_subsidio
    WHERE exposure > 0
    ORDER BY LEAST(GREATEST(subsidy_paid, subsidy_approved), exposure) DESC NULLS LAST
    LIMIT ${limit}`) as any[];
  return rows.map(mapSubsidio);
}

/** Captura mediática — dono de media que adjudica (nome trgm ≥0.9). */
export async function leadsMedia(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, media_count, media_outlets, roles, sim::float AS sim,
           exposure::float AS exposure, num_contracts FROM mv_lead_media
    ORDER BY exposure DESC NULLS LAST LIMIT ${limit}`) as any[];
  return rows.map(mapMedia);
}
/** Conflito de interesse — entidade no registo de interesses de deputado (nome trgm). */
export async function leadsInteresses(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, deputy_count, deputies, categories, is_public_org,
           sim::float AS sim, exposure::float AS exposure, num_contracts FROM mv_lead_interesses
    ORDER BY exposure DESC NULLS LAST LIMIT ${limit}`) as any[];
  return rows.map(mapInteresses);
}
/** Formadora certificada DGERT que adjudica (NIF exato). */
export async function leadsCertificada(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, certifier, cert_status, areas, cert_count,
           exposure::float AS exposure, num_contracts FROM mv_lead_certificada
    WHERE exposure > 0 ORDER BY exposure DESC NULLS LAST LIMIT ${limit}`) as any[];
  return rows.map(mapCertificada);
}
/** Eleito local com nome de adjudicatário (nome trgm; PISTA, homónimos). */
export async function leadsEleito(limit = MAX_PER_KIND): Promise<Lead[]> {
  const rows = (await sql`
    SELECT entity_id, entity_name, nif, official_count, sim::float AS sim, matched_names,
           offices, municipalities, parties, exposure::float AS exposure, num_contracts
    FROM mv_lead_eleito ORDER BY exposure DESC NULLS LAST LIMIT ${limit}`) as any[];
  return rows.map(mapEleito);
}

/** Tipos onde a identidade confirmada ('provavel') é, POR SI, um risco → sobem a
 * ALTO: sanção (entidade sancionada) e eleito (político que adjudica em nome
 * próprio). Em media/interesses o 'provavel' só confirma o match (a severidade
 * fica pelo score base, que já despromove organismos públicos via is_public_org);
 * em ted/lei/certificada/subsidio idem (confirmam identidade, não são red flag). */
const REDFLAG_KINDS = new Set<LeadKind>(["sancao", "eleito"]);

/**
 * Aplica os veredictos do juiz-IA a um lead: anexa verdict/confidence/reasoning
 * e RE-PRIORIZA. 'coincidencia' afunda sempre (baixo); 'provavel' sobe a ALTO nos
 * tipos de conflito (REDFLAG_KINDS), senão mantém o score.
 */
function applyVerdict(l: Lead, v?: { verdict: Lead["verdict"]; confidence: number; reasoning: string | null }): Lead {
  if (!v) return l;
  let { score, severity } = l;
  if (v.verdict === "coincidencia") { score = Math.round(score * 0.35); severity = "baixo"; }
  else if (v.verdict === "provavel" && REDFLAG_KINDS.has(l.kind)) { score = Math.min(100, Math.max(score, 88)); severity = "alto"; }
  return { ...l, score, severity, verdict: v.verdict, confidence: v.confidence, reasoning: v.reasoning };
}

/** Leads de UMA entidade (para a ficha /entidades/:id). Consulta as MVs por
 * entity_id (indexado) e aplica os veredictos. Tolerante a MV em falta. */
export async function leadsForEntity(entityId: string): Promise<Lead[]> {
  const safe = async (q: Promise<any>, map: (r: any) => Lead): Promise<Lead[]> => {
    try { return ((await q) as any[]).map(map); } catch { return []; }
  };
  const [sanc, ted, lei, subs, media, inter, cert, eleito] = await Promise.all([
    safe(sql`SELECT entity_id, entity_name, nif, sanction_id, sanction_name, topics, countries, datasets, sanction_url, sim::float AS sim, exposure::float AS exposure FROM mv_lead_sanction WHERE entity_id = ${entityId}`, mapSancao),
    safe(sql`SELECT entity_id, entity_name, nif, ted_notices, ted_value::float AS ted_value, supplier_sample, sim::float AS sim, exposure::float AS exposure FROM mv_lead_ted WHERE entity_id = ${entityId}`, mapTed),
    safe(sql`SELECT entity_id, entity_name, nif, lei, legal_name, legal_form, lei_status, exposure::float AS exposure FROM mv_lead_lei WHERE entity_id = ${entityId}`, mapLei),
    safe(sql`SELECT entity_id, entity_name, nif, grant_count, subsidy_approved::float AS subsidy_approved, subsidy_paid::float AS subsidy_paid, programmes, exposure::float AS exposure FROM mv_lead_subsidio WHERE entity_id = ${entityId}`, mapSubsidio),
    safe(sql`SELECT entity_id, entity_name, nif, media_count, media_outlets, roles, sim::float AS sim, exposure::float AS exposure, num_contracts FROM mv_lead_media WHERE entity_id = ${entityId}`, mapMedia),
    safe(sql`SELECT entity_id, entity_name, nif, deputy_count, deputies, categories, is_public_org, sim::float AS sim, exposure::float AS exposure, num_contracts FROM mv_lead_interesses WHERE entity_id = ${entityId}`, mapInteresses),
    safe(sql`SELECT entity_id, entity_name, nif, certifier, cert_status, areas, cert_count, exposure::float AS exposure, num_contracts FROM mv_lead_certificada WHERE entity_id = ${entityId}`, mapCertificada),
    safe(sql`SELECT entity_id, entity_name, nif, official_count, sim::float AS sim, matched_names, offices, municipalities, parties, exposure::float AS exposure, num_contracts FROM mv_lead_eleito WHERE entity_id = ${entityId}`, mapEleito),
  ]);
  let all = [...sanc, ...ted, ...lei, ...subs, ...media, ...inter, ...cert, ...eleito];
  const verdicts = await getLeadVerdicts(all.map((l) => l.id));
  all = all.map((l) => applyVerdict(l, verdicts.get(l.id)));
  return all.sort((a, b) => b.score - a.score);
}

/** Todos os leads, ordenados por score desc (após veredictos do juiz-IA).
 * Tolerante: MV/tabela em falta não derruba as restantes. */
export async function getLeads(): Promise<Lead[]> {
  const results = await Promise.allSettled([
    leadsSancoes(), leadsTed(), leadsLei(), leadsSubsidio(),
    leadsMedia(), leadsInteresses(), leadsCertificada(), leadsEleito(),
  ]);
  let all: Lead[] = [];
  for (const r of results) if (r.status === "fulfilled") all.push(...r.value);
  const verdicts = await getLeadVerdicts(all.map((l) => l.id));
  all = all.map((l) => applyVerdict(l, verdicts.get(l.id)));
  return all.sort((a, b) => b.score - a.score);
}

/** Resumo por tipo (contagem + exposição) — contado DIRETAMENTE das MVs, por
 * isso reflete os totais REAIS (não o cap de MAX_PER_KIND da lista). Tolerante a
 * MV vazia/em falta. */
export async function getLeadsSummary(): Promise<{ kind: LeadKind; count: number; exposure: number }[]> {
  const q = async (kind: LeadKind, table: string, expoCol: string, where = "") => {
    try {
      const [r] = (await sql.unsafe(
        `SELECT count(*)::int AS count, COALESCE(sum(${expoCol}),0)::float AS exposure FROM ${table} ${where}`,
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
    q("subsidio", "mv_lead_subsidio", "subsidy_paid", "WHERE exposure > 0"),
    q("media", "mv_lead_media", "exposure"),
    q("interesses", "mv_lead_interesses", "exposure"),
    q("certificada", "mv_lead_certificada", "exposure", "WHERE exposure > 0"),
    q("eleito", "mv_lead_eleito", "exposure"),
  ]);
  return out.sort((a, b) => b.count - a.count);
}
