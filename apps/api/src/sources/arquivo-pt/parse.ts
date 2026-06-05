/**
 * Parser/mapper puro (zero IO, zero rede, zero BD) para a API textsearch do
 * Arquivo.pt (https://arquivo.pt/textsearch).
 *
 * Estrutura de origem (verificada ao vivo 2026-06-05) — resposta JSON:
 *   {
 *     serviceName, linkToService, next_page, estimated_nr_results,
 *     request_parameters: {...},
 *     response_items: [ ArquivoItem, ... ]
 *   }
 *
 * Cada item (campos relevantes):
 *   title               título da página arquivada
 *   originalURL         URL original (antes de ser arquivada / eliminada)
 *   linkToArchive       URL wayback do snapshot (ex: /wayback/<tstamp>/<url>)
 *   tstamp              instante do snapshot "YYYYMMDDhhmmss"
 *   snippet             excerto com <em> nos termos da query
 *   linkToExtractedText URL para o texto integral extraído
 *   linkToScreenshot    URL para o screenshot da página
 *   digest              digest do conteúdo (dedup nativo do arquivo)
 *   mimeType            ex: "text/html"
 *
 * O id é determinístico: sha256(digest|tstamp) truncado. Assim o mesmo conteúdo
 * arquivado no mesmo instante mapeia sempre para a mesma linha, mesmo que tenha
 * sido descoberto por queries diferentes (a última query "vence" no upsert).
 */

import { createHash } from "node:crypto";

// ── tipos de origem ────────────────────────────────────────────────────────────

export interface ArquivoItem {
  title?: string | null;
  originalURL?: string | null;
  linkToArchive?: string | null;
  tstamp?: string | null;
  snippet?: string | null;
  linkToExtractedText?: string | null;
  linkToScreenshot?: string | null;
  digest?: string | null;
  mimeType?: string | null;
  [key: string]: unknown;
}

export interface ArquivoResponse {
  serviceName?: string;
  next_page?: string | null;
  estimated_nr_results?: number | string | null;
  request_parameters?: Record<string, unknown>;
  response_items?: ArquivoItem[] | null;
  [key: string]: unknown;
}

// ── tipo de domínio (espelha a linha de web_archive_snapshots) ──────────────────

export interface WebArchiveSnapshot {
  id: string;
  originalUrl: string;
  domain: string | null;
  archiveUrl: string | null;
  tstamp: string;             // YYYYMMDDhhmmss
  snapshotDate: string | null; // ISO "YYYY-MM-DD" derivado de tstamp
  title: string | null;
  snippet: string | null;
  extractedTextUrl: string | null;
  screenshotUrl: string | null;
  digest: string | null;
  mimeType: string | null;
  query: string | null;
  raw: Record<string, unknown>;
}

// ── helpers puros ───────────────────────────────────────────────────────────────

/** Extrai o host de um URL, removendo "www.". Devolve null se não parsear. */
export function domainOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.replace(/^www\./, "") || null;
  } catch {
    // Fallback tolerante: tenta extrair host de uma string tipo URL sem esquema.
    const m = /^(?:[a-z]+:\/\/)?([^/?#]+)/i.exec(String(url).trim());
    if (!m) return null;
    return m[1].toLowerCase().replace(/^www\./, "") || null;
  }
}

/** Converte tstamp "YYYYMMDDhhmmss" → ISO "YYYY-MM-DD". null se inválido. */
export function dateOfTstamp(tstamp: string | null | undefined): string | null {
  if (!tstamp) return null;
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(String(tstamp).trim());
  if (!m) return null;
  const [, y, mo, d] = m;
  // Validação mínima de calendário (mês 01-12, dia 01-31).
  const mm = Number(mo);
  const dd = Number(d);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  return `${y}-${mo}-${d}`;
}

/** Id determinístico: sha256(digest|tstamp) truncado a 32 hex (128 bits). */
export function snapshotId(digest: string | null | undefined, tstamp: string | null | undefined): string {
  const key = `${digest ?? ""}|${tstamp ?? ""}`;
  return createHash("sha256").update(key).digest("hex").slice(0, 32);
}

function clean(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
}

// ── mapper de um item ───────────────────────────────────────────────────────────

/**
 * Converte um item cru da API Arquivo.pt para WebArchiveSnapshot.
 * `query` é a string de pesquisa que descobriu este item (para rastreio).
 * Puro: sem IO. Devolve null se faltar o essencial (originalURL E tstamp), o que
 * torna o item impossível de identificar/recuperar.
 */
export function mapArquivoItem(item: ArquivoItem, query: string | null = null): WebArchiveSnapshot | null {
  const originalUrl = clean(item.originalURL);
  const tstamp = clean(item.tstamp);
  if (!originalUrl || !tstamp) return null;

  const digest = clean(item.digest);

  return {
    id: snapshotId(digest, tstamp),
    originalUrl,
    domain: domainOf(originalUrl),
    archiveUrl: clean(item.linkToArchive),
    tstamp,
    snapshotDate: dateOfTstamp(tstamp),
    title: clean(item.title),
    snippet: clean(item.snippet),
    extractedTextUrl: clean(item.linkToExtractedText),
    screenshotUrl: clean(item.linkToScreenshot),
    digest,
    mimeType: clean(item.mimeType),
    query: clean(query),
    raw: item as Record<string, unknown>,
  };
}

/**
 * Mapeia uma resposta textsearch completa → snapshots. Itens sem
 * originalURL/tstamp são descartados (silenciosamente). Devolve também o
 * next_page (URL da página seguinte) para paginação opcional.
 */
export function mapArquivoResponse(
  resp: ArquivoResponse,
  query: string | null = null,
): { snapshots: WebArchiveSnapshot[]; nextPage: string | null } {
  const items = Array.isArray(resp?.response_items) ? resp.response_items : [];
  const snapshots: WebArchiveSnapshot[] = [];
  for (const it of items) {
    const s = mapArquivoItem(it, query);
    if (s) snapshots.push(s);
  }
  return { snapshots, nextPage: clean(resp?.next_page) };
}
