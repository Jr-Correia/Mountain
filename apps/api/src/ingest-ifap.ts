// Ingestão de pagamentos FEAGA/FEADER (PAC) por beneficiário — IFAP.
// Fonte: https://apj13.ifap.pt/idigital.consultarFundos/pub/procurar.xhtml
//        (motor de pesquisa público "Pagamentos efetuados aos beneficiários
//         do FEAGA e do FEADER"). Reutiliza a tabela eu_grants (programme PAC-*).
//
// ⚠️ RETENÇÃO ~2 ANOS na fonte — ingestão urgente.
// Lock: "ingest:ifap" (3600 s) — evita runs paralelas.
//
// Variáveis de ambiente:
//   IFAP_YEARS      — lista de anos CSV (ex.: "2024,2025"); default = [ano-1, ano-2]
//   IFAP_DISTRITOS  — lista de códigos de distrito CSV (ex.: "01,11"); default = nacional
//   IFAP_MAX_SLICES — limite de slices (proteção); default = sem limite

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestIfap, type IngestIfapOptions } from "./sources/ifap/connector";

export async function runIfapIngest(opts: IngestIfapOptions = {}) {
  const result = await withLock("ingest:ifap", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('ifap') RETURNING id`;
    try {
      const { grants, slices, pagesSeen } = await ingestIfap(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${pagesSeen},
            records_upserted = ${grants},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[ifap] ingestion_runs #${run.id}: ${slices} slices, ${pagesSeen} linhas vistas, ${grants} grants upsertados`,
      );
      return { grants, slices, pagesSeen };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[ifap] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

function parseCsvNums(v: string | undefined): number[] | undefined {
  if (!v) return undefined;
  const arr = v.split(",").map((s) => parseInt(s.trim(), 10)).filter((n) => Number.isFinite(n));
  return arr.length > 0 ? arr : undefined;
}

function parseCsvStrs(v: string | undefined): string[] | undefined {
  if (!v) return undefined;
  const arr = v.split(",").map((s) => s.trim()).filter(Boolean);
  return arr.length > 0 ? arr : undefined;
}

if (import.meta.main) {
  const years = parseCsvNums(process.env.IFAP_YEARS);
  const distritos = parseCsvStrs(process.env.IFAP_DISTRITOS);
  const maxSlices = process.env.IFAP_MAX_SLICES
    ? parseInt(process.env.IFAP_MAX_SLICES, 10)
    : undefined;

  console.log(
    `a ingerir pagamentos FEAGA/FEADER (IFAP) — years=${years?.join(",") ?? "default(2)"}, ` +
      `distritos=${distritos?.join(",") ?? "nacional"}…`,
  );
  const res = await runIfapIngest({ years, distritos, maxSlices });
  console.log("ifap concluído", res);
  await sql.end();
}
