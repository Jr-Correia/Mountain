import { Hono } from "hono";
import { detectCoalitions } from "../analysis/coalitions";
import { cached, ANALYSIS_TTL } from "../cache";

export const coalitions = new Hono();

coalitions.get("/", async (c) => c.json(await cached("coalitions", ANALYSIS_TTL, () => detectCoalitions())));
