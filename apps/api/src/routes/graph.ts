import { Hono } from "hono";
import { getGraph } from "../analysis/graph";
import { getExploreGraph } from "../analysis/graph-explore";
import { cached, ANALYSIS_TTL } from "../cache";

export const graph = new Hono();

graph.get("/", async (c) => c.json(await cached("graph", ANALYSIS_TTL, () => getGraph())));
// Grafo denso para exploração (rede 3D): mais nós, payload leve, setor por nó.
graph.get("/explore", async (c) => {
  const limitRaw = c.req.query("limit");
  const pairLimit = limitRaw ? Math.min(Math.max(Number(limitRaw) || 1200, 50), 1200) : 1200;
  const key = pairLimit === 1200 ? "graph:explore" : `graph:explore:${pairLimit}`;
  return c.json(await cached(key, ANALYSIS_TTL, () => getExploreGraph(pairLimit)));
});
