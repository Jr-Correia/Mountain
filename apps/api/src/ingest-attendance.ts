// Ingestão de "Presenças às Reuniões Plenárias" (Assembleia da República).
// Fonte: parlamento.pt — registo de presenças/faltas dos deputados em plenário.
// Liga DEPUTADO ↔ REUNIÃO ↔ ESTADO → métricas de absentismo por pessoa e partido.
//
// O conetor descarrega o índice de reuniões + o detalhe de cada sessão (HTML),
// arquiva os bytes crus e faz o parse. Lock: "ingest:attendance" (3600 s).
//
// Uso: bun run apps/api/src/ingest-attendance.ts [maxSessions]

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestParliamentaryAttendance } from "./sources/parlamento-presencas/connector";

export async function runAttendanceIngest(opts: { maxSessions?: number } = {}) {
  const result = await withLock("ingest:attendance", 3600, async () => {
    const [run] = await sql`
      INSERT INTO ingestion_runs (source) VALUES ('parliamentary_attendance') RETURNING id`;
    try {
      const r = await ingestParliamentaryAttendance(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${r.sessionsParsed},
            records_upserted = ${r.rows},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[attendance] ingestion_runs #${run.id}: ` +
        `${r.sessions} sessões descobertas, ${r.sessionsParsed} parseadas, ` +
        `${r.rows} presenças upserted`,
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
    console.warn("[attendance] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  const maxSessions = process.argv[2] ? Number(process.argv[2]) : undefined;
  console.log("a ingerir Presenças às Reuniões Plenárias (parlamento.pt)…");
  const res = await runAttendanceIngest({ maxSessions });
  console.log("attendance concluído", res);
  await sql.end();
}
