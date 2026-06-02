import { sql } from "../db/client";
import { getSignals } from "./signals";

export interface Coalition {
  id: string;
  contractors: string[];
  authorities: string[];
  contractorCount: number;
  authorityCount: number;
  totalValue: number;
  contractCount: number;
  flaggedCount: number;
  score: number;
}

const label = (s: string) => {
  const m = s.match(/^\d{9}\s*-\s*(.+)$/);
  return m ? m[1] : s;
};

/**
 * Deteta "coligações" no sentido do jogo da máfia: empresas que partilham os
 * mesmos patronos públicos (ganham às mesmas entidades), formando um anel.
 * Heurística de deteção de redes encobertas — gera LEADS, não veredictos.
 */
export async function detectCoalitions(minShared = 2): Promise<Coalition[]> {
  const rows = await sql`
    SELECT contractor, array_agg(DISTINCT contracting_authority) AS auths
    FROM contracts
    WHERE contractor IS NOT NULL AND contracting_authority IS NOT NULL
    GROUP BY contractor`;
  const contractors = (rows as any[]).map((r) => ({ name: r.contractor as string, auths: new Set<string>(r.auths as string[]) }));

  // union-find: ligar empresas que partilham >= minShared autoridades
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let p = parent.get(x) ?? x;
    if (p !== x) { p = find(p); parent.set(x, p); }
    return p;
  };
  const union = (a: string, b: string) => { parent.set(find(a), find(b)); };
  for (const c of contractors) parent.set(c.name, c.name);
  for (let i = 0; i < contractors.length; i++) {
    for (let j = i + 1; j < contractors.length; j++) {
      let shared = 0;
      for (const x of contractors[i].auths) if (contractors[j].auths.has(x)) shared++;
      if (shared >= minShared) union(contractors[i].name, contractors[j].name);
    }
  }

  const groups = new Map<string, string[]>();
  for (const c of contractors) {
    const r = find(c.name);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(c.name);
  }

  const signals = await getSignals();
  const flaggedSet = new Set<string>();
  for (const s of signals) { if (s.contractor) flaggedSet.add(s.contractor); if (s.authority) flaggedSet.add(s.authority); }

  const out: Coalition[] = [];
  for (const [root, members] of groups) {
    // Um anel suspeito é pequeno e denso. Componentes enormes = o mercado normal
    // (muitos fornecedores partilham os mesmos grandes compradores), não conluio.
    if (members.length < 2 || members.length > 12) continue;
    const auths = new Set<string>();
    for (const m of members) {
      const c = contractors.find((x) => x.name === m)!;
      for (const a of c.auths) auths.add(a);
    }
    if (auths.size > 10) continue;
    const [agg] = await sql`
      SELECT coalesce(sum(value_eur), 0)::float AS total, count(*)::int AS n
      FROM contracts WHERE contractor IN ${sql(members)}`;
    const flaggedCount =
      members.filter((m) => flaggedSet.has(m)).length + [...auths].filter((a) => flaggedSet.has(a)).length;
    const score = Math.min(100, 40 + members.length * 15 + flaggedCount * 4);
    out.push({
      id: `coal:${root}`,
      contractors: members.map(label),
      authorities: [...auths].map(label),
      contractorCount: members.length,
      authorityCount: auths.size,
      totalValue: agg.total,
      contractCount: agg.n,
      flaggedCount,
      score,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}
