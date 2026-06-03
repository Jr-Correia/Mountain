import { test, expect } from "bun:test";
import { deriveSystemStatus } from "../src/analysis/coverage-status";

test("tudo operacional: db ok, redis, dados frescos", () => {
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "redis", freshnessHours: 12 }))
    .toEqual({ api: "ok", cache: "ok", data: "ok" });
});

test("cache em memória → cache em atenção", () => {
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "memory", freshnessHours: 1 }).cache).toBe("warn");
});

test("db inacessível → api em erro", () => {
  expect(deriveSystemStatus({ dbOk: false, cacheBackend: "redis", freshnessHours: 1 }).api).toBe("error");
});

test("dados: <=48h ok, <=14d atenção, mais velho/null erro", () => {
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "redis", freshnessHours: 48 }).data).toBe("ok");
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "redis", freshnessHours: 100 }).data).toBe("warn");
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "redis", freshnessHours: 24 * 30 }).data).toBe("error");
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "redis", freshnessHours: null }).data).toBe("error");
});
