import { Hono } from "hono";
import { impactByMunicipality, spendingForecast, riskByGeography } from "../analysis/society";
import { cached, ANALYSIS_TTL } from "../cache";

export const society = new Hono();

society.get("/forecast", async (c) => c.json(await cached("forecast", ANALYSIS_TTL, () => spendingForecast())));

// Mapa de risco por geografia (distrito|concelho) — para alimentar um heatmap.
society.get("/risk-map", async (c) => {
  const level = c.req.query("level") === "municipality" ? "municipality" : "district";
  return c.json(await cached(`society:risk-map:${level}`, ANALYSIS_TTL, () => riskByGeography(level)));
});

society.get("/", async (c) => c.json(await cached("society", ANALYSIS_TTL, () => impactByMunicipality())));
