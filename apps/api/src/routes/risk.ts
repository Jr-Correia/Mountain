/**
 * P4 — Rotas de índice de risco & previsão sazonal de catástrofes.
 *
 * EXPERIMENTAL: os scores e previsões são indicadores estatísticos,
 * não previsões operacionais. Ver analysis/risk.ts para detalhe metodológico.
 *
 * Montar com: app.route("/risk", risk)
 */

import { Hono } from "hono";
import { riskByRegion, seasonalForecast } from "../analysis/risk";
import { cached, ANALYSIS_TTL } from "../cache";

export const risk = new Hono();

// ---------------------------------------------------------------------------
// GET /risk/regions?type=incêndio
// ---------------------------------------------------------------------------
// Devolve o índice de risco 0-100 por região para o tipo pedido.
//
// Query params:
//   type  (string, obrigatório) — tipo de evento; ex: "incêndio", "sismo", "cheia"
//
// Resposta: array JSON ordenado por score desc
// [
//   {
//     "region":      "Norte",
//     "score":       87,          // EXPERIMENTAL: índice 0-100
//     "count":       412,         // total histórico de ocorrências
//     "recentCount": 98,          // ocorrências nos últimos 3 anos
//     "lastYear":    2024         // ano da ocorrência mais recente (ou null)
//   },
//   ...
// ]
risk.get("/regions", async (c) => {
  const type = c.req.query("type") ?? "incêndio";
  const key  = `risk:regions:${type}`;
  const data = await cached(key, ANALYSIS_TTL, () => riskByRegion(type));
  return c.json(data);
});

// ---------------------------------------------------------------------------
// GET /risk/forecast?type=incêndio&months=12
// ---------------------------------------------------------------------------
// Devolve a série histórica mensal + previsão para os próximos N meses.
//
// Query params:
//   type    (string, obrigatório) — tipo de evento
//   months  (number 1-24, default 12) — meses a projectar
//
// Resposta: array JSON cronológico
// [
//   { "month": "2022-06", "value": 34, "kind": "history"  },
//   { "month": "2022-07", "value": 41, "kind": "history"  },
//   ...
//   { "month": "2025-01", "value": 22.5, "kind": "forecast" },  // EXPERIMENTAL
//   ...
// ]
risk.get("/forecast", async (c) => {
  const type   = c.req.query("type") ?? "incêndio";
  const months = Math.min(24, Math.max(1, parseInt(c.req.query("months") ?? "12", 10) || 12));
  const key    = `risk:forecast:${type}:${months}`;
  const data   = await cached(key, ANALYSIS_TTL, () => seasonalForecast(type, months));
  return c.json(data);
});
