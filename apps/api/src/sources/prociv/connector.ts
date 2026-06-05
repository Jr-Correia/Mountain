/**
 * Conector PROCIV / ANEPC — ocorrências de Proteção Civil → tabela `events`.
 *
 * Fonte: Autoridade Nacional de Emergência e Proteção Civil (ANEPC). Os dados
 * operacionais (SADO) são expostos publicamente pela API de api.fogos.pt, que
 * é o mirror comunitário oficial usado por imprensa e investigadores. Inclui a
 * taxonomia COMPLETA de ocorrências: incêndios, acidentes, resgates,
 * inundações, riscos tecnológicos e operações (não apenas fogos).
 *
 * Fluxo (tolerante; um endpoint em baixo não interrompe os restantes):
 *   1. fetch do feed de ocorrências ativas (+ search?all=1 página 1 para captar
 *      ocorrências recentes que já saíram de "ativo").
 *   2. archiveRaw() — snapshot do JSON cru em source_files + data/raw
 *      (independência de terceiros / max-extraction).
 *   3. mapProciv() — parser puro → EventRecord[].
 *   4. upsertEvents() — upsert idempotente na tabela `events` (e Redis live feed).
 *
 * fetch/sleep são injetáveis para testes (sem rede, sem esperas reais).
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertEvents } from "../../realtime/store";
import { mapProciv, type ProcivFeed } from "./parse";
import type { EventRecord } from "../../realtime/types";

const SOURCE = "prociv.anepc";
const TIMEOUT_MS = 30_000;
const DELAY_MS = 1500;

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "application/json,*/*;q=0.8",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

/** Endpoints do feed ANEPC (via api.fogos.pt). `kind` rotula o snapshot cru. */
interface ProcivEndpoint {
  kind: string;
  url: string;
}

const ENDPOINTS: ProcivEndpoint[] = [
  { kind: "active", url: "https://api.fogos.pt/v2/incidents/active" },
  // Página 1 do histórico = ocorrências mais recentes (inclui as já não-ativas).
  { kind: "recent", url: "https://api.fogos.pt/v2/incidents/search?all=1&page=1" },
];

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export interface IngestProcivResult {
  endpoints: number;       // endpoints respondidos com sucesso
  occurrences: number;     // EventRecords mapeados (pré-dedupe)
  rows: number;            // linhas upsertadas (devolvido por upsertEvents)
  filesArchived: number;   // snapshots crus gravados
}

export interface IngestProcivOptions {
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  delayMs?: number;
  /** Quando false, não escreve snapshot cru (usado por testes sem disco). */
  archive?: boolean;
}

/**
 * Ingestão principal das ocorrências PROCIV/ANEPC.
 * Idempotente: o id determinístico `prociv-<id>` faz ON CONFLICT DO UPDATE.
 */
export async function ingestProciv(
  opts: IngestProcivOptions = {},
): Promise<IngestProcivResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleepImpl = opts.sleepImpl ?? sleep;
  const delayMs = opts.delayMs ?? DELAY_MS;
  const archive = opts.archive ?? true;

  let endpoints = 0;
  let filesArchived = 0;
  const seen = new Map<string, EventRecord>();

  for (let i = 0; i < ENDPOINTS.length; i++) {
    const ep = ENDPOINTS[i];
    if (i > 0) await sleepImpl(delayMs);

    try {
      const res = await fetchImpl(ep.url, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        console.warn(`[prociv] ${ep.kind}: HTTP ${res.status} — ${ep.url}`);
        continue;
      }
      const text = await res.text();
      endpoints++;

      // Snapshot cru ANTES de parsear (max-extraction / independência).
      if (archive) {
        try {
          await archiveRaw(
            {
              source: SOURCE,
              kind: "json",
              fileName: `prociv-${ep.kind}.json`,
              url: ep.url,
              meta: { endpoint: ep.kind },
            },
            Buffer.from(text, "utf-8"),
          );
          filesArchived++;
        } catch (err) {
          console.warn(`[prociv] ${ep.kind}: archiveRaw falhou — ${(err as any)?.message ?? err}`);
        }
      }

      let feed: ProcivFeed;
      try {
        feed = JSON.parse(text) as ProcivFeed;
      } catch {
        console.warn(`[prociv] ${ep.kind}: JSON inválido — ignorado`);
        continue;
      }

      for (const e of mapProciv(feed)) {
        // Dedupe entre endpoints: a mesma ocorrência aparece em "active" e
        // "recent". Mantém a última (mais fresca).
        seen.set(e.id, e);
      }
    } catch (err) {
      console.warn(`[prociv] ${ep.kind} erro: ${(err as any)?.message ?? err}`);
    }
  }

  const records = [...seen.values()];
  const rows = records.length > 0 ? await upsertEvents(records) : 0;

  return {
    endpoints,
    occurrences: records.length,
    rows,
    filesArchived,
  };
}
