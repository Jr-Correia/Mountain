import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { listCountrySeries } from "../repo/series";
import { relate } from "../analysis/relate";

export const relateRoutes = new Hono();

relateRoutes.get("/series", async (c) =>
  c.json(await cached("relate:series", ANALYSIS_TTL, listCountrySeries)));

relateRoutes.get("/", async (c) => {
  const { x, y } = c.req.query();
  if (!x || !y) return c.json({ error: "faltam os parâmetros x e y" }, 400);
  try {
    const data = await cached(`relate:${x}::${y}`, ANALYSIS_TTL, () => relate(x, y));
    return c.json(data);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "erro a relacionar" }, 404);
  }
});
