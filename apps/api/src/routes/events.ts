import { Hono } from "hono";
import { listEvents, eventStats } from "../realtime/store";

export const events = new Hono();

events.get("/stats", async (c) => c.json(await eventStats()));
events.get("/", async (c) => {
  const q = c.req.query();
  return c.json(await listEvents({ type: q.type || undefined, from: q.from || undefined, to: q.to || undefined, limit: q.limit ? Number(q.limit) : 100 }));
});
