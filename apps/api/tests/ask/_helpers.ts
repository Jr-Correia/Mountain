import { z } from "zod";
import type { Capability } from "../../src/ask/capability";

export const fakeCap: Capability<{ ano: number }> = {
  id: "teste",
  description: "Devolve dados de um ano",
  params: z.object({ ano: z.number() }),
  examples: ["o que houve em 2017?"],
  async run(p) {
    return {
      summary: { ano: p.ano, total: 1500 },
      sources: [{ kind: "government", id: "g1", label: "Governo" }],
      viz: { kind: "kpi", data: p.ano },
    };
  },
};
