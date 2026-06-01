import { Hono } from "hono";
import { getGraph } from "../analysis/graph";

export const graph = new Hono();

graph.get("/", async (c) => c.json(await getGraph()));
