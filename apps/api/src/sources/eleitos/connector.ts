/**
 * Conector "Registo de Eleitos Locais" (SGMAI / SIREL).
 *
 * Fonte:  www.sg.mai.gov.pt → Administração Eleitoral → Autarquias →
 *         "Registo de Eleitos Locais".
 *         Página: /AdministracaoEleitoral/Autarquias/RegistoEleitosLocais/Paginas/default.aspx
 *
 * Os ficheiros publicados são PDF (NÃO há CSV/XLSX nativo nesta página):
 *   - ListaPresidentesCM.pdf  → Presidentes de Câmara Municipal (autarcas)
 *   - ListaPresidentesJF.pdf  → Presidentes de Junta de Freguesia
 *
 * Fluxo (tolerante; um erro num ficheiro não interrompe os restantes):
 *   1. (Opcional) GET da página default.aspx → descobre os hrefs dos PDFs
 *      (fallback para URLs conhecidos se o scrape falhar).
 *   2. Para cada PDF: fetch (AbortSignal.timeout) → archiveRaw (snapshot dos bytes).
 *   3. pdfToText() — converte o PDF em texto com layout via `pdftotext -layout`
 *      (poppler-utils). Se o binário não existir, regista o gap e salta o ficheiro.
 *   4. parseEleitos() — parser puro sobre o texto de layout.
 *   5. upsertElectedOfficials().
 *
 * NOTA OPERACIONAL: `pdftotext` (poppler-utils) é uma dependência de sistema.
 * Está disponível no ambiente de desenvolvimento; em produção tem de ser
 * instalado (apt-get install poppler-utils / brew install poppler). O conetor
 * degrada graciosamente quando ausente — ver data-catalog.md.
 */

import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFile, unlink } from "node:fs/promises";
import { archiveRaw } from "../../repo/source-files";
import { parseEleitos } from "./parse";
import {
  upsertElectedOfficials,
  type ElectedOfficial,
} from "../../repo/elected-officials";

const SOURCE = "sg.mai.gov.pt/SIREL";
const BASE = "https://www.sg.mai.gov.pt";
const INDEX_URL =
  `${BASE}/AdministracaoEleitoral/Autarquias/RegistoEleitosLocais/Paginas/default.aspx`;
const TIMEOUT_MS = 30_000;
const DELAY_MS = 1500;

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

// Ficheiros-alvo (URL conhecido + metadados de office). O href é resolvido em
// runtime a partir da página, com fallback para estes caminhos.
interface EleitoFile {
  office: string;
  fileName: string;           // nome canónico do PDF (exato)
  defaultPath: string;        // caminho relativo conhecido na página
}

const DOC_DIR =
  "/AdministracaoEleitoral/Autarquias/RegistoEleitosLocais/Documents";

const FILES: EleitoFile[] = [
  {
    office: "presidente_camara_municipal",
    fileName: "ListaPresidentesCM.pdf",
    defaultPath: `${DOC_DIR}/ListaPresidentesCM.pdf`,
  },
  {
    office: "presidente_junta_freguesia",
    fileName: "ListaPresidentesJF.pdf",
    defaultPath: `${DOC_DIR}/ListaPresidentesJF.pdf`,
  },
];

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function absolutize(href: string): string {
  if (/^https?:\/\//i.test(href)) return href;
  return `${BASE}${href.startsWith("/") ? "" : "/"}${href}`;
}

/**
 * Descobre os URLs dos PDFs na página default.aspx. Tolerante: se o GET falhar
 * ou um href não for encontrado, usa o defaultPath conhecido.
 */
async function resolveFileUrls(): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  let html = "";
  try {
    const res = await fetch(INDEX_URL, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) html = await res.text();
    else console.warn(`[eleitos] GET índice HTTP ${res.status} — uso de URLs default`);
  } catch (err) {
    console.warn(
      `[eleitos] GET índice falhou (${(err as any)?.message ?? err}) — uso de URLs default`,
    );
  }

  for (const f of FILES) {
    let url = absolutize(f.defaultPath);
    if (html) {
      // Procura o href cujo nome de ficheiro é EXATAMENTE o canónico
      // (evita variantes partidas como ListaPresidentesCM_jan26.pdf, que o
      // SharePoint serve como HTML de erro).
      const esc = f.fileName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const m = html.match(new RegExp(`href=["']([^"']*/${esc})["']`, "i"));
      if (m && m[1]) url = absolutize(m[1].replace(/&amp;/g, "&"));
    }
    resolved.set(f.office, url);
  }
  return resolved;
}

/**
 * Converte um PDF (bytes) em texto com layout preservado, via `pdftotext -layout`
 * (poppler-utils). Devolve null se o binário não existir ou falhar.
 * IO-only; mantém o parser puro.
 */
export async function pdfToText(bytes: Uint8Array): Promise<string | null> {
  const tmpPdf = join(tmpdir(), `eleitos-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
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

export interface IngestEleitosResult {
  rows: number;
  filesProcessed: number;   // PDFs descarregados com sucesso
  filesParsed: number;      // PDFs convertidos+parseados (pdftotext disponível)
  pdftextAvailable: boolean;
}

/**
 * Ingestão principal dos eleitos locais.
 *
 * @param opts.mandateStart/End  Datas do mandato a anexar a cada linha (do contexto
 *        da publicação; ex.: autárquicas de 2025 → mandato 2025–2029).
 */
export async function ingestEleitos(
  opts: { mandateStart?: string | null; mandateEnd?: string | null } = {},
): Promise<IngestEleitosResult> {
  const urls = await resolveFileUrls();

  let rows = 0;
  let filesProcessed = 0;
  let filesParsed = 0;
  let pdftextAvailable = true;
  const toUpsert: ElectedOfficial[] = [];

  for (const f of FILES) {
    const url = urls.get(f.office)!;
    try {
      await sleep(DELAY_MS);

      const res = await fetch(url, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        console.warn(`[eleitos] ${f.office}: HTTP ${res.status} — ${url}`);
        continue;
      }
      const bytes = new Uint8Array(await res.arrayBuffer());

      // Guarda de magic-bytes: links partidos do SharePoint devolvem HTTP 200
      // mas com HTML de erro (não um PDF). %PDF = 25 50 44 46.
      const isPdf =
        bytes.length > 4 &&
        bytes[0] === 0x25 && bytes[1] === 0x50 &&
        bytes[2] === 0x44 && bytes[3] === 0x46;
      if (!isPdf) {
        console.warn(
          `[eleitos] ${f.office}: resposta não é um PDF (link partido?) — ignorado (${url})`,
        );
        continue;
      }
      filesProcessed++;

      // Snapshot dos bytes originais (independência de terceiros).
      const fileName = f.fileName;
      await archiveRaw(
        { source: SOURCE, kind: "pdf", fileName, url, meta: { office: f.office } },
        Buffer.from(bytes),
      );

      // PDF → texto (layout). Tolerante à ausência do pdftotext.
      const text = await pdfToText(bytes);
      if (text === null) {
        pdftextAvailable = false;
        console.warn(
          `[eleitos] ${f.office}: pdftotext indisponível — ` +
          `PDF arquivado mas não parseado (instalar poppler-utils)`,
        );
        continue;
      }

      const parsed = parseEleitos(text, {
        office: f.office,
        electionType: "autarquicas",
        sourceUrl: url,
        mandateStart: opts.mandateStart ?? null,
        mandateEnd: opts.mandateEnd ?? null,
      });
      filesParsed++;
      console.log(`[eleitos] ${f.office}: ${parsed.length} eleitos parseados`);
      for (const p of parsed) toUpsert.push(p);
    } catch (err) {
      console.warn(`[eleitos] ${f.office} erro:`, (err as any)?.message ?? err);
    }
  }

  if (toUpsert.length > 0) {
    rows = await upsertElectedOfficials(toUpsert);
  }

  return { rows, filesProcessed, filesParsed, pdftextAvailable };
}
