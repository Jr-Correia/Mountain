/**
 * Parser puro (zero IO) para registos do dump dre.tretas.org.
 *
 * Schema de origem (SQLite/PostgreSQL dump — tabelas dreapp_document + dreapp_documenttext):
 *   id            integer        chave primária nativa
 *   dre_key       varchar(32)    chave de identificação única (ex: "20240102@s1")
 *   doc_type      varchar(128)   tipo do documento (ex: "Despacho", "Lei", "Aviso")
 *   number        varchar(32)    número do documento (ex: "15/2024")
 *   emiting_body  varchar(2048)  corpo emitente — pode ser string ou array JSON
 *   source        varchar(128)   origem / referência do DR
 *   date          date           data de publicação
 *   series        integer        série do DR (1, 2, 3)
 *   dr_number     varchar(16)    número do exemplar do DR
 *   part          varchar(2)     parte/secção (ex: "1", "J1", "A")
 *   notes         varchar(20480) sumário do documento
 *   plain_text    varchar(200)   URL para o PDF oficial
 *   dre_pdf       varchar(200)   URL para o PDF oficial
 *   in_force      boolean        em vigor
 *   conditional   boolean        vigência condicional
 *   timestamp     timestamptz    data de ingestão pelo tretas
 *   text          text           texto integral (de dreapp_documenttext; null se não disponível)
 *
 * Tipos relevantes (foco do plano D):
 *   Despacho, Portaria — decisões executivas (nomeações/exonerações/concursos) — sempre relevantes
 *   Resolução — relevante apenas com keyword no sumário (não está em ALWAYS_RELEVANT_TYPES)
 *   Aviso — concursos públicos, abertura de vagas — relevante apenas com keyword
 *   Decreto-Lei, Lei — legislação (relevante só se conter keyword)
 */

import type { LegalAct } from "../../repo/legal-acts";

// ── tipos de origem ───────────────────────────────────────────────────────────

export interface DreRawRecord {
  id?: number | null;
  dre_key?: string | null;
  doc_type?: string | null;
  number?: string | null;
  emiting_body?: string | string[] | null;
  source?: string | null;
  date?: string | null;
  series?: number | string | null;
  dr_number?: string | null;
  part?: string | null;
  notes?: string | null;
  plain_text?: string | null;
  dre_pdf?: string | null;
  in_force?: boolean | null;
  conditional?: boolean | null;
  timestamp?: string | null;
  processing?: boolean | null;
  text?: string | null;
  [key: string]: unknown;
}

// ── helpers ───────────────────────────────────────────────────────────────────

/**
 * djb2 hash simples: produz um inteiro não-negativo de 32 bits.
 * Usado como fallback de id quando dre_key está ausente.
 */
function djb2(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; // uint32
  }
  return h;
}

function stableId(rec: DreRawRecord): string {
  if (rec.dre_key) return rec.dre_key;
  const key = `${rec.doc_type ?? ""}|${rec.number ?? ""}|${rec.date ?? ""}`;
  return `dre-${djb2(key).toString(16).padStart(8, "0")}`;
}

function normalizeIssuer(emiting_body: unknown): string | null {
  if (!emiting_body) return null;
  if (Array.isArray(emiting_body)) {
    const parts = (emiting_body as unknown[])
      .map((v) => String(v).trim())
      .filter(Boolean);
    return parts.length > 0 ? parts.join("; ") : null;
  }
  const s = String(emiting_body).trim();
  return s || null;
}

function buildUrl(rec: DreRawRecord): string | null {
  // Preferência: dre_pdf > plain_text (se for URL)
  const candidate = rec.dre_pdf || rec.plain_text;
  if (!candidate) return null;
  if (candidate.startsWith("http")) return candidate;
  return null;
}

// ── mapper principal ──────────────────────────────────────────────────────────

/**
 * Converte um registo cru do dump dre.tretas.org para LegalAct.
 * Puro: sem IO, sem efeitos secundários.
 */
export function mapDreAct(rec: DreRawRecord): LegalAct {
  const id = stableId(rec);
  const series = rec.series != null ? String(rec.series) : null;

  return {
    id,
    eli: null, // ELI não está no dump — pode ser derivado externamente via doc_type+number+date
    type: rec.doc_type?.trim() || null,
    number: rec.number?.trim() || null,
    date: rec.date?.trim() || null,
    series,
    issuer: normalizeIssuer(rec.emiting_body),
    summary: rec.notes?.trim() || null,
    fullText: typeof rec.text === "string" && rec.text.trim() ? rec.text.trim() : null,
    url: buildUrl(rec),
    raw: rec as Record<string, unknown>,
  };
}

// ── classificação de relevância ───────────────────────────────────────────────

/** Tipos de documento que são sempre relevantes (independentemente do sumário). */
const ALWAYS_RELEVANT_TYPES = new Set([
  "Despacho",
  "Despacho conjunto",
  "Portaria",
]);

/**
 * Palavras-chave no sumário que indicam relevância para a deteção de
 * nomeações / exonerações / concursos (case-insensitive, português).
 */
const RELEVANT_KEYWORDS = [
  "nomei",         // nomeia, nomeação, nomeado/a
  "exoner",        // exonera, exoneração, exonerado/a
  "concurs",       // concurso, concursal, concursante
  "designa",       // designa, designação, designado/a
  "comiss",        // comissão de serviço, comissão extraordinária
  "substituição",  // nomeação a título de substituição
  "recrutamento",  // recrutamento e seleção
  "provimento",    // provimento de vagas
  "admissão",      // concurso de admissão
  "cessação",      // cessação de funções
  "funções de",    // "no exercício das funções de"
];

/**
 * Devolve `true` se o ato é relevante para análise de nomeações/exonerações/
 * concursos. A lógica é:
 *  1. Se o tipo está em ALWAYS_RELEVANT_TYPES → true
 *  2. Se o sumário contém alguma keyword → true
 *  3. Caso contrário → false
 */
export function isRelevantAct(type: string | null | undefined, summary: string | null | undefined): boolean {
  const t = (type ?? "").trim();
  if (ALWAYS_RELEVANT_TYPES.has(t)) return true;

  const s = (summary ?? "").toLowerCase();
  for (const kw of RELEVANT_KEYWORDS) {
    if (s.includes(kw)) return true;
  }
  return false;
}
