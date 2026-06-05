/**
 * Conector "Entidades Formadoras Certificadas DGERT".
 *
 * Fonte: Balcão DGERT (Certifica) → "Pesquisa entidades formadoras certificadas".
 *   Portal: https://balcao.dgert.gov.pt/certifica/processo-de-certificacao1/
 *           portal-certifica-entidades-certificadas-dgert
 *
 * RECON (live, confirmado): o portal é um SPA Nuxt cuja lista é servida por uma
 *   API BI "TableReport" em JSON (plataforma masterlink.pt). NÃO há API/bulk
 *   público documentado, mas o endpoint JSON é acessível sem login com o header
 *   X-Client-ID: dgert-ctx (= authClientId do portal; forceAuthentication=false).
 *
 *   Endpoint de dados (vista plana — todos os campos numa linha, = "Download da
 *   Pesquisa"):
 *     GET {API}/bi/tablereport/9336/17219/0?orderBy=&page=N&querystring&rpp=R
 *   Cabeçalho (colunas) de uma vez:
 *     GET {API}/bi/TableReport/9336/17219/0/header
 *
 *   Resposta: { header[], totalRecords, totalPages, data[] }.
 *   ~3 372 entidades à data do recon (2026-06-05).
 *
 * Fluxo (tolerante; um erro numa página não interrompe as restantes):
 *   1. GET página 1 → descobre totalPages/totalRecords.
 *   2. Para cada página: fetch (AbortSignal.timeout) + delay → archiveRaw (snapshot
 *      do JSON) → parseDgertPage() → acumula.
 *   3. upsertCertifiedEntities() no fim.
 *
 * Se o endpoint mudar de forma (header/X-Client-ID), o conetor degrada com aviso
 * e devolve o que conseguiu — ver docs/data-catalog.md.
 */

import { archiveRaw } from "../../repo/source-files";
import { parseDgertPage, type BiTableReport } from "./parse";
import {
  upsertCertifiedEntities,
  type CertifiedEntity,
} from "../../repo/certified-entities";

const SOURCE = "balcao.dgert.gov.pt/certifica";
const PORTAL_URL =
  "https://balcao.dgert.gov.pt/certifica/processo-de-certificacao1/portal-certifica-entidades-certificadas-dgert";
const API_BASE = "https://grp-2i3n08-api.platform.masterlink.pt";
// Report 9336 / view 17219 / level 0 = vista plana (todos os campos por linha).
const REPORT = "9336";
const VIEW = "17219";
const CLIENT_ID = "dgert-ctx"; // = authClientId do portal (público)
const PORTAL_CODE = "1";

const TIMEOUT_MS = 30_000;
const DELAY_MS = 1500;
const DEFAULT_RPP = 200; // linhas por página (o backend aceita rpp grande)
const MAX_PAGES = 10_000; // travão de segurança

const DEFAULT_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
  "X-Client-ID": CLIENT_ID,
  "X-Portal-Code": PORTAL_CODE,
  Referer: PORTAL_URL,
  Origin: "https://balcao.dgert.gov.pt",
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** URL do endpoint de dados de UMA página. */
export function pageUrl(page: number, rpp: number): string {
  return (
    `${API_BASE}/bi/tablereport/${REPORT}/${VIEW}/0` +
    `?orderBy=&page=${page}&querystring&rpp=${rpp}`
  );
}

/** Fetch + parse de UMA página da API BI. Devolve o objeto BiTableReport ou null. */
async function fetchPage(page: number, rpp: number): Promise<BiTableReport | null> {
  const url = pageUrl(page, rpp);
  const res = await fetch(url, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    console.warn(`[dgert] página ${page}: HTTP ${res.status} — ${url}`);
    return null;
  }
  const text = await res.text();

  // Snapshot do JSON cru (independência de terceiros).
  await archiveRaw(
    {
      source: SOURCE,
      kind: "json",
      fileName: `certified-entities-p${page}.json`,
      url,
      meta: { report: REPORT, view: VIEW, page, rpp },
    },
    Buffer.from(text, "utf-8"),
  );

  try {
    return JSON.parse(text) as BiTableReport;
  } catch (err) {
    console.warn(`[dgert] página ${page}: JSON inválido (${(err as any)?.message ?? err})`);
    return null;
  }
}

export interface IngestDgertResult {
  rows: number;          // entidades upsertadas
  pagesFetched: number;  // páginas descarregadas com sucesso
  totalRecords: number;  // total reportado pela fonte (pode ser 0 se a 1ª página falhar)
  parsed: number;        // total de entidades parseadas (antes do dedupe global)
}

/**
 * Ingestão principal das entidades certificadas DGERT.
 *
 * @param opts.rpp       linhas por página (default 200).
 * @param opts.maxPages  limite de páginas (default sem limite prático).
 */
export async function ingestDgert(
  opts: { rpp?: number; maxPages?: number } = {},
): Promise<IngestDgertResult> {
  const rpp = Math.max(1, opts.rpp ?? DEFAULT_RPP);
  const maxPages = Math.max(1, Math.min(opts.maxPages ?? MAX_PAGES, MAX_PAGES));

  let pagesFetched = 0;
  let parsed = 0;
  let totalRecords = 0;
  const toUpsert: CertifiedEntity[] = [];

  // 1) Primeira página: descobre o total.
  let first: BiTableReport | null = null;
  try {
    first = await fetchPage(1, rpp);
  } catch (err) {
    console.warn(`[dgert] página 1 falhou:`, (err as any)?.message ?? err);
  }
  if (!first) {
    console.warn("[dgert] sem primeira página — ingestão abortada (0 linhas)");
    return { rows: 0, pagesFetched: 0, totalRecords: 0, parsed: 0 };
  }
  pagesFetched++;
  totalRecords = Number(first.totalRecords ?? 0);

  const firstRows = parseDgertPage(first, { url: PORTAL_URL });
  parsed += firstRows.length;
  for (const r of firstRows) toUpsert.push(r);

  // Quantas páginas? Usa totalPages do report; senão calcula de totalRecords.
  let totalPages = Number(first.totalPages ?? 0);
  if (!Number.isFinite(totalPages) || totalPages <= 0) {
    totalPages = totalRecords > 0 ? Math.ceil(totalRecords / rpp) : 1;
  }
  totalPages = Math.min(totalPages, maxPages);

  // 2) Páginas restantes (2..totalPages).
  for (let page = 2; page <= totalPages; page++) {
    try {
      await sleep(DELAY_MS);
      const rep = await fetchPage(page, rpp);
      if (!rep) continue;
      pagesFetched++;
      const rows = parseDgertPage(rep, { url: PORTAL_URL });
      parsed += rows.length;
      for (const r of rows) toUpsert.push(r);
    } catch (err) {
      console.warn(`[dgert] página ${page} erro:`, (err as any)?.message ?? err);
    }
  }

  let rows = 0;
  if (toUpsert.length > 0) {
    rows = await upsertCertifiedEntities(toUpsert);
  }

  console.log(
    `[dgert] ${pagesFetched} páginas, ${parsed} entidades parseadas, ` +
    `${rows} upsertadas (total fonte=${totalRecords})`,
  );

  return { rows, pagesFetched, totalRecords, parsed };
}
