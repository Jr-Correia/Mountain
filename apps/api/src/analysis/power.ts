import { sql } from "../db/client";
import { cached, ANALYSIS_TTL } from "../cache";
import type {
  Government, GovernmentWithStats, OfficeHolder, Party, Election,
  PowerContext, TimelineItem,
} from "../domain/power";

// ─── Helpers de mapeamento de rows SQL → tipos de domínio ────────────────────
// IMPORTANTE: as colunas `date` são lidas pelo postgres.js como objetos Date.
// Por isso TODAS as queries formatam as datas com to_char(...,'YYYY-MM-DD'),
// devolvendo já strings ISO — caso contrário String(Date).slice(0,10) produz
// "Thu Nov 26" e quebra as comparações lexicográficas em pickActive().

function rowToGov(r: any): Government {
  return {
    id: r.id,
    number: Number(r.number),
    name: r.name,
    pm: r.pm,
    parties: r.parties ?? [],
    startDate: r.start_date ? String(r.start_date).slice(0, 10) : "",
    endDate: r.end_date ? String(r.end_date).slice(0, 10) : null,
    notes: r.notes ?? null,
  };
}

function rowToHolder(r: any): OfficeHolder {
  return {
    id: Number(r.id),
    holder: r.holder,
    office: r.office,
    organization: r.organization ?? null,
    party: r.party ?? null,
    startDate: r.start_date ? String(r.start_date).slice(0, 10) : "",
    endDate: r.end_date ? String(r.end_date).slice(0, 10) : null,
    governmentId: r.government_id ?? null,
  };
}

// Colunas de governo com datas já formatadas como texto ISO.
const GOV_COLS = sql`
  id, number, name, pm, parties,
  to_char(start_date, 'YYYY-MM-DD') AS start_date,
  to_char(end_date,   'YYYY-MM-DD') AS end_date,
  notes`;

const HOLDER_COLS = sql`
  id, holder, office, organization, party,
  to_char(start_date, 'YYYY-MM-DD') AS start_date,
  to_char(end_date,   'YYYY-MM-DD') AS end_date,
  government_id`;

// ─── Função pura — extraída para ser testável sem DB ─────────────────────────

/**
 * Dada uma lista de registos com start_date e end_date (pode ser null = em funções),
 * devolve os que estavam ativos na data `date` ("YYYY-MM-DD").
 * Função pura — não depende de DB; usada tanto pela análise como pelos testes.
 */
export function pickActive<T extends { startDate: string; endDate: string | null }>(
  rows: T[],
  date: string,
): T[] {
  return rows.filter(
    (r) => r.startDate <= date && (r.endDate === null || r.endDate >= date),
  );
}

/**
 * Dada uma lista de governos, devolve o governo ativo numa data.
 * Função pura — idêntica em lógica a pickActive mas tipada para Government.
 */
export function governmentAt(
  govs: Government[],
  date: string,
): Government | null {
  return (
    govs.find(
      (g) => g.startDate <= date && (g.endDate === null || g.endDate >= date),
    ) ?? null
  );
}

// ─── whoGoverned ─────────────────────────────────────────────────────────────

/**
 * Devolve o contexto de poder (governo, PM, Presidente, Min. Finanças)
 * vigente numa data ISO ("YYYY-MM-DD"). Default: hoje.
 */
export async function whoGoverned(date: string): Promise<PowerContext> {
  const govRows = await sql`
    SELECT ${GOV_COLS} FROM governments
    WHERE start_date <= ${date}
      AND (end_date IS NULL OR end_date >= ${date})
    ORDER BY start_date DESC
    LIMIT 1`;

  const government = govRows.length ? rowToGov(govRows[0]) : null;

  const holderRows = await sql`
    SELECT ${HOLDER_COLS} FROM office_holders
    WHERE start_date <= ${date}
      AND (end_date IS NULL OR end_date >= ${date})`;

  const holders = (holderRows as any[]).map(rowToHolder);
  const active = pickActive(holders, date);

  const primeMinister  = active.find((h) => h.office === "Primeiro-Ministro")  ?? null;
  const president      = active.find((h) => h.office === "Presidente da República") ?? null;
  const financeMinister= active.find((h) => h.office === "Ministro das Finanças")   ?? null;
  const otherOfficeholders = active.filter(
    (h) => !["Primeiro-Ministro", "Presidente da República", "Ministro das Finanças"].includes(h.office),
  );

  return { date, government, primeMinister, president, financeMinister, otherOfficeholders };
}

// ─── listGovernments ─────────────────────────────────────────────────────────

/** Todos os governos com nº de contratos, gasto total e sinais no mandato. */
export async function listGovernments(): Promise<GovernmentWithStats[]> {
  const rows = await sql`
    SELECT
      g.id, g.number, g.name, g.pm, g.parties,
      to_char(g.start_date, 'YYYY-MM-DD') AS start_date,
      to_char(g.end_date,   'YYYY-MM-DD') AS end_date,
      g.notes,
      coalesce(c.n, 0)::int          AS contract_count,
      coalesce(c.total, 0)::float    AS total_spending_eur
    FROM governments g
    LEFT JOIN LATERAL (
      SELECT
        count(*)                      AS n,
        sum(value_eur)                AS total
      FROM contracts
      WHERE value_eur IS NOT NULL
        AND coalesce(signing_date, publication_date) >= g.start_date
        AND coalesce(signing_date, publication_date) < coalesce(g.end_date, current_date + 1)
    ) c ON TRUE
    ORDER BY g.number`;

  // signalCount fica a 0 aqui para evitar ciclo de import com o módulo signals;
  // a UI cruza com /signals se necessário.
  return (rows as any[]).map((r) => ({
    ...rowToGov(r),
    contractCount: Number(r.contract_count),
    totalSpendingEur: Number(r.total_spending_eur),
    signalCount: 0,
  }));
}

// ─── listParties ─────────────────────────────────────────────────────────────

export async function listParties(): Promise<Party[]> {
  const rows = await sql`
    SELECT id, name, spectrum, color, to_char(founded, 'YYYY-MM-DD') AS founded
    FROM parties ORDER BY id`;
  return (rows as any[]).map((r) => ({
    id: r.id,
    name: r.name,
    spectrum: r.spectrum ?? null,
    color: r.color ?? null,
    founded: r.founded ? String(r.founded).slice(0, 10) : null,
  }));
}

// ─── powerTimeline ───────────────────────────────────────────────────────────

/**
 * Fluxo unificado por data, fundindo: mudanças de governo, eleições legislativas,
 * e os maiores eventos/sinais do sistema.
 */
export async function powerTimeline(
  from?: string,
  to?: string,
): Promise<TimelineItem[]> {
  const fromDate = from ?? "1976-01-01";
  const toDate   = to   ?? new Date().toISOString().slice(0, 10);

  const items: TimelineItem[] = [];

  // 1. Governos — cada um gera um item na data de início
  const govRows = await sql`
    SELECT ${GOV_COLS} FROM governments
    WHERE start_date >= ${fromDate} AND start_date <= ${toDate}
    ORDER BY start_date`;

  for (const r of govRows as any[]) {
    const g = rowToGov(r);
    items.push({
      date: g.startDate,
      kind: "government",
      title: `${g.name} — ${g.pm}`,
      description: `Partidos: ${g.parties.join(", ")}`,
      meta: { governmentId: g.id, pm: g.pm, parties: g.parties },
    });
  }

  // 2. Eleições
  const elecRows = await sql`
    SELECT id, type, to_char(date, 'YYYY-MM-DD') AS date, winner, turnout
    FROM elections
    WHERE date >= ${fromDate} AND date <= ${toDate}
    ORDER BY date`;

  for (const r of elecRows as any[]) {
    const e = r as any;
    items.push({
      date: String(e.date).slice(0, 10),
      kind: "election",
      title: `Eleições ${e.type} — vencedor: ${e.winner ?? "?"}`,
      description: null,
      meta: { electionId: e.id, type: e.type, winner: e.winner, turnout: e.turnout },
    });
  }

  // 3. Eventos de maior severidade (tabela events de realtime/histórico)
  try {
    const evRows = await sql`
      SELECT occurred_at::text AS date, title, type, severity
      FROM events
      WHERE occurred_at >= ${fromDate}::date
        AND occurred_at <= ${toDate}::date
        AND severity IN ('vermelho','laranja','critical','high','medium')
      ORDER BY occurred_at DESC
      LIMIT 100`;

    for (const r of evRows as any[]) {
      items.push({
        date: String(r.date).slice(0, 10),
        kind: "event",
        title: r.title ?? "Evento",
        description: null,
        meta: { type: r.type, severity: r.severity },
      });
    }
  } catch {
    // tabela events pode não existir em todas as fases; ignora silenciosamente
  }

  // Ordena por data ASC e devolve
  items.sort((a, b) => a.date.localeCompare(b.date));
  return items;
}

/** Versão cached da timeline (sem filtros, para o caso "geral"). */
export async function powerTimelineCached(
  from?: string,
  to?: string,
): Promise<TimelineItem[]> {
  // Se tiver filtros, não cacheia (resultado variável)
  if (from || to) return powerTimeline(from, to);
  return cached("power:timeline", ANALYSIS_TTL, () => powerTimeline());
}
