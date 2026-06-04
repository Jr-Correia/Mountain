/**
 * Script de ingestão do catálogo INE em dois modos:
 *
 *   bun run apps/api/src/ingest-ine-catalog.ts harvest
 *     → faz fetch do catálogo XML completo (opc=2, ~10k indicadores),
 *       arquiva o raw e faz upsert em ine_catalog.
 *
 *   bun run apps/api/src/ingest-ine-catalog.ts wave [--limit=N] [--themes=a,b]
 *     → selecciona até N entradas pendentes (values_ingested_at IS NULL),
 *       filtra por temas se fornecidos, ingere os valores indicador a indicador.
 *
 * Ambos os modos: withLock + ingestion_runs + cacheInvalidateAll.
 */

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { harvestIneCatalog, ingestIneCatalogWave } from "./sources/ine/catalog";

// ── parsing de args ───────────────────────────────────────────────────────────

const [, , mode, ...rest] = process.argv;

function parseFlag(flag: string): string | undefined {
  const prefix = `--${flag}=`;
  return rest.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

// ── modo: harvest ─────────────────────────────────────────────────────────────

async function runHarvest() {
  // opc=3 (default, ~330 principais, fiável) | "full"/--opc=2 → catálogo completo (best-effort, lento)
  const full = rest.includes("full") || parseFlag("opc") === "2";
  const opc: 2 | 3 = full ? 2 : 3;
  const result = await withLock("ine:catalog:harvest", full ? 1800 : 900, async () => {
    const [run] = await sql`
      INSERT INTO ingestion_runs (source) VALUES (${`INE-catálogo:harvest:opc${opc}`}) RETURNING id
    `;
    try {
      const { catalogued } = await harvestIneCatalog({ opc });

      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(),
            records_seen = ${catalogued},
            records_upserted = ${catalogued},
            status = 'done'
        WHERE id = ${run.id}
      `;

      await cacheInvalidateAll();
      console.log(`[INE-catálogo:harvest] concluído — ${catalogued} indicadores no catálogo`);
      return { catalogued };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(),
            status = 'error',
            error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}
      `;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[INE-catálogo:harvest] outra execução a decorrer — ignorada");
  }
  return result;
}

// ── modo: wave ────────────────────────────────────────────────────────────────

async function runWave() {
  const limitStr = parseFlag("limit");
  const themesStr = parseFlag("themes");

  const limit = limitStr ? Number(limitStr) : 200;
  const themes = themesStr ? themesStr.split(",").map((t) => t.trim()).filter(Boolean) : undefined;

  console.log(
    `[INE-catálogo:wave] limit=${limit}${themes ? ` themes=${themes.join(",")}` : ""}`,
  );

  const result = await withLock("ine:catalog:wave", 3600, async () => {
    const [run] = await sql`
      INSERT INTO ingestion_runs (source) VALUES ('INE-catálogo:wave') RETURNING id
    `;
    try {
      const { indicators, values } = await ingestIneCatalogWave({ limit, themes });

      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(),
            records_seen = ${values},
            records_upserted = ${values},
            status = 'done'
        WHERE id = ${run.id}
      `;

      await cacheInvalidateAll();
      console.log(
        `[INE-catálogo:wave] concluído — ${indicators} indicadores, ${values} valores`,
      );
      return { indicators, values };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(),
            status = 'error',
            error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}
      `;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[INE-catálogo:wave] outra execução a decorrer — ignorada");
  }
  return result;
}

// ── entry point ───────────────────────────────────────────────────────────────

if (import.meta.main) {
  if (mode === "harvest") {
    await runHarvest();
  } else if (mode === "wave") {
    await runWave();
  } else {
    console.error(
      `Uso: bun run ingest-ine-catalog.ts <harvest|wave> [--limit=N] [--themes=a,b]`,
    );
    process.exit(1);
  }
  await sql.end();
}
