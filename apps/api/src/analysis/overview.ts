/**
 * Pilar transversal — "Estado da Nação".
 *
 * Agrega contagens, destaques e contexto de poder numa única chamada
 * para alimentar a página-capa da plataforma Mountain.
 *
 * Cada secção tem o seu próprio try/catch: um módulo em falha degrada
 * graciosamente sem derrubar o resumo completo.
 */

import { sql } from "../db/client";
import { cached, ANALYSIS_TTL } from "../cache";
import { getSignals } from "./signals";
import { listCasesPreview } from "./cases";
import { hubs } from "./centrality";
import { whoGoverned } from "./power";
import { listEvents } from "../realtime/store";
import type { Signal } from "./signals";
import type { Case } from "../domain/case";
import type { HubResult } from "./centrality";
import type { EventRecord } from "../realtime/types";

// ─── Tipos exportados ────────────────────────────────────────────────────────

export interface OverviewCounts {
  contracts: number;
  entities: number;
  signals: number;
  cases: number;
  events: number;
  governments: number;
}

export interface TopSignal {
  id: string;
  type: string;
  severity: string;
  score: number;
  title: string;
  authority: string | null;
  contractor: string | null;
  totalValue: number;
}

export interface RecentCase {
  id: string;
  name: string;
  status: string;
  startDate: string | null;
  governedBy: { pm: string; parties: string[] } | null;
}

export interface TopHub {
  label: string;
  type: string;
  value: number;
  count: number;
}

export interface RecentEvent {
  id: string;
  type: string | null;
  title: string | null;
  occurredAt: string | null;
  severity: string | null;
  region: string | null;
}

export interface CurrentPower {
  government: { number: number; name: string; pm: string; parties: string[] } | null;
  president: { holder: string } | null;
}

export interface Overview {
  counts: OverviewCounts;
  topSignals: TopSignal[];
  recentCases: RecentCase[];
  topHubs: TopHub[];
  recentEvents: RecentEvent[];
  currentPower: CurrentPower;
}

// ─── Fontes conhecidas e tabelas correspondentes ─────────────────────────────

/** Fontes conhecidas no sistema — alinhadas com os valores de ingestion_runs.source. */
const KNOWN_SOURCES = [
  "base_contracts",
  "impic_entities",
  "fogos_events",
  "cases_seed",
  "governments_seed",
  "jurisprudence",
  "audit_reports",
  "parliament_initiatives",
] as const;

/** Tabelas principais para contar registos por fonte. */
const TABLE_COUNTS: Record<string, string> = {
  base_contracts:         "contracts",
  impic_entities:         "entities",
  fogos_events:           "events",
  cases_seed:             "cases",
  governments_seed:       "governments",
  jurisprudence:          "jurisprudence",
  audit_reports:          "audit_reports",
  parliament_initiatives: "parliament_initiatives",
};

/**
 * As corridas em `ingestion_runs.source` usam IDs de ingestão reais
 * (ex.: "dados.gov.pt/portal-base/contratos/2026", "base.gov.pt", "entidades"),
 * não os nomes internos de KNOWN_SOURCES. Emparelhamos por palavra-chave.
 */
const SOURCE_RUN_KEYWORDS: Record<string, string[]> = {
  base_contracts:         ["contratos", "base.gov", "modificacoes", "anuncios"],
  impic_entities:         ["entidades", "impic"],
  fogos_events:           ["fogos", "gdacs", "ipma", "sismos"],
  cases_seed:             ["cases", "casos"],
  governments_seed:       ["governments", "governos", "governo"],
  jurisprudence:          ["jurisprud", "dgsi", "acord"],
  audit_reports:          ["audit", "tcontas", "tribunal de contas"],
  parliament_initiatives: ["parliament", "parlamento", "iniciativ"],
};

export interface SourceLastRun {
  startedAt: string | null;
  finishedAt: string | null;
  status: string | null;
  recordsUpserted: number | null;
}

export interface SourceHealth {
  source: string;
  recordCount: number;
  lastRun: SourceLastRun | null;
}

// ─── Helpers internos ────────────────────────────────────────────────────────

/** Conta linhas de uma tabela. Devolve 0 se a tabela não existir (fase de bootstrap). */
async function tableCount(tableName: string): Promise<number> {
  try {
    // O nome da tabela é sempre uma constante interna — sem input do utilizador.
    // Usamos sql.unsafe apenas aqui, de forma controlada.
    const rows = await sql.unsafe(`SELECT count(*)::int AS n FROM ${tableName}`);
    return Number((rows as any[])[0]?.n ?? 0);
  } catch {
    return 0;
  }
}

// ─── getOverview ─────────────────────────────────────────────────────────────

/**
 * Devolve o resumo agregado da plataforma.
 * Resultado cacheado 24h; invalidado após ingestão.
 */
export async function getOverview(): Promise<Overview> {
  return cached("overview:summary", ANALYSIS_TTL, async () => {
    // ── counts ───────────────────────────────────────────────────────────────
    let counts: OverviewCounts = {
      contracts: 0, entities: 0, signals: 0,
      cases: 0, events: 0, governments: 0,
    };
    try {
      const [
        contractsN, entitiesN, eventsN, casesN, governmentsN,
      ] = await Promise.all([
        tableCount("contracts"),
        tableCount("entities"),
        tableCount("events"),
        tableCount("cases"),
        tableCount("governments"),
      ]);
      counts = {
        contracts: contractsN,
        entities: entitiesN,
        signals: 0,        // preenchido abaixo após getSignals
        cases: casesN,
        events: eventsN,
        governments: governmentsN,
      };
    } catch { /* degrada — fica a zeros */ }

    // ── topSignals ───────────────────────────────────────────────────────────
    let topSignals: TopSignal[] = [];
    let signalCount = 0;
    try {
      // Lê o cache partilhado com /signals (pré-aquecido por warmCache na ingestão).
      // Só calcula se estiver frio — NUNCA recalcula os ~16s a cada pedido do /overview,
      // e não compete com o REFRESH das materialized views durante a ingestão.
      const signals: Signal[] = await cached("signals", ANALYSIS_TTL, getSignals);
      signalCount = signals.length;
      topSignals = signals.slice(0, 5).map((s) => ({
        id: s.id,
        type: s.type,
        severity: s.severity,
        score: s.score,
        title: s.title,
        authority: s.authority,
        contractor: s.contractor,
        totalValue: s.totalValue,
      }));
    } catch { /* degrada graciosamente */ }

    counts = { ...counts, signals: signalCount };

    // ── recentCases ──────────────────────────────────────────────────────────
    let recentCases: RecentCase[] = [];
    try {
      const cases: Case[] = await listCasesPreview(5);
      recentCases = cases.map((c) => ({
        id: c.id,
        name: c.name,
        status: c.status,
        startDate: c.startDate ?? null,
        governedBy: c.governedBy
          ? { pm: c.governedBy.pm, parties: c.governedBy.parties }
          : null,
      }));
    } catch { /* degrada graciosamente */ }

    // ── topHubs ──────────────────────────────────────────────────────────────
    let topHubs: TopHub[] = [];
    try {
      const hubList: HubResult[] = await hubs(5);
      topHubs = hubList.map((h) => ({
        label: h.label,
        type: h.type,
        value: h.value,
        count: h.count,
      }));
    } catch { /* degrada graciosamente */ }

    // ── recentEvents ─────────────────────────────────────────────────────────
    let recentEvents: RecentEvent[] = [];
    try {
      const evs: EventRecord[] = await listEvents({ limit: 5 });
      recentEvents = evs.map((e) => ({
        id: e.id ?? "",
        type: e.type ?? null,
        title: e.title ?? null,
        occurredAt: e.occurredAt ?? null,
        severity: e.severity ?? null,
        region: e.region ?? null,
      }));
    } catch { /* degrada graciosamente */ }

    // ── currentPower ─────────────────────────────────────────────────────────
    let currentPower: CurrentPower = { government: null, president: null };
    try {
      const today = new Date().toISOString().slice(0, 10);
      const ctx = await whoGoverned(today);
      currentPower = {
        government: ctx.government
          ? {
              number: ctx.government.number,
              name: ctx.government.name,
              pm: ctx.government.pm,
              parties: ctx.government.parties,
            }
          : null,
        president: ctx.president
          ? { holder: ctx.president.holder }
          : null,
      };
    } catch { /* degrada graciosamente */ }

    return { counts, topSignals, recentCases, topHubs, recentEvents, currentPower };
  });
}

// ─── getSourcesHealth ────────────────────────────────────────────────────────

/**
 * Para cada fonte conhecida, devolve:
 * - recordCount: número de linhas na tabela principal associada.
 * - lastRun: última corrida de ingestão registada em ingestion_runs.
 *
 * Usa DISTINCT ON para obter a corrida mais recente por fonte
 * (PostgreSQL; ordenado por started_at DESC).
 */
export async function getSourcesHealth(): Promise<SourceHealth[]> {
  return cached("overview:sources-health", ANALYSIS_TTL, async () => {
    // Última corrida por cada `source` cru de ingestion_runs.
    const runs: (SourceLastRun & { source: string })[] = [];
    try {
      const rows = await sql`
        SELECT DISTINCT ON (source)
          source,
          to_char(started_at,  'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS started_at,
          to_char(finished_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS finished_at,
          status,
          records_upserted
        FROM ingestion_runs
        ORDER BY source, started_at DESC`;

      for (const r of rows as any[]) {
        runs.push({
          source:          r.source,
          startedAt:       r.started_at  ?? null,
          finishedAt:      r.finished_at ?? null,
          status:          r.status      ?? null,
          recordsUpserted: r.records_upserted != null ? Number(r.records_upserted) : null,
        });
      }
    } catch {
      // ingestion_runs pode não existir em instâncias de bootstrap; produz null para todas
    }

    // Emparelha as corridas (IDs reais) com cada fonte conhecida por palavra-chave,
    // ficando com a mais recente.
    const matchLastRun = (known: string): SourceLastRun | null => {
      const kws = SOURCE_RUN_KEYWORDS[known] ?? [known];
      const matches = runs.filter((r) => {
        const s = r.source.toLowerCase();
        return s === known || kws.some((kw) => s.includes(kw));
      });
      if (matches.length === 0) return null;
      matches.sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""));
      const { source: _omit, ...rest } = matches[0];
      return rest;
    };

    const results = await Promise.all(
      KNOWN_SOURCES.map(async (source): Promise<SourceHealth> => {
        const tableName = TABLE_COUNTS[source];
        const recordCount = tableName ? await tableCount(tableName) : 0;
        return { source, recordCount, lastRun: matchLastRun(source) };
      }),
    );

    return results;
  });
}
