import { z } from "zod";
import type { Capability } from "../capability";
import { whoGoverned, listGovernments } from "../../analysis/power";
import { cached, ANALYSIS_TTL } from "../../cache";

/** Normaliza o input do LLM (ano "2015", data ISO, ou nada) numa data ISO. */
function toISODate(raw: string): string {
  const s = raw.trim();
  if (/^\d{4}$/.test(s)) return `${s}-07-01`;            // só ano → meio do ano
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); // já é data ISO
  return new Date().toISOString().slice(0, 10);           // sem data válida → hoje
}

export const quemGovernava: Capability<{ date?: string | number; ano?: string | number; data?: string | number }> = {
  id: "quem_governava",
  description: "Quem governava Portugal numa data OU ano: governo, primeiro-ministro, Presidente e Ministro das Finanças.",
  examples: ["quem governava em 2017?", "quem era primeiro-ministro a 25 de novembro de 2015?", "quem governava em 2015?"],
  // Aceita date/ano/data (o LLM varia o nome do campo) em string ou número.
  params: z.object({
    date: z.union([z.string(), z.number()]).optional(),
    ano: z.union([z.string(), z.number()]).optional(),
    data: z.union([z.string(), z.number()]).optional(),
  }),
  async run(p) {
    const ctx = await whoGoverned(toISODate(String(p.date ?? p.data ?? p.ano ?? "")));
    const sources = ctx.government
      ? [{ kind: "government" as const, id: ctx.government.id, label: ctx.government.name }]
      : [];
    return {
      summary: {
        data: ctx.date,
        governo: ctx.government?.name ?? null,
        primeiroMinistro: ctx.primeMinister?.holder ?? ctx.government?.pm ?? null,
        presidente: ctx.president?.holder ?? null,
        ministroFinancas: ctx.financeMinister?.holder ?? null,
      },
      sources,
      viz: { kind: "kpi", data: { governo: ctx.government?.name ?? null, pm: ctx.primeMinister?.holder ?? ctx.government?.pm ?? null } },
      notes: [],
    };
  },
};

export const gastoPorGoverno: Capability<Record<string, never>> = {
  id: "gasto_por_governo",
  description: "Gasto público total e nº de contratos por governo/mandato.",
  examples: ["gasto por governo", "quanto gastou cada governo?"],
  params: z.object({}),
  async run() {
    const govs = await cached("ask:gasto_por_governo", ANALYSIS_TTL, () => listGovernments());
    // Só governos COM dados de contratação na BD, do maior gasto para o menor
    // (governos pré-2008 não têm contratos no Portal BASE → gasto 0, ruído no gráfico).
    const comDados = govs
      .filter((g) => g.totalSpendingEur > 0)
      .sort((a, b) => b.totalSpendingEur - a.totalSpendingEur);
    return {
      summary: { governos: comDados.map((g) => ({ governo: g.name, pm: g.pm, gasto: g.totalSpendingEur, contratos: g.contractCount })) },
      sources: comDados.map((g) => ({ kind: "government" as const, id: g.id, label: g.name, meta: { gasto: g.totalSpendingEur } })),
      viz: { kind: "bar", data: comDados.map((g) => ({ governo: g.name, gasto: g.totalSpendingEur })) },
      notes: [],
    };
  },
};
