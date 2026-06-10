import { Hono } from "hono";
import { getSignals, toSignalListItem, type Signal } from "../analysis/signals";
import { STRATEGIES } from "../analysis/strategies";
import { CONTRACT_LIST_COLS } from "../repo/contracts";
import { sql } from "../db/client";
import { cached, ANALYSIS_TTL } from "../cache";

export const signals = new Hono();

signals.get("/strategies", (c) => c.json(STRATEGIES));

// Resumo leve por tipo (contagem + valor) — para dashboards não terem de buscar
// os milhares de sinais todos só para contar.
signals.get("/summary", async (c) => {
  const sigs = await cached("signals", ANALYSIS_TTL, getSignals);
  const by = new Map<string, { type: string; count: number; totalValue: number }>();
  for (const s of sigs as any[]) {
    const e = by.get(s.type) ?? { type: s.type, count: 0, totalValue: 0 };
    e.count++; e.totalValue += s.totalValue ?? 0;
    by.set(s.type, e);
  }
  return c.json([...by.values()].sort((a, b) => b.count - a.count));
});

// Contratos por trás de um sinal específico — carregados ON-DEMAND quando o
// utilizador abre o sinal (não na lista). Filtra pelo par do sinal; usa o índice
// (contracting_authority, contractor). Lista leve (sem `raw`).
signals.get("/contracts", async (c) => {
  const authority = c.req.query("authority") || undefined;
  const contractor = c.req.query("contractor") || undefined;
  const ajuste = c.req.query("ajuste") === "1";
  const limit = Math.min(Number(c.req.query("limit")) || 20, 100);
  if (!authority && !contractor) return c.json([]);
  const conds: any[] = [sql`value_eur IS NOT NULL`];
  if (authority) conds.push(sql`contracting_authority = ${authority}`);
  if (contractor) conds.push(sql`contractor = ${contractor}`);
  if (ajuste) conds.push(sql`procedure_type ILIKE '%ajuste%'`);
  let where = conds[0];
  for (let i = 1; i < conds.length; i++) where = sql`${where} AND ${conds[i]}`;
  const rows = await sql`SELECT ${CONTRACT_LIST_COLS} FROM contracts WHERE ${where}
    ORDER BY value_eur DESC NULLS LAST LIMIT ${limit}`;
  return c.json(rows);
});

// Lista de sinais — payload leve (SEM contractIds). Aceita ?severity e ?limit
// para os dashboards buscarem só o que mostram (ex.: top-7 de severidade alta)
// em vez de todos os milhares de sinais.
signals.get("/", async (c) => {
  const all = (await cached("signals", ANALYSIS_TTL, getSignals)) as Signal[];
  const severity = c.req.query("severity");
  const type = c.req.query("type");
  const limitRaw = c.req.query("limit");
  const offset = Math.max(Number(c.req.query("offset") ?? 0), 0);
  let list = all;
  if (severity) list = list.filter((s) => s.severity === severity);
  if (type) list = list.filter((s) => s.type === type);
  if (c.req.query("count") === "1") return c.json({ count: list.length });
  const limit = limitRaw != null && limitRaw !== ""
    ? Math.min(Math.max(Number(limitRaw) || 200, 1), 2000)
    : 200;
  return c.json(list.slice(offset, offset + limit).map(toSignalListItem));
});
