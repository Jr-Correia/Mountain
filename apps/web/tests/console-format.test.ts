import { test, expect } from "bun:test";
import { riscoColor, sevColor, daysAgo, hoursAgo, zulu, dstr } from "../src/components/system/console-format";

test("riscoColor: limiares alto/médio/baixo", () => {
  expect(riscoColor(0.9)).toBe("var(--hostile)");
  expect(riscoColor(0.5)).toBe("var(--watch)");
  expect(riscoColor(0.1)).toBe("var(--good)");
});

test("sevColor: alto/medio/baixo", () => {
  expect(sevColor("alto")).toBe("var(--hostile)");
  expect(sevColor("medio")).toBe("var(--watch)");
  expect(sevColor("baixo")).toBe("var(--neutral)");
});

test("daysAgo / hoursAgo formatam relativo", () => {
  const now = new Date("2026-06-03T12:00:00Z").getTime();
  expect(daysAgo(new Date("2026-06-01T12:00:00Z").getTime(), now)).toBe("há 2d");
  expect(daysAgo(now, now)).toBe("hoje");
  expect(hoursAgo(5)).toBe("há 5h");
  expect(hoursAgo(null)).toBe("—");
});

test("zulu / dstr formatam UTC", () => {
  const d = new Date("2026-06-03T09:07:05Z");
  expect(zulu(d)).toBe("09:07:05");
  expect(dstr(d)).toBe("2026-06-03");
});
