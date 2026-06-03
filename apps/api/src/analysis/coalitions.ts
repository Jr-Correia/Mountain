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
 *
 * O cruzamento dos pares que partilham >= minShared autoridades é feito em SQL
 * (set-based, com corte de "hubs"), e só o agrupamento (union-find) corre em JS.
 * Isto substitui a comparação O(n²) de todos os pares, que não escalava.
 */
export async function detectCoalitions(
  minShared = 2,
  opts: { from?: string; to?: string } = {},
): Promise<Coalition[]> {
  // Autoridades com muitos fornecedores são o mercado normal (toda a gente lhes
  // vende), não conluio — excluímo-las do cruzamento de partilha.
  const HUB_MAX = 60;
  const dateFilter =
    opts.from && opts.to
      ? sql`AND coalesce(signing_date, publication_date) >= ${opts.from}::date
             AND coalesce(signing_date, publication_date) < ${opts.to}::date`
      : sql``;
  const pairs = await sql`
    WITH ca AS (
      SELECT contractor, contracting_authority AS auth
      FROM contracts
      WHERE contractor IS NOT NULL AND contracting_authority IS NOT NULL AND value_eur IS NOT NULL
        ${dateFilter}
      GROUP BY 1, 2
    ), auth_size AS (
      SELECT auth, count(*)::int AS n FROM ca GROUP BY 1
    ), ca2 AS (
      SELECT ca.contractor, ca.auth FROM ca JOIN auth_size s USING (auth) WHERE s.n <= ${HUB_MAX}
    )
    SELECT a.contractor AS c1, b.contractor AS c2, count(*)::int AS shared
    FROM ca2 a JOIN ca2 b ON a.auth = b.auth AND a.contractor < b.contractor
    GROUP BY 1, 2
    HAVING count(*) >= ${minShared}
    ORDER BY shared DESC
    LIMIT 50000`;
  if ((pairs as any[]).length === 0) return [];

  // union-find apenas sobre os pares que já partilham patronos suficientes
  const parent = new Map<string, string>();
  const ensure = (x: string) => { if (!parent.has(x)) parent.set(x, x); };
  const find = (x: string): string => {
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root)!;
    let cur = x;
    while (parent.get(cur) !== root) { const nxt = parent.get(cur)!; parent.set(cur, root); cur = nxt; }
    return root;
  };
  const union = (a: string, b: string) => { ensure(a); ensure(b); parent.set(find(a), find(b)); };
  for (const p of pairs as any[]) union(p.c1, p.c2);

  const groups = new Map<string, string[]>();
  for (const node of parent.keys()) {
    const r = find(node);
    let arr = groups.get(r);
    if (!arr) { arr = []; groups.set(r, arr); }
    arr.push(node);
  }

  // Um anel suspeito é pequeno e denso. Componentes enormes = mercado normal.
  const candidates = [...groups.values()].filter((m) => m.length >= 2 && m.length <= 12);
  if (candidates.length === 0) return [];

  // Agregados e autoridades por membro, numa só query.
  const allMembers = [...new Set(candidates.flat())];
  const memberRows = await sql`
    SELECT contractor, count(*)::int AS n, coalesce(sum(value_eur), 0)::float AS total,
      array_agg(DISTINCT contracting_authority) AS auths
    FROM contracts WHERE contractor IN ${sql(allMembers)} AND value_eur IS NOT NULL
      ${dateFilter}
    GROUP BY contractor`;
  const byMember = new Map<string, { n: number; total: number; auths: string[] }>();
  for (const r of memberRows as any[]) byMember.set(r.contractor, { n: r.n, total: r.total, auths: r.auths ?? [] });

  const signals = await getSignals();
  const flaggedSet = new Set<string>();
  for (const s of signals) { if (s.contractor) flaggedSet.add(s.contractor); if (s.authority) flaggedSet.add(s.authority); }

  const out: Coalition[] = [];
  for (const members of candidates) {
    const auths = new Set<string>();
    let total = 0, n = 0;
    for (const m of members) {
      const info = byMember.get(m);
      if (!info) continue;
      total += info.total; n += info.n;
      for (const a of info.auths) auths.add(a);
    }
    if (auths.size > 10) continue;
    const flaggedCount =
      members.filter((m) => flaggedSet.has(m)).length + [...auths].filter((a) => flaggedSet.has(a)).length;
    const score = Math.min(100, 40 + members.length * 15 + flaggedCount * 4);
    out.push({
      id: `coal:${find(members[0])}`,
      contractors: members.map(label),
      authorities: [...auths].map(label),
      contractorCount: members.length,
      authorityCount: auths.size,
      totalValue: total,
      contractCount: n,
      flaggedCount,
      score,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}
