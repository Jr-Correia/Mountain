import { Hono } from "hono";
import { contractCoverage, recentRuns, entitySummary } from "../repo/ingestion";
import { cached } from "../cache";

export const ingest = new Hono();

// Estado leve (cacheado por pouco tempo) — cobertura por ano, entidades e runs.
ingest.get("/status", async (c) =>
  c.json(
    await cached("ingest:status", 30, async () => {
      const [coverage, entities, runs] = await Promise.all([contractCoverage(), entitySummary(), recentRuns()]);
      return { coverage, entities, runs };
    }),
  ),
);
