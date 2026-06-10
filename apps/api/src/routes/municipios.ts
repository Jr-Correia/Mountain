import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { getMunicipalCross } from "../analysis/municipal";

export const municipios = new Hono();

// Cruzamento município-nível: criminalidade × contratação da câmara × sinais.
municipios.get("/cross", async (c) => {
  const limit = Math.min(Math.max(Number(c.req.query("limit")) || 120, 1), 500);
  const flagged = c.req.query("flagged") === "1";
  const key = `municipios:cross:${limit}:${flagged ? "1" : "0"}`;
  return c.json(await cached(key, ANALYSIS_TTL, async () => {
    let rows = await getMunicipalCross();
    if (flagged) rows = rows.filter((r) => r.flag);
    return rows.slice(0, limit);
  }));
});
