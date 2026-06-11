// Cache geracional por namespace (DIA-0 Foundry): invalidação O(1) sem KEYS*,
// cap LRU no fallback memória. Os testes correm sem REDIS_URL → caminho memória,
// que partilha a lógica de gerações com o caminho Redis.
import { describe, expect, it } from "bun:test";
import { cachedNs, nsInvalidate, cacheInvalidateAll, cacheSet, cacheGet, MEM_CAP } from "../src/cache";

let seq = 0;
const compute = async () => ++seq;

describe("cachedNs — gerações por namespace", () => {
  it("computa 1× e depois serve da cache", async () => {
    seq = 0;
    const a = await cachedNs("t1", "k", 60, compute);
    const b = await cachedNs("t1", "k", 60, compute);
    expect(a).toBe(1);
    expect(b).toBe(1); // não recomputou
  });

  it("nsInvalidate força recompute só nesse namespace", async () => {
    seq = 0;
    await cachedNs("alpha", "k", 60, compute); // 1
    await cachedNs("beta", "k", 60, compute);  // 2
    await nsInvalidate("alpha");
    const a2 = await cachedNs("alpha", "k", 60, compute); // recomputa → 3
    const b2 = await cachedNs("beta", "k", 60, compute);  // cache → 2
    expect(a2).toBe(3);
    expect(b2).toBe(2);
  });

  it("cacheInvalidateAll também invalida namespaces", async () => {
    seq = 0;
    await cachedNs("gamma", "k", 60, compute); // 1
    await cacheInvalidateAll();
    const v = await cachedNs("gamma", "k", 60, compute); // recomputa → 2
    expect(v).toBe(2);
  });

  it("chaves distintas no mesmo namespace não colidem", async () => {
    seq = 0;
    const a = await cachedNs("d", "k1", 60, compute);
    const b = await cachedNs("d", "k2", 60, compute);
    expect(a).toBe(1);
    expect(b).toBe(2);
  });
});

describe("fallback memória — cap LRU", () => {
  it("ao exceder MEM_CAP, as entradas mais antigas são despejadas", async () => {
    await cacheInvalidateAll();
    await cacheSet("lru:primeira", "v0", 60);
    for (let i = 0; i < MEM_CAP + 10; i++) await cacheSet(`lru:e${i}`, i, 60);
    // a primeira já não está; as últimas estão
    expect(await cacheGet("lru:primeira")).toBeNull();
    expect(await cacheGet(`lru:e${MEM_CAP + 9}`)).toBe(MEM_CAP + 9);
  });
});
