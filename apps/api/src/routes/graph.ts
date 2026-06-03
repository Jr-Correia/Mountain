import { Hono } from "hono";
import { getGraph } from "../analysis/graph";
import { getExploreGraph } from "../analysis/graph-explore";
import { cached, ANALYSIS_TTL } from "../cache";

export const graph = new Hono();

graph.get("/", async (c) => c.json(await cached("graph", ANALYSIS_TTL, () => getGraph())));
// Grafo denso para exploração (rede 3D): mais nós, payload leve, setor por nó.
graph.get("/explore", async (c) => c.json(await cached("graph:explore", ANALYSIS_TTL, () => getExploreGraph())));
