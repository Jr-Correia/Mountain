import { Hono } from "hono";
import { getCoverage, getCoverageMap } from "../analysis/coverage";

export const coverage = new Hono();

coverage.get("/", async (c) => c.json(await getCoverage()));
coverage.get("/map", async (c) => c.json(await getCoverageMap()));
