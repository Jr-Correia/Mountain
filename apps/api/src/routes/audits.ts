import { Hono } from "hono";
import { listAudits, auditStats } from "../analysis/audits";
import { cached, ANALYSIS_TTL } from "../cache";

export const audits = new Hono();

// GET /audits?entity=&q=&from=&limit=
// → [{ id, title, reportNum, date, entity, category, summary, url }]
audits.get("/", async (c) => {
  const entity = c.req.query("entity") || undefined;
  const q = c.req.query("q") || undefined;
  const from = c.req.query("from") || undefined;
  const limitRaw = c.req.query("limit");
  const limit = limitRaw ? Math.min(parseInt(limitRaw, 10) || 50, 500) : 50;

  // Cacheamos só quando não há filtros (resposta genérica mais cara).
  if (!entity && !q && !from && limit === 50) {
    return c.json(await cached("audits:list", ANALYSIS_TTL, () => listAudits()));
  }
  return c.json(await listAudits({ entity, q, from, limit }));
});

// GET /audits/stats → [{ year, count }]
audits.get("/stats", async (c) =>
  c.json(await cached("audits:stats", ANALYSIS_TTL, auditStats)),
);
