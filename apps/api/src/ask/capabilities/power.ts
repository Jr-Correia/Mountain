import { z } from "zod";
import type { Capability } from "../capability";
import { whoGoverned, listGovernments } from "../../analysis/power";

export const quemGovernava: Capability<{ date: string }> = {
  id: "quem_governava",
  description: "Quem governava Portugal numa data: governo, primeiro-ministro, Presidente e Ministro das Finanças.",
  examples: ["quem governava em 2017?", "quem era primeiro-ministro a 25 de novembro de 2015?"],
  params: z.object({ date: z.string().describe("data ISO YYYY-MM-DD") }),
  async run({ date }) {
    const ctx = await whoGoverned(date);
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
    const govs = await listGovernments();
    return {
      summary: { governos: govs.map((g) => ({ governo: g.name, pm: g.pm, gasto: g.totalSpendingEur, contratos: g.contractCount })) },
      sources: govs.map((g) => ({ kind: "government" as const, id: g.id, label: g.name, meta: { gasto: g.totalSpendingEur } })),
      viz: { kind: "bar", data: govs.map((g) => ({ governo: g.name, gasto: g.totalSpendingEur })) },
      notes: [],
    };
  },
};
