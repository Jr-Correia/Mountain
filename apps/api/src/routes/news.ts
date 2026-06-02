// Rota /news — Pilar P3 Inteligência de Notícias.
// Exporta `newsRoutes` (não `news`) para não colidir com a fonte realtime.
// Normaliza `tema(s)` → `theme` para o contrato do frontend.
// Montagem: app.route("/news", newsRoutes)

import { Hono } from "hono";
import { listNews, themeCounts, detectCases } from "../analysis/news";

export const newsRoutes = new Hono();

/** GET /news?theme=corrupção&from=2026-01-01&q=câmara&limit=50 */
newsRoutes.get("/", async (c) => {
  const theme = c.req.query("theme") ?? undefined;
  const from = c.req.query("from") ?? undefined;
  const q = c.req.query("q") ?? undefined;
  const limit = c.req.query("limit") ? Number(c.req.query("limit")) : undefined;
  const items = await listNews({ theme, from, q, limit });
  // Expõe `theme` (alias de `temas`) para o contrato do frontend.
  return c.json(items.map((n) => ({ ...n, theme: n.temas })));
});

/** GET /news/themes?from=2026-01-01&to=2026-06-01 */
newsRoutes.get("/themes", async (c) => {
  const from = c.req.query("from") ?? undefined;
  const to = c.req.query("to") ?? undefined;
  const counts = await themeCounts({ from, to });
  // Renomeia `tema` → `theme` para o contrato do frontend.
  return c.json(counts.map((t) => ({ theme: t.tema, count: t.count })));
});

/** GET /news/cases */
newsRoutes.get("/cases", async (c) => {
  return c.json(await detectCases());
});
