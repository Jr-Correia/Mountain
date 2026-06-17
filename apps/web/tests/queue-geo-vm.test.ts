import { describe, expect, test } from "bun:test";
import { bucketsToColumns, scoreColorScale } from "../src/components/maven/queue-geo-vm";
import type { QueueGeoBucket } from "../src/types";

describe("queue-geo-vm", () => {
  test("bucketsToColumns resolve centróide por label", () => {
    const buckets: QueueGeoBucket[] = [
      { geocod: "1106", label: "Lisboa", count: 3, totalScore: 42 },
    ];
    const cols = bucketsToColumns(buckets);
    expect(cols).toHaveLength(1);
    expect(cols[0]?.geocod).toBe("1106");
    expect(cols[0]?.lat).toBeGreaterThan(38);
    expect(cols[0]?.lng).toBeLessThan(0);
  });

  test("scoreColorScale normaliza pelo máximo", () => {
    const cols = bucketsToColumns([
      { geocod: "1", label: "Porto", count: 1, totalScore: 50 },
      { geocod: "2", label: "Lisboa", count: 2, totalScore: 100 },
    ]);
    const scale = scoreColorScale(cols);
    expect(scale(100)).toBe(100);
    expect(scale(50)).toBe(50);
  });
});
