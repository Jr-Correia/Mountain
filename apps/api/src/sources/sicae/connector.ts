/**
 * Conector SICAE (www.sicae.pt / Consulta.aspx).
 *
 * Enriquece entidades com a sua Classificação de Atividade Económica (CAE Rev.4),
 * que não tínhamos. O SICAE é o sistema oficial conjunto MJ/IRN + Finanças + INE
 * que disponibiliza o(s) CAE de pessoas coletivas por NIPC.
 *
 * Fluxo (mesma abordagem do conector de atos societários, mas SEM captcha):
 *  1. Seleciona top-N empresas com NIF de `entities` ordenadas por valor contratado.
 *  2. Para cada NIF: GET /Consulta.aspx → extrai __VIEWSTATE + __EVENTVALIDATION
 *     (ASP.NET WebForms) e o cookie de sessão.
 *  3. POST /Consulta.aspx com ctl00$MainContent$ipNipc=NIF + btnPesquisa.
 *  4. archiveRaw (HTML do resultado) → parseSicae → upsertEntityCae.
 *
 * Notas:
 *  - HTTP only: o site recusa HTTPS (handshake falha). BASE_URL usa http://.
 *  - Sem captcha (ao contrário de publicacoes.mj). A pesquisa funciona diretamente.
 *  - Tolerante por NIF: um erro num NIF não interrompe a ingestão.
 */

import { sql } from "../../db/client";
import { archiveRaw } from "../../repo/source-files";
import { parseSicae } from "./parse";
import { upsertEntityCae, type EntityCae } from "../../repo/entity-cae";

const BASE_URL = "http://www.sicae.pt/Consulta.aspx";
const SOURCE   = "sicae.pt";
const DELAY_MS = 1200;          // pausa polida entre NIFs
const TIMEOUT_MS = 20_000;      // AbortSignal.timeout por pedido HTTP

const DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

// ── utilitários ──────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Extrai um campo escondido ASP.NET (value="…") pelo seu name. */
function extractAspNetField(html: string, name: string): string {
  const re = new RegExp(`name="${name}"[^>]*\\bvalue="([^"]*)"`);
  const m = html.match(re);
  return m ? m[1] : "";
}

/** Cookie de sessão (primeiro par nome=valor do Set-Cookie). */
function sessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie") ?? "";
  return setCookie.split(";")[0] ?? "";
}

/**
 * GET(VIEWSTATE) → POST(nif) para um NIF. Devolve o HTML do resultado, ou null
 * se algum pedido falhar. Não faz parse (mantém-se IO-only).
 */
async function fetchSicaeHtml(nif: string): Promise<string | null> {
  // 1. GET para obter tokens ASP.NET + cookie de sessão.
  const getRes = await fetch(BASE_URL, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!getRes.ok) {
    console.warn(`[sicae] GET Consulta.aspx falhou: HTTP ${getRes.status}`);
    return null;
  }
  const getHtml = await getRes.text();
  const viewState = extractAspNetField(getHtml, "__VIEWSTATE");
  const eventValidation = extractAspNetField(getHtml, "__EVENTVALIDATION");
  const cookie = sessionCookie(getRes);

  // 2. POST com o NIF no campo ipNipc.
  const body = new URLSearchParams({
    "__EVENTTARGET":   "",
    "__EVENTARGUMENT": "",
    "__VIEWSTATE":     viewState,
    "__EVENTVALIDATION": eventValidation,
    "ctl00$MainContent$ipFirma": "",
    "ctl00$MainContent$ipNipc":  nif,
    "ctl00$MainContent$ipCae":   "",
    "ctl00$MainContent$btnPesquisa": "Pesquisar",
  });

  const postRes = await fetch(BASE_URL, {
    method: "POST",
    headers: {
      ...DEFAULT_HEADERS,
      "Content-Type": "application/x-www-form-urlencoded",
      "Referer": BASE_URL,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body.toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!postRes.ok) {
    console.warn(`[sicae] POST Consulta.aspx falhou para NIF ${nif}: HTTP ${postRes.status}`);
    return null;
  }
  return postRes.text();
}

// ── ponto de entrada público ──────────────────────────────────────────────────

export interface IngestSicaeResult {
  rows: number;            // linhas escritas em entity_cae
  nifsProcessed: number;   // NIFs tentados
  nifsWithResults: number; // NIFs com CAE encontrado
}

/**
 * Ingestão principal de CAE por NIF.
 *
 * @param opts.limit  Número máximo de empresas a processar (default: 200)
 */
export async function ingestSicae(
  opts: { limit?: number } = {},
): Promise<IngestSicaeResult> {
  const limit = opts.limit ?? 200;

  // Top contratantes por valor — os mais relevantes para enriquecer primeiro.
  const entities = await sql<{ nif: string }[]>`
    SELECT nif
    FROM entities
    WHERE nif IS NOT NULL
      AND as_contractor_count > 0
    ORDER BY as_contractor_value DESC NULLS LAST
    LIMIT ${limit}
  `;

  console.log(`[sicae] a processar ${entities.length} empresas (limit=${limit})`);

  let rows = 0;
  let nifsWithResults = 0;
  const toUpsert: EntityCae[] = [];

  for (const entity of entities) {
    const nif = String(entity.nif).replace(/\D/g, "");
    if (nif.length !== 9) continue;

    try {
      await sleep(DELAY_MS);

      const html = await fetchSicaeHtml(nif);
      if (!html) continue;

      // Arquiva o HTML bruto (snapshot máximo, independência de terceiros).
      await archiveRaw(
        {
          source:   SOURCE,
          kind:     "html",
          fileName: `nif-${nif}.html`,
          url:      `${BASE_URL}?nipc=${nif}`,
          meta:     { nif },
        },
        Buffer.from(html, "utf-8"),
      );

      const parsed = parseSicae(html, nif);
      if (!parsed) continue;

      nifsWithResults++;
      toUpsert.push({
        nif:            parsed.nif,
        caePrincipal:   parsed.caePrincipal,
        caeSecundarios: parsed.caeSecundarios,
        firma:          parsed.firma,
        raw:            { source: SOURCE, ...parsed },
      });
      console.log(
        `[sicae] ${parsed.nif} (${(parsed.firma ?? "").slice(0, 40)}): ` +
        `principal=${parsed.caePrincipal ?? "-"} secundários=${parsed.caeSecundarios.length}`,
      );
    } catch (err) {
      console.warn(`[sicae] NIF ${nif} erro:`, (err as any)?.message ?? err);
    }
  }

  if (toUpsert.length > 0) {
    rows = await upsertEntityCae(toUpsert);
  }

  return {
    rows,
    nifsProcessed: entities.length,
    nifsWithResults,
  };
}
