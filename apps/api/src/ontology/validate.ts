// Validação de boot da ontologia contra a base de dados REAL:
//   schema   → information_schema.columns (colunas/pk declaradas existem)
//   índices  → pg_indexes (requiredIndexes presentes)
//   matviews → pg_matviews (existem; WITH NO DATA → problem — devolveria 0 em silêncio)
//   volumetria → pg_class.reltuples (tipo a 0 linhas → links ficam "experimental",
//                NUNCA silêncio: a UI mostra "fonte ainda não ingerida")
// A ontologia nunca mente sobre o schema nem sobre a volumetria.
import type { Sql } from "postgres";
import type { OntologyRegistry } from "./registry";
import type { LinkState } from "./types";

export interface OntologyReport {
  ok: boolean;
  problems: string[];
  /** Estado efetivo por link (declarado ∧ volumetria). */
  states: Record<string, LinkState>;
  /** Linhas estimadas por tipo (reltuples; ≤0 → 0). */
  counts: Record<string, number>;
}

/** Extrai nomes de matviews referidas em SQL de count/buckets (FROM <mv_…>). */
function matviewsIn(sqlText: string): string[] {
  return [...sqlText.matchAll(/\bFROM\s+(mv_[a-z0-9_]+)/gi)].map((m) => m[1]!.toLowerCase());
}

export async function validateOntology(sql: Sql, ontology: OntologyRegistry): Promise<OntologyReport> {
  const problems: string[] = [];
  const counts: Record<string, number> = {};
  const states: Record<string, LinkState> = {};

  const types = ontology.listTypes();
  const tables = [...new Set(types.map((t) => t.table))];

  // 1) Colunas reais por tabela (uma query para todas).
  const colRows = (await sql`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ANY(${tables})`) as { table_name: string; column_name: string }[];
  const colsByTable = new Map<string, Set<string>>();
  for (const r of colRows) {
    if (!colsByTable.has(r.table_name)) colsByTable.set(r.table_name, new Set());
    colsByTable.get(r.table_name)!.add(r.column_name);
  }

  // 2) Índices existentes (para requiredIndexes).
  const idxRows = (await sql`
    SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`) as { indexname: string }[];
  const indexes = new Set(idxRows.map((r) => r.indexname));

  // 3) Matviews existentes + populadas.
  const mvRows = (await sql`
    SELECT matviewname, ispopulated FROM pg_matviews WHERE schemaname = 'public'`) as {
    matviewname: string; ispopulated: boolean;
  }[];
  const mvs = new Map(mvRows.map((r) => [r.matviewname, r.ispopulated]));

  // 4) Volumetria barata (reltuples é estimativa do planeador — instantânea).
  const relRows = (await sql`
    SELECT relname, reltuples::bigint AS n FROM pg_class
    WHERE relname = ANY(${tables})`) as { relname: string; n: number }[];
  const tuplesByTable = new Map(relRows.map((r) => [r.relname, Number(r.n) > 0 ? Number(r.n) : 0]));

  for (const t of types) {
    const cols = colsByTable.get(t.table);
    if (!cols) {
      problems.push(`tipo "${t.id}": tabela "${t.table}" não existe`);
      counts[t.id] = 0;
      continue;
    }
    if (!cols.has(t.pk)) problems.push(`tipo "${t.id}": pk "${t.pk}" não existe em ${t.table}`);
    if (t.table === "indicator_values") {
      problems.push(`tipo "${t.id}": tabela "indicator_values" proibida — observações são aggregate-only via router dedicado`);
    }
    if (t.observations === "aggregate-only" && t.table !== "indicators") {
      problems.push(`tipo "${t.id}": observations aggregate-only exige tabela "indicators"`);
    }
    for (const p of t.props) {
      if (!cols.has(p.col)) problems.push(`tipo "${t.id}": coluna "${p.col}" (prop ${p.name}) não existe em ${t.table}`);
    }
    for (const idx of t.requiredIndexes ?? []) {
      if (!indexes.has(idx)) problems.push(`tipo "${t.id}": índice exigido "${idx}" não existe (corre as migrações dia-0)`);
    }
    counts[t.id] = tuplesByTable.get(t.table) ?? 0;
  }

  for (const l of ontology.listLinks()) {
    const many = ontology.getType(l.manyType);
    const manyCols = many ? colsByTable.get(many.table) : undefined;
    // FK do lado many existe? (só links exatos — derivado/provável usam resolvers custom)
    if (l.kind === "exato" && many && manyCols && !manyCols.has(l.manyCol)) {
      problems.push(`link "${l.id}": coluna "${l.manyCol}" não existe em ${many.table}`);
    }
    // Matviews citadas em count/buckets/reverseCount existem e estão populadas?
    const revSql = l.reverseCount?.kind === "mv" ? l.reverseCount.sql : "";
    const sqlTexts = [l.count.kind === "mv" ? l.count.sql : "", l.buckets?.sql ?? "", revSql].join(" ");
    for (const mv of matviewsIn(sqlTexts)) {
      if (!mvs.has(mv)) problems.push(`link "${l.id}": matview "${mv}" não existe`);
      else if (!mvs.get(mv)) problems.push(`link "${l.id}": matview "${mv}" nunca foi populada (WITH NO DATA) — devolveria 0 em silêncio`);
    }
    // Estado efetivo: bloqueado declarado prevalece; senão volumetria decide.
    const oneN = counts[l.oneType] ?? 0;
    const manyN = counts[l.manyType] ?? 0;
    states[l.id] = l.state === "bloqueado" ? "bloqueado" : oneN === 0 || manyN === 0 ? "experimental" : (l.state ?? "ativo");
  }

  return { ok: problems.length === 0, problems, states, counts };
}
