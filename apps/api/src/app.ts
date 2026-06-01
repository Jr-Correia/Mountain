import { Hono } from "hono";
import { cors } from "hono/cors";
import { contracts } from "./routes/contracts";

export const app = new Hono();
app.use("/*", cors());
app.get("/health", (c) => c.json({ ok: true }));
app.route("/contracts", contracts);
