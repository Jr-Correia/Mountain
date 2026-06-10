/**
 * Análise — Pilar P6: Catálogo de Casos.
 *
 * Funções assíncronas que acedem à base de dados e enriquecem cada caso
 * com o contexto de poder vigente no início do mesmo (whoGoverned).
 *
 * NOTA ÉTICA: Os dados desta tabela descrevem investigações e processos
 * judiciais públicos. A plataforma regista factos processuais; não afirma
 * culpabilidade. Ver domínio em src/domain/case.ts.
 */

import { sql } from "../db/client";
import { cached, ANALYSIS_TTL } from "../cache";
import { whoGoverned } from "./power";
import type { Case, CaseSource } from "../domain/case";

// ─── Mapeamento de row SQL → tipo de domínio ────────────────────────────────
// Datas já vêm como strings "YYYY-MM-DD" graças ao to_char no SELECT.
// sources e raw são jsonb — o postgres.js devolve-os já como objetos JS.

function rowToCase(r: any): Omit<Case, "governedBy"> {
  return {
    id: r.id,
    name: r.name,
    summary: r.summary ?? null,
    startDate: r.start_date,   // to_char garante string ISO
    endDate: r.end_date ?? null,
    status: r.status,
    tags: r.tags ?? [],
    entities: r.entities ?? [],
    politicians: r.politicians ?? [],
    parties: r.parties ?? [],
    amountEur: r.amount_eur != null ? Number(r.amount_eur) : null,
    sources: parseJsonbArray<CaseSource>(r.sources),
  };
}

/** O postgres.js pode devolver jsonb como string (consoante versão); parse defensivo. */
function parseJsonbArray<T>(v: any): T[] {
  if (v == null) return [];
  if (typeof v === "string") {
    try { return JSON.parse(v) as T[]; } catch { return []; }
  }
  return Array.isArray(v) ? (v as T[]) : [];
}

// Colunas SELECT com datas já formatadas como texto ISO.
// Exclui a coluna `raw` (uso interno; não exposta na API).
const CASE_COLS = sql`
  id, name, summary,
  to_char(start_date, 'YYYY-MM-DD') AS start_date,
  to_char(end_date,   'YYYY-MM-DD') AS end_date,
  status, tags, entities, politicians, parties, amount_eur, sources`;

// ─── Enriquecimento com contexto de poder ────────────────────────────────────

async function enrichWithGovernedBy(c: Omit<Case, "governedBy">): Promise<Case> {
  if (!c.startDate) return { ...c, governedBy: null };

  const ctx = await whoGoverned(c.startDate);
  const gov = ctx.government;

  return {
    ...c,
    governedBy: gov
      ? { number: gov.number, name: gov.name, pm: gov.pm, parties: gov.parties }
      : null,
  };
}

// ─── listCases ───────────────────────────────────────────────────────────────

/**
 * Devolve todos os casos ordenados por start_date DESC, cada um enriquecido
 * com o governo vigente no início do caso.
 * Resultado cacheado por ANALYSIS_TTL (24h); invalidado após ingestão.
 */
export async function listCases(): Promise<Case[]> {
  return cached("cases:list", ANALYSIS_TTL, async () => {
    const rows = await sql`
      SELECT ${CASE_COLS}
      FROM cases
      ORDER BY start_date DESC`;

    const bare = (rows as any[]).map(rowToCase);
    // Enriquece em paralelo — whoGoverned também é cacheado internamente
    return Promise.all(bare.map(enrichWithGovernedBy));
  });
}

/** Pré-visualização leve para /overview (evita enriquecer todos os casos). */
export async function listCasesPreview(limit = 5): Promise<Case[]> {
  const rows = await sql`
    SELECT ${CASE_COLS}
    FROM cases
    ORDER BY start_date DESC
    LIMIT ${Math.min(Math.max(limit, 1), 20)}`;
  const bare = (rows as any[]).map(rowToCase);
  return Promise.all(bare.map(enrichWithGovernedBy));
}

// ─── getCase ─────────────────────────────────────────────────────────────────

/**
 * Devolve um caso pelo seu id (slug), enriquecido com governedBy.
 * Não cacheia individualmente — aproveita a cache da listagem.
 */
export async function getCase(id: string): Promise<Case | null> {
  // Tenta servir da cache da lista primeiro
  const all = await listCases();
  const hit = all.find((c) => c.id === id);
  if (hit !== undefined) return hit;

  // Fallback: query direta (caso a cache ainda não esteja populada)
  const rows = await sql`
    SELECT ${CASE_COLS}
    FROM cases
    WHERE id = ${id}
    LIMIT 1`;

  if (!(rows as any[]).length) return null;
  return enrichWithGovernedBy(rowToCase((rows as any[])[0]));
}
