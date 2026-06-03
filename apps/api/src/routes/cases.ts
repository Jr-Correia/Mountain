/**
 * Rotas — Pilar P6: Catálogo de Casos.
 *
 * Montar em app.ts: app.route("/cases", cases)
 *
 * GET /cases     → Case[]          (todos os casos, com governedBy)
 * GET /cases/:id → Case | 404      (caso individual)
 */

import { Hono } from "hono";
import { listCases, getCase } from "../analysis/cases";

export const cases = new Hono();

/**
 * GET /cases
 * Lista completa de casos com contexto de poder (governedBy).
 */
cases.get("/", async (c) => {
  const data = await listCases();
  return c.json(data);
});

/**
 * GET /cases/:id
 * Caso individual pelo slug (ex. "operacao-marques").
 * Devolve 404 se não existir.
 */
cases.get("/:id", async (c) => {
  const id = c.req.param("id");
  const data = await getCase(id);
  if (!data) {
    return c.json({ error: `Caso '${id}' não encontrado` }, 404);
  }
  return c.json(data);
});
