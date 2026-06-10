/**
 * Auditoria completa: indicadores INE que deviam agrupar-se mas não estão em famílias.
 */
import { sql } from "../src/db/client";
import {
  clearFamilyIndexCache,
  indicatorFamilyKey,
  indicatorFamilyLabel,
  isCensusFamilyCandidate,
} from "../src/repo/indicator-families";

clearFamilyIndexCache();

type Row = { id: string; name: string; theme: string | null };
const rows = await sql<Row[]>`SELECT id, name, theme FROM indicators WHERE source = 'INE' ORDER BY id`;

const inFamily = new Set(
  (await sql<{ indicator_id: string }[]>`SELECT indicator_id FROM indicator_family_members`).map((r) => r.indicator_id),
);
const familyKeys = new Set(
  (await sql<{ key: string }[]>`SELECT key FROM indicator_families WHERE wave_count >= 2`).map((r) => r.key),
);

// Spans por indicador
const spans = await sql<{ indicator_id: string; y0: number; y1: number; years: number }[]>`
  SELECT indicator_id, min(period_year)::int y0, max(period_year)::int y1,
         count(DISTINCT period_year)::int years
  FROM indicator_values WHERE period_year IS NOT NULL
  GROUP BY 1`;
const spanById = new Map(spans.map((s) => [s.indicator_id, s]));

// Agrupar por chave actual
const byKey = new Map<string, Row[]>();
for (const r of rows) {
  const k = indicatorFamilyKey(r.name);
  const list = byKey.get(k) ?? [];
  list.push(r);
  byKey.set(k, list);
}

type OrphanGroup = {
  key: string;
  label: string;
  ids: string[];
  inFam: number;
  spans: { id: string; y0: number; y1: number; years: number }[];
  reason: string;
  pattern: string;
};

const orphans: OrphanGroup[] = [];
const patternCounts = new Map<string, number>();

function detectPattern(names: string[]): string {
  const joined = names.join(" | ");
  if (/cae rev\.?\s*2/i.test(joined) && /cae rev\.?\s*3/i.test(joined)) return "cae_rev_split";
  if (/série\s+2011/i.test(joined) && /série\s+2021/i.test(joined)) return "serie_2011_2021";
  if (/nuts\s*-\s*\d{4}/i.test(joined)) return "nuts_vintage";
  if (/censos|recenseamento|decenal/i.test(joined)) return "census_wording";
  if (/actividades|atividades/i.test(joined) && /actividades/i.test(joined) && /atividades/i.test(joined))
    return "actividades_spelling";
  if (/\(série\s/i.test(joined)) return "serie_tag";
  if (/local de residência|localização geográfica/i.test(joined)) return "geo_wording";
  if (/pessoas residentes|população residente/i.test(joined)) return "pessoas_populacao";
  if (/famílias clássicas|agregados domésticos/i.test(joined)) return "familias_agregados";
  return "other";
}

function whyNotFamily(ids: string[], names: string[]): string {
  const meta = ids.map((id) => spanById.get(id)).filter(Boolean) as { y0: number; y1: number; years: number }[];
  if (meta.length < 2) return "sem_dados";
  if (names.some((n) => isCensusFamilyCandidate(n))) return "census_eligible_but_missing";
  let snapshot = 0;
  const starts = new Set<number>();
  for (const m of meta) {
    starts.add(m.y0);
    if (m.years <= 2) snapshot++;
  }
  if (snapshot >= 2 && starts.size >= 2) return "snapshot_eligible_but_missing";
  if (starts.size >= 2 && meta.some((m) => m.years >= 2)) return "annual_vintage_eligible_but_missing";
  if (meta.every((m) => m.years >= 3)) return "multi_year_same_key_not_eligible";
  return "ineligible_span";
}

for (const [k, members] of byKey) {
  if (members.length < 2) continue;
  const ids = members.map((m) => m.id);
  const inFamCount = ids.filter((id) => inFamily.has(id)).length;
  if (inFamCount === members.length && familyKeys.has(k)) continue;
  if (inFamCount === members.length) continue; // all in some family

  const names = members.map((m) => m.name);
  const pat = detectPattern(names);
  patternCounts.set(pat, (patternCounts.get(pat) ?? 0) + 1);

  orphans.push({
    key: k,
    label: indicatorFamilyLabel(names[0]!),
    ids,
    inFam: inFamCount,
    spans: ids
      .map((id) => {
        const s = spanById.get(id);
        return s ? { id, ...s } : null;
      })
      .filter(Boolean) as OrphanGroup["spans"],
    reason: whyNotFamily(ids, names),
    pattern: pat,
  });
}

orphans.sort((a, b) => {
  const spanA = a.spans.length ? Math.max(...a.spans.map((s) => s.y1)) - Math.min(...a.spans.map((s) => s.y0)) : 0;
  const spanB = b.spans.length ? Math.max(...b.spans.map((s) => s.y1)) - Math.min(...b.spans.map((s) => s.y0)) : 0;
  return spanB - spanA;
});

console.log("=== AUDITORIA AGRUPAMENTO INE ===");
console.log("Total indicadores INE:", rows.length);
console.log("Chaves únicas:", byKey.size);
console.log("Grupos mesma-chave órfãos (2+ ids, não todos em família):", orphans.length);

const byReason = new Map<string, number>();
for (const o of orphans) byReason.set(o.reason, (byReason.get(o.reason) ?? 0) + 1);
console.log("\nPor motivo:", Object.fromEntries(byReason));
console.log("Por padrão:", Object.fromEntries([...patternCounts.entries()].sort((a, b) => b[1] - a[1])));

// Near-miss: chaves que diferem só em padrões conhecidos
function aggressiveKey(name: string): string {
  let s = indicatorFamilyKey(name);
  s = s.replace(/rev\.?\s*[\d.]+/g, "");
  s = s.replace(/série\s+\d{4}/g, "série");
  s = s.replace(/actividades/g, "atividades");
  s = s.replace(/;/g, "");
  return s.replace(/\s+/g, " ").trim();
}

const byAgg = new Map<string, Row[]>();
for (const r of rows) {
  const k = aggressiveKey(r.name);
  const list = byAgg.get(k) ?? [];
  list.push(r);
  byAgg.set(k, list);
}

let nearMiss = 0;
const nearSamples: { agg: string; keys: string[]; ids: number }[] = [];
for (const [, members] of byAgg) {
  if (members.length < 2) continue;
  const keys = [...new Set(members.map((m) => indicatorFamilyKey(m.name)))];
  if (keys.length < 2) continue;
  const allIn = members.every((m) => inFamily.has(m.id));
  if (allIn) continue;
  nearMiss++;
  if (nearSamples.length < 15) {
    nearSamples.push({
      agg: aggressiveKey(members[0]!.name).slice(0, 80),
      keys: keys.map((k) => k.slice(0, 60)),
      ids: members.length,
    });
  }
}
console.log("\nNear-miss (aggressive key unifica, family key não):", nearMiss);

console.log("\n=== TOP 20 órfãos por span temporal ===");
for (const o of orphans.slice(0, 20)) {
  const y0 = Math.min(...o.spans.map((s) => s.y0));
  const y1 = Math.max(...o.spans.map((s) => s.y1));
  console.log(`\n[${o.pattern}] ${o.reason} | ${o.ids.length} ids | ${y0}–${y1} | inFam ${o.inFam}/${o.ids.length}`);
  console.log(" ", o.label.slice(0, 85));
  for (const s of o.spans) console.log(`   ${s.id} ${s.y0}–${s.y1} (${s.years}a)`);
}

console.log("\n=== Near-miss samples ===");
for (const n of nearSamples) {
  console.log(n.ids, "ids |", n.agg);
  for (const k of n.keys) console.log("  key:", k);
}

console.log("\nFamílias BD wave_count>=2:", familyKeys.size);

await sql.end();
process.exit(0);
