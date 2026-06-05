/**
 * Testa ingestNewsArticles + wpJsonFetch com fetch/sleep INJECTADOS (sem rede,
 * sem esperas reais). Verifica: map+upsert por fonte, archiveRaw do JSON cru,
 * delay entre pedidos, tolerância a falhas por fonte, paginação WP.
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetNewsArticles, resetSourceFiles } from "./helpers/db";
import { ingestNewsArticles } from "../src/sources/news/connector";
import { wpJsonFetch } from "../src/sources/news/wp-json";
import { countNewsArticles } from "../src/repo/news-articles";
import { sql } from "../src/db/client";

const PUBLICO_TEXT = readFileSync(join(import.meta.dir, "fixtures/publico-sample.json"), "utf-8");
const ECO_TEXT = readFileSync(join(import.meta.dir, "fixtures/eco-wp-sample.json"), "utf-8");

function mkFetch(handler: (url: string) => { status?: number; body?: string }): typeof fetch {
  return (async (input: any) => {
    const url = typeof input === "string" ? input : input.url;
    const { status = 200, body = "[]" } = handler(url);
    return new Response(body, { status });
  }) as unknown as typeof fetch;
}

// Por omissão: publico devolve o fixture publico; eco devolve o fixture eco na
// página 1, e [] (fim natural) na página 2+.
function defaultHandler(url: string): { status?: number; body?: string } {
  if (url.includes("/api/list/")) return { body: PUBLICO_TEXT };
  if (url.includes("/wp-json/wp/v2/posts")) {
    const u = new URL(url);
    return { body: u.searchParams.get("page") === "1" ? ECO_TEXT : "[]" };
  }
  return { body: "[]" };
}

describe("wpJsonFetch — adaptador reutilizável", () => {
  test("constrói URL com per_page/page/_embed e devolve posts do fixture", async () => {
    const calls: string[] = [];
    const r = await wpJsonFetch("https://eco.sapo.pt", {
      perPage: 100,
      pages: 1,
      fetchImpl: mkFetch((u) => { calls.push(u); return { body: ECO_TEXT }; }),
      sleepImpl: async () => {},
    });
    expect(r.posts.length).toBe(3);
    expect(calls[0]).toContain("/wp-json/wp/v2/posts");
    expect(calls[0]).toContain("per_page=100");
    expect(calls[0]).toContain("page=1");
    expect(calls[0]).toContain("_embed=author");
  });

  test("pára na primeira página vazia (fim natural) e respeita delay entre páginas", async () => {
    const sleeps: number[] = [];
    const r = await wpJsonFetch("https://eco.sapo.pt", {
      pages: 5,
      delayMs: 700,
      fetchImpl: mkFetch((u) => {
        const page = new URL(u).searchParams.get("page");
        return { body: page === "1" ? ECO_TEXT : "[]" };
      }),
      sleepImpl: async (ms) => { sleeps.push(ms); },
    });
    expect(r.posts.length).toBe(3);
    expect(r.pagesFetched).toBe(2); // página 1 (3 posts) + página 2 (vazia → pára)
    expect(sleeps).toEqual([700]); // 1 sleep entre página 1 e 2
  });

  test("404 numa página é fim natural (sem marcar falha)", async () => {
    const r = await wpJsonFetch("https://site.pt", {
      pages: 3,
      fetchImpl: mkFetch(() => ({ status: 404 })),
      sleepImpl: async () => {},
    });
    expect(r.posts).toEqual([]);
    expect(r.failedPages).toEqual([]);
  });

  test("aceita base já com o caminho /wp-json/wp/v2/posts", async () => {
    const calls: string[] = [];
    await wpJsonFetch("https://eco.sapo.pt/wp-json/wp/v2/posts", {
      fetchImpl: mkFetch((u) => { calls.push(u); return { body: ECO_TEXT }; }),
      sleepImpl: async () => {},
    });
    // não duplica o caminho
    expect((calls[0].match(/wp-json/g) ?? []).length).toBe(1);
  });
});

describe("ingestNewsArticles — fetch/sleep injectados", () => {
  beforeEach(async () => {
    await resetNewsArticles();
    await resetSourceFiles();
  });

  test("ingere publico (4 secções) + eco: upsert + archiveRaw + delays", async () => {
    const sleeps: number[] = [];
    const calls: string[] = [];
    const res = await ingestNewsArticles({
      fetchImpl: mkFetch((u) => { calls.push(u); return defaultHandler(u); }),
      sleepImpl: async (ms) => { sleeps.push(ms); },
      delayMs: 800,
    });

    // 4 secções publico (cada uma mapeia o mesmo fixture → 5 artigos, ids por url)
    // + eco (3 posts). Como as 4 secções partilham o MESMO fixture, os 5 ids
    // colidem entre secções → em BD ficam 5 (publico) + 3 (eco) = 8 distintos.
    expect(res.sources).toBe(5); // 4 secções publico + 1 fonte eco
    expect(await countNewsArticles()).toBe(8);
    expect(res.failedSources).toEqual([]);

    // archiveRaw gravou um ficheiro por secção publico (4) + 1 por página eco (1) = 5.
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM source_files WHERE source = 'news'`;
    expect(count).toBe(5);

    // delays entre pedidos (não antes do primeiro): 4 publico + 1 eco = 5 pedidos
    // → pelo menos 4 sleeps no conector (entre fontes).
    expect(sleeps.length).toBeGreaterThanOrEqual(4);
    expect(sleeps.every((s) => s === 800)).toBe(true);
  });

  test("uma secção publico que falha (HTTP 500) não interrompe as outras fontes", async () => {
    const res = await ingestNewsArticles({
      publicoSections: [
        { path: "ultimas", section: "Últimas" },
        { path: "politica", section: "Política" },
      ],
      wpSources: [{ source: "eco.sapo.pt", baseUrl: "https://eco.sapo.pt", pages: 1 }],
      fetchImpl: mkFetch((u) => {
        if (u.includes("/api/list/politica")) return { status: 500 };
        return defaultHandler(u);
      }),
      sleepImpl: async () => {},
    });

    expect(res.failedSources).toEqual(["publico.pt/politica"]);
    // ultimas (5) + eco (3) entraram; politica falhou.
    expect(await countNewsArticles()).toBe(8);
    expect(res.sources).toBe(2);
  });

  test("fonte WP que falha por completo é marcada como falha", async () => {
    const res = await ingestNewsArticles({
      publicoSections: [],
      wpSources: [{ source: "eco.sapo.pt", baseUrl: "https://eco.sapo.pt", pages: 1 }],
      fetchImpl: mkFetch(() => ({ status: 503 })),
      sleepImpl: async () => {},
    });
    expect(res.failedSources).toEqual(["eco.sapo.pt"]);
    expect(await countNewsArticles()).toBe(0);
  });

  test("resposta publico não-JSON é tolerada (secção marcada como falha)", async () => {
    const res = await ingestNewsArticles({
      publicoSections: [{ path: "ultimas", section: "Últimas" }],
      wpSources: [],
      fetchImpl: mkFetch(() => ({ body: "<html>nope</html>" })),
      sleepImpl: async () => {},
    });
    expect(res.failedSources).toEqual(["publico.pt/ultimas"]);
    expect(await countNewsArticles()).toBe(0);
  });
});
