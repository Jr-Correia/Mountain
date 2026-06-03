// Rota /parliament — iniciativas legislativas da Assembleia da República.
// Integrar em app.ts com: app.route("/parliament", parliament)

import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { listInitiatives, partyStats } from "../analysis/parliament";

export const parliament = new Hono();

/**
 * GET /parliament/initiatives?party=PS&q=habitação&from=2023-01-01&limit=50
 * Devolve lista de iniciativas filtradas e ordenadas por data desc.
 */
parliament.get("/initiatives", async (c) => {
  const party = c.req.query("party") || undefined;
  const q = c.req.query("q") || undefined;
  const from = c.req.query("from") || undefined;
  const limitStr = c.req.query("limit");
  const limit = limitStr ? Math.min(Number(limitStr), 500) : 50;

  if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    return c.json({ error: "Parâmetro 'from' deve ter formato YYYY-MM-DD" }, 400);
  }

  const rows = await listInitiatives({ party, q, from, limit });
  return c.json(rows);
});

/**
 * GET /parliament/stats
 * Contagem de iniciativas agrupadas por partido autor (cached).
 */
parliament.get("/stats", async (c) => {
  const stats = await cached("parliament:partyStats", ANALYSIS_TTL, partyStats);
  return c.json(stats);
});
