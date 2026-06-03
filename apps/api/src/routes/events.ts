import { Hono } from "hono";
import { listEvents, eventStats, liveFeed } from "../realtime/store";
import { cached } from "../cache";

export const events = new Hono();

// Eventos mudam com o scheduler de tempo-real → TTL curto (não a invalidação de ingestão).
events.get("/stats", async (c) => c.json(await cached("events:stats", 60, () => eventStats())));
events.get("/", async (c) => {
  const q = c.req.query();
  const key = "events:list:" + new URL(c.req.url).search;
  return c.json(await cached(key, 60, () => listEvents({ type: q.type || undefined, from: q.from || undefined, to: q.to || undefined, limit: q.limit ? Number(q.limit) : 100 })));
});

// Feed em tempo-real via Redis — sem tocar no Postgres (fallback automático se Redis indisponível)
events.get("/live", async (c) => {
  const q = c.req.query();
  return c.json(await liveFeed(q.limit ? Number(q.limit) : 50));
});
