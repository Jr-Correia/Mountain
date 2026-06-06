/**
 * Conector Atos Societários (publicacoes.mj.pt / IRN-MJ).
 *
 * Fluxo:
 *  1. Seleciona top-N empresas com NIF de `entities` ordenadas por valor contratado
 *  2. Para cada NIF, faz GET /Pesquisa.aspx → extrai tokens ASP.NET + resolve NoBot
 *  3. POST /Pesquisa.aspx com NIF → parse dos IDs de publicação da grid
 *  4. Para cada publicação → GET /DetalhePublicacao.aspx?lngIdPublicacao=N → extrai texto
 *  5. archiveRaw (HTML da página de detalhe)
 *  6. parseAtos → upsertCompanyOfficers
 *
 * ⚠️  LIMITAÇÃO DE ACESSO (documentada em H1 recon):
 *  publicacoes.mj.pt protege o endpoint de pesquisa (/Pesquisa.aspx POST) com
 *  Google reCAPTCHA v3 (chamada a `grecaptcha.execute()` no cliente) + ASP.NET NoBot
 *  (challenge matemático eval'd em JS). O token reCAPTCHA v3 não pode ser obtido
 *  programaticamente sem um browser real ou serviço de resolução de captchas.
 *
 *  Estratégia atual: O conector implementa toda a lógica de fetch e parse; na
 *  ausência de um token válido a pesquisa devolve o formulário vazio (sem resultados).
 *  A integração funciona completamente quando:
 *    a) MJAS_RECAPTCHA_TOKEN env var tem um token válido (< 2 min de validade), ou
 *    b) Um proxy/Playwright headless injeta os tokens antes de chamar este conector.
 *  Sem token, o conector reporta 0 officers (sem erro — comportamento tolerante).
 *
 * NÃO é o RCBE (beneficiário efetivo — legalmente restrito). São atos PÚBLICOS.
 */

import { sql } from "../../db/client";
import { archiveRaw } from "../../repo/source-files";
import { parseAtos, type PublicacaoRaw } from "./parse";
import { upsertCompanyOfficers } from "../../repo/company-officers";

const BASE_URL = "https://publicacoes.mj.pt";
const SOURCE   = "publicacoes.mj.pt";
const DELAY_MS = 1500; // pausa entre NIFs para não sobrecarregar o servidor

// ── utilitários ──────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Extrai campos ASP.NET escondidos do HTML da página. */
function extractAspNetFields(html: string): Record<string, string> {
  const fields: Record<string, string> = {};
  const re = /name="(__[A-Z_]+)" (?:id="[^"]*" )?value="([^"]*)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    fields[m[1]] = m[2];
  }
  return fields;
}

/**
 * Resolve o challenge NoBot (expressão aritmética simples do AjaxControlToolkit).
 * O challenge é sempre da forma "A+B", "A-B", "A*B" com A,B inteiros de 2 dígitos.
 * Usamos um parser seguro em vez de eval() para evitar execução de código arbitrário.
 * Padrão observado: "eval('16+58')" → resposta = 74
 */
function solveNoBot(html: string): string {
  const m = html.match(/ChallengeScript":"eval\(\\u0027([^\\]+)\\u0027\)"/);
  if (!m) return "";
  // Extrai apenas dígitos e operador aritmético básico (+, -, *, /)
  // Aceita SOMENTE "número op número" — rejeita qualquer outra coisa
  const expr = m[1].trim();
  const safeArith = /^(\d+)\s*([+\-*])\s*(\d+)$/.exec(expr);
  if (!safeArith) return "";
  const a = parseInt(safeArith[1], 10);
  const op = safeArith[2];
  const b = parseInt(safeArith[3], 10);
  switch (op) {
    case "+": return String(a + b);
    case "-": return String(a - b);
    case "*": return String(a * b);
    default:  return "";
  }
}

/** Extrai IDs de publicações da grid de resultados. */
function extractPublicationIds(html: string): string[] {
  const re = /lngIdPublicacao=(\d+)/g;
  const ids = new Set<string>();
  let m;
  while ((m = re.exec(html)) !== null) ids.add(m[1]);
  return [...ids];
}

/** Extrai o texto da publicação da página de detalhe. */
function extractDetailText(html: string, pubId: string): PublicacaoRaw | null {
  // A publicação fica em divPublicacao ou no body como texto plain
  // Extrai o conteúdo do div de conteúdo principal
  const divMatch = html.match(
    /id="ctl00_ContentPlaceHolderMain_divPublicacao"[^>]*>([\s\S]*?)<\/div>/,
  );
  const rawText = divMatch
    ? divMatch[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
    : html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000);

  if (!rawText || rawText.length < 20) return null;

  // Extrai NIPC e Firma do texto, se presentes
  const nipcM = rawText.match(/NIPC[:\s]+(\d{9})/);
  const firmaM = rawText.match(/[Ff]irma[:\s]+([A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ][^\.]+)/);
  const tipoM  = rawText.match(/(?:nomeação|cessação|alteração)[^\.]{0,80}/i);

  return {
    publicationId: pubId,
    nipc:          nipcM?.[1],
    firma:         firmaM?.[1]?.trim(),
    tipoAto:       tipoM?.[0]?.trim(),
    url:           `${BASE_URL}/DetalhePublicacao.aspx?lngIdPublicacao=${pubId}`,
    texto:         rawText,
  };
}

// ── fetch principal ──────────────────────────────────────────────────────────

const DEFAULT_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

/**
 * Pesquisa publicações para um NIF e devolve array de PublicacaoRaw.
 * Devolve [] se não obtiver resultados (captcha bloqueado ou sem publicações).
 */
async function fetchOfficersForNif(nif: string): Promise<PublicacaoRaw[]> {
  // 1. GET da página de pesquisa para obter tokens
  const getRes = await fetch(`${BASE_URL}/Pesquisa.aspx`, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(15_000),
  });
  if (!getRes.ok) {
    console.warn(`[atos] GET Pesquisa.aspx falhou: HTTP ${getRes.status}`);
    return [];
  }
  const getHtml = await getRes.text();

  const aspFields  = extractAspNetFields(getHtml);
  const noBotState = solveNoBot(getHtml);
  const reCaptchaToken = process.env.MJAS_RECAPTCHA_TOKEN ?? "";

  // Extrai cookies do GET para manter sessão
  const setCookie = getRes.headers.get("set-cookie") ?? "";
  const sessionCookie = setCookie.split(";")[0] ?? "";

  // 2. POST da pesquisa com NIF
  const formData = new URLSearchParams({
    "__VIEWSTATE":              aspFields["__VIEWSTATE"]           ?? "",
    "__VIEWSTATEGENERATOR":     aspFields["__VIEWSTATEGENERATOR"]  ?? "",
    "__EVENTVALIDATION":        aspFields["__EVENTVALIDATION"]     ?? "",
    "__EVENTTARGET":            "",
    "__EVENTARGUMENT":          "",
    "ctl00$ContentPlaceHolderMain$txtDadosPubNif":        nif,
    "ctl00$ContentPlaceHolderMain$txtDadosPubEntidade":   "",
    "ctl00$ContentPlaceHolderMain$comboDadosPubDistrito": "null",
    "ctl00$ContentPlaceHolderMain$comboDadosPubConcelho": "null",
    "ctl00$ContentPlaceHolderMain$txtDataInit":           "",
    "ctl00$ContentPlaceHolderMain$txtDataFim":            "",
    "ctl00$ContentPlaceHolderMain$rblTipoPub":            "1", // Atos de Registo Comercial
    "ctl00$ContentPlaceHolderMain$btSearch":              "Pesquisar",
    "ctl00$ContentPlaceHolderMain$NoBot1$NoBot1_NoBotExtender_ClientState": noBotState,
    // reCAPTCHA v3 token (vazio = bloqueado; funciona quando injetado via env ou proxy)
    "g-recaptcha-response": reCaptchaToken,
  });

  const postRes = await fetch(`${BASE_URL}/Pesquisa.aspx`, {
    method: "POST",
    headers: {
      ...DEFAULT_HEADERS,
      "Content-Type": "application/x-www-form-urlencoded",
      "Referer":      `${BASE_URL}/Pesquisa.aspx`,
      "Cookie":       sessionCookie,
    },
    body: formData.toString(),
    signal: AbortSignal.timeout(15_000),
  });

  if (!postRes.ok) {
    console.warn(`[atos] POST Pesquisa.aspx falhou para NIF ${nif}: HTTP ${postRes.status}`);
    return [];
  }
  const resultsHtml = await postRes.text();
  const pubIds = extractPublicationIds(resultsHtml);

  if (pubIds.length === 0) {
    if (!reCaptchaToken) {
      console.warn(
        `[atos] NIF ${nif}: sem resultados (MJAS_RECAPTCHA_TOKEN não definido — captcha bloqueado).`,
      );
    } else {
      console.log(`[atos] NIF ${nif}: 0 publicações encontradas.`);
    }
    return [];
  }

  console.log(`[atos] NIF ${nif}: ${pubIds.length} publicações encontradas.`);

  // 3. Fetch e parse de cada publicação
  const publications: PublicacaoRaw[] = [];
  for (const pubId of pubIds) {
    try {
      await sleep(300);
      const detailUrl = `${BASE_URL}/DetalhePublicacao.aspx?lngIdPublicacao=${pubId}`;
      const detailRes = await fetch(detailUrl, { headers: { ...DEFAULT_HEADERS, Cookie: sessionCookie } });
      if (!detailRes.ok) continue;

      const detailHtml = await detailRes.text();

      // Arquiva o HTML bruto
      await archiveRaw(
        {
          source:   SOURCE,
          kind:     "html",
          fileName: `nif-${nif}-pub-${pubId}.html`,
          url:      detailUrl,
          meta:     { nif, pubId },
        },
        Buffer.from(detailHtml, "utf-8"),
      );

      const pub = extractDetailText(detailHtml, pubId);
      if (pub) {
        pub.nipc = pub.nipc ?? nif;
        publications.push(pub);
      }
    } catch (err) {
      console.warn(`[atos] pub ${pubId} erro:`, (err as any)?.message ?? err);
    }
  }

  return publications;
}

// ── ponto de entrada público ──────────────────────────────────────────────────

export interface IngestCompanyOfficersResult {
  officers: number;
  nifsProcessed: number;
  nifsWithResults: number;
}

/**
 * Ingestão principal de administradores/gerentes.
 *
 * @param opts.limit  Número máximo de empresas a processar (default: 200)
 */
export async function ingestCompanyOfficers(
  opts: { limit?: number } = {},
): Promise<IngestCompanyOfficersResult> {
  const limit = opts.limit ?? 200;

  // Seleciona top empresas com NIF por valor contratado
  const entities = await sql<{ nif: string; name: string }[]>`
    SELECT nif, name
    FROM entities
    WHERE nif IS NOT NULL
      AND as_contractor_count > 0
    ORDER BY as_contractor_value DESC NULLS LAST
    LIMIT ${limit}
  `;

  console.log(`[atos] a processar ${entities.length} empresas (limit=${limit})`);

  let totalOfficers = 0;
  let nifsWithResults = 0;

  for (const entity of entities) {
    try {
      await sleep(DELAY_MS);

      const publications = await fetchOfficersForNif(entity.nif);
      if (publications.length === 0) continue;

      const officers = parseAtos(publications, entity.nif);
      if (officers.length === 0) continue;

      nifsWithResults++;
      const n = await upsertCompanyOfficers(officers);
      totalOfficers += n;
      console.log(`[atos] ${entity.nif} (${entity.name.slice(0, 40)}): ${n} officers`);
    } catch (err) {
      console.warn(`[atos] NIF ${entity.nif} erro:`, (err as any)?.message ?? err);
    }
  }

  return {
    officers:        totalOfficers,
    nifsProcessed:   entities.length,
    nifsWithResults,
  };
}
