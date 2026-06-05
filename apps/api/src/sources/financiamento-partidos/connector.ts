/**
 * Conector "Financiamento dos Partidos" (ECFP / Tribunal Constitucional).
 *
 * Fonte:  www.tribunalconstitucional.pt/tc → Entidade das Contas e
 *         Financiamentos Políticos (ECFP) → "Financiamento Partidário".
 *           Hub:        contas_eleicoes-partidos.html  (lista de anos)
 *           Ano:        contas_eleicoes-partidos-YYYY.html
 *           Documentos: file/<n>_CA<ano>_<sigla>_Balanco_DResultados.pdf
 *                       (Balanço + Demonstração de Resultados, por partido)
 *
 * Fluxo (tolerante — um erro num ano/PDF não interrompe os restantes):
 *   1. Para cada ano: GET contas_eleicoes-partidos-YYYY.html → extrai os hrefs
 *      dos PDFs "..._Balanco_DResultados.pdf" e a sigla do nome do ficheiro.
 *   2. Para cada PDF: fetch (AbortSignal.timeout) + delay polido → archiveRaw
 *      (snapshot dos bytes) → pdfToText (`pdftotext -layout -enc UTF-8`).
 *   3. parseFinanciamentoPartidos() — parser puro sobre o texto de layout.
 *   4. upsertPartyFinancing().
 *
 * ⚠️ REALIDADE DA FONTE (recon 2026-06-05):
 *   - Muitos PDFs estão DIGITALIZADOS (sem camada de texto) → pdfToText devolve
 *     vazio e esse documento é saltado (registado no gap), sem erro.
 *   - A fonte é AGREGADA: NÃO há detalhe por doador (a ECFP deixou de divulgar
 *     a identidade dos doadores — decisão CADA + RGPD, abr/2026). donor_name /
 *     donor_nif ficam null. Extraímos as rubricas (subvenções/donativos/quotas).
 *   - NÃO há export open-data (dados.gov.pt não tem dataset; confirmado vazio).
 *
 * NOTA OPERACIONAL: `pdftotext` (poppler-utils) é dependência de sistema, como
 * no conetor `eleitos`. Disponível em dev; em produção tem de ser instalado
 * (apt-get install poppler-utils / brew install poppler). Degrada com elegância.
 */

import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFile, unlink } from "node:fs/promises";
import { archiveRaw } from "../../repo/source-files";
import { parseFinanciamentoPartidos } from "./parse";
import {
  upsertPartyFinancing,
  type PartyFinancing,
} from "../../repo/party-financing";

const SOURCE = "tribunalconstitucional.pt/ecfp";
const BASE = "https://www.tribunalconstitucional.pt/tc";
const HUB_URL = `${BASE}/contas_eleicoes-partidos.html`;
const TIMEOUT_MS = 30_000;
const DELAY_MS = 1500;

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

// Mapa sigla-do-ficheiro → id de partido (parties.id). O nome do PDF usa siglas
// internas da ECFP (ex.: "CHEGA", "PSD", "BE"); normalizamos para a sigla
// canónica usada em `parties`. Quando não há mapa, usamos a sigla do ficheiro.
const PARTY_ALIASES: Record<string, string> = {
  CHEGA: "CH",
  CH: "CH",
  PS: "PS",
  PSD: "PSD",
  "PPD/PSD": "PSD",
  CDS: "CDS-PP",
  "CDS-PP": "CDS-PP",
  PCP: "PCP",
  BE: "BE",
  "B.E.": "BE",
  PEV: "PEV",
  PAN: "PAN",
  LIVRE: "L",
  L: "L",
  IL: "IL",
  PPM: "PPM",
  MPT: "MPT",
  PTP: "PTP",
  MAS: "MAS",
  JPP: "JPP",
  ADN: "ADN",
  ND: "ND",
  NovaDireite: "ND",
  NovaDireita: "ND",
  NC: "NC",
};

export interface FinanciamentoFetchTarget {
  url: string;
  fileName: string; // nome canónico do PDF (para source_doc)
  party: string; // sigla normalizada
  year: number;
}

export interface IngestFinanciamentoOptions {
  /** Anos a processar (default: o ano mais recente conhecido). */
  years?: number[];
  /** fetch injetável (testes). */
  fetchImpl?: typeof fetch;
  /** Conversor PDF→texto injetável (testes; default: pdftotext). */
  pdfToTextImpl?: (bytes: Uint8Array) => Promise<string | null>;
  /** Saltar archiveRaw (testes sem disco/BD de ficheiros). */
  skipArchive?: boolean;
  /** Pausa entre pedidos HTTP (default DELAY_MS; 0 nos testes). */
  delayMs?: number;
}

export interface IngestFinanciamentoResult {
  years: number[];
  pdfsSeen: number;
  pdfsWithText: number;
  rowsUpserted: number;
  gaps: string[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function absolutize(href: string): string {
  if (/^https?:\/\//i.test(href)) return href;
  const clean = href.replace(/&amp;/g, "&");
  if (clean.startsWith("/")) return `https://www.tribunalconstitucional.pt${clean}`;
  return `${BASE}/${clean}`;
}

/** Normaliza a sigla extraída do nome do ficheiro para parties.id. */
function normalizeParty(fileSigla: string): string {
  const key = fileSigla.toUpperCase();
  return PARTY_ALIASES[key] ?? PARTY_ALIASES[fileSigla] ?? fileSigla.toUpperCase();
}

/**
 * Extrai os alvos (PDFs de Balanço+DR) de uma página anual. Procura hrefs que
 * terminem em "_Balanco_DResultados.pdf" (com query string opcional) e infere
 * a sigla do nome: "<n>_CA<ano>_<SIGLA>_Balanco_DResultados.pdf".
 */
export function extractTargetsFromYearHtml(
  html: string,
  year: number,
): FinanciamentoFetchTarget[] {
  const targets: FinanciamentoFetchTarget[] = [];
  const seen = new Set<string>();
  // href="file/21_CA2024_CHEGA_Balanco_DResultados.pdf?src=1&mid=…"
  const re =
    /href=["']([^"']*?(\d+_[^"'/]*?_Balanco_DResultados\.pdf)(?:\?[^"']*)?)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const href = m[1];
    const fileName = m[2];
    if (seen.has(fileName)) continue;
    seen.add(fileName);
    // sigla = entre "_CA<ano>_" (ou "_CA_") e "_Balanco"
    const sm = fileName.match(/_CA\d*_([^_]+(?:_[^_]+)*?)_Balanco_DResultados/i);
    const fileSigla = sm ? sm[1] : "NA";
    targets.push({
      url: absolutize(href),
      fileName,
      party: normalizeParty(fileSigla),
      year,
    });
  }
  return targets;
}

/** GET de uma página/PDF (HTML como texto, PDF como bytes). Tolerante. */
async function fetchBytes(
  url: string,
  fetchImpl: typeof fetch,
): Promise<Uint8Array | null> {
  try {
    const res = await fetchImpl(url, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`[financiamento] GET ${url} → HTTP ${res.status}`);
      return null;
    }
    return new Uint8Array(await res.arrayBuffer());
  } catch (err) {
    console.warn(
      `[financiamento] GET ${url} falhou: ${(err as any)?.message ?? err}`,
    );
    return null;
  }
}

async function fetchHtml(
  url: string,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  const bytes = await fetchBytes(url, fetchImpl);
  return bytes ? new TextDecoder("utf-8").decode(bytes) : null;
}

/** PDF → texto com layout (`pdftotext -layout`). Null se o binário faltar. */
export async function pdfToText(bytes: Uint8Array): Promise<string | null> {
  const tmpPdf = join(
    tmpdir(),
    `financiamento-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`,
  );
  try {
    await writeFile(tmpPdf, bytes);
    const text = await new Promise<string | null>((resolve) => {
      const child = spawn("pdftotext", ["-layout", "-enc", "UTF-8", tmpPdf, "-"], {
        stdio: ["ignore", "pipe", "ignore"],
      });
      let out = "";
      child.stdout.on("data", (c: Buffer) => (out += c.toString("utf-8")));
      child.on("error", () => resolve(null)); // binário ausente
      child.on("close", (code: number | null) => resolve(code === 0 ? out : null));
    });
    return text;
  } catch {
    return null;
  } finally {
    await unlink(tmpPdf).catch(() => {});
  }
}

/**
 * Ingestão principal. Para cada ano: descobre os PDFs de Balanço+DR, arquiva-os,
 * converte em texto, faz parse das rubricas e upsert. Tolerante a falhas.
 */
export async function ingestFinanciamentoPartidos(
  opts: IngestFinanciamentoOptions = {},
): Promise<IngestFinanciamentoResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const pdfImpl = opts.pdfToTextImpl ?? pdfToText;
  const years = opts.years && opts.years.length > 0 ? opts.years : [new Date().getFullYear() - 1];
  const delayMs = opts.delayMs ?? DELAY_MS;

  const gaps: string[] = [];
  let pdfsSeen = 0;
  let pdfsWithText = 0;
  const allRows: PartyFinancing[] = [];

  for (const year of years) {
    const yearUrl = `${BASE}/contas_eleicoes-partidos-${year}.html`;
    const html = await fetchHtml(yearUrl, fetchImpl);
    await sleep(delayMs);
    if (!html) {
      gaps.push(`ano ${year}: página indisponível (${yearUrl})`);
      continue;
    }

    const targets = extractTargetsFromYearHtml(html, year);
    if (targets.length === 0) {
      gaps.push(`ano ${year}: nenhum PDF Balanco_DResultados encontrado`);
      continue;
    }

    for (const t of targets) {
      pdfsSeen++;
      const pdf = await fetchBytes(t.url, fetchImpl);
      await sleep(delayMs);
      if (!pdf) {
        gaps.push(`${t.fileName}: download falhou`);
        continue;
      }

      if (!opts.skipArchive) {
        try {
          await archiveRaw(
            {
              source: SOURCE,
              kind: "party_financing_pdf",
              fileName: t.fileName,
              url: t.url,
              meta: { party: t.party, year: t.year },
            },
            pdf,
          );
        } catch (err) {
          console.warn(
            `[financiamento] archiveRaw ${t.fileName} falhou: ${(err as any)?.message ?? err}`,
          );
        }
      }

      const text = await pdfImpl(pdf);
      if (!text || !text.trim()) {
        gaps.push(`${t.fileName}: PDF sem texto (digitalizado?) — saltado`);
        continue;
      }
      pdfsWithText++;

      const rows = parseFinanciamentoPartidos(text, {
        party: t.party,
        year: t.year,
        sourceDoc: t.fileName,
        url: t.url,
      });
      for (const r of rows) allRows.push(r);
    }
  }

  const rowsUpserted = await upsertPartyFinancing(allRows);

  if (gaps.length > 0) {
    console.warn(`[financiamento] ${gaps.length} gap(s):\n - ${gaps.slice(0, 20).join("\n - ")}`);
  }
  console.log(
    `[financiamento] anos=${years.join(",")} pdfs=${pdfsSeen} comTexto=${pdfsWithText} linhas=${rowsUpserted}`,
  );

  return { years, pdfsSeen, pdfsWithText, rowsUpserted, gaps };
}
