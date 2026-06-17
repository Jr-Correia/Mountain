// Pré-seleção de pares candidatos para o loop (Sub-projeto 4). Sem LLM — shortlist por código.
import { LENSES } from "./lenses";
import { listRecentlyTestedPairIds } from "../repo/hypothesis-pairs";

export interface LoopPair { x: string; y: string }

export function canonicalPairId(
  x: string, y: string, geoLevel = "país", timeGrain = "anual",
): string {
  const lo = x < y ? x : y;
  const hi = x < y ? y : x;
  return `${lo}::${hi}::${geoLevel}::${timeGrain}`;
}

function seedPairsFromLenses(): LoopPair[] {
  const out: LoopPair[] = [];
  for (const lens of LENSES) {
    for (const r of lens.highlightedRelations) out.push({ x: r.x, y: r.y });
    const contracts = lens.indicators.filter((i) => i.seriesId.startsWith("contracts:"));
    for (const c of contracts) {
      for (const ind of lens.indicators) {
        if (ind.seriesId.startsWith("ind:")) out.push({ x: c.seriesId, y: ind.seriesId });
      }
    }
  }
  return out;
}

/** Gera shortlist deduplicada, excluindo pares testados dentro do TTL. */
export async function selectLoopPairs(
  max = 20,
  geoLevel = "país",
  timeGrain = "anual",
  ttlDays = process.env.LOOP_RETEST_TTL_DAYS != null
    ? Number(process.env.LOOP_RETEST_TTL_DAYS)
    : 7,
): Promise<LoopPair[]> {
  const seen = new Set<string>();
  const candidates: LoopPair[] = [];
  for (const p of seedPairsFromLenses()) {
    const id = canonicalPairId(p.x, p.y, geoLevel, timeGrain);
    if (seen.has(id)) continue;
    seen.add(id);
    candidates.push(p);
  }

  const recent = await listRecentlyTestedPairIds(ttlDays);
  const fresh = candidates.filter((p) => !recent.has(canonicalPairId(p.x, p.y, geoLevel, timeGrain)));
  return fresh.slice(0, max);
}
