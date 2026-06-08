import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { LENSES, getLens } from "../analysis/lenses";
import { computeLensKpis } from "../analysis/lens-kpi";

export const lensesRoutes = new Hono();

lensesRoutes.get("/", async (c) =>
  c.json(LENSES.map(({ id, audience, title, rationale, indicators }) => ({
    id, audience, title, rationale, indicatorCount: indicators.length,
  }))));

lensesRoutes.get("/:id", async (c) => {
  const lens = getLens(c.req.param("id"));
  if (!lens) return c.json({ error: "lente não encontrada" }, 404);
  const data = await cached(`lenses:${lens.id}`, ANALYSIS_TTL, () => computeLensKpis(lens));
  return c.json(data);
});
