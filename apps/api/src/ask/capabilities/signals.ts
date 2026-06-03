import { z } from "zod";
import type { Capability } from "../capability";
import { getSignals } from "../../analysis/signals";

function countBy<T>(arr: T[], f: (t: T) => string): Record<string, number> {
  const o: Record<string, number> = {};
  for (const x of arr) { const k = f(x); o[k] = (o[k] ?? 0) + 1; }
  return o;
}

export const sinais: Capability<{ tipo?: string; entidade?: string }> = {
  id: "sinais",
  description: "Sinais/pistas de risco na contratação (fracionamento, concentração, predominância de ajuste...), com filtro opcional por tipo ou entidade.",
  examples: ["que sinais de fracionamento há?", "sinais na Câmara de Braga"],
  params: z.object({ tipo: z.string().optional(), entidade: z.string().optional() }),
  async run({ tipo, entidade }) {
    let s = await getSignals();
    if (tipo) s = s.filter((x) => x.type === tipo);
    if (entidade) s = s.filter((x) => (x.authority ?? "").toLowerCase().includes(entidade.toLowerCase()));
    const top = s.slice(0, 50);
    const porTipo = countBy(s, (x) => x.type);
    return {
      summary: { total: s.length, porTipo, topScores: top.slice(0, 5).map((x) => ({ tipo: x.type, score: x.score })) },
      sources: top.map((x) => ({ kind: "signal" as const, id: x.id, label: `${x.type} — ${x.authority ?? x.contractor ?? ""}`, meta: { score: x.score } })),
      viz: { kind: "bar", data: Object.entries(porTipo).map(([k, v]) => ({ tipo: k, n: v })) },
      notes: ["Sinais são PISTAS, não veredictos."],
    };
  },
};
