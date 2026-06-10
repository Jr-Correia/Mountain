import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { listCountrySeries } from "../repo/series";
import { relate } from "../analysis/relate";

export const relateRoutes = new Hono();

relateRoutes.get("/series", async (c) => {
  const q = c.req.query("q")?.trim().toLowerCase();
  const limit = Math.min(Math.max(Number(c.req.query("limit")) || 40, 1), 200);
  const key = `relate:series:${q ?? ""}:${limit}`;
  return c.json(await cached(key, ANALYSIS_TTL, () => listCountrySeries({ q, limit })));
});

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
