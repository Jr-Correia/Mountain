/**
 * Testa ingestArquivo com fetch + sleep INJECTADOS (sem rede, sem esperas reais).
 * Verifica: delay entre pedidos, archiveRaw do JSON cru, map+upsert em BD,
 * tolerância a falhas por query, dedupe de queries.
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetWebArchive, resetSourceFiles } from "./helpers/db";
import { ingestArquivo } from "../src/sources/arquivo-pt/connector";
import { countWebArchiveSnapshots } from "../src/repo/web-archive";
import { sql } from "../src/db/client";

const FIXTURE_TEXT = readFileSync(
  join(import.meta.dir, "fixtures/arquivo-sample.json"),
  "utf-8",
);

function mkFetch(handler: (url: string) => { status?: number; body?: string }): typeof fetch {
  return (async (input: any) => {
    const url = typeof input === "string" ? input : input.url;
    const { status = 200, body = FIXTURE_TEXT } = handler(url);
    return new Response(body, { status });
  }) as unknown as typeof fetch;
}

describe("ingestArquivo — fetch/sleep injectados", () => {
  beforeEach(async () => {
    await resetWebArchive();
    await resetSourceFiles();
  });

  test("ingere fixture: upsert de 5 snapshots + archiveRaw + sleep entre pedidos", async () => {
    const sleeps: number[] = [];
    const calls: string[] = [];
    const res = await ingestArquivo(["ajuste direto", "concurso público"], {
      fetchImpl: mkFetch((url) => {
        calls.push(url);
        return {};
      }),
      sleepImpl: async (ms) => { sleeps.push(ms); },
      delayMs: 1500,
    });

    expect(res.queries).toBe(2);
    expect(res.snapshots).toBe(10);          // 5 itens × 2 queries (ids distintos por query? não — digest igual)
    // Nota: o fixture tem 5 digests distintos; as 2 queries partilham os mesmos
    // 5 ids → a 2ª query faz update das mesmas 5 linhas, mas upsert devolve nº
    // de linhas ENVIADAS (5 + 5 = 10). A contagem em BD deve ser 5.
    expect(await countWebArchiveSnapshots()).toBe(5);

    // 2 pedidos → 1 sleep ENTRE eles (não antes do primeiro).
    expect(sleeps).toEqual([1500]);
    expect(calls.length).toBe(2);
    expect(calls[0]).toContain("textsearch");
    expect(calls[0]).toContain("q=ajuste");

    // archiveRaw gravou os 2 JSON crus em source_files.
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM source_files WHERE source = 'arquivo-pt'`;
    expect(count).toBe(2);
  });

  test("query que falha (HTTP 500) não interrompe as restantes", async () => {
    const res = await ingestArquivo(["boa", "ma"], {
      fetchImpl: mkFetch((url) =>
        url.includes("q=ma") ? { status: 500 } : {},
      ),
      sleepImpl: async () => {},
      retries: 0,
    });

    expect(res.failedQueries).toEqual(["ma"]);
    expect(await countWebArchiveSnapshots()).toBe(5); // só a query "boa" entrou
  });

  test("dedupe de queries repetidas na lista", async () => {
    const calls: string[] = [];
    const res = await ingestArquivo(["x", "x", " x "], {
      fetchImpl: mkFetch((url) => { calls.push(url); return {}; }),
      sleepImpl: async () => {},
    });
    expect(res.queries).toBe(1);
    expect(calls.length).toBe(1);
  });

  test("resposta não-JSON é tolerada (query marcada como falha)", async () => {
    const res = await ingestArquivo(["x"], {
      fetchImpl: mkFetch(() => ({ body: "<html>not json</html>" })),
      sleepImpl: async () => {},
      retries: 0,
    });
    expect(res.failedQueries).toEqual(["x"]);
    expect(await countWebArchiveSnapshots()).toBe(0);
  });
});
