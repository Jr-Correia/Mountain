// Ingestão das Áreas Ardidas do ICNF (Instituto da Conservação da Natureza e
// Florestas) → tabela `events` (incêndios históricos, área ardida em ha).
//
// Fonte: serviço WFS público https://si.icnf.pt/wfs/areas_ardidas, divulgado em
// dados.gov.pt (dataset "Áreas ardidas (desde 1975)"). Captura, por camada anual
// e histórica, o registo por incêndio (concelho, freguesia, datas, causa, área
// ardida ha). Arquiva o GeoJSON cru (source_files + data/raw) e faz upsert
// idempotente na tabela `events` com as colunas de hazards (historic,
// metric_value=ha, municipality, district).
//
// Lock: "ingest:icnf" (3600 s — os GeoJSON anuais são grandes). Registo em
// ingestion_runs.
//
// Variáveis de ambiente opcionais:
//   ICNF_FROM_YEAR / ICNF_TO_YEAR — limitar o intervalo de anos anuais.
//   ICNF_NO_AGGREGATE=1           — não ingerir as camadas históricas 1975-2008.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestIcnf, type IngestIcnfOptions } from "./sources/icnf/connector";

function envInt(name: string): number | undefined {
  const v = process.env[name];
  if (!v) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : undefined;
}

export async function runIcnfIngest() {
  const opts: IngestIcnfOptions = {
    fromYear: envInt("ICNF_FROM_YEAR"),
    toYear: envInt("ICNF_TO_YEAR"),
    includeAggregate: process.env.ICNF_NO_AGGREGATE !== "1",
  };

  const result = await withLock("ingest:icnf", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('icnf') RETURNING id`;
    try {
      const r = await ingestIcnf(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${r.fires},
            records_upserted = ${r.rows},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[icnf] ingestion_runs #${run.id}: ${r.layers} camadas, ` +
        `${r.filesArchived} snapshots, ${r.fires} áreas ardidas, ${r.rows} upsertadas`,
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
    console.warn("[icnf] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir Áreas Ardidas do ICNF (incêndios históricos)…");
  const res = await runIcnfIngest();
  console.log("icnf concluído", res);
  await sql.end();
}
