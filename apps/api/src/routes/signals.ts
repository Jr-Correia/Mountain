import { Hono } from "hono";
import { getSignals } from "../analysis/signals";
import { STRATEGIES } from "../analysis/strategies";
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

signals.get("/", async (c) => c.json(await cached("signals", ANALYSIS_TTL, getSignals)));
