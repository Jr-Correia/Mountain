import { Hono } from "hono";
import { cors } from "hono/cors";
import { contracts } from "./routes/contracts";
import { signals } from "./routes/signals";
import { graph } from "./routes/graph";
import { society } from "./routes/society";
import { coalitions } from "./routes/coalitions";
import { events } from "./routes/events";

export const app = new Hono();
app.use("/*", cors());
app.get("/health", (c) => c.json({ ok: true }));
app.route("/contracts", contracts);
app.route("/signals", signals);
app.route("/graph", graph);
app.route("/society", society);
app.route("/coalitions", coalitions);
app.route("/events", events);
