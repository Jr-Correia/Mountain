import { sql } from "../db/client";
import type { Signal } from "../analysis/signals";
import { getSignals } from "../analysis/signals";
import { getLeads } from "../analysis/leads";
import { listDiscoveries } from "../repo/hypothesis-pairs";
import { listMuniCrosswalk } from "../repo/muni-crosswalk";
import { cachedNs, ANALYSIS_TTL } from "../cache";
import { compareQueueItems } from "./score";
import { MAVEN_CONTRACT_VERSION } from "./contract-version";
import {
  discoveryToQueueItem,
  hypothesisPairToDiscoveryLite,
  leadToQueueItem,
  signalToQueueItem,
} from "./normalize";
import type {
  QueueGeoBucket,
  QueueItem,
  QueueListResponse,
  QueueSummary,
} from "./types";
import { QUEUE_ID_PREFIX } from "./types";

export interface GetQueueOpts {
  kind?: string;
  severity?: string;
  geocod?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  cursor?: string;
}

interface PubRange {
  min: string;
  max: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseIsoDateParam(value?: string): string | undefined {
  if (!value || !ISO_DATE_RE.test(value)) return undefined;
  return value;
}

function pubRangeOverlaps(range: PubRange | null, dateFrom?: string, dateTo?: string): boolean {
  if (!range) return false;
  if (dateFrom && range.max < dateFrom) return false;
  if (dateTo && range.min > dateTo) return false;
  return true;
}

/** Batch lookup min/max publication_date for signal queue items (contractIds or authority/contractor). */
async function batchSignalPublicationRanges(
  signalItems: QueueItem[],
): Promise<Map<string, PubRange | null>> {
  const allIds = new Set<string>();
  const pairKeys = new Set<string>();
  const authOnly = new Set<string>();
  const specs = new Map<string, { ids: string[]; pairKey: string | null; authOnly: string | null }>();

  for (const item of signalItems) {
    const s = item.payload as Signal | undefined;
    if (!s) {
      specs.set(item.id, { ids: [], pairKey: null, authOnly: null });
      continue;
    }
    const ids = s.contractIds ?? [];
    let pairKey: string | null = null;
    let auth: string | null = null;
    if (ids.length > 0) {
      for (const id of ids) allIds.add(id);
    } else if (s.authority) {
      if (s.contractor) {
        pairKey = `${s.authority}\0${s.contractor}`;
        pairKeys.add(pairKey);
      } else {
        auth = s.authority;
        authOnly.add(s.authority);
      }
    }
    specs.set(item.id, { ids: [...ids], pairKey, authOnly: auth });
  }

  const rangeByContractId = new Map<string, string>();
  if (allIds.size > 0) {
    const rows = await sql`
      SELECT id::text, publication_date::date::text AS d
      FROM contracts
      WHERE id = ANY(${[...allIds]}) AND publication_date IS NOT NULL`;
    for (const r of rows as { id: string; d: string }[]) rangeByContractId.set(r.id, r.d);
  }

  const rangeByPair = new Map<string, PubRange>();
  if (pairKeys.size > 0) {
    const auths = [...new Set([...pairKeys].map((k) => k.split("\0")[0]!))];
    const contractors = [...new Set([...pairKeys].map((k) => k.split("\0")[1]!))];
    const rows = await sql`
      SELECT contracting_authority AS a, contractor AS c,
        min(publication_date)::date::text AS min_d,
        max(publication_date)::date::text AS max_d
      FROM contracts
      WHERE contracting_authority = ANY(${auths})
        AND contractor = ANY(${contractors})
        AND publication_date IS NOT NULL
      GROUP BY 1, 2`;
    for (const r of rows as { a: string; c: string; min_d: string; max_d: string }[]) {
      const k = `${r.a}\0${r.c}`;
      if (pairKeys.has(k)) rangeByPair.set(k, { min: r.min_d, max: r.max_d });
    }
  }

  const rangeByAuth = new Map<string, PubRange>();
  if (authOnly.size > 0) {
    const rows = await sql`
      SELECT contracting_authority AS a,
        min(publication_date)::date::text AS min_d,
        max(publication_date)::date::text AS max_d
      FROM contracts
      WHERE contracting_authority = ANY(${[...authOnly]}) AND publication_date IS NOT NULL
      GROUP BY 1`;
    for (const r of rows as { a: string; min_d: string; max_d: string }[]) {
      rangeByAuth.set(r.a, { min: r.min_d, max: r.max_d });
    }
  }

  const result = new Map<string, PubRange | null>();
  for (const [itemId, spec] of specs) {
    if (spec.ids.length > 0) {
      const dates = spec.ids.map((id) => rangeByContractId.get(id)).filter(Boolean) as string[];
      if (dates.length === 0) {
        result.set(itemId, null);
        continue;
      }
      result.set(itemId, {
        min: dates.reduce((a, b) => (a < b ? a : b)),
        max: dates.reduce((a, b) => (a > b ? a : b)),
      });
    } else if (spec.pairKey) {
      result.set(itemId, rangeByPair.get(spec.pairKey) ?? null);
    } else if (spec.authOnly) {
      result.set(itemId, rangeByAuth.get(spec.authOnly) ?? null);
    } else {
      result.set(itemId, null);
    }
  }
  return result;
}

export async function filterQueueItemsByDate(
  items: QueueItem[],
  dateFrom?: string,
  dateTo?: string,
): Promise<QueueItem[]> {
  if (!dateFrom && !dateTo) return items;

  const signalItems = items.filter((i) => i.kind === "signal");
  const ranges = await batchSignalPublicationRanges(signalItems);

  return items.filter((item) => {
    if (item.kind === "lead" || item.kind === "discovery") return true;
    return pubRangeOverlaps(ranges.get(item.id) ?? null, dateFrom, dateTo);
  });
}

interface QueueCursor {
  score: number;
  id: string;
}

function encodeCursor(score: number, id: string): string {
  return Buffer.from(JSON.stringify({ score, id } satisfies QueueCursor)).toString("base64url");
}

function decodeCursor(cursor: string): QueueCursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as QueueCursor;
    if (typeof parsed.score === "number" && typeof parsed.id === "string") return parsed;
  } catch {
    /* invalid cursor */
  }
  return null;
}

function isAfterCursor(item: QueueItem, cursor: QueueCursor): boolean {
  if (item.score < cursor.score) return true;
  if (item.score > cursor.score) return false;
  return item.id.localeCompare(cursor.id) > 0;
}

export function filterQueueItems(
  items: QueueItem[],
  opts: Pick<GetQueueOpts, "kind" | "severity" | "geocod">,
): QueueItem[] {
  return items.filter((item) => {
    if (opts.kind && item.kind !== opts.kind) return false;
    if (opts.severity && item.severity !== opts.severity) return false;
    if (opts.geocod && item.geocod !== opts.geocod) return false;
    return true;
  });
}

export function paginateQueueItems(
  items: QueueItem[],
  limit: number,
  cursor?: string,
): { page: QueueItem[]; nextCursor?: string; total: number } {
  let list = items;
  if (cursor) {
    const decoded = decodeCursor(cursor);
    if (decoded) list = list.filter((item) => isAfterCursor(item, decoded));
  }
  const total = list.length;
  const page = list.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor =
    page.length === limit && page.length < total && last
      ? encodeCursor(last.score, last.id)
      : undefined;
  return { page, nextCursor, total };
}

async function getCachedQueueItems(): Promise<QueueItem[]> {
  return cachedNs("queue", "items", ANALYSIS_TTL, buildQueueItems);
}

export async function buildQueueItems(): Promise<QueueItem[]> {
  const [signals, leads, discoveries] = await Promise.all([
    getSignals(),
    getLeads(),
    listDiscoveries(200),
  ]);

  const items: QueueItem[] = [
    ...signals.map(signalToQueueItem),
    ...leads.map(leadToQueueItem),
    ...discoveries.map((row) => discoveryToQueueItem(hypothesisPairToDiscoveryLite(row))),
  ];

  return items.sort(compareQueueItems);
}

export async function getQueue(opts: GetQueueOpts = {}): Promise<QueueListResponse> {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 200);
  const dateFrom = parseIsoDateParam(opts.dateFrom);
  const dateTo = parseIsoDateParam(opts.dateTo);
  const cacheKey = `list:${opts.kind ?? ""}:${opts.severity ?? ""}:${opts.geocod ?? ""}:${dateFrom ?? ""}:${dateTo ?? ""}:${limit}:${opts.cursor ?? ""}`;

  return cachedNs("queue", cacheKey, ANALYSIS_TTL, async () => {
    const all = await getCachedQueueItems();
    let filtered = filterQueueItems(all, opts);
    if (dateFrom || dateTo) {
      filtered = await filterQueueItemsByDate(filtered, dateFrom, dateTo);
    }
    const { page, nextCursor, total } = paginateQueueItems(filtered, limit, opts.cursor);
    const truncated = total > limit || Boolean(nextCursor);
    const dateFilterActive = Boolean(dateFrom || dateTo);

    return {
      items: page,
      meta: {
        total,
        truncated,
        refreshedAt: new Date().toISOString(),
        contractVersion: MAVEN_CONTRACT_VERSION,
        ...(dateFilterActive
          ? {
              dateFilterPartial: true,
              ...(dateFrom ? { dateFrom } : {}),
              ...(dateTo ? { dateTo } : {}),
            }
          : {}),
      },
      ...(nextCursor ? { nextCursor } : {}),
    };
  });
}

export async function getQueueItem(id: string): Promise<QueueItem | null> {
  const items = await getCachedQueueItems();
  const found = items.find((item) => item.id === id);
  if (found) return found;

  if (id.startsWith(QUEUE_ID_PREFIX.signal)) {
    const signals = await getSignals();
    const hit = signals.find((s) => `signal:${s.type}:${s.id}` === id);
    return hit ? signalToQueueItem(hit) : null;
  }

  if (id.startsWith(QUEUE_ID_PREFIX.lead)) {
    const leads = await getLeads();
    const hit = leads.find((l) => `lead:${l.kind}:${l.id}` === id);
    return hit ? leadToQueueItem(hit) : null;
  }

  if (id.startsWith(QUEUE_ID_PREFIX.discovery)) {
    const discId = id.slice(QUEUE_ID_PREFIX.discovery.length);
    const rows = await listDiscoveries(500);
    const row = rows.find((r) => r.id === discId);
    return row ? discoveryToQueueItem(hypothesisPairToDiscoveryLite(row)) : null;
  }

  return null;
}

export async function getQueueSummary(): Promise<QueueSummary> {
  return cachedNs("queue", "summary", ANALYSIS_TTL, async () => {
    const items = await getCachedQueueItems();
    const byKind = { signal: 0, lead: 0, discovery: 0 };
    const bySeverity = { alto: 0, medio: 0, baixo: 0 };
    let topScore = 0;

    for (const item of items) {
      byKind[item.kind]++;
      bySeverity[item.severity]++;
      if (item.score > topScore) topScore = item.score;
    }

    return {
      total: items.length,
      byKind,
      bySeverity,
      topScore,
      refreshedAt: new Date().toISOString(),
    };
  });
}

export async function getQueueGeo(): Promise<QueueGeoBucket[]> {
  return cachedNs("queue", "geo", ANALYSIS_TTL, async () => {
    const [items, munis] = await Promise.all([
      getCachedQueueItems(),
      cachedNs("queue", "muni-labels", ANALYSIS_TTL, listMuniCrosswalk),
    ]);

    const labelByGeocod = new Map(munis.map((m) => [m.geocod, m.municipio]));
    const buckets = new Map<string, { count: number; totalScore: number }>();

    for (const item of items) {
      if (!item.geocod) continue;
      const prev = buckets.get(item.geocod) ?? { count: 0, totalScore: 0 };
      buckets.set(item.geocod, {
        count: prev.count + 1,
        totalScore: prev.totalScore + item.score,
      });
    }

    return [...buckets.entries()]
      .map(([geocod, stats]) => ({
        geocod,
        label: labelByGeocod.get(geocod) ?? geocod,
        count: stats.count,
        totalScore: stats.totalScore,
      }))
      .sort((a, b) => b.totalScore - a.totalScore || a.geocod.localeCompare(b.geocod));
  });
}
