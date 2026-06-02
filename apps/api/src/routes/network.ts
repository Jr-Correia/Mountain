/**
 * Pilar P5 — Endpoints de rede: ego-graph e caminho mais curto.
 *
 * Montagem em app.ts: app.route("/network", network)
 */

import { Hono } from "hono";
import { ego, path } from "../analysis/network";

export const network = new Hono();

/**
 * GET /network/ego?node=<nome>&depth=2
 *
 * Devolve o ego-graph (BFS até `depth` saltos) centrado no nó que contém
 * `node` no seu nome (case-insensitive). Depth default 2, máx 3.
 *
 * Resposta:
 * {
 *   center: string,
 *   nodes: [{ id, label, type, flagged, value, count }],
 *   links: [{ source, target, value, count }]
 * }
 */
network.get("/ego", async (c) => {
  const node = c.req.query("node")?.trim();
  if (!node) {
    return c.json({ error: "Parâmetro 'node' obrigatório" }, 400);
  }

  const rawDepth = Number(c.req.query("depth") ?? "2");
  const depth = Number.isFinite(rawDepth) ? Math.min(Math.max(rawDepth, 1), 3) : 2;

  const result = await ego(node, depth);

  if ("error" in result) {
    return c.json({ error: result.error }, 404);
  }

  return c.json({ center: node, ...result });
});

/**
 * GET /network/path?from=<nome>&to=<nome>
 *
 * Caminho mais curto entre dois nós (BFS não-dirigido).
 *
 * Resposta:
 * {
 *   found: boolean,
 *   nodes: [{ id, label, type }],
 *   links: [{ source, target }]
 * }
 */
network.get("/path", async (c) => {
  const from = c.req.query("from")?.trim();
  const to = c.req.query("to")?.trim();

  if (!from || !to) {
    return c.json({ error: "Parâmetros 'from' e 'to' obrigatórios" }, 400);
  }

  const result = await path(from, to);

  if ("error" in result) {
    return c.json({ error: result.error }, 404);
  }

  return c.json(result);
});
