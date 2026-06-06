// Ingestão de indicadores estatísticos (séries temporais) das fontes abertas:
// INE + Eurostat + BPstat. Lock próprio (não colide com contratos/entidades),
// allSettled (uma fonte que falhe não derruba as outras), invalida cache no fim.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestINE } from "./sources/ine/connector";
import { ingestEurostat } from "./sources/eurostat/connector";
import { ingestBpstat } from "./sources/bpstat/connector";
import { ingestTransparencia } from "./sources/transparencia/connector";
import { ingestMunicipios } from "./sources/municipios-open/connector";
import { ingestTransparenciaSns } from "./sources/transparencia-sns/connector";
import { ingestSicoEvm } from "./sources/sico-evm/connector";
import { ingestSiej } from "./sources/siej/connector";

export async function runIndicatorsIngest() {
  const result = await withLock("ingest:indicators", 1800, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('indicators') RETURNING id`;
    const tally = { indicators: 0, values: 0 };
    try {
      const results = await Promise.allSettled([ingestINE(), ingestEurostat(), ingestBpstat(), ingestTransparencia(), ingestMunicipios(), ingestTransparenciaSns(), ingestSicoEvm(), ingestSiej()]);
      const names = ["INE", "Eurostat", "BPstat", "Transparência", "Municípios", "SNS", "SICO-eVM", "SIEJ"];
      results.forEach((r, i) => {
        if (r.status === "fulfilled") {
          tally.indicators += r.value.indicators;
          tally.values += r.value.values;
          console.log(`${names[i]}: ${r.value.indicators} indicadores, ${r.value.values} valores`);
        } else {
          console.error(`${names[i]} falhou:`, (r.reason as any)?.message ?? r.reason);
        }
      });
      await sql`UPDATE ingestion_runs SET finished_at = now(), records_seen = ${tally.values},
        records_upserted = ${tally.values}, status = 'done' WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      return tally;
    } catch (e: any) {
      await sql`UPDATE ingestion_runs SET finished_at = now(), status = 'error',
        error = ${String(e?.message ?? e)} WHERE id = ${run.id}`;
      throw e;
    }
  });
  if (result === null) {
    console.warn("ingestão de indicadores já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir indicadores (INE + Eurostat + BPstat + Transparência + Municípios + SNS + SICO-eVM + SIEJ)…");
  const res = await runIndicatorsIngest();
  console.log("indicadores concluídos", res);
  await sql.end();
}
