import { Hono } from "hono";
import { searchEntities, countEntities, getEntity, entityContracts, topEntitiesByValue, type EntityFilters } from "../repo/entities";
import { getSignals, toSignalListItem } from "../analysis/signals";
import { cached, zsetTop, ANALYSIS_TTL } from "../cache";

export const entities = new Hono();

function parseFilters(c: any): EntityFilters {
  const q = c.req.query();
  const num = (v?: string) => (v != null && v !== "" ? Number(v) : undefined);
  const role = q.role === "contractor" || q.role === "authority" ? q.role : undefined;
  const sort = ["contracts", "contractorValue", "authorityValue"].includes(q.sort) ? q.sort : undefined;
  return {
    q: q.q || undefined,
    countryCode: q.country || undefined,
    minContracts: num(q.minContracts),
    role,
    sort,
    limit: num(q.limit),
    offset: num(q.offset),
  };
}

// Rankings instantâneos (ZSET Redis), com fallback SQL se a cache estiver fria.
entities.get("/rankings", async (c) => {
  const kind = ["contractors", "authorities", "suspect"].includes(c.req.query("kind") ?? "")
    ? (c.req.query("kind") as string)
    : "contractors";
  const limit = Math.min(Number(c.req.query("limit")) || 20, 100);
  let top = await zsetTop(kind, limit);
  if (top.length === 0 && kind !== "suspect") {
    const rows = await topEntitiesByValue(kind === "authorities" ? "authority" : "contractor", limit);
    top = rows.map((r) => ({ member: r.name, score: r.value }));
  }
  return c.json({ kind, items: top });
});

entities.get("/:id/contracts", async (c) => {
  const ent = await getEntity(c.req.param("id"));
  if (!ent) return c.json({ error: "not found" }, 404);
  const nif = ent.nif;
  const rows = nif ? await entityContracts(nif) : [];
  return c.json({ entity: ent, contracts: rows });
});

// Sinais de risco que marcam esta entidade (porque é que é suspeita).
entities.get("/:id/signals", async (c) => {
  const ent = await getEntity(c.req.param("id"));
  if (!ent) return c.json({ error: "not found" }, 404);
  const signals = await cached("signals", ANALYSIS_TTL, getSignals);
  const matches = (signals as any[]).filter((s) => {
    const a = String(s.authority ?? ""), co = String(s.contractor ?? "");
    return ent.nif ? a.startsWith(ent.nif) || co.startsWith(ent.nif) : a.includes(ent.name) || co.includes(ent.name);
  });
  return c.json(matches.map(toSignalListItem));
});

entities.get("/:id", async (c) => {
  const row = await getEntity(c.req.param("id"));
  return row ? c.json(row) : c.json({ error: "not found" }, 404);
});

entities.get("/", async (c) => {
  const f = parseFilters(c);
  const key = "entities:list:" + new URL(c.req.url).search;
  return c.json(await cached(key, ANALYSIS_TTL, async () => {
    const [items, total] = await Promise.all([searchEntities(f), countEntities(f)]);
    return { items, total, limit: f.limit ?? 50, offset: f.offset ?? 0 };
  }));
});
