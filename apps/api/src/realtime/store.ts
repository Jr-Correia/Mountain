import { sql } from "../db/client";
import { redis as bunRedis } from "bun";
import type { EventRecord } from "./types";

const RECENT_KEY = "events:recent";
const COUNTS_KEY = "events:counts";
const RECENT_MAX = 200;

const useRedis = !!process.env.REDIS_URL;
let redisLive = useRedis;

export async function upsertEvents(rows: EventRecord[]): Promise<number> {
  let n = 0;
  const inserted: EventRecord[] = [];
  for (const e of rows) {
    if (!e.id) continue;
    await sql`
      INSERT INTO events (id, source, type, title, description, severity, lat, lng, region, occurred_at, url, raw)
      VALUES (${e.id}, ${e.source}, ${e.type}, ${e.title}, ${e.description}, ${e.severity},
        ${e.lat}, ${e.lng}, ${e.region}, ${e.occurredAt}, ${e.url}, ${sql.json(e.raw as any)})
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title, description = EXCLUDED.description, severity = EXCLUDED.severity,
        occurred_at = EXCLUDED.occurred_at, region = EXCLUDED.region, raw = EXCLUDED.raw, ingested_at = now()`;
    n++;
    if (e.occurredAt) inserted.push(e);
  }

  // Actualiza Redis com os novos eventos (degradação silenciosa se indisponível)
  if (redisLive && inserted.length > 0) {
    try {
      for (const e of inserted) {
        await bunRedis.send("LPUSH", [RECENT_KEY, JSON.stringify(e)]);
      }
      await bunRedis.send("LTRIM", [RECENT_KEY, "0", String(RECENT_MAX - 1)]);
      // Recalcula contagens por tipo via HINCRBY para os novos eventos
      for (const e of inserted) {
        await bunRedis.send("HINCRBY", [COUNTS_KEY, e.type, "1"]);
      }
    } catch {
      redisLive = false; // degrada silenciosamente
    }
  }

  return n;
}

function toISO(v: any): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
}
function mapRow(r: any): EventRecord {
  return {
    id: r.id, source: r.source, type: r.type, title: r.title, description: r.description,
    severity: r.severity, lat: r.lat, lng: r.lng, region: r.region,
    occurredAt: toISO(r.occurred_at), url: r.url, raw: r.raw,
  };
}

export interface EventFilters { type?: string; from?: string; to?: string; limit?: number; }

export async function listEvents(f: EventFilters = {}): Promise<EventRecord[]> {
  const conds: any[] = [];
  if (f.type) conds.push(sql`type = ${f.type}`);
  if (f.from) conds.push(sql`occurred_at >= ${f.from}`);
  if (f.to) conds.push(sql`occurred_at <= ${f.to}`);
  let where = sql``;
  if (conds.length) { let w = conds[0]; for (let i = 1; i < conds.length; i++) w = sql`${w} AND ${conds[i]}`; where = sql`WHERE ${w}`; }
  const limit = Math.min(f.limit ?? 100, 500);
  const rows = await sql`SELECT * FROM events ${where} ORDER BY occurred_at DESC NULLS LAST LIMIT ${limit}`;
  return rows.map(mapRow);
}

export async function eventStats() {
  return sql`SELECT type, count(*)::int AS count, max(occurred_at) AS latest FROM events GROUP BY type ORDER BY count DESC`;
}

/** Feed em tempo-real: lê do Redis (LRANGE), sem tocar no Postgres.
 *  Fallback automático para listEvents se o Redis estiver indisponível. */
export async function liveFeed(limit = 50): Promise<EventRecord[]> {
  const n = Math.min(Math.max(1, limit), RECENT_MAX);
  if (redisLive) {
    try {
      const raw = (await bunRedis.send("LRANGE", [RECENT_KEY, "0", String(n - 1)])) as unknown[];
      if (Array.isArray(raw) && raw.length > 0) {
        const out: EventRecord[] = [];
        for (const item of raw) {
          try {
            const parsed = JSON.parse(typeof item === "string" ? item : JSON.stringify(item));
            if (parsed && typeof parsed === "object" && parsed.id) out.push(parsed as EventRecord);
          } catch { /* registo corrompido — ignora */ }
        }
        if (out.length > 0) return out;
      }
    } catch {
      redisLive = false;
    }
  }
  // Fallback: Postgres
  return listEvents({ limit: n });
}
