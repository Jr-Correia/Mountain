import { sql } from "../db/client";
import { cached, ANALYSIS_TTL } from "../cache";

// ─────────────────────────────────────────────────────────────────────────────
// DETETORES DE INTEGRIDADE — Pilar P2
// ─────────────────────────────────────────────────────────────────────────────
// Três cruzamentos de alto valor usando dados já presentes na base:
//   1. revolvingDoor  — titulares de cargos vs. adjudicatários (por nome)
//   2. offshoreContractors — adjudicatários registados em jurisdições de risco
//   3. preElectionSpikes — picos de adjudicação na janela pré-eleitoral
//
// ⚠️  CAUTELA ÉTICA (revolving door)
// O cruzamento por nome tem ALTO risco de homonímia e difamação. Por isso:
//   - só cruzamos nomes COMPLETOS (>= 2 palavras, >= 8 caracteres após normalização)
//   - cada resultado leva `note` com aviso de "indício fraco / possível homonímia"
//   - scores baixos; linguagem: "possível", "a confirmar" — NUNCA afirmações
// Os resultados geram pistas para verificação humana, não acusações.
// ─────────────────────────────────────────────────────────────────────────────

// ─── Utilitários de texto (funções puras) ────────────────────────────────────

/** Normaliza uma string para comparação insensível a acentos e caixa. */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // remove diacríticos
    .toLowerCase()
    .trim();
}

/**
 * Correspondência de nome completo: devolve `true` se `personName` aparece,
 * normalizado, no texto `companyText` (nome do adjudicatário ou razão social).
 *
 * Requisitos mínimos de segurança anti-homonímia:
 *   - O nome da pessoa tem de ter >= 2 palavras
 *   - O nome normalizado tem de ter >= 8 caracteres
 *   - A correspondência é por inclusão de substring (nome completo dentro do texto)
 *     — nunca por correspondência parcial de 1 palavra só
 *
 * Função pura — sem acesso a DB; exportada para testes.
 */
export function nameMatch(personName: string, companyText: string): boolean {
  const normPerson = normalize(personName);
  const normCompany = normalize(companyText);

  // Rejeitar nomes demasiado curtos ou com apenas 1 palavra
  const words = normPerson.split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;
  if (normPerson.replace(/\s+/g, "").length < 8) return false;

  return normCompany.includes(normPerson);
}

// ─── Lista de jurisdições offshore / alto risco ───────────────────────────────

/** Lista de códigos ISO-2 e nomes PT de jurisdições offshore ou de alto risco fiscal. */
const OFFSHORE_CODES = new Set([
  "KY", // Ilhas Caimão
  "VG", // Ilhas Virgens Britânicas
  "BM", // Bermudas
  "BS", // Bahamas
  "PA", // Panamá
  "GI", // Gibraltar
  "LI", // Liechtenstein
  "MC", // Mónaco
  "SC", // Seicheles
  "MU", // Maurícias
  "JE", // Jersey
  "GG", // Guernsey
  "IM", // Ilha de Man
  "AE", // Emirados Árabes Unidos
  "HK", // Hong Kong
  "SG", // Singapura
  "LU", // Luxemburgo
  "MT", // Malta
  "CY", // Chipre
  "AD", // Andorra
  "SM", // San Marino
  "AG", // Antígua e Barbuda
  "BZ", // Belize
  "BH", // Barém
  "TC", // Ilhas Turks e Caicos
  "KN", // São Cristóvão e Névis
  "WS", // Samoa
]);

/** Nomes em português que devem ser reconhecidos mesmo sem código correto. */
const OFFSHORE_NAME_FRAGMENTS = [
  "caim", "cayman", // "caimão" → normaliza para "caima" (remove ~); "caim" cobre ambos
  "virgens", "virgin",
  "bermudas", "bermuda",
  "bahamas",
  "panamá", "panama",
  "gibraltar",
  "liechtenstein",
  "mónaco", "monaco",
  "seicheles", "seychelles",
  "maurícias", "mauritius",
  "jersey",
  "guernsey",
  "ilha de man", "isle of man",
  "emirados", "emirates",
  "hong kong",
  "luxemburgo", "luxembourg",
  "andorra",
  "belize",
  "turks",
  "nevis",
  "samoa",
];

/**
 * Devolve `true` se o código de país ou nome indica jurisdição offshore/risco.
 * Função pura — exportada para testes.
 */
export function isOffshore(countryCode: string | null, country: string | null): boolean {
  if (countryCode && OFFSHORE_CODES.has(countryCode.toUpperCase().trim())) return true;
  if (country) {
    const norm = normalize(country);
    return OFFSHORE_NAME_FRAGMENTS.some((frag) => norm.includes(frag));
  }
  return false;
}

// ─── Utilitários de datas (funções puras) ─────────────────────────────────────

/**
 * Dias entre duas datas ISO "YYYY-MM-DD" (b - a; positivo se b > a).
 * Função pura — exportada para testes.
 */
export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000);
}

/**
 * Devolve `true` se `contractDate` está dentro de `windowDays` dias ANTES de `electionDate`.
 * Função pura — exportada para testes.
 */
export function inWindow(contractDate: string, electionDate: string, windowDays: number): boolean {
  const diff = daysBetween(contractDate, electionDate); // electionDate - contractDate
  return diff >= 0 && diff <= windowDays;
}

// ─── Tipos de domínio ─────────────────────────────────────────────────────────

export interface RevolvingDoorResult {
  person: string;
  office: string;
  party: string | null;
  company: string;
  contractCount: number;
  totalValue: number;
  /** Aviso ético obrigatório — gerado automaticamente em cada resultado. */
  note: string;
  confidence: "baixa";
}

export interface OffshoreContractorResult {
  contractor: string;
  country: string | null;
  countryCode: string | null;
  contractCount: number;
  totalValue: number;
}

export interface PreElectionSpikeResult {
  authority: string;
  electionDate: string;
  electionType: string;
  contractCount: number;
  totalValue: number;
}

// ─── 1. Revolving Door ────────────────────────────────────────────────────────

/**
 * Cruza `office_holders.holder` (titulares de cargos públicos) com
 * `contracts.contractor` por nome completo (função pura `nameMatch`).
 *
 * ⚠️  ALTO RISCO DE HOMONÍMIA — ver nota ética no topo do ficheiro.
 * Todos os resultados são marcados como "indício fraco; possível homonímia".
 * Este detector gera PISTAS para verificação humana, não conclusões.
 */
export async function revolvingDoor(): Promise<RevolvingDoorResult[]> {
  // Carrega titulares de cargos
  const holderRows = await sql`
    SELECT
      holder,
      office,
      party
    FROM office_holders
    WHERE holder IS NOT NULL
    ORDER BY holder`;

  // Carrega pares (adjudicatário, n, total) — evita trazer todas as linhas de contratos
  const contractRows = await sql`
    SELECT
      contractor,
      count(*)::int                AS contract_count,
      coalesce(sum(value_eur), 0)::float AS total_value
    FROM contracts
    WHERE contractor IS NOT NULL
    GROUP BY contractor
    ORDER BY contractor`;

  const results: RevolvingDoorResult[] = [];

  for (const h of holderRows as any[]) {
    const personName: string = h.holder ?? "";
    if (!personName) continue;

    for (const c of contractRows as any[]) {
      const companyName: string = c.contractor ?? "";
      if (!companyName) continue;

      if (nameMatch(personName, companyName)) {
        results.push({
          person: personName,
          office: h.office ?? "",
          party: h.party ?? null,
          company: companyName,
          contractCount: Number(c.contract_count),
          totalValue: Number(c.total_value),
          // Aviso ético obrigatório — nunca remover
          note: "Indício fraco — possível homonímia; requer verificação manual antes de qualquer conclusão",
          confidence: "baixa",
        });
      }
    }
  }

  // Ordena por valor total DESC para priorizar revisão
  results.sort((a, b) => b.totalValue - a.totalValue);
  return results;
}

// ─── 2. Offshore Contractors ──────────────────────────────────────────────────

/**
 * Devolve adjudicatários (`entities` com `as_contractor_value > 0`) cujo
 * `country_code` ou `country` indica uma jurisdição offshore ou de risco fiscal.
 */
export async function offshoreContractors(): Promise<OffshoreContractorResult[]> {
  // Carrega entidades com atividade como adjudicatário
  const rows = await sql`
    SELECT
      name       AS contractor,
      country,
      country_code,
      as_contractor_value::float AS total_value
    FROM entities
    WHERE as_contractor_value IS NOT NULL
      AND as_contractor_value > 0
      AND (country_code IS NOT NULL OR country IS NOT NULL)
    ORDER BY as_contractor_value DESC`;

  // Aplica filtro offshore com a função pura
  const results: OffshoreContractorResult[] = [];

  for (const r of rows as any[]) {
    if (isOffshore(r.country_code, r.country)) {
      // Conta contratos individuais para enriquecer o resultado
      // (as_contractor_value é o total; contractCount calculado abaixo)
      results.push({
        contractor: r.contractor,
        country: r.country ?? null,
        countryCode: r.country_code ?? null,
        // contract_count não está na tabela entities — estimamos via query separada
        // apenas para os resultados filtrados (lista pequena)
        contractCount: 0, // preenchido abaixo
        totalValue: Number(r.total_value),
      });
    }
  }

  if (results.length === 0) return results;

  // Enriquece com contagem real de contratos por adjudicatário
  const names = results.map((r) => r.contractor);
  const counts = await sql`
    SELECT contractor, count(*)::int AS n
    FROM contracts
    WHERE contractor = ANY(${names})
    GROUP BY contractor`;

  const countMap = new Map<string, number>();
  for (const row of counts as any[]) {
    countMap.set(row.contractor, Number(row.n));
  }
  for (const r of results) {
    r.contractCount = countMap.get(r.contractor) ?? 0;
  }

  return results;
}

// ─── 3. Pre-Election Spikes ───────────────────────────────────────────────────

/**
 * Adjudicações nos `windowDays` dias antes de cada eleição (tabela `elections`),
 * agregadas por autoridade adjudicante.
 *
 * Devolve resultados ordenados por totalValue DESC para priorizar casos de maior valor.
 */
export async function preElectionSpikes(
  windowDays = 90,
): Promise<PreElectionSpikeResult[]> {
  // Carrega eleições
  const elecRows = await sql`
    SELECT
      id,
      type,
      to_char(date, 'YYYY-MM-DD') AS date
    FROM elections
    ORDER BY date`;

  if ((elecRows as any[]).length === 0) return [];

  // Para cada eleição, agrega contratos dentro da janela
  const results: PreElectionSpikeResult[] = [];

  for (const e of elecRows as any[]) {
    const electionDate: string = String(e.date).slice(0, 10);
    const windowStart = new Date(new Date(electionDate).getTime() - windowDays * 86_400_000)
      .toISOString()
      .slice(0, 10);

    const rows = await sql`
      SELECT
        contracting_authority          AS authority,
        count(*)::int                  AS contract_count,
        coalesce(sum(value_eur), 0)::float AS total_value
      FROM contracts
      WHERE value_eur IS NOT NULL
        AND coalesce(signing_date, publication_date) >= ${windowStart}::date
        AND coalesce(signing_date, publication_date) <  ${electionDate}::date
      GROUP BY contracting_authority
      HAVING count(*) >= 1
      ORDER BY sum(value_eur) DESC
      LIMIT 200`;

    for (const r of rows as any[]) {
      results.push({
        authority: r.authority,
        electionDate,
        electionType: String(e.type),
        contractCount: Number(r.contract_count),
        totalValue: Number(r.total_value),
      });
    }
  }

  // Ordena global por totalValue DESC
  results.sort((a, b) => b.totalValue - a.totalValue);
  return results;
}

// ─── Versões cached ───────────────────────────────────────────────────────────

export const revolvingDoorCached = () =>
  cached("integrity:revolving-door", ANALYSIS_TTL, revolvingDoor);

export const offshoreContractorsCached = () =>
  cached("integrity:offshore", ANALYSIS_TTL, offshoreContractors);

export const preElectionSpikesCached = (windowDays = 90) =>
  // Não cacheia com windowDays não-padrão (resultado variável)
  windowDays === 90
    ? cached("integrity:pre-election:90", ANALYSIS_TTL, () => preElectionSpikes(90))
    : preElectionSpikes(windowDays);
