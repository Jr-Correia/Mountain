import { z } from "zod";
import type { Capability } from "../capability";
import { detectCoalitions } from "../../analysis/coalitions";
import { sql } from "../../db/client";

interface GovWindow { id: string; name: string; from: string; to: string; }

async function governmentWindow(ref: string): Promise<GovWindow | null> {
  const isYear = /^\d{4}$/.test(ref);
  const rows = isYear
    ? await sql`
        SELECT id, name, to_char(start_date,'YYYY-MM-DD') AS from,
               to_char(coalesce(end_date, current_date),'YYYY-MM-DD') AS to
        FROM governments
        WHERE start_date <= ${ref + "-12-31"}::date AND coalesce(end_date, current_date) >= ${ref + "-01-01"}::date
        ORDER BY start_date DESC LIMIT 1`
    : await sql`
        SELECT id, name, to_char(start_date,'YYYY-MM-DD') AS from,
               to_char(coalesce(end_date, current_date),'YYYY-MM-DD') AS to
        FROM governments
        WHERE id = ${ref} OR pm ILIKE ${"%" + ref + "%"} OR name ILIKE ${"%" + ref + "%"}
        ORDER BY start_date DESC LIMIT 1`;
  const r = rows[0] as any;
  return r ? { id: r.id, name: r.name, from: r.from, to: r.to } : null;
}

export const decisorBeneficiario: Capability<{ governo: string }> = {
  id: "redes_decisor_beneficiario",
  description: "Anéis de fornecedores (empresas que partilham patronos públicos) cujo peso recai sobre um governo/mandato. A 'lente da máfia' aplicada ao poder.",
  examples: ["que anéis de fornecedores cresceram sob o governo de Costa?", "redes decisor-beneficiário no XXI governo", "coligações sob o governo de 2018"],
  params: z.object({ governo: z.string().describe("id (gov-12), nome do PM, ou ano (YYYY)") }),
  async run({ governo }) {
    const win = await governmentWindow(governo);
    if (!win) {
      return { summary: { governo: null }, sources: [], viz: { kind: "table", data: [] }, notes: [`Não encontrei o governo "${governo}".`] };
    }
    const rings = await detectCoalitions(2, { from: win.from, to: win.to });
    const top = rings.slice(0, 20);
    return {
      summary: {
        governo: win.name, janela: [win.from, win.to], aneis: rings.length,
        top: top.slice(0, 5).map((r) => ({ empresas: r.contractorCount, valor: r.totalValue, score: r.score })),
      },
      sources: top.map((r) => ({ kind: "entity" as const, id: r.id, label: r.contractors.slice(0, 3).join(", "), meta: { valor: r.totalValue } })),
      viz: { kind: "network", data: { nodes: top.flatMap((r) => r.contractors.map((n) => ({ id: n }))), links: [] } },
      notes: ["Anel = partilha de patronos no mandato; PISTA de rede, não prova de conluio."],
    };
  },
};
