import { Hono } from "hono";
import { listJurisprudence, crimeStats } from "../analysis/jurisprudence";
import { cached, ANALYSIS_TTL } from "../cache";

export const jurisprudence = new Hono();

// GET /jurisprudence?court=STJ&q=peculato&crime=corrupção&limit=50
jurisprudence.get("/", async (c) => {
  const court = c.req.query("court") ?? undefined;
  const q     = c.req.query("q")     ?? undefined;
  const crime = c.req.query("crime") ?? undefined;
  const limit = c.req.query("limit") ? Number(c.req.query("limit")) : undefined;

  // Quando não há filtros, usa cache longa (resultados iguais entre pedidos)
  const noFilter = !court && !q && !crime && !limit;
  if (noFilter) {
    return c.json(
      await cached("jurisprudence:list", ANALYSIS_TTL, () =>
        listJurisprudence({}),
      ),
    );
  }

  return c.json(await listJurisprudence({ court, q, crime, limit }));
});

// GET /jurisprudence/stats
jurisprudence.get("/stats", async (c) =>
  c.json(
    await cached("jurisprudence:stats", ANALYSIS_TTL, () => crimeStats()),
  ),
);
