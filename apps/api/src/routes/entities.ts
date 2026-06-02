import { Hono } from "hono";
import { searchEntities, countEntities, getEntity, entityContracts, type EntityFilters } from "../repo/entities";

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

entities.get("/:id/contracts", async (c) => {
  const ent = await getEntity(c.req.param("id"));
  if (!ent) return c.json({ error: "not found" }, 404);
  const nif = ent.nif;
  const rows = nif ? await entityContracts(nif) : [];
  return c.json({ entity: ent, contracts: rows });
});

entities.get("/:id", async (c) => {
  const row = await getEntity(c.req.param("id"));
  return row ? c.json(row) : c.json({ error: "not found" }, 404);
});

entities.get("/", async (c) => {
  const f = parseFilters(c);
  const [items, total] = await Promise.all([searchEntities(f), countEntities(f)]);
  return c.json({ items, total, limit: f.limit ?? 50, offset: f.offset ?? 0 });
});
