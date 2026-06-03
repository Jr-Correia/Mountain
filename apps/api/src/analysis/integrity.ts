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
 * Primeiros nomes portugueses muito comuns (normalizados).
 * Usados para detectar correspondências de alto risco de homonímia.
 * Critério: os ~40 nomes masculinos/femininos mais frequentes em PT.
 */
const COMMON_FIRST_NAMES = new Set([
  "joao", "jose", "antonio", "manuel", "francisco", "carlos", "paulo",
  "pedro", "luis", "miguel", "jorge", "rui", "mario", "fernando", "nuno",
  "hugo", "andre", "tiago", "rodrigo", "david", "rafael", "bruno",
  "maria", "ana", "isabel", "teresa", "carla", "patricia", "sandra",
  "filipa", "catarina", "paula", "rita", "ines", "sofia", "claudia",
  "helena", "cristina", "margarida", "beatriz", "vera", "rosa",
]);

/**
 * Apelidos portugueses muito comuns (normalizados).
 * Os ~30 apelidos mais frequentes em PT.
 */
const COMMON_SURNAMES = new Set([
  "silva", "santos", "ferreira", "pereira", "oliveira", "costa", "rodrigues",
  "martins", "jesus", "sousa", "fernandes", "gomes", "lopes", "marques",
  "alves", "almeida", "ribeiro", "pinto", "carvalho", "teixeira", "moreira",
  "correia", "mendes", "nunes", "vieira", "monteiro", "cardoso", "reis",
  "simoes", "melo",
]);

/**
 * Devolve `true` se TODAS as palavras do nome (normalizado) são componentes
 * muito comuns (primeiro nome + apelido ultra-frequentes). Isto sinaliza
 * alto risco de homonímia — ex.: "João Silva", "António Costa".
 *
 * Função pura — exportada para testes.
 */
export function isCommonName(personName: string): boolean {
  const words = normalize(personName).split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  return words.every((w) => COMMON_FIRST_NAMES.has(w) || COMMON_SURNAMES.has(w));
}

/**
 * Resultado estendido de correspondência de nome: inclui se a correspondência
 * ocorreu e se o nome tem alto risco de homonímia.
 */
export interface NameMatchResult {
  matched: boolean;
  /**
   * `true` se todas as componentes do nome são muito comuns (ex.: "João Silva"),
   * aumentando o risco de falso positivo por homonímia. Útil para a UI filtrar/ordenar.
   */
  commonNameRisk: boolean;
}

/**
 * Correspondência de nome completo: devolve `matched` (bool) e `commonNameRisk` (bool).
 *
 * Requisitos mínimos de segurança anti-homonímia:
 *   - O nome da pessoa tem de ter >= 2 palavras
 *   - O nome normalizado (sem espaços) tem de ter >= 10 caracteres
 *   - A correspondência é por inclusão de substring (nome completo dentro do texto)
 *     — nunca por correspondência parcial de 1 palavra só
 *
 * Função pura — sem acesso a DB; exportada para testes.
 */
export function nameMatch(personName: string, companyText: string): NameMatchResult {
  const normPerson = normalize(personName);
  const normCompany = normalize(companyText);

  // Rejeitar nomes demasiado curtos ou com apenas 1 palavra
  const words = normPerson.split(/\s+/).filter(Boolean);
  if (words.length < 2) return { matched: false, commonNameRisk: false };
  // Mínimo 10 chars (sem espaços) — mais restritivo que os 8 anteriores
  if (normPerson.replace(/\s+/g, "").length < 10) return { matched: false, commonNameRisk: false };

  const matched = normCompany.includes(normPerson);
  const commonNameRisk = isCommonName(personName);
  return { matched, commonNameRisk };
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
  /**
   * `true` quando todas as componentes do nome são muito comuns em PT
   * (ex.: "João Silva"). A UI deve ordenar/filtrar estes resultados para o fim
   * pois têm risco acrescido de falso positivo por homonímia.
   */
  commonNameRisk: boolean;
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

      const match = nameMatch(personName, companyName);
      if (match.matched) {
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
          commonNameRisk: match.commonNameRisk,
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

  // Enriquece com contagem REAL de contratos da tabela `contracts`.
  // Estratégia: se a entidade tiver NIF (campo `nif` em `entities`), cruza por NIF;
  // caso contrário, cruza por nome exato do adjudicatário.
  // Fazemos uma única query com LEFT JOIN para cobrir ambos os casos.
  const names = results.map((r) => r.contractor);
  const counts = await sql`
    SELECT
      e.name          AS contractor,
      count(c.id)::int AS n
    FROM entities e
    LEFT JOIN contracts c
      ON (
        (e.nif IS NOT NULL AND c.contractor_nif = e.nif)
        OR
        (e.nif IS NULL AND c.contractor = e.name)
      )
    WHERE e.name = ANY(${names}::text[])
    GROUP BY e.name`;

  const countMap = new Map<string, number>();
  for (const row of counts as any[]) {
    countMap.set(row.contractor, Number(row.n ?? 0));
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
