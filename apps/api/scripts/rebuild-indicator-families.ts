/**
 * Reconstrói indicator_families + members a partir da normalização INE.
 * Correr após ingestão de censos ou alterações em indicator-families.ts.
 */
import { sql } from "../src/db/client";
import {
  clearFamilyIndexCache,
  buildFamilyIndex,
  indicatorFamilyLabel,
  indicatorFamilyKey,
  familySpanForMembers,
  dedupeMembersWithWaves,
  censusWaveYearFromName,
  serieWaveYearFromName,
} from "../src/repo/indicator-families";

clearFamilyIndexCache();

// Limpar primeiro: o dedupe lê wave_year de indicator_family_members, e ondas
// estaladas de rebuilds anteriores perpetuar-se-iam no novo índice.
await sql`DELETE FROM indicator_family_members`;
await sql`DELETE FROM indicator_families`;

const index = await buildFamilyIndex();
const families = [...index.entries()];
console.log(`INE families (histórico): ${families.length}`);

/** Todos os ids INE com a mesma chave (inclui variantes NUTS não deduplicadas por onda). */
const allIdsByKey = new Map<string, string[]>();
const allIne = await sql<{ id: string; name: string }[]>`
  SELECT id, name FROM indicators WHERE source = 'INE'`;
for (const r of allIne) {
  const k = indicatorFamilyKey(r.name);
  const list = allIdsByKey.get(k) ?? [];
  list.push(r.id);
  allIdsByKey.set(k, list);
}

await sql.begin(async (tx) => {
  for (const [key, memberIds] of families as [string, string[]][]) {
    // Dedupe partilhado com o runtime (inclui republicações mesmo-início/fim-diferente)
    const { deduped, waveYearById: ymap } = await dedupeMembersWithWaves(memberIds);
    const names = await sql<{ id: string; name: string }[]>`
      SELECT id, name FROM indicators WHERE id = ANY(${memberIds})`;
    const effective = deduped.length > 0 ? deduped : memberIds;
    const anchorId = effective[effective.length - 1]!;
    const [anchor] = await sql<{ name: string; unit: string | null; source: string; theme: string | null }[]>`
      SELECT name, unit, source, theme FROM indicators WHERE id = ${anchorId}`;
    if (!anchor) continue;
    const span = await familySpanForMembers(effective);
    if (span.waves < 2) continue;
    await tx`
      INSERT INTO indicator_families (key, label, anchor_id, theme, unit, source, wave_count, year_from, year_to)
      VALUES (
        ${key},
        ${indicatorFamilyLabel(anchor.name)},
        ${anchorId},
        ${anchor.theme},
        ${anchor.unit},
        ${anchor.source},
        ${span.waves},
        ${span.from},
        ${span.to}
      )`;
    const toInsert = allIdsByKey.get(key) ?? memberIds;
    for (const id of toInsert) {
      const rawName = names.find((n) => n.id === id)?.name ?? "";
      const wave = ymap.get(id) ?? serieWaveYearFromName(rawName) ?? censusWaveYearFromName(rawName);
      await tx`
        INSERT INTO indicator_family_members (family_key, indicator_id, wave_year)
        VALUES (${key}, ${id}, ${wave})
        ON CONFLICT DO NOTHING`;
    }
  }
});

clearFamilyIndexCache();
const [n] = await sql<{ c: number }[]>`SELECT count(*)::int AS c FROM indicator_families`;
console.log("indicator_families rows:", n?.c);
process.exit(0);
