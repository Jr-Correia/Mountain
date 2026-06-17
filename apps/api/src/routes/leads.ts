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
  const verdict = c.req.query("verdict");
  const limit = Math.min(Math.max(Number(c.req.query("limit")) || 50, 1), 200);
  const offset = Math.max(Number(c.req.query("offset")) || 0, 0);
  let list = all;
  if (kind) list = list.filter((l) => l.kind === kind);
  if (severity) list = list.filter((l) => l.severity === severity);
  if (verdict) {
    list = verdict === "porjulgar"
      ? list.filter((l) => !l.verdict)
      : list.filter((l) => l.verdict === verdict);
  }
  if (c.req.query("count") === "1") return c.json({ count: list.length });
  return c.json({ items: list.slice(offset, offset + limit), total: list.length, limit, offset });
});

export default leads;
