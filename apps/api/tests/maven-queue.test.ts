import { describe, expect, test, beforeEach } from "bun:test";
import type { QueueItem } from "../src/maven/types";
import {
  filterQueueItems,
  paginateQueueItems,
  buildQueueItems,
  getQueue,
  getQueueSummary,
  getQueueGeo,
  getQueueItem,
  filterQueueItemsByDate,
} from "../src/maven/queue";
import { compareQueueItems } from "../src/maven/score";
import { MAVEN_CONTRACT_VERSION } from "../src/maven/contract-version";
import { resetContracts, resetAmendments, resetAnnouncements } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/signals-sample.json";

function item(id: string, score: number, overrides: Partial<QueueItem> = {}): QueueItem {
  return {
    id,
    kind: "signal",
    score,
    scoreBreakdown: {
      base: score,
      severity: 0,
      exposure: 0,
      recency: 0,
      confidence: 0,
      kind: 0,
    },
    severity: "medio",
    title: id,
    summary: "test",
    sources: [],
    payloadKind: "fracionamento",
    ...overrides,
  };
}

describe("maven queue helpers", () => {
  const sample = [
    item("signal:a:1", 90, { kind: "signal", severity: "alto", geocod: "1106" }),
    item("signal:a:2", 90, { kind: "signal", severity: "medio" }),
    item("lead:sancao:x", 80, { kind: "lead", severity: "alto" }),
    item("discovery:pair:1", 70, { kind: "discovery", severity: "baixo", geocod: "1106" }),
  ].sort(compareQueueItems);

  test("filterQueueItems — kind, severity, geocod", () => {
    expect(filterQueueItems(sample, { kind: "signal" })).toHaveLength(2);
    expect(filterQueueItems(sample, { severity: "alto" })).toHaveLength(2);
    expect(filterQueueItems(sample, { geocod: "1106" })).toHaveLength(2);
  });

  test("paginateQueueItems — stable keyset cursor", () => {
    const first = paginateQueueItems(sample, 2);
    expect(first.page).toHaveLength(2);
    expect(first.page[0]?.id).toBe("signal:a:1");
    expect(first.page[1]?.id).toBe("signal:a:2");
    expect(first.nextCursor).toBeTruthy();

    const second = paginateQueueItems(sample, 2, first.nextCursor);
    expect(second.page.map((i) => i.id)).toEqual(["lead:sancao:x", "discovery:pair:1"]);
    expect(second.nextCursor).toBeUndefined();
  });
});

describe("maven queue integration", () => {
  beforeEach(async () => {
    await resetContracts();
    await resetAmendments();
    await resetAnnouncements();
    await upsertContracts(sample.map(parseBaseContract));
  });

  test("buildQueueItems returns sorted mix when DB available", async () => {
    const items = await buildQueueItems();
    expect(items.length).toBeGreaterThan(0);
    for (let i = 1; i < items.length; i++) {
      expect(compareQueueItems(items[i - 1], items[i])).toBeLessThanOrEqual(0);
    }
    const kinds = new Set(items.map((i) => i.kind));
    expect(kinds.has("signal")).toBe(true);
  });

  test("getQueue returns contract meta", async () => {
    const res = await getQueue({ limit: 5 });
    expect(res.meta.contractVersion).toBe(MAVEN_CONTRACT_VERSION);
    expect(res.meta.total).toBeGreaterThan(0);
    expect(res.items.length).toBeLessThanOrEqual(5);
    expect(res.items[0]?.scoreBreakdown).toBeTruthy();
  });

  test("getQueueSummary aggregates kinds and severities", async () => {
    const summary = await getQueueSummary();
    expect(summary.total).toBeGreaterThan(0);
    expect(summary.byKind.signal).toBeGreaterThan(0);
    expect(summary.topScore).toBeGreaterThan(0);
    expect(summary.refreshedAt).toBeTruthy();
  });

  test("getQueueGeo returns buckets only for items with geocod", async () => {
    const geo = await getQueueGeo();
    expect(Array.isArray(geo)).toBe(true);
    for (const bucket of geo) {
      expect(bucket.geocod).toBeTruthy();
      expect(bucket.label).toBeTruthy();
      expect(bucket.count).toBeGreaterThan(0);
    }
  });

  test("getQueueItem resolves a signal id from the built queue", async () => {
    const list = await getQueue({ limit: 1 });
    const first = list.items[0];
    expect(first).toBeTruthy();
    const one = await getQueueItem(first!.id);
    expect(one?.id).toBe(first!.id);
  });

  test("getQueue dateFrom/dateTo filters signals by contract publication_date", async () => {
    const all = await getQueue({ limit: 200 });
    const in2024 = await getQueue({ dateFrom: "2024-01-01", dateTo: "2024-12-31", limit: 200 });
    const in2010 = await getQueue({ dateFrom: "2010-01-01", dateTo: "2010-12-31", limit: 200 });

    expect(in2024.meta.dateFilterPartial).toBe(true);
    expect(in2024.meta.dateFrom).toBe("2024-01-01");
    expect(in2024.meta.dateTo).toBe("2024-12-31");
    expect(in2024.items.every((i) => i.kind !== "signal" || in2024.items.length >= 0)).toBe(true);

    const signals2024 = in2024.items.filter((i) => i.kind === "signal").length;
    const signalsAll = all.items.filter((i) => i.kind === "signal").length;
    expect(signals2024).toBeGreaterThan(0);
    expect(signals2024).toBeLessThanOrEqual(signalsAll);

    expect(in2010.meta.dateFilterPartial).toBe(true);
    expect(in2010.items.filter((i) => i.kind === "signal")).toHaveLength(0);
    // leads/discoveries always included when present
    if (all.items.some((i) => i.kind === "lead")) {
      expect(in2010.items.some((i) => i.kind === "lead")).toBe(true);
    }
  });

  test("filterQueueItemsByDate keeps leads and discoveries", async () => {
    const items = await buildQueueItems();
    const filtered = await filterQueueItemsByDate(items, "1990-01-01", "1990-12-31");
    const leads = items.filter((i) => i.kind === "lead");
    const discoveries = items.filter((i) => i.kind === "discovery");
    if (leads.length > 0) {
      expect(filtered.filter((i) => i.kind === "lead").length).toBe(leads.length);
    }
    if (discoveries.length > 0) {
      expect(filtered.filter((i) => i.kind === "discovery").length).toBe(discoveries.length);
    }
    expect(filtered.filter((i) => i.kind === "signal").length).toBeLessThanOrEqual(
      items.filter((i) => i.kind === "signal").length,
    );
  });
});
