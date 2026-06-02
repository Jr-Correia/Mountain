// Router Hono para os detetores extra de indícios de corrupção (Pilar P2).
// Montar em app.ts com: app.route("/signals-extra", signalsExtra)

import { Hono } from "hono";
import { getExtraSignals } from "../analysis/signals-extra";
import { getSignals } from "../analysis/signals";
import { cached, ANALYSIS_TTL } from "../cache";
import type { Signal } from "../analysis/signals";

export const signalsExtra = new Hono();

/** GET /signals-extra — todos os sinais extra, ordenados por score desc. */
signalsExtra.get("/", async (c) =>
  c.json(await cached("signals-extra", ANALYSIS_TTL, getExtraSignals))
);

/**
 * GET /signals-extra/by-entity?name=<texto>
 * Filtra sinais (extra + base) onde authority OU contractor contém o nome
 * fornecido (case-insensitive). Devolve array Signal[] ordenado por score desc.
 */
signalsExtra.get("/by-entity", async (c) => {
  const name = (c.req.query("name") ?? "").trim();
  if (!name) return c.json({ error: "Parâmetro 'name' obrigatório." }, 400);

  const lc = name.toLowerCase();
  const match = (s: Signal) =>
    (s.authority?.toLowerCase().includes(lc) ?? false) ||
    (s.contractor?.toLowerCase().includes(lc) ?? false);

  // Corre sinais extra e base em paralelo
  const [extra, base] = await Promise.all([
    cached("signals-extra", ANALYSIS_TTL, getExtraSignals),
    cached("signals", ANALYSIS_TTL, getSignals),
  ]);

  const result = [...extra, ...base]
    .filter(match)
    .sort((a, b) => b.score - a.score);

  return c.json(result);
});
