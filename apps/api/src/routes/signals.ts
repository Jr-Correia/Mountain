import { Hono } from "hono";
import { getSignals } from "../analysis/signals";

export const signals = new Hono();

signals.get("/", async (c) => c.json(await getSignals()));
