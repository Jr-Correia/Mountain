import { Hono } from "hono";
import { impactByMunicipality, spendingForecast } from "../analysis/society";

export const society = new Hono();

society.get("/forecast", async (c) => c.json(await spendingForecast()));
society.get("/", async (c) => c.json(await impactByMunicipality()));
