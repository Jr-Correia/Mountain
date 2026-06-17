/**
 * Repositório para a tabela ine_catalog.
 *
 * Operações:
 *  - upsertIneCatalog: bulk insert/update de entradas do catálogo INE.
 *  - selectCatalogForIngest: selecciona entradas pendentes (values_ingested_at IS NULL).
 *  - markCatalogIngested: regista que um indicador foi ingerido (contagem de valores).
 */

import { sql } from "../db/client";
import type { IneCatalogEntry } from "../sources/ine/catalog-parse";

// ── tipos exportados ──────────────────────────────────────────────────────────

export type { IneCatalogEntry };

export interface CatalogForIngest {
  varcd: string;
  theme: string | null;
  title: string | null;
}

/**
 * Shard determinístico para drenagem paralela.
 * `k` = número total de workers; `i` = índice deste worker (0..k-1).
 * A partição usa `mod(abs(hashtext(varcd)), k) = i`: hashtext é determinístico
 * por varcd, logo as k partições são disjuntas e completas.
 */
export interface CatalogShard {
  k: number;
  i: number;
}

export interface SelectCatalogOpts {
  themes?: string[];
  limit: number;
  shard?: CatalogShard;
}

// ── escrita ───────────────────────────────────────────────────────────────────

/**
 * Insere ou actualiza entradas do catálogo.
 * Em conflito: actualiza todos os campos de metadados excepto
 * values_ingested_at e value_count (preservados).
 * Devolve o número de linhas processadas.
 */
export async function upsertIneCatalog(entries: IneCatalogEntry[]): Promise<number> {
  if (entries.length === 0) return 0;

  const CHUNK = 500;
  let n = 0;

  for (let i = 0; i < entries.length; i += CHUNK) {
    const slice = entries.slice(i, i + CHUNK);
    const rows = slice.map((e) => ({
      varcd: e.varcd,
      theme: e.theme ?? null,
      subtheme: e.subtheme ?? null,
      title: e.title ?? null,
      geo_level: e.geoLevel ?? null,
      periodicity: e.periodicity ?? null,
      last_period: e.lastPeriod ?? null,
      updated_date: e.updatedDate ?? null,
      json_dataset_url: e.jsonDatasetUrl ?? null,
      raw: sql.json(e.raw as Record<string, unknown>),
      harvested_at: new Date(),
    }));

    await sql`
      INSERT INTO ine_catalog ${sql(rows)}
      ON CONFLICT (varcd) DO UPDATE SET
        theme             = EXCLUDED.theme,
        subtheme          = EXCLUDED.subtheme,
        title             = EXCLUDED.title,
        geo_level         = EXCLUDED.geo_level,
        periodicity       = EXCLUDED.periodicity,
        last_period       = EXCLUDED.last_period,
        updated_date      = EXCLUDED.updated_date,
        json_dataset_url  = EXCLUDED.json_dataset_url,
        raw               = EXCLUDED.raw,
        harvested_at      = EXCLUDED.harvested_at
      -- values_ingested_at e value_count NÃO são actualizados: preservados
    `;
    n += slice.length;
  }

  return n;
}

// ── leitura ───────────────────────────────────────────────────────────────────

/**
 * Devolve entradas pendentes de ingestão (values_ingested_at IS NULL).
 * Filtra opcionalmente por tema(s) e/ou por shard determinístico; limita o
 * número de resultados.
 *
 * O shard usa `mod(abs(hashtext(varcd)), k) = i` — disjunto e completo entre
 * os k workers, permitindo drenagem paralela sem sobreposição.
 */
export async function selectCatalogForIngest(
  opts: SelectCatalogOpts,
): Promise<CatalogForIngest[]> {
  const { themes, limit, shard } = opts;

  const hasThemes = !!themes && themes.length > 0;
  const themeCond = hasThemes
    ? sql`AND theme = ANY(${sql.array(themes!)})`
    : sql``;
  const shardCond = shard
    ? sql`AND mod(abs(hashtext(varcd)::bigint), ${shard.k}) = ${shard.i}`
    : sql``;

  return sql<CatalogForIngest[]>`
    SELECT varcd, theme, title
    FROM ine_catalog
    WHERE values_ingested_at IS NULL
      ${themeCond}
      ${shardCond}
    ORDER BY varcd
    LIMIT ${limit}
  `;
}

/**
 * Conta os indicadores pendentes (values_ingested_at IS NULL) que correspondem
 * aos mesmos filtros de tema/shard. Útil para o modo contínuo: o loop pára
 * quando a fatia do worker fica vazia.
 */
export async function countCatalogPending(
  opts: { themes?: string[]; shard?: CatalogShard } = {},
): Promise<number> {
  const { themes, shard } = opts;

  const hasThemes = !!themes && themes.length > 0;
  const themeCond = hasThemes
    ? sql`AND theme = ANY(${sql.array(themes!)})`
    : sql``;
  const shardCond = shard
    ? sql`AND mod(abs(hashtext(varcd)::bigint), ${shard.k}) = ${shard.i}`
    : sql``;

  const [row] = await sql<{ count: string }[]>`
    SELECT count(*)::int AS count
    FROM ine_catalog
    WHERE values_ingested_at IS NULL
      ${themeCond}
      ${shardCond}
  `;
  return Number(row?.count ?? 0);
}

// ── marcação de ingestão ──────────────────────────────────────────────────────

/**
 * Regista que um indicador foi ingerido com sucesso.
 * Actualiza values_ingested_at e value_count.
 */
export async function markCatalogIngested(
  varcd: string,
  valueCount: number,
): Promise<void> {
  await sql`
    UPDATE ine_catalog
    SET values_ingested_at = now(),
        value_count        = ${valueCount},
        needs_full_history_reingest = false
    WHERE varcd = ${varcd}
  `;
}

/** Marca série INE para re-ingestão multi-ano (stale / reset). */
export async function markCatalogNeedsReingest(varcd: string): Promise<void> {
  await sql`
    UPDATE ine_catalog
    SET needs_full_history_reingest = true
    WHERE varcd = ${varcd}
  `;
}
