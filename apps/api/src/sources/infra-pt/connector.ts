/**
 * Conector Infraestruturas de Portugal (IP, S.A.) → infra_network.
 *
 * Fonte ACESSÍVEL (pública, sem login), verificada ao vivo 2026-06-06 via API uData:
 *   dados.gov.pt, organização infraestruturas-de-portugal-s-a-1
 *   (id 5eecd85a454ae353c2a1e2bc), 5 datasets:
 *     - rede-rodoviaria-nacional               (rede-rodoviaria.zip — shapefile)
 *     - rede-ferroviaria-nacional              (rede-ferroviaria.zip — shapefile)
 *     - estacoes-e-apeadeiros                  (estacoes-e-apeadeiros.xlsx + .zip)
 *     - ecopistas                              (ecopistas.zip — shapefile)
 *     - rede-nacional-de-autoestradas-a-escala-1-10-000 (WFS)
 *
 * O QUE FAZ:
 *   1. INGERE o dataset TABULAR "Estações e Apeadeiros" (XLSX, 571 linhas):
 *      resolve URL → fetch (timeout+delay) → magic-bytes ZIP guard → archiveRaw
 *      → XLSX→matriz → mapInfraEstacoes (parser puro) → upsertInfraNetwork.
 *   2. ARQUIVA (sem parsear geometria) os shapefiles .zip dos restantes datasets
 *      (rede rodoviária, rede ferroviária, ecopistas) via archiveRaw — fica
 *      registado em source_files para extração futura, sem depender de terceiros.
 *
 * Tolerante: cada passo é envolvido em try/catch; uma falha individual não
 * interrompe os restantes. Devolve contagens.
 */

import * as XLSX from "xlsx";
import { getDataset, resolveResourceUrl, type DadosGovResource } from "../dados-gov/client";
import { archiveRaw } from "../../repo/source-files";
import { upsertInfraNetwork } from "../../repo/infra-network";
import { mapInfraEstacoes } from "./parse";

const SOURCE = "infraestruturas-portugal";
const TIMEOUT_MS = 30_000;
const DELAY_MS = 1500;

// Slug do dataset tabular (estações/apeadeiros) e dos shapefiles a arquivar.
const ESTACOES_SLUG = "estacoes-e-apeadeiros";
export const SHAPEFILE_SLUGS = [
  "rede-rodoviaria-nacional",
  "rede-ferroviaria-nacional",
  "ecopistas",
] as const;

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Mountain/1.0",
  Accept:
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/zip,application/octet-stream,*/*",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function isZipMagic(b: Uint8Array): boolean {
  return (
    b.length > 4 &&
    b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04
  );
}

/** XLSX (bytes) → matriz 2D de strings (1.ª sheet). IO-only; mantém o parser puro. */
export function xlsxToMatrix(bytes: Uint8Array): string[][] {
  const wb = XLSX.read(bytes, { type: "array", raw: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<string[]>(ws, {
    header: 1,
    defval: null,
    raw: false,
  }) as unknown as string[][];
}

export interface IngestInfraPtOpts {
  /** Injecção de fetch para testes. */
  fetchImpl?: typeof fetch;
  /** Se false, não arquiva os shapefiles .zip (default: true). */
  archiveShapefiles?: boolean;
  /** Delay educado entre pedidos em ms (default 1500; 0 nos testes). */
  delayMs?: number;
}

export interface IngestInfraPtResult {
  /** Nós (estações/apeadeiros) upsertados em infra_network. */
  upserted: number;
  /** Shapefiles .zip arquivados em source_files (sem parsing de geometria). */
  shapefilesArchived: number;
  /** Slugs que falharam. */
  failed: string[];
}

/**
 * Ingere a rede da Infraestruturas de Portugal.
 * Tolerante a falhas individuais; devolve contagens (0 se a fonte estiver
 * inacessível).
 */
export async function ingestInfraPt(
  opts: IngestInfraPtOpts = {},
): Promise<IngestInfraPtResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const archiveShapefiles = opts.archiveShapefiles ?? true;
  const delayMs = opts.delayMs ?? DELAY_MS;
  let upserted = 0;
  let shapefilesArchived = 0;
  const failed: string[] = [];

  console.log("[infra-pt] início");

  // ── 1. Dataset tabular: Estações e Apeadeiros (XLSX) ───────────────────────────
  try {
    const url = await resolveResourceUrl(ESTACOES_SLUG, /\.xlsx$/i);
    console.log(`[infra-pt] estações XLSX: ${url}`);

    await sleep(delayMs);
    const res = await fetchImpl(url, {
      headers: HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`estações XLSX HTTP ${res.status} — ${url}`);
    const bytes = new Uint8Array(await res.arrayBuffer());

    if (!isZipMagic(bytes)) {
      console.warn(`[infra-pt] resposta não é um XLSX (link partido?) — ignorado (${url})`);
    } else {
      const day = new Date().toISOString().slice(0, 10);
      await archiveRaw(
        {
          source: SOURCE,
          kind: "xlsx",
          fileName: `infra-pt-estacoes-${day}.xlsx`,
          url,
          meta: { dataset: ESTACOES_SLUG },
        },
        Buffer.from(bytes),
      );

      const matrix = xlsxToMatrix(bytes);
      const rows = mapInfraEstacoes(matrix);
      if (rows.length === 0) {
        console.warn("[infra-pt] parser devolveu 0 linhas — ignorado");
      } else {
        upserted = await upsertInfraNetwork(rows);
        console.log(`[infra-pt] estações/apeadeiros — ${rows.length} linhas, ${upserted} upserted`);
      }
    }
  } catch (err) {
    failed.push(ESTACOES_SLUG);
    console.warn("[infra-pt] estações falhou:", (err as any)?.message ?? err);
  }

  // ── 2. Shapefiles (.zip): arquivar bytes crus, SEM parsing de geometria ────────
  if (archiveShapefiles) {
    for (const slug of SHAPEFILE_SLUGS) {
      try {
        const ds = await getDataset(slug);
        const zip = pickZipResource(ds.resources ?? []);
        if (!zip) {
          console.warn(`[infra-pt] ${slug}: sem recurso .zip — ignorado`);
          continue;
        }
        await sleep(delayMs);
        const res = await fetchImpl(zip.url, {
          headers: HEADERS,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`${slug} ZIP HTTP ${res.status}`);
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (!isZipMagic(bytes)) {
          console.warn(`[infra-pt] ${slug}: resposta não é um ZIP — ignorado`);
          continue;
        }
        const day = new Date().toISOString().slice(0, 10);
        await archiveRaw(
          {
            source: SOURCE,
            kind: "shapefile-zip",
            fileName: `infra-pt-${slug}-${day}.zip`,
            url: zip.url,
            meta: { dataset: slug, note: "geometria não parseada (archive-only)" },
          },
          Buffer.from(bytes),
        );
        shapefilesArchived++;
        console.log(`[infra-pt] shapefile ${slug} arquivado (${bytes.length} bytes)`);
      } catch (err) {
        failed.push(slug);
        console.warn(`[infra-pt] shapefile ${slug} falhou:`, (err as any)?.message ?? err);
      }
    }
  }

  console.log(
    `[infra-pt] concluído — upserted=${upserted}, shapefiles=${shapefilesArchived}, falhas=${failed.length}`,
  );
  return { upserted, shapefilesArchived, failed };
}

/** Primeiro recurso cujo formato/URL é um ZIP (shapefile). Exportado para testes. */
export function pickZipResource(resources: DadosGovResource[]): DadosGovResource | null {
  for (const r of resources) {
    if ((r.format ?? "").toLowerCase() === "zip" || /\.zip(\?|$)/i.test(r.url ?? "")) {
      return r;
    }
  }
  return null;
}
