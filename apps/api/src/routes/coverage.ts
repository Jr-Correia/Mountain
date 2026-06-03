import { Hono } from "hono";
import { getCoverage } from "../analysis/coverage";

export const coverage = new Hono();

coverage.get("/", async (c) => c.json(await getCoverage()));
