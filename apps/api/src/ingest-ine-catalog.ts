/**
 * Script de ingestão do catálogo INE em dois modos:
 *
 *   bun run apps/api/src/ingest-ine-catalog.ts harvest
 *     → faz fetch do catálogo XML completo (opc=2, ~10k indicadores),
 *       arquiva o raw e faz upsert em ine_catalog.
 *
 *   bun run apps/api/src/ingest-ine-catalog.ts wave [--limit=N] [--themes=a,b] [--shard=K/I] [--continuous]
 *     → selecciona até N entradas pendentes (values_ingested_at IS NULL),
 *       filtra por temas se fornecidos, ingere os valores indicador a indicador.
 *     → --shard=K/I drena apenas a fatia determinística I de K (workers paralelos
 *       disjuntos): mod(abs(hashtext(varcd)), K) = I.
 *     → --continuous corre vagas em loop até a fatia ficar vazia.
 *
 * Ambos os modos: withLock + ingestion_runs + cacheInvalidateAll.
 */

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { harvestIneCatalog, ingestIneCatalogWave } from "./sources/ine/catalog";
import { countCatalogPending } from "./repo/ine-catalog";

// ── parsing de args ───────────────────────────────────────────────────────────

const [, , mode, ...rest] = process.argv;

function parseFlag(flag: string): string | undefined {
  const prefix = `--${flag}=`;
  return rest.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

/**
 * Parseia `--shard=K/I` → { k, i }. Valida 0 <= i < k e k >= 1.
 * Devolve undefined se a flag estiver ausente; lança em valores inválidos.
 */
function parseShard(): { k: number; i: number } | undefined {
  const raw = parseFlag("shard");
  if (!raw) return undefined;

  const m = /^(\d+)\/(\d+)$/.exec(raw.trim());
  if (!m) {
    throw new Error(`--shard inválido: "${raw}" (esperado K/I, ex: --shard=6/0)`);
  }
  const k = Number(m[1]);
  const i = Number(m[2]);
  if (!Number.isInteger(k) || !Number.isInteger(i) || k < 1 || i < 0 || i >= k) {
    throw new Error(`--shard fora de limites: K=${k} I=${i} (exige K>=1 e 0<=I<K)`);
  }
  return { k, i };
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
  const shard = parseShard();
  const continuous = rest.includes("--continuous");

  const shardLabel = shard ? ` shard=${shard.k}/${shard.i}` : "";
  console.log(
    `[INE-catálogo:wave] limit=${limit}${themes ? ` themes=${themes.join(",")}` : ""}${shardLabel}${continuous ? " (contínuo)" : ""}`,
  );

  // Lock distinto por shard para permitir K workers em paralelo (locks disjuntos).
  const lockKey = shard ? `ine:catalog:wave:${shard.k}/${shard.i}` : "ine:catalog:wave";

  const result = await withLock(lockKey, 3600, async () => {
    const [run] = await sql`
      INSERT INTO ingestion_runs (source) VALUES (${`INE-catálogo:wave${shardLabel}`}) RETURNING id
    `;
    try {
      let totalIndicators = 0;
      let totalValues = 0;

      if (continuous) {
        // Corre vagas até a fatia (shard/temas) ficar vazia.
        let wave = 0;
        for (;;) {
          wave++;
          const { indicators, values } = await ingestIneCatalogWave({ limit, themes, shard });
          totalIndicators += indicators;
          totalValues += values;

          const pending = await countCatalogPending({ themes, shard });
          console.log(
            `[INE-catálogo:wave] vaga ${wave}${shardLabel}: +${indicators} ind, +${values} val — restam ${pending} | acumulado ${totalIndicators} ind, ${totalValues} val`,
          );

          if (pending === 0) break;
          // Salvaguarda: se uma vaga não progride (só falhas a deixar NULL),
          // pára para evitar loop infinito sobre os mesmos indicadores.
          if (indicators === 0) {
            console.warn(
              `[INE-catálogo:wave]${shardLabel} vaga sem progresso (${pending} pendentes persistem) — a parar`,
            );
            break;
          }
        }
      } else {
        const { indicators, values } = await ingestIneCatalogWave({ limit, themes, shard });
        totalIndicators = indicators;
        totalValues = values;
      }

      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(),
            records_seen = ${totalValues},
            records_upserted = ${totalValues},
            status = 'done'
        WHERE id = ${run.id}
      `;

      await cacheInvalidateAll();
      console.log(
        `[INE-catálogo:wave] concluído${shardLabel} — ${totalIndicators} indicadores, ${totalValues} valores`,
      );
      return { indicators: totalIndicators, values: totalValues };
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
    console.warn(`[INE-catálogo:wave]${shardLabel} outra execução a decorrer — ignorada`);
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
      `Uso: bun run ingest-ine-catalog.ts <harvest|wave> [--limit=N] [--themes=a,b] [--shard=K/I] [--continuous]`,
    );
    process.exit(1);
  }
  await sql.end();
}
