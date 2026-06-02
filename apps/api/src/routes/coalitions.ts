import { Hono } from "hono";
import { detectCoalitions } from "../analysis/coalitions";

export const coalitions = new Hono();

coalitions.get("/", async (c) => c.json(await detectCoalitions()));
