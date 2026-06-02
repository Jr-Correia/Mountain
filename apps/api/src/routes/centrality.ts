/**
 * Rotas do Pilar P5 — Centralidade & Comunidades.
 *
 * GET /centrality/hubs?limit=20
 *   → [{id, label, type, degree, value, count, flagged}]
 *
 * GET /centrality/communities?min=3
 *   → [{id, size, members, totalValue, count}]
 *
 * Montagem: app.route("/centrality", centrality)
 */

import { Hono } from "hono";
import { hubs, communities } from "../analysis/centrality";

export const centrality = new Hono();

/**
 * GET /centrality/hubs?limit=20
 *
 * Devolve os nós com maior grau (entidades e empresas mais conectadas).
 * Parâmetro `limit` — inteiro positivo, default 20, máx 100.
 */
centrality.get("/hubs", async (c) => {
  const rawLimit = c.req.query("limit");
  const limit = rawLimit !== undefined ? parseInt(rawLimit, 10) : 20;

  if (isNaN(limit) || limit < 1 || limit > 100) {
    return c.json({ error: "Parâmetro 'limit' deve ser um inteiro entre 1 e 100" }, 400);
  }

  const result = await hubs(limit);
  return c.json(result);
});

/**
 * GET /centrality/communities?min=3
 *
 * Devolve as componentes conexas com pelo menos `min` membros,
 * ordenadas por valor total adjudicado desc.
 * Parâmetro `min` — inteiro positivo, default 3, mínimo 2.
 */
centrality.get("/communities", async (c) => {
  const rawMin = c.req.query("min");
  const minSize = rawMin !== undefined ? parseInt(rawMin, 10) : 3;

  if (isNaN(minSize) || minSize < 2) {
    return c.json({ error: "Parâmetro 'min' deve ser um inteiro >= 2" }, 400);
  }

  const result = await communities(minSize);
  return c.json(result);
});
