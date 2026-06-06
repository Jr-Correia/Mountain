/**
 * Upsert de áreas ardidas (ICNF) na tabela `events`, incluindo as colunas de
 * hazards (007_hazards.sql): historic, metric_value, metric_unit, municipality,
 * district. O store genérico (realtime/store.upsertEvents) só escreve as colunas
 * de tempo-real e NÃO preenche estas — por isso os conectores históricos com
 * métrica (área ardida, magnitude, etc.) usam este repo dedicado.
 *
 * Idempotente via ON CONFLICT (id) DO UPDATE. Dedup por id dentro do lote.
 */

import { sql } from "../db/client";
import type { EventBurnRecord } from "../sources/icnf/parse";

const CHUNK = 500;

export async function upsertBurnEvents(rows: EventBurnRecord[]): Promise<number> {
  if (rows.length === 0) return 0;

  // Dedup por id (o último vence) — tolera sobreposições entre camadas/anos.
  const byId = new Map<string, EventBurnRecord>();
  for (const r of rows) {
    if (r.id) byId.set(r.id, r);
  }
  const batch = [...byId.values()];

  let n = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const slice = batch.slice(i, i + CHUNK);
    for (const e of slice) {
      await sql`
        INSERT INTO events (
          id, source, type, title, description, severity,
          lat, lng, region, district, municipality,
          occurred_at, url, raw,
          metric_value, metric_unit, historic
        ) VALUES (
          ${e.id}, ${e.source}, ${e.type}, ${e.title}, ${e.description}, ${e.severity},
          ${e.lat}, ${e.lng}, ${e.region}, ${e.district}, ${e.municipality},
          ${e.occurredAt}, ${e.url}, ${sql.json(e.raw as any)},
          ${e.metricValue}, ${e.metricUnit}, ${e.historic}
        )
        ON CONFLICT (id) DO UPDATE SET
          title        = EXCLUDED.title,
          description  = EXCLUDED.description,
          severity     = EXCLUDED.severity,
          lat          = EXCLUDED.lat,
          lng          = EXCLUDED.lng,
          region       = EXCLUDED.region,
          district     = EXCLUDED.district,
          municipality = EXCLUDED.municipality,
          occurred_at  = EXCLUDED.occurred_at,
          url          = EXCLUDED.url,
          raw          = EXCLUDED.raw,
          metric_value = EXCLUDED.metric_value,
          metric_unit  = EXCLUDED.metric_unit,
          historic     = EXCLUDED.historic,
          ingested_at  = now()`;
      n++;
    }
  }
  return n;
}

/** Conta áreas ardidas ICNF já ingeridas (events com a fonte do conector). */
export async function countBurnEvents(): Promise<number> {
  const [{ count }] = await sql`
    SELECT count(*)::int AS count FROM events WHERE source = 'icnf.areas_ardidas'`;
  return count as number;
}
