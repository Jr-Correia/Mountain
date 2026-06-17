/**
 * Dos grupos órfãos (mesma chave, sem família), quais PERDEM histórico no
 * catálogo? O catálogo colapsa duplicatas e mantém 1 id — se os anos desse id
 * não cobrirem a união dos anos do grupo, há história invisível para o utilizador.
 */
import { sql } from "../src/db/client";
import { clearFamilyIndexCache, indicatorFamilyKey } from "../src/repo/indicator-families";

clearFamilyIndexCache();

const rows = await sql<{ id: string; name: string }[]>`
  SELECT id, name FROM indicators WHERE source = 'INE' ORDER BY id`;
const inFamily = new Set(
  (await sql<{ indicator_id: string }[]>`SELECT indicator_id FROM indicator_family_members`).map((r) => r.indicator_id),
);

// Anos distintos por indicador (a nível país/qualquer região)
const yearRows = await sql<{ indicator_id: string; years: number[] }[]>`
  SELECT indicator_id, array_agg(DISTINCT period_year ORDER BY period_year) AS years
  FROM indicator_values WHERE period_year IS NOT NULL
  GROUP BY 1`;
const yearsById = new Map(yearRows.map((r) => [r.indicator_id, r.years.map(Number)]));

const byKey = new Map<string, { id: string; name: string }[]>();
for (const r of rows) {
  const k = indicatorFamilyKey(r.name);
  (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(r);
}

let orphanGroups = 0;
let lossy = 0;
const samples: string[] = [];
for (const [k, members] of byKey) {
  if (members.length < 2) continue;
  const ids = members.map((m) => m.id);
  if (ids.every((id) => inFamily.has(id))) continue;
  orphanGroups++;

  const union = new Set<number>();
  let bestCover = 0;
  let bestId = "";
  for (const id of ids) {
    const ys = yearsById.get(id) ?? [];
    for (const y of ys) union.add(y);
    if (ys.length > bestCover) { bestCover = ys.length; bestId = id; }
  }
  if (union.size > bestCover) {
    lossy++;
    if (samples.length < 25) {
      const detail = ids.map((id) => {
        const ys = yearsById.get(id) ?? [];
        return `${id}:${ys[0] ?? "-"}–${ys[ys.length - 1] ?? "-"}(${ys.length}a)`;
      }).join(" ");
      samples.push(`Δ${union.size - bestCover}a | ${members[0]!.name.slice(0, 70)}\n    ${detail} | melhor=${bestId}`);
    }
  }
}

console.log(`Grupos órfãos: ${orphanGroups}`);
console.log(`Com PERDA de histórico (união > melhor membro): ${lossy}`);
console.log(`Inofensivos (duplicata pura, mesmo conjunto de anos): ${orphanGroups - lossy}`);
console.log("\n=== Amostras com perda ===");
for (const s of samples) console.log(s);

await sql.end();
process.exit(0);
