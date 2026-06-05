/**
 * Conector OpenSanctions — sanções consolidadas + PEP (Pessoas Politicamente Expostas).
 *
 * Fonte:  https://data.opensanctions.org/  (público, sem login/API key)
 *   Coleção "sanctions" (≈283k entidades) e/ou "peps".
 *   Ficheiro: entities.ftm.json — JSON line-delimited (1 entidade FtM por linha).
 *   index.json da coleção dá { version, resources:[{name,url},...] }.
 *
 * Licença: CC-BY-NC 4.0 (uso não-comercial / OSINT livre, com atribuição).
 *   https://www.opensanctions.org/licensing/
 *
 * Fluxo:
 *   1. resolve a version + URL do entities.ftm.json via index.json
 *   2. fetch streaming do entities.ftm.json (1 entidade por linha)
 *   3. parse incremental linha-a-linha (NDJSON) — sem carregar tudo em memória
 *   4. filtra entidades relevantes (isRelevantOsEntity) e mapeia (mapOsEntity)
 *   5. upsert em lotes (upsertSanctionsPep)
 *   6. archiveRaw de uma AMOSTRA (1.ª MB do stream) — o ficheiro completo é
 *      grande (>200 MB); guardamos snapshot parcial + metadados (version/url).
 *
 * Tolerante: linhas inválidas são skipped com contagem; erros de rede são
 * apanhados e devolvem o que se conseguiu ingerir. Timeout em cada fetch.
 *
 * ⚠️ A coleção completa é grande (~283k entidades). O parâmetro `limit` (default
 * 50 000) limita as linhas ingeridas; QUALQUER cap é LOGADO. Para correr tudo,
 * passar limit: Infinity.
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertSanctionsPep, type SanctionsPep } from "../../repo/sanctions-pep";
import { mapOsEntity, isRelevantOsEntity, type OsEntity } from "./parse";

const BASE = "https://data.opensanctions.org/datasets/latest";
const SOURCE_NAME = "OpenSanctions";
const DEFAULT_LIMIT = 50_000;
const CHUNK_SIZE = 1000;
const FETCH_TIMEOUT_MS = 60_000;       // timeout do fetch inicial (headers)
const SAMPLE_BYTES = 1_000_000;        // 1ª MB guardada como snapshot raw

export interface IngestOpenSanctionsOpts {
  /** Coleção: "sanctions" (default) | "peps" | "default" | ... */
  collection?: string;
  /** Máximo de linhas a processar do stream. Default 50 000. Infinity = tudo. */
  limit?: number;
}

export interface IngestOpenSanctionsResult {
  ingested: number;     // linhas upsertadas
  seen: number;         // linhas lidas do stream
  skipped: number;      // linhas inválidas/erradas
  capped: boolean;      // true se o limit foi atingido
  version: string | null;
  collection: string;
}

/** delay simples (ms). */
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Resolve a version + URL do entities.ftm.json a partir do index.json da coleção. */
async function resolveEntitiesUrl(
  collection: string,
): Promise<{ url: string; version: string | null }> {
  const indexUrl = `${BASE}/${collection}/index.json`;
  const res = await fetch(indexUrl, {
    headers: { "User-Agent": "Mozilla/5.0 Mountain/1.0 (OSINT; +non-commercial)" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`OpenSanctions index HTTP ${res.status} — ${indexUrl}`);
  const index = (await res.json()) as {
    version?: string;
    resources?: Array<{ name?: string; url?: string }>;
  };
  const resource = (index.resources ?? []).find((r) => r.name === "entities.ftm.json");
  const url = resource?.url ?? `${BASE}/${collection}/entities.ftm.json`;
  return { url, version: index.version ?? null };
}

/**
 * Ingestão de entidades OpenSanctions (sanctions/peps) para sanctions_pep.
 * Stream NDJSON, parse incremental, upsert em lotes.
 */
export async function ingestOpenSanctions(
  opts: IngestOpenSanctionsOpts = {},
): Promise<IngestOpenSanctionsResult> {
  const collection = opts.collection ?? "sanctions";
  const limit = opts.limit ?? DEFAULT_LIMIT;

  let ingested = 0;
  let seen = 0;
  let skipped = 0;
  let capped = false;
  let version: string | null = null;

  try {
    // 1. resolver URL + version
    const resolved = await resolveEntitiesUrl(collection);
    version = resolved.version;
    console.log(
      `[OpenSanctions] coleção=${collection} version=${version ?? "?"} url=${resolved.url}`,
    );

    // 2. fetch streaming do entities.ftm.json
    const res = await fetch(resolved.url, {
      headers: { "User-Agent": "Mozilla/5.0 Mountain/1.0 (OSINT; +non-commercial)" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok || !res.body) {
      throw new Error(`OpenSanctions entities HTTP ${res.status} — ${resolved.url}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buf = "";
    const sampleChunks: Uint8Array[] = [];
    let sampleBytes = 0;

    const batch: SanctionsPep[] = [];
    const flush = async () => {
      if (batch.length === 0) return;
      ingested += await upsertSanctionsPep(batch);
      batch.length = 0;
    };

    const handleLine = async (line: string) => {
      const trimmed = line.trim();
      if (trimmed === "") return;
      seen++;
      try {
        const entity = JSON.parse(trimmed) as OsEntity;
        if (!isRelevantOsEntity(entity)) return;
        batch.push(mapOsEntity(entity));
        if (batch.length >= CHUNK_SIZE) await flush();
      } catch (err) {
        skipped++;
        if (skipped === 1) {
          console.warn(`[OpenSanctions] linha skipped:`, (err as any)?.message ?? err);
        }
      }
    };

    let done = false;
    while (!done) {
      const { value, done: streamDone } = await reader.read();
      if (streamDone) break;
      if (value) {
        // guarda a 1ª MB como snapshot raw
        if (sampleBytes < SAMPLE_BYTES) {
          sampleChunks.push(value);
          sampleBytes += value.length;
        }
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          await handleLine(line);
          if (seen >= limit) {
            capped = true;
            done = true;
            break;
          }
        }
      }
    }
    // última linha sem \n final (só se não capámos)
    if (!capped && buf.trim() !== "") await handleLine(buf);
    try { await reader.cancel(); } catch { /* ignore */ }
    await flush();

    // 6. archiveRaw da amostra + metadados
    try {
      const sample = Buffer.concat(sampleChunks.map((c) => Buffer.from(c)));
      const day = new Date().toISOString().slice(0, 10);
      const fileName = `opensanctions-${collection}-${day}.sample.ftm.json`;
      await archiveRaw(
        {
          source: SOURCE_NAME,
          kind: "ftm-json-sample",
          fileName,
          url: resolved.url,
          meta: { collection, version, license: "CC-BY-NC-4.0", capped, limit, seen },
        },
        sample,
      );
    } catch (err) {
      console.warn("[OpenSanctions] archiveRaw falhou:", (err as any)?.message ?? err);
    }

    if (capped) {
      console.warn(
        `[OpenSanctions] CAP atingido — paramos às ${seen} linhas (limit=${limit}). ` +
        `Aumentar limit para ingerir o resto.`,
      );
    }
    console.log(
      `[OpenSanctions] concluído — ${ingested} entidades upsertadas, ` +
      `${seen} lidas, ${skipped} skipped, capped=${capped}`,
    );
    // pequeno delay de cortesia
    await delay(50);
  } catch (err) {
    console.warn("[OpenSanctions] ingestão falhou:", (err as any)?.message ?? err);
  }

  return { ingested, seen, skipped, capped, version, collection };
}
