// Ingestão do "Registo de Interesses dos Deputados" (Assembleia da República).
// Fonte: parlamento.pt → Dados Abertos → Registo Biográfico → RegistoInteressesXX_json.txt.
// Núcleo do conflito de interesses: cargos, participações sociais, atividades,
// apoios e outras situações declaradas pelos Deputados. Ver data-catalog.md.
//
// Lock: "ingest:interesses" (3600 s) — evita runs paralelas.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestRegistoInteresses } from "./sources/registo-interesses/connector";

export async function runRegistoInteressesIngest(
  opts: { legislaturas?: string[] } = {},
) {
  const result = await withLock("ingest:interesses", 3600, async () => {
    const [run] = await sql`
      INSERT INTO ingestion_runs (source) VALUES ('registo-interesses') RETURNING id`;
    try {
      const r = await ingestRegistoInteresses(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${r.rows},
            records_upserted = ${r.rows},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[registo-interesses] ingestion_runs #${run.id}: ` +
        `${r.legislaturasProcessed} legislaturas, ${r.rows} interesses ` +
        `(${JSON.stringify(r.byLegislatura)})`,
      );
      return r;
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[registo-interesses] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  const legsEnv = process.env.LEGISLATURAS;
  const legislaturas = legsEnv ? legsEnv.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
  console.log(
    `a ingerir Registo de Interesses dos Deputados` +
    (legislaturas ? ` (legislaturas: ${legislaturas.join(", ")})` : " (todas as legislaturas)") +
    "…",
  );
  const res = await runRegistoInteressesIngest({ legislaturas });
  console.log("registo-interesses concluído", res);
  await sql.end();
}
