/**
 * Testa os mappers PUROS de notícias contra fixtures REAIS (capturados ao vivo
 * 2026-06-05 de publico.pt e eco.sapo.pt). Sem rede, sem BD — só transformação.
 */

import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  mapPublicoArticle,
  mapPublicoList,
  mapWpPost,
  mapWpPosts,
  articleId,
  stripHtml,
  toIso,
  wpDateToIso,
  type PublicoArticle,
  type WpPost,
} from "../src/sources/news/parse";

const PUBLICO = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures/publico-sample.json"), "utf-8"),
) as PublicoArticle[];

const ECO = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures/eco-wp-sample.json"), "utf-8"),
) as WpPost[];

// ── helpers puros ────────────────────────────────────────────────────────────

describe("helpers puros", () => {
  it("articleId é sha256(source|url) truncado a 32 hex e determinístico", () => {
    const expected = createHash("sha256")
      .update("publico.pt|http://x.pt/a")
      .digest("hex")
      .slice(0, 32);
    expect(articleId("publico.pt", "http://x.pt/a")).toBe(expected);
    expect(articleId("publico.pt", "http://x.pt/a")).toHaveLength(32);
    expect(articleId("publico.pt", "http://x.pt/a")).not.toBe(
      articleId("eco.sapo.pt", "http://x.pt/a"),
    );
  });

  it("stripHtml remove tags e descodifica entidades", () => {
    expect(stripHtml("<p>Olá <b>mundo</b>&amp;cia</p>")).toBe("Olá mundo&cia");
    expect(stripHtml("<p>a</p><p>b</p>")).toBe("a b");
    expect(stripHtml(null)).toBeNull();
    expect(stripHtml("   ")).toBeNull();
  });

  it("toIso normaliza ISO com offset", () => {
    expect(toIso("2026-06-05T08:33:00+01:00")).toBe("2026-06-05T07:33:00.000Z");
    expect(toIso("lixo")).toBeNull();
    expect(toIso(null)).toBeNull();
  });

  it("wpDateToIso anexa Z ao date_gmt sem sufixo", () => {
    expect(wpDateToIso("2026-06-05T07:19:12")).toBe("2026-06-05T07:19:12.000Z");
    // fallback para date local quando gmt em falta
    expect(wpDateToIso(null, "2026-06-05T08:19:12Z")).toBe("2026-06-05T08:19:12.000Z");
    expect(wpDateToIso(null, null)).toBeNull();
  });
});

// ── publico.pt ───────────────────────────────────────────────────────────────

describe("mapPublicoArticle — fixture real", () => {
  const first = PUBLICO[0];
  const art = mapPublicoArticle(first, "Cultura")!;

  it("mapeia o primeiro artigo sem perder campos chave", () => {
    expect(art.source).toBe("publico.pt");
    expect(art.title).toBe(first.titulo);
    expect(art.url).toBe(first.fullUrl ?? first.url!);
    expect(art.type).toBe("NOTICIA");
    expect(art.publishedAt).toBe("2026-06-05T07:33:00.000Z");
    expect(art.paywalled).toBe(true); // isClosed: true no fixture
  });

  it("section explícita sobrepõe a rubrica", () => {
    expect(art.section).toBe("Cultura");
    // sem override usa a rubrica do artigo
    expect(mapPublicoArticle(first)!.section).toBe(first.rubrica!.trim());
  });

  it("extrai nomes de autores aninhados", () => {
    expect(art.authors).toContain("Gonçalo Frota");
    expect(art.authors.length).toBeGreaterThanOrEqual(1);
  });

  it("extrai nomes de tags aninhadas", () => {
    expect(art.tags).toContain("Música");
    expect(art.tags.length).toBeGreaterThan(1);
  });

  it("id é articleId(source, url)", () => {
    expect(art.id).toBe(articleId("publico.pt", art.url));
  });

  it("raw preserva o item integral", () => {
    expect(art.raw).toHaveProperty("rubrica");
    expect(art.raw).toHaveProperty("autores");
  });

  it("descarta artigo sem titulo ou url", () => {
    expect(mapPublicoArticle({ url: "http://x.pt" })).toBeNull();
    expect(mapPublicoArticle({ titulo: "só título" })).toBeNull();
  });

  it("paywalled=false quando isClosed não é true", () => {
    const open = PUBLICO.find((p) => p.isClosed === false)!;
    expect(mapPublicoArticle(open)!.paywalled).toBe(false);
  });
});

describe("mapPublicoList — fixture real", () => {
  const list = mapPublicoList(PUBLICO, "Política");

  it("mapeia os 5 itens do fixture", () => {
    expect(list).toHaveLength(5);
  });

  it("todos têm id de 32 hex, source, title e url", () => {
    for (const a of list) {
      expect(a.id).toHaveLength(32);
      expect(a.source).toBe("publico.pt");
      expect(a.title).toBeTruthy();
      expect(a.url).toMatch(/^https?:\/\//);
    }
  });

  it("ids são únicos (urls distintos no fixture)", () => {
    expect(new Set(list.map((a) => a.id)).size).toBe(5);
  });

  it("tolera entrada não-array", () => {
    expect(mapPublicoList(null)).toEqual([]);
    expect(mapPublicoList({})).toEqual([]);
  });
});

// ── WordPress (eco.sapo.pt) ──────────────────────────────────────────────────

describe("mapWpPost — fixture real (eco.sapo.pt)", () => {
  const first = ECO[0];
  const art = mapWpPost(first, "eco.sapo.pt")!;

  it("mapeia título/url/datas do post WP", () => {
    expect(art.source).toBe("eco.sapo.pt");
    expect(art.title).toBe(first.title!.rendered!);
    expect(art.url).toBe(first.link!);
    expect(art.type).toBe("post");
    // date_gmt "2026-06-05T07:19:12" → ISO UTC
    expect(art.publishedAt).toBe("2026-06-05T07:19:12.000Z");
  });

  it("summary e body vêm de excerpt/content sem HTML", () => {
    expect(art.summary).toBeTruthy();
    expect(art.summary).not.toContain("<p>");
    expect(art.body).toBeTruthy();
    expect(art.body).not.toContain("<");
  });

  it("resolve nomes de tags via _embedded[wp:term]", () => {
    // o fixture foi capturado com _embed → tags resolvidas por nome
    expect(art.tags.length).toBeGreaterThan(0);
    expect(art.tags).toContain("Política");
  });

  it("id é articleId(source, url)", () => {
    expect(art.id).toBe(articleId("eco.sapo.pt", art.url));
  });

  it("paywalled é false (WP público)", () => {
    expect(art.paywalled).toBe(false);
  });

  it("descarta post sem título ou link", () => {
    expect(mapWpPost({ link: "http://x.pt" }, "eco.sapo.pt")).toBeNull();
    expect(mapWpPost({ title: { rendered: "só título" } }, "eco.sapo.pt")).toBeNull();
  });
});

describe("mapWpPosts — fixture real", () => {
  const list = mapWpPosts(ECO, "eco.sapo.pt");

  it("mapeia os 3 posts do fixture", () => {
    expect(list).toHaveLength(3);
  });

  it("todos têm id de 32 hex e source correto", () => {
    for (const a of list) {
      expect(a.id).toHaveLength(32);
      expect(a.source).toBe("eco.sapo.pt");
      expect(a.url).toMatch(/^https?:\/\//);
    }
  });

  it("tolera entrada não-array", () => {
    expect(mapWpPosts(null, "eco.sapo.pt")).toEqual([]);
  });
});
