import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { composeWorkbench, listWorkbenchFields, workbenchThemes } from "../analysis/workbench";

export const workbenchRoutes = new Hono();

workbenchRoutes.get("/themes", async (c) =>
  c.json(await cached("workbench:themes", ANALYSIS_TTL, workbenchThemes)));

workbenchRoutes.get("/fields", async (c) => {
  const { theme, q } = c.req.query();
  const key = `workbench:fields:${theme ?? ""}:${q ?? ""}`;
  return c.json(await cached(key, ANALYSIS_TTL, () => listWorkbenchFields({ theme, q })));
});

workbenchRoutes.post("/compose", async (c) => {
  const body = await c.req.json().catch(() => ({})) as { fields?: string[] };
  const fields = Array.isArray(body.fields) ? body.fields.filter((x) => typeof x === "string") : [];
  if (fields.length === 0) return c.json({ error: "indica pelo menos um campo (fields[])" }, 400);
  if (fields.length > 8) return c.json({ error: "máximo 8 séries por painel" }, 400);
  return c.json(await composeWorkbench(fields));
});
