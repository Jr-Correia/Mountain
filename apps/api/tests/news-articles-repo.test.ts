/**
 * Round-trip DB para upsertNewsArticles.
 * Cobre: insert, idempotência, update, arrays (text[]), timestamptz, jsonb,
 * dedupe no lote, array vazio.
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { resetNewsArticles } from "./helpers/db";
import {
  upsertNewsArticles,
  countNewsArticles,
  listNewsArticles,
  type NewsArticle,
} from "../src/repo/news-articles";
import { sql } from "../src/db/client";

const mkArt = (over: Partial<NewsArticle> = {}): NewsArticle => ({
  id: "newsid000000000000000000000000aa",
  source: "publico.pt",
  title: "Tribunal de Contas chumba ajuste direto",
  url: "https://www.publico.pt/2026/06/05/politica/noticia/x-123",
  publishedAt: "2026-06-05T07:33:00.000Z",
  section: "Política",
  type: "NOTICIA",
  authors: ["Gonçalo Frota", "Lusa"],
  tags: ["Política", "Tribunal de Contas"],
  summary: "Resumo do artigo.",
  body: "Corpo integral do artigo com menção à Câmara Municipal de Lisboa.",
  paywalled: true,
  raw: { rubrica: "Política", autores: [{ nome: "Gonçalo Frota" }] },
  ...over,
});

describe("upsertNewsArticles — round-trip DB", () => {
  beforeEach(async () => {
    await resetNewsArticles();
  });

  test("insere 2 artigos e devolve a contagem correcta", async () => {
    const n = await upsertNewsArticles([
      mkArt({ id: "id-a".padEnd(32, "0") }),
      mkArt({ id: "id-b".padEnd(32, "0"), url: "https://x.pt/b" }),
    ]);
    expect(n).toBe(2);
    expect(await countNewsArticles()).toBe(2);
  });

  test("dedupe por id dentro do lote", async () => {
    const n = await upsertNewsArticles([
      mkArt({ id: "dup".padEnd(32, "0") }),
      mkArt({ id: "dup".padEnd(32, "0"), title: "outro título" }),
    ]);
    expect(n).toBe(1);
    expect(await countNewsArticles()).toBe(1);
  });

  test("upsert é idempotente — segunda chamada não duplica", async () => {
    const a = mkArt({ id: "idem".padEnd(32, "0") });
    await upsertNewsArticles([a]);
    await upsertNewsArticles([a]);
    expect(await countNewsArticles()).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertNewsArticles([mkArt({ id: "upd".padEnd(32, "0"), title: "antigo" })]);
    await upsertNewsArticles([mkArt({ id: "upd".padEnd(32, "0"), title: "novo" })]);
    const [row] = await sql`SELECT title FROM news_articles WHERE id = ${"upd".padEnd(32, "0")}`;
    expect(row.title).toBe("novo");
  });

  test("lê de volta todos os campos críticos: arrays, timestamptz, jsonb, paywalled", async () => {
    await upsertNewsArticles([mkArt()]);
    const [row] = await sql`SELECT * FROM news_articles WHERE id = 'newsid000000000000000000000000aa'`;
    expect(row.source).toBe("publico.pt");
    expect(row.url).toBe("https://www.publico.pt/2026/06/05/politica/noticia/x-123");
    expect(row.section).toBe("Política");
    expect(row.type).toBe("NOTICIA");
    expect(row.authors).toEqual(["Gonçalo Frota", "Lusa"]);
    expect(row.tags).toEqual(["Política", "Tribunal de Contas"]);
    expect(row.paywalled).toBe(true);
    expect(row.published_at.toISOString()).toBe("2026-06-05T07:33:00.000Z");
    expect(row.raw).toMatchObject({ rubrica: "Política" });
  });

  test("campos nulos são aceites (published_at/section/body null)", async () => {
    const n = await upsertNewsArticles([
      mkArt({ id: "nul".padEnd(32, "0"), publishedAt: null, section: null, body: null }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT published_at, section, body FROM news_articles WHERE id = ${"nul".padEnd(32, "0")}`;
    expect(row.published_at).toBeNull();
    expect(row.section).toBeNull();
    expect(row.body).toBeNull();
  });

  test("arrays vazios por omissão são gravados como '{}'", async () => {
    await upsertNewsArticles([
      mkArt({ id: "emp".padEnd(32, "0"), authors: [], tags: [] }),
    ]);
    const [row] = await sql`SELECT authors, tags FROM news_articles WHERE id = ${"emp".padEnd(32, "0")}`;
    expect(row.authors).toEqual([]);
    expect(row.tags).toEqual([]);
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertNewsArticles([])).toBe(0);
  });

  test("listNewsArticles filtra por source e q (FTS-friendly ILIKE)", async () => {
    await upsertNewsArticles([
      mkArt({ id: "p1".padEnd(32, "0"), source: "publico.pt", title: "Ajuste direto suspeito", url: "https://x.pt/1" }),
      mkArt({ id: "e1".padEnd(32, "0"), source: "eco.sapo.pt", title: "IVA e reabilitação urbana", url: "https://x.pt/2" }),
    ]);
    const eco = await listNewsArticles({ source: "eco.sapo.pt" });
    expect(eco.length).toBe(1);
    expect(eco[0].source).toBe("eco.sapo.pt");

    const q = await listNewsArticles({ q: "ajuste" });
    expect(q.length).toBe(1);
    expect(q[0].title).toContain("Ajuste");
  });

  test("índice FTS (to_tsvector pt) encontra menção no título/sumário", async () => {
    await upsertNewsArticles([
      mkArt({ id: "fts".padEnd(32, "0"), title: "Câmara Municipal de Lisboa investigada", summary: "suspeita de corrupção" }),
    ]);
    const rows = await sql`
      SELECT id FROM news_articles
      WHERE to_tsvector('portuguese', coalesce(title,'') || ' ' || coalesce(summary,''))
            @@ plainto_tsquery('portuguese', 'corrupção lisboa')`;
    expect(rows.length).toBe(1);
  });
});
