/**
 * Conector Arquivo.pt — arquivo web português.
 * API: GET https://arquivo.pt/textsearch?q=<query>&maxItems=<n>&from=YYYYMMDD
 *
 * VALOR: recuperar páginas ELIMINADAS ou ALTERADAS — adjudicações removidas,
 * CVs de dirigentes, estruturas societárias antigas, deliberações apagadas.
 *
 * ⚠️ LIMITES DE TAXA ESTRITOS: um IP que excede pode ser BLOQUEADO
 * PERMANENTEMENTE. Por isso:
 *   - delay generoso (default 1500ms) ENTRE pedidos;
 *   - maxItems pequeno (default 50);
 *   - retry conservador apenas em 429/5xx/timeout, com backoff próprio.
 *
 * Fluxo por query: fetch JSON → archiveRaw (snapshot cru) → map → upsert.
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertWebArchiveSnapshots } from "../../repo/web-archive";
import {
  mapArquivoResponse,
  type ArquivoResponse,
  type WebArchiveSnapshot,
} from "./parse";

// ── constantes públicas ─────────────────────────────────────────────────────────

export const ARQUIVO_TEXTSEARCH_URL = "https://arquivo.pt/textsearch";
const SOURCE_NAME = "arquivo-pt";

/** Delay default entre pedidos (ms). Generoso por causa dos limites estritos. */
export const DEFAULT_REQUEST_DELAY_MS = 1500;
/** maxItems default por pedido — pequeno para não esgotar a quota. */
export const DEFAULT_MAX_ITEMS = 50;
/** from default (YYYYMMDD): início do arquivo relevante. */
export const DEFAULT_FROM = "19960101";

/**
 * Lista CURADA de queries anti-corrupção. Mistura termos de procedimento
 * (ajuste direto, concurso) com nomes de grandes entidades — alvos onde a
 * remoção/alteração de páginas tem mais valor investigativo.
 */
export const CURATED_QUERIES: string[] = [
  // Procedimentos de contratação
  "adjudicação câmara municipal",
  "ajuste direto",
  "concurso público",
  "contrato programa",
  "auto de adjudicação",
  "caderno de encargos",
  "procedimento por negociação",
  // Grandes entidades / autarquias
  "Câmara Municipal de Lisboa",
  "Câmara Municipal do Porto",
  "Parque Escolar",
  "Estradas de Portugal",
  "Infraestruturas de Portugal",
  "Águas de Portugal",
  // Transparência / responsabilização
  "declaração de interesses",
  "conflito de interesses",
  "nomeação por ajuste",
];

// ── tipos ─────────────────────────────────────────────────────────────────────

export interface IngestArquivoOpts {
  /** maxItems por pedido (default 50). */
  maxItems?: number;
  /** from=YYYYMMDD (default 19960101). */
  from?: string;
  /** Delay entre pedidos em ms (default 1500). NÃO reduzir em produção. */
  delayMs?: number;
  /** Nº de retries extra em 429/5xx/timeout (default 1). */
  retries?: number;
  /** Timeout por pedido em ms (default 45000). */
  timeoutMs?: number;
  /**
   * Injecção de fetch para testes (não bate na rede real).
   * Assinatura compatível com `globalThis.fetch`.
   */
  fetchImpl?: typeof fetch;
  /**
   * Hook de pausa injectável para testes (default: setTimeout).
   * Permite testar sem esperar 1500ms reais.
   */
  sleepImpl?: (ms: number) => Promise<void>;
}

export interface IngestArquivoResult {
  queries: number;
  itemsSeen: number;
  snapshots: number;
  failedQueries: string[];
}

// ── helpers internos ────────────────────────────────────────────────────────────

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function buildUrl(query: string, maxItems: number, from: string): string {
  const u = new URL(ARQUIVO_TEXTSEARCH_URL);
  u.searchParams.set("q", query);
  u.searchParams.set("maxItems", String(maxItems));
  u.searchParams.set("from", from);
  return u.toString();
}

/**
 * Faz fetch a uma query textsearch, com retry conservador em 429/5xx/timeout.
 * Devolve { bytes, json } em sucesso, ou null se falhar definitivamente.
 * Nunca lança — erros esperados são absorvidos.
 */
async function fetchTextsearch(
  url: string,
  opts: Required<Pick<IngestArquivoOpts, "retries" | "timeoutMs" | "delayMs">>,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
): Promise<{ bytes: Buffer; json: ArquivoResponse } | null> {
  const maxAttempts = 1 + opts.retries;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      // Backoff conservador antes de retentar (acima do delay base).
      await sleep(opts.delayMs);
    }
    try {
      const res = await fetchImpl(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; MountainResearchBot/1.0; +anti-corruption OSINT)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(opts.timeoutMs),
      });

      if (!res.ok) {
        if (res.status === 429 || res.status >= 500) {
          console.warn(`[arquivo-pt] HTTP ${res.status} (tentativa ${attempt + 1}/${maxAttempts}) ${url}`);
          continue;
        }
        console.warn(`[arquivo-pt] HTTP ${res.status} — sem retry ${url}`);
        return null;
      }

      const bytes = Buffer.from(await res.arrayBuffer());
      let json: ArquivoResponse;
      try {
        json = JSON.parse(bytes.toString("utf8")) as ArquivoResponse;
      } catch {
        console.warn(`[arquivo-pt] resposta não-JSON — ignorada ${url}`);
        return null;
      }
      return { bytes, json };
    } catch (err) {
      const name = (err as Error)?.name ?? "";
      const msg = (err as Error)?.message ?? String(err);
      console.warn(`[arquivo-pt] erro (tentativa ${attempt + 1}/${maxAttempts}): ${name} ${msg}`);
    }
  }
  console.warn(`[arquivo-pt] falhou após ${maxAttempts} tentativas — ${url}`);
  return null;
}

// ── ingestão principal ──────────────────────────────────────────────────────────

/**
 * Ingere snapshots do Arquivo.pt sobre uma lista de queries.
 *
 * Para CADA query (sequencialmente, com delay entre pedidos):
 *   1. fetch textsearch (com retry conservador);
 *   2. archiveRaw do JSON cru (preservação máxima / independência);
 *   3. map para WebArchiveSnapshot[] e upsert em BD.
 *
 * Falhas numa query individual NÃO interrompem as restantes.
 */
export async function ingestArquivo(
  queries: string[] = CURATED_QUERIES,
  opts: IngestArquivoOpts = {},
): Promise<IngestArquivoResult> {
  const maxItems = opts.maxItems ?? DEFAULT_MAX_ITEMS;
  const from = opts.from ?? DEFAULT_FROM;
  const delayMs = opts.delayMs ?? DEFAULT_REQUEST_DELAY_MS;
  const retries = opts.retries ?? 1;
  const timeoutMs = opts.timeoutMs ?? 45_000;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleepImpl ?? defaultSleep;

  let itemsSeen = 0;
  let snapshotsUpserted = 0;
  const failedQueries: string[] = [];

  const list = [...new Set(queries.map((q) => q.trim()).filter(Boolean))];

  console.log(
    `[arquivo-pt] início — ${list.length} queries, maxItems=${maxItems}, from=${from}, delay=${delayMs}ms`,
  );

  for (let i = 0; i < list.length; i++) {
    const query = list[i];
    // Delay ENTRE pedidos (não antes do primeiro). Crítico para os limites de taxa.
    if (i > 0) await sleep(delayMs);

    const url = buildUrl(query, maxItems, from);
    const fetched = await fetchTextsearch(
      url,
      { retries, timeoutMs, delayMs },
      fetchImpl,
      sleep,
    );

    if (!fetched) {
      failedQueries.push(query);
      continue;
    }

    // archiveRaw do JSON cru — independência face ao serviço.
    try {
      const now = new Date();
      const safeQ = query.replace(/[^\w]+/g, "-").slice(0, 60);
      await archiveRaw(
        {
          source: SOURCE_NAME,
          kind: "textsearch-json",
          fileName: `${now.toISOString().slice(0, 10)}-${safeQ}.json`,
          url,
          meta: { query, maxItems, from },
        },
        fetched.bytes,
        now,
      );
    } catch (e) {
      console.warn(`[arquivo-pt] archiveRaw falhou para "${query}": ${(e as any)?.message}`);
    }

    const { snapshots } = mapArquivoResponse(fetched.json, query);
    itemsSeen += Array.isArray(fetched.json.response_items)
      ? fetched.json.response_items.length
      : 0;

    if (snapshots.length > 0) {
      try {
        const n = await upsertWebArchiveSnapshots(snapshots as WebArchiveSnapshot[]);
        snapshotsUpserted += n;
      } catch (e) {
        console.error(`[arquivo-pt] upsert falhou para "${query}": ${(e as any)?.message}`);
      }
    }

    console.log(`[arquivo-pt] "${query}" — ${snapshots.length} snapshots`);
  }

  console.log(
    `[arquivo-pt] concluído — queries=${list.length}, itensVistos=${itemsSeen}, snapshots=${snapshotsUpserted}, falhas=${failedQueries.length}`,
  );

  return {
    queries: list.length,
    itemsSeen,
    snapshots: snapshotsUpserted,
    failedQueries,
  };
}
