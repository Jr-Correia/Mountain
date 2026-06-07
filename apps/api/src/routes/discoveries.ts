import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { listDiscoveries, listLoopRuns } from "../repo/hypothesis-pairs";

export const discoveriesRoutes = new Hono();

discoveriesRoutes.get("/", async (c) =>
  c.json(await cached("discoveries:list", ANALYSIS_TTL, () => listDiscoveries(50))));

discoveriesRoutes.get("/runs", async (c) =>
  c.json(await cached("discoveries:runs", ANALYSIS_TTL, () => listLoopRuns(10))));
