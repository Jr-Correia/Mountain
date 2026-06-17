// /catalog — taxonomia de dados para a página "Catálogo de Dados" no site.
import { Hono } from "hono";
import { cached } from "../cache";
import { catalogThemes, catalogTheme, indicatorDims, datasetCatalog } from "../repo/catalog";

export const catalog = new Hono();

// Temas INE (tema → contagens). Aba "Estatísticas".
catalog.get("/themes", async (c) => c.json(await cached("catalog:themes", 600, catalogThemes)));

// Inventário de tabelas da plataforma (campos + contagens). Aba "Tabelas".
catalog.get("/datasets", async (c) => c.json(await cached("catalog:datasets", 600, datasetCatalog)));

// Indicadores de um tema (cliente agrupa por subtema).
catalog.get("/theme/:theme", async (c) => {
  const theme = decodeURIComponent(c.req.param("theme"));
  const q = c.req.query("q")?.trim();
  const limit = Number(c.req.query("limit"));
  const offset = Number(c.req.query("offset"));
  const key = `catalog:theme:${theme}:${q ?? ""}:${limit || ""}:${offset || ""}`;
  return c.json(await cached(key, 600, () => catalogTheme(theme, {
    q,
    limit: limit > 0 ? limit : undefined,
    offset: offset > 0 ? offset : undefined,
  })));
});

// Dimensões/categorias reais de um indicador (sexo/idade → homens/mulheres/grupos).
catalog.get("/dims/:varcd", async (c) => {
  const varcd = c.req.param("varcd");
  return c.json(await cached(`catalog:dims:${varcd}`, 600, () => indicatorDims(varcd)));
});
