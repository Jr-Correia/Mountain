import { Hono } from "hono";
import { getGraph } from "../analysis/graph";
import { cached, ANALYSIS_TTL } from "../cache";

export const graph = new Hono();

graph.get("/", async (c) => c.json(await cached("graph", ANALYSIS_TTL, () => getGraph())));
