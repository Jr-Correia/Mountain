import { Hono } from "hono";
import { detectCoalitions } from "../analysis/coalitions";
import { cached, ANALYSIS_TTL } from "../cache";

export const coalitions = new Hono();

coalitions.get("/", async (c) => {
  const limit = Math.min(Math.max(Number(c.req.query("limit")) || 20, 1), 100);
  const all = await cached("coalitions", ANALYSIS_TTL, () => detectCoalitions());
  return c.json((all as unknown[]).slice(0, limit));
});
