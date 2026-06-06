/**
 * Conector DRE — Diário da República (dump aberto dre.tretas.org)
 *
 * ## Dumps disponíveis (em uploads.tretas.org, protegido por Cloudflare)
 *
 * | Formato          | Tamanho comprimido | Conteúdo                        |
 * |------------------|--------------------|---------------------------------|
 * | JSON metadata    | ~90 MB (.bz2)      | Metadados sem texto integral    |
 * | PostgreSQL dump  | ~1.2 GB (.bz2)     | Metadados + texto integral      |
 * | SQLite           | ~1.4 GB (.bz2)     | Metadados + texto integral      |
 *
 * URL de listagem: https://uploads.tretas.org/?P=*DRE*.bz2
 * URL típica: https://uploads.tretas.org/YYYY-MM-DD-DRE-metadata.json.bz2
 *             https://uploads.tretas.org/YYYY-MM-DD-DRE.sqlite3.bz2
 *
 * ## Pré-processamento necessário (operacional)
 * O dump deve ser descarregado manualmente (Cloudflare bloqueia robots) e
 * descomprimido com `bunzip2` antes de ser passado a este conector:
 *
 *   bunzip2 2024-12-25-DRE-metadata.json.bz2
 *   # → produz 2024-12-25-DRE-metadata.json (~1.5 GB descomprimido)
 *
 * Formato JSON: array de objectos ou JSON-lines (um registo por linha).
 * Cada registo segue o schema de dreapp_document + campo "text" (texto integral).
 *
 * ## Estratégia incremental
 * Consulta `SELECT MAX(date) FROM legal_acts` → salta registos com date <= lastDate.
 * Filtra também year < sinceYear e !isRelevantAct.
 */

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createInterface } from "node:readline";
import { sql } from "../../db/client";
import { archiveRaw } from "../../repo/source-files";
import { upsertLegalActs } from "../../repo/legal-acts";
import { mapDreAct, isRelevantAct, type DreRawRecord } from "./parse";

// ── constantes públicas ────────────────────────────────────────────────────────

/** URL da listagem de dumps (requer Cloudflare cookie). */
export const DRE_DUMP_INDEX_URL = "https://uploads.tretas.org/?P=*DRE*.bz2";

/**
 * Template do URL do dump JSON de metadados (~90 MB comprimido).
 * Substituir {DATE} por YYYY-MM-DD da versão pretendida.
 */
export const DRE_JSON_DUMP_URL_TEMPLATE =
  "https://uploads.tretas.org/{DATE}-DRE-metadata.json.bz2";

/**
 * Template do URL do dump SQLite (~1.4 GB comprimido → ~10 GB descomprimido).
 * Inclui metadados E texto integral. Preferível para ingestão completa.
 */
export const DRE_SQLITE_DUMP_URL_TEMPLATE =
  "https://uploads.tretas.org/{DATE}-DRE.sqlite3.bz2";

const SOURCE_NAME = "dre-tretas";
const BATCH_SIZE = 500;
const DEFAULT_SINCE_YEAR = 2015;

// ── tipos ──────────────────────────────────────────────────────────────────────

export interface IngestDreOpts {
  /**
   * Caminho local para um dump JSON descomprimido (.json).
   * Pode também ser .bz2, mas nesse caso o sistema operativo deve ter `bunzip2`
   * acessível (não há dependência npm para bzip2 neste projecto).
   * Se omitido, tenta download directo (provável falha com Cloudflare).
   */
  dumpPath?: string;
  /**
   * Ano mínimo de publicação a ingerir. Default: 2015.
   */
  sinceYear?: number;
  /**
   * URL explícito para download (útil para apontar versão concreta).
   */
  dumpUrl?: string;
}

// ── helpers internos ────────────────────────────────────────────────────────────

async function getLastIngestedDate(): Promise<string | null> {
  try {
    const [row] = await sql`SELECT max(date)::text AS d FROM legal_acts`;
    return (row as any)?.d ?? null;
  } catch {
    return null;
  }
}

/**
 * Itera linhas de um ficheiro JSON (descomprimido).
 * Suporta dois formatos:
 *  A) JSON Lines (ndjson): um objecto por linha
 *  B) Array JSON: [ {...}, {...}, ... ] (pode estar em múltiplas linhas)
 *
 * A estratégia é simples: lemos linha a linha, acumulamos fragmentos e
 * tentamos parsear objectos individuais. Para dumps grandes em modo array,
 * é mais eficiente converter para ndjson (ex: jq -c '.[]' dump.json > dump.ndjson).
 */
async function* iterateJsonRecords(filePath: string): AsyncIterable<DreRawRecord> {
  const stream = createReadStream(filePath, { encoding: "utf8" });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });

  let isArray = false;
  let arrayDetected = false;
  let objBuffer = "";
  let depth = 0;
  let inString = false;
  let escape = false;

  /**
   * Mini parser incremental de objectos JSON dentro de um stream de caracteres.
   * Extrai objectos {} completos de um buffer acumulado.
   */
  function* extractObjects(chunk: string): Iterable<DreRawRecord> {
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];

      if (escape) { escape = false; objBuffer += ch; continue; }
      if (inString) {
        if (ch === "\\") { escape = true; objBuffer += ch; continue; }
        if (ch === '"') inString = false;
        objBuffer += ch;
        continue;
      }

      if (ch === '"') { inString = true; objBuffer += ch; continue; }
      if (ch === "{") {
        depth++;
        objBuffer += ch;
      } else if (ch === "}") {
        depth--;
        objBuffer += ch;
        if (depth === 0 && objBuffer.trim().startsWith("{")) {
          try {
            const rec = JSON.parse(objBuffer) as DreRawRecord;
            yield rec;
          } catch {
            // silencioso: fragmento inválido, descartado
          }
          objBuffer = "";
        }
      } else if (depth > 0) {
        objBuffer += ch;
      } else if (!arrayDetected && ch === "[") {
        isArray = true;
        arrayDetected = true;
      }
      // Caracteres fora de objectos são ignorados (vírgulas, espaços, '[', ']')
    }
  }

  for await (const line of rl) {
    // Tenta primeiro JSON-Lines (rápido, cada linha é um objecto completo)
    if (!isArray && !arrayDetected) {
      const trimmed = line.trim();
      if (trimmed.startsWith("{")) {
        try {
          const rec = JSON.parse(trimmed) as DreRawRecord;
          yield rec;
          continue;
        } catch {
          // Não é JSON-Lines válido, fallback para mode array
        }
      } else if (trimmed.startsWith("[")) {
        isArray = true;
        arrayDetected = true;
      }
    }

    // Modo array: parser incremental
    yield* extractObjects(line + "\n");
  }
}

/**
 * Download de bytes via HTTP.
 * AVISO: uploads.tretas.org usa Cloudflare — este fetch falhará em ambientes
 * sem cookie/token real. Use `dumpPath` para dumps já descarregados.
 */
async function fetchBytes(url: string): Promise<Buffer> {
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });
  if (!res.ok) {
    throw new Error(
      `[dre] HTTP ${res.status} ao descarregar ${url}. ` +
      `Os dumps estão protegidos por Cloudflare — descarregar manualmente ` +
      `e usar a opção dumpPath.`
    );
  }
  return Buffer.from(await res.arrayBuffer());
}

// ── ingestão principal ─────────────────────────────────────────────────────────

/**
 * Ingere atos do Diário da República a partir do dump dre.tretas.org.
 *
 * Fluxo:
 *  1. Descobre o dump (caminho local ou download directo).
 *  2. `archiveRaw` — regista metadados em source_files (bytes < 500 MB) ou salta.
 *  3. Itera registos JSON.
 *  4. Filtra: year >= sinceYear, date > lastIngestedDate, isRelevantAct.
 *  5. `mapDreAct` → `upsertLegalActs` em batches.
 *
 * @returns { acts: number } — total de atos inseridos/atualizados.
 */
export async function ingestDre(opts: IngestDreOpts = {}): Promise<{ acts: number }> {
  const sinceYear = opts.sinceYear ?? DEFAULT_SINCE_YEAR;
  const lastDate = await getLastIngestedDate();

  console.log(
    `[dre] início — sinceYear=${sinceYear}, lastDate=${lastDate ?? "(nenhum)"}`
  );

  // ── 1. Obter caminho do dump ─────────────────────────────────────────────
  let dumpPath: string | null = opts.dumpPath ?? null;
  let dumpUrl: string | null = opts.dumpUrl ?? null;

  if (!dumpPath) {
    if (!dumpUrl) {
      const today = new Date().toISOString().slice(0, 10);
      dumpUrl = DRE_JSON_DUMP_URL_TEMPLATE.replace("{DATE}", today);
    }
    console.log(`[dre] a descarregar dump: ${dumpUrl}`);
    const bytes = await fetchBytes(dumpUrl);
    const now = new Date();
    const fileName = `${now.toISOString().slice(0, 10)}-DRE-metadata.json.bz2`;
    const archived = await archiveRaw(
      { source: SOURCE_NAME, kind: "dump-json-bz2", fileName, url: dumpUrl },
      bytes,
      now,
    );
    dumpPath = archived.path;
    console.log(`[dre] dump arquivado em: ${dumpPath}`);
  } else {
    // Caminho local: arquiva apenas se o ficheiro for pequeno o suficiente
    try {
      const s = await stat(dumpPath);
      const MB = s.size / 1_048_576;
      if (s.size < 500_000_000) {
        const { readFile } = await import("node:fs/promises");
        const bytes = await readFile(dumpPath);
        await archiveRaw(
          {
            source: SOURCE_NAME,
            kind: "dump-json-local",
            fileName: dumpPath.split(/[\\/]/).pop()!,
            url: null,
            meta: { size_mb: Math.round(MB) },
          },
          bytes,
        );
        console.log(`[dre] dump local arquivado (${Math.round(MB)} MB): ${dumpPath}`);
      } else {
        console.log(
          `[dre] ficheiro grande (${(s.size / 1e9).toFixed(1)} GB) — archiveRaw saltado`
        );
      }
    } catch (e) {
      console.warn(`[dre] aviso: não foi possível arquivar ficheiro local: ${(e as any)?.message}`);
    }
  }

  // ── 2. Iterar + filtrar + mapear + upsert ───────────────────────────────
  let totalSeen = 0;
  let totalRelevant = 0;
  let totalUpserted = 0;
  let batch: ReturnType<typeof mapDreAct>[] = [];

  const flushBatch = async () => {
    if (batch.length === 0) return;
    try {
      const n = await upsertLegalActs(batch);
      totalUpserted += n;
    } catch (e) {
      console.error(`[dre] erro no upsert de lote (${batch.length} atos):`, (e as any)?.message);
    }
    batch = [];
  };

  for await (const record of iterateJsonRecords(dumpPath!)) {
    totalSeen++;

    try {
      // Filtro 1: ano mínimo
      const year = record.date ? parseInt(String(record.date).slice(0, 4), 10) : 0;
      if (!year || year < sinceYear) continue;

      // Filtro 2: incremental — só mais recentes que o último ingerido
      if (lastDate && record.date && String(record.date) <= lastDate) continue;

      // Filtro 3: relevância para análise de nomeações/concursos/exonerações
      if (!isRelevantAct(record.doc_type as string, record.notes as string)) continue;

      totalRelevant++;
      batch.push(mapDreAct(record));

      if (batch.length >= BATCH_SIZE) await flushBatch();
    } catch (e) {
      console.warn(
        `[dre] erro a processar registo id=${record.id}:`,
        (e as any)?.message
      );
    }
  }

  await flushBatch();

  console.log(
    `[dre] concluído — vistos=${totalSeen}, relevantes=${totalRelevant}, upserted=${totalUpserted}`
  );

  return { acts: totalUpserted };
}
