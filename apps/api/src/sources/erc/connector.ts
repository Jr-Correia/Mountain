/**
 * Conector ERC — Registo de OCS / Transparência dos Media.
 *
 * Fluxo:
 *  1. GET da página de listagem de registos da ERC → extrai os IDs das Google
 *     Sheets públicas (uma por tipo de OCS) e o respetivo rótulo (TV, rádio, …).
 *  2. Para cada folha: GET export?format=csv (timeout + delay), archiveRaw do CSV.
 *  3. parseErcRegisto → upsertMediaOwnership.
 *  Tolerante: uma folha que falhe não interrompe as restantes.
 *
 * ⚠️  COBERTURA / LIMITAÇÃO DE ACESSO (recon 2026-06-05):
 *  As participações qualificadas (titularidade ≥5%), órgãos sociais completos e
 *  fluxos financeiros declarados são submetidos pelos media na "Plataforma da
 *  Transparência" — https://transparencia.erc.pt/ — que exige LOGIN
 *  (/Account/Login, ASP.NET, sem consulta pública). Não há endpoint público.
 *  O que É público é o Registo de OCS (Google Sheets), que dá:
 *    media_outlet (serviço de programas) + operador (owner_name, role='operador')
 *    + responsáveis de programação/informação (membros de órgão editorial).
 *  Esses dados cruzam com entities/contracts (owner_name↔nome) e
 *  politicians/company_officers (owner_name↔person_name). As colunas
 *  stake_pct/declared_flow_eur ficam null até existir fonte aberta.
 */

import { archiveRaw } from "../../repo/source-files";
import { parseErcRegisto } from "./parse";
import { upsertMediaOwnership, type MediaOwnership } from "../../repo/media-ownership";

const LISTING_URL = "https://www.erc.pt/pt/registo-de-ocs/listagem-de-registos-";
const SOURCE = "erc.pt";
const DELAY_MS = 1500;
const FETCH_TIMEOUT_MS = 30_000;

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&aacute;/g, "á").replace(/&eacute;/g, "é").replace(/&iacute;/g, "í")
    .replace(/&oacute;/g, "ó").replace(/&uacute;/g, "ú").replace(/&atilde;/g, "ã")
    .replace(/&otilde;/g, "õ").replace(/&ccedil;/g, "ç").replace(/&agrave;/g, "à")
    .replace(/&Aacute;/g, "Á").replace(/&Oacute;/g, "Ó").replace(/&Eacute;/g, "É")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ").trim();
}

export interface ErcSheet {
  sheetId: string;
  label: string;
  mediaType: string;
  csvUrl: string;
}

/** Deriva um media_type curto a partir do rótulo da folha. */
function labelToMediaType(label: string): string {
  const l = label.toLowerCase();
  if (l.includes("televis")) return "televisao";
  if (l.includes("rádio") || l.includes("radio")) return "radio";
  if (l.includes("jornal")) return "imprensa";
  if (l.includes("noticios")) return "agencia-noticiosa";
  if (l.includes("periódic") || l.includes("periodic")) return "publicacao-periodica";
  if (l.includes("distribui")) return "distribuicao";
  if (l.includes("audiovisuais") || l.includes("a pedido")) return "vod";
  if (l.includes("internet")) return "online";
  if (l.includes("comunidades")) return "comunidades";
  return "outro";
}

/**
 * Extrai as Google Sheets (id + rótulo) da página de listagem da ERC.
 * Puro sobre o HTML — testável isoladamente.
 */
export function extractSheets(html: string): ErcSheet[] {
  const out: ErcSheet[] = [];
  const seen = new Set<string>();
  const re =
    /<a[^>]*href="https:\/\/docs\.google\.com\/spreadsheets\/d\/([^/"]+)\/[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const sheetId = m[1];
    if (seen.has(sheetId)) continue;
    seen.add(sheetId);
    const label = decodeHtmlEntities(m[2]) || sheetId;
    out.push({
      sheetId,
      label,
      mediaType: labelToMediaType(label),
      csvUrl: `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`,
    });
  }
  return out;
}

async function fetchListingSheets(): Promise<ErcSheet[]> {
  const res = await fetch(LISTING_URL, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    console.warn(`[erc] GET listagem falhou: HTTP ${res.status}`);
    return [];
  }
  const html = await res.text();
  return extractSheets(html);
}

export interface IngestErcResult {
  rows: number;
  sheetsProcessed: number;
  sheetsWithData: number;
}

/**
 * Ingestão principal: enumera as folhas de registo de OCS e popula media_ownership.
 *
 * @param opts.limit  número máximo de folhas a processar (default: todas)
 */
export async function ingestErc(opts: { limit?: number } = {}): Promise<IngestErcResult> {
  const sheets = await fetchListingSheets();
  if (sheets.length === 0) {
    console.warn("[erc] nenhuma folha encontrada na listagem (página alterada ou inacessível).");
    return { rows: 0, sheetsProcessed: 0, sheetsWithData: 0 };
  }

  const selected = opts.limit ? sheets.slice(0, opts.limit) : sheets;
  console.log(`[erc] ${selected.length} folhas de registo a processar`);

  let totalRows = 0;
  let sheetsWithData = 0;
  let processed = 0;

  for (const sheet of selected) {
    try {
      await sleep(DELAY_MS);
      processed++;

      const res = await fetch(sheet.csvUrl, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        console.warn(`[erc] ${sheet.mediaType}: CSV HTTP ${res.status} — ignorado`);
        continue;
      }
      const csv = await res.text();

      await archiveRaw(
        {
          source: SOURCE,
          kind: "csv",
          fileName: `registo-ocs-${sheet.mediaType}-${sheet.sheetId}.csv`,
          url: sheet.csvUrl,
          meta: { mediaType: sheet.mediaType, label: sheet.label, sheetId: sheet.sheetId },
        },
        Buffer.from(csv, "utf-8"),
      );

      const parsed: MediaOwnership[] = parseErcRegisto(csv, {
        mediaType: sheet.mediaType,
        url: sheet.csvUrl,
      });
      if (parsed.length === 0) {
        console.log(`[erc] ${sheet.mediaType} (${sheet.label.slice(0, 40)}): 0 linhas`);
        continue;
      }

      const n = await upsertMediaOwnership(parsed);
      totalRows += n;
      sheetsWithData++;
      console.log(`[erc] ${sheet.mediaType} (${sheet.label.slice(0, 40)}): ${n} linhas`);
    } catch (err) {
      console.warn(`[erc] folha ${sheet.sheetId} erro:`, (err as any)?.message ?? err);
    }
  }

  return { rows: totalRows, sheetsProcessed: processed, sheetsWithData };
}
