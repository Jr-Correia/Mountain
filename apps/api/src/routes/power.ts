import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { whoGoverned, listGovernments, listParties, powerTimelineCached } from "../analysis/power";

export const power = new Hono();

/**
 * GET /power/at?date=YYYY-MM-DD
 * Contexto de poder numa data concreta. Default: hoje.
 * Normaliza para o contrato do frontend: { date, government, president, ministers[] }.
 */
power.get("/at", async (c) => {
  const date = c.req.query("date") ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return c.json({ error: "Parâmetro 'date' deve ter formato YYYY-MM-DD" }, 400);
  }
  const ctx = await whoGoverned(date);
  // Junta ministro das finanças + outros titulares num único array `ministers`.
  const ministers = [ctx.financeMinister, ...ctx.otherOfficeholders]
    .filter((h) => h != null)
    .map((h) => ({ office: h!.office, holder: h!.holder, party: h!.party }));
  return c.json({ date: ctx.date, government: ctx.government, president: ctx.president, ministers });
});

/**
 * GET /power/governments
 * Lista todos os governos constitucionais com agregados de contratos/gasto.
 * Expõe `totalSpending` (alias de totalSpendingEur) para o frontend.
 */
power.get("/governments", async (c) => {
  const govs = await cached("power:governments", ANALYSIS_TTL, listGovernments);
  return c.json(govs.map((g) => ({ ...g, totalSpending: g.totalSpendingEur })));
});

/**
 * GET /power/timeline?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Linha de tempo unificada: governos + eleições + eventos relevantes.
 */
power.get("/timeline", async (c) => {
  const from = c.req.query("from") || undefined;
  const to = c.req.query("to") || undefined;
  return c.json(await powerTimelineCached(from, to));
});

/**
 * GET /power/parties
 * Lista todos os partidos de referência.
 */
power.get("/parties", async (c) => c.json(await cached("power:parties", ANALYSIS_TTL, listParties)));
