import { Hono } from "hono";
import { searchContracts, countContracts, getContract, statsByProcedure, type ContractFilters } from "../repo/contracts";
import { amendmentsForContract } from "../repo/amendments";
import { cached, ANALYSIS_TTL } from "../cache";

export const contracts = new Hono();

function parseFilters(c: any): ContractFilters {
  const q = c.req.query();
  const num = (v?: string) => (v != null && v !== "" ? Number(v) : undefined);
  return {
    q: q.q || undefined,
    contractingAuthority: q.authority || undefined,
    contractor: q.contractor || undefined,
    procedureType: q.procedure || undefined,
    minValue: num(q.minValue),
    maxValue: num(q.maxValue),
    dateFrom: q.dateFrom || undefined,
    dateTo: q.dateTo || undefined,
    limit: num(q.limit),
    offset: num(q.offset),
  };
}

contracts.get("/stats", async (c) =>
  c.json(await cached("contracts:stats:" + new URL(c.req.url).search, ANALYSIS_TTL, () => statsByProcedure(parseFilters(c)))),
);

contracts.get("/:id/amendments", async (c) => c.json(await amendmentsForContract(c.req.param("id"))));

contracts.get("/:id", async (c) => {
  const row = await getContract(c.req.param("id"));
  return row ? c.json(row) : c.json({ error: "not found" }, 404);
});

contracts.get("/", async (c) => {
  const f = parseFilters(c);
  const key = "contracts:list:" + new URL(c.req.url).search;
  return c.json(await cached(key, ANALYSIS_TTL, async () => {
    const [items, total] = await Promise.all([searchContracts(f), countContracts(f)]);
    return { items, total, limit: f.limit ?? 50, offset: f.offset ?? 0 };
  }));
});
