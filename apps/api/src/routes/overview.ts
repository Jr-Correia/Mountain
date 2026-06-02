/**
 * Rotas — "Estado da Nação" e Saúde das Fontes.
 *
 * GET /overview              → resumo agregado da plataforma
 * GET /overview/sources-health → estado de cada fonte de ingestão
 *
 * Integrar em app.ts:
 *   import { overview } from "./routes/overview";
 *   app.route("/overview", overview);
 */

import { Hono } from "hono";
import { getOverview, getSourcesHealth } from "../analysis/overview";

export const overview = new Hono();

/**
 * GET /overview
 *
 * Devolve o resumo agregado da plataforma:
 * {
 *   counts:       { contracts, entities, signals, cases, events, governments },
 *   topSignals:   [{ id, type, severity, score, title, authority, contractor, totalValue }] (top 5),
 *   recentCases:  [{ id, name, status, startDate, governedBy: {pm, parties}|null }] (5 mais recentes),
 *   topHubs:      [{ label, type, value, count }] (top 5 centralidade),
 *   recentEvents: [{ id, type, title, occurredAt, severity, region }] (5 mais recentes),
 *   currentPower: { government: {number, name, pm, parties}|null, president: {holder}|null }
 * }
 */
overview.get("/", async (c) => {
  const data = await getOverview();
  return c.json(data);
});

/**
 * GET /overview/sources-health
 *
 * Devolve o estado de cada fonte de ingestão:
 * [
 *   {
 *     source: string,
 *     recordCount: number,
 *     lastRun: { startedAt, finishedAt, status, recordsUpserted }|null
 *   }
 * ]
 */
overview.get("/sources-health", async (c) => {
  const data = await getSourcesHealth();
  return c.json(data);
});
