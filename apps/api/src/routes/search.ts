import { Hono } from "hono";
import { searchAll } from "../repo/search";
import { cached } from "../cache";

export const search = new Hono();

// Pesquisa global: entidades (trigram por nome / prefixo de NIF) + contratos (full-text).
search.get("/", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  if (q.length < 2) return c.json({ entities: [], contracts: [] });
  return c.json(await cached(`search:${q.toLowerCase()}`, 120, () => searchAll(q)));
});
