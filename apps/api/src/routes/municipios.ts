import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { getMunicipalCross } from "../analysis/municipal";

export const municipios = new Hono();

// Cruzamento município-nível: criminalidade × contratação da câmara × sinais.
municipios.get("/cross", async (c) =>
  c.json(await cached("municipios:cross", ANALYSIS_TTL, getMunicipalCross)));
