import { z } from "zod";
import type { Capability } from "../capability";
import { detectCoalitions } from "../../analysis/coalitions";

export const coligacoes: Capability<Record<string, never>> = {
  id: "coligacoes",
  description: "Anéis de empresas que partilham os mesmos patronos públicos (deteção estilo 'jogo da máfia').",
  examples: ["mostra anéis de empresas", "que coligações de fornecedores existem?"],
  params: z.object({}),
  async run() {
    const c = await detectCoalitions();
    const top = c.slice(0, 30);
    return {
      summary: { total: c.length, top: top.slice(0, 5).map((x) => ({ empresas: x.contractorCount, valor: x.totalValue, score: x.score })) },
      sources: top.map((x) => ({ kind: "entity" as const, id: x.id, label: x.contractors.slice(0, 3).join(", "), meta: { valor: x.totalValue } })),
      viz: { kind: "network", data: { nodes: top.flatMap((x) => x.contractors.map((n) => ({ id: n }))), links: [] } },
      notes: ["Anel = partilha de patronos; PISTA de rede, não prova de conluio."],
    };
  },
};
