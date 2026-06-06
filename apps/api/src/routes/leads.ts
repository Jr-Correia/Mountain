import { Hono } from "hono";
import { getLeads, getLeadsSummary, leadsForEntity, type Lead } from "../analysis/leads";
import { cached, ANALYSIS_TTL } from "../cache";

export const leads = new Hono();

// Leads de UMA entidade — para a ficha /entidades/:id (red flags em contexto).
leads.get("/entity/:id", async (c) => {
  const id = c.req.param("id");
  const list = await cached(`leads:entity:${id}`, ANALYSIS_TTL, () => leadsForEntity(id));
  return c.json(list);
});

// Resumo por tipo (contagem + exposição) — para KPIs/badges sem transferir tudo.
leads.get("/summary", async (c) => {
  const summary = await cached("leads:summary", ANALYSIS_TTL, getLeadsSummary);
  return c.json(summary);
});

// Lista de leads — payload leve, já ordenado por score. Aceita ?kind, ?severity,
// ?limit e ?count (só a contagem, ex.: badge do nav).
leads.get("/", async (c) => {
  const all = (await cached("leads", ANALYSIS_TTL, getLeads)) as Lead[];
  const kind = c.req.query("kind");
  const severity = c.req.query("severity");
  const limit = Number(c.req.query("limit") ?? 0);
  let list = all;
  if (kind) list = list.filter((l) => l.kind === kind);
  if (severity) list = list.filter((l) => l.severity === severity);
  if (c.req.query("count") === "1") return c.json({ count: list.length });
  if (limit > 0) list = list.slice(0, limit);
  return c.json(list);
});

export default leads;
