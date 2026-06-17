// Cache de resultados de análises caras (signals, graph, coalitions, society).
// Estas só mudam após uma ingestão, por isso cacheamos com TTL + invalidação
// explícita no fim de cada ingestão. Usa Redis (Bun.redis) se REDIS_URL estiver
// definido; caso contrário cai para um cache em memória do processo.

import { redis as bunRedis } from "bun";

const PREFIX = "mountain:cache:";
// As análises só mudam com uma ingestão (que invalida explicitamente a cache),
// por isso o TTL é longo — evita recalcular 48s a cada expiração.
export const ANALYSIS_TTL = 86400; // 24h
const useRedis = !!process.env.REDIS_URL;
let redisHealthy = useRedis;
// Quando o Redis falha, não degradar para sempre: tenta de novo após uma pausa.
// Sem isto, um restart do Redis deixava a API em cache de memória até reiniciar.
let redisRetryAt = 0;
const REDIS_RETRY_MS = 30_000;

function markRedisDown(): void {
  redisHealthy = false;
  redisRetryAt = Date.now() + REDIS_RETRY_MS;
}

function maybeRetryRedis(): void {
  if (!useRedis || redisHealthy || Date.now() < redisRetryAt) return;
  redisHealthy = true; // otimista: a próxima operação confirma ou volta a marcar down
}

type Entry = { v: unknown; exp: number };
const mem = new Map<string, Entry>();
// Keys conhecidas, para invalidação sem depender de SCAN.
const known = new Set<string>();
// Cap do fallback em memória (DIA-0 Foundry): sem isto, a explosão de chaves por
// combinação de filtros da API de objetos seria uma fuga de memória. O Map
// preserva ordem de inserção → despeja-se o mais antigo (LRU aproximado).
export const MEM_CAP = 1000;

function memSet(k: string, e: Entry): void {
  if (mem.has(k)) mem.delete(k); // reinsere no fim (mantém recência)
  mem.set(k, e);
  while (mem.size > MEM_CAP) {
    const oldest = mem.keys().next().value as string | undefined;
    if (oldest == null) break;
    mem.delete(oldest);
  }
}

function now() {
  return Date.now();
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const k = PREFIX + key;
  maybeRetryRedis();
  if (redisHealthy) {
    try {
      const s = await bunRedis.get(k);
      return s ? (JSON.parse(s) as T) : null;
    } catch {
      markRedisDown(); // degrada silenciosamente para memória
    }
  }
  const e = mem.get(k);
  if (e && e.exp > now()) return e.v as T;
  if (e) mem.delete(k);
  return null;
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const k = PREFIX + key;
  known.add(k);
  maybeRetryRedis();
  if (redisHealthy) {
    try {
      // SET..EX atómico: sem janela em que a chave existe sem TTL (a versão
      // set+expire em 2 passos podia deixar chaves imortais se o 2.º falhasse).
      await bunRedis.send("SET", [k, JSON.stringify(value), "EX", String(ttlSeconds)]);
      return;
    } catch {
      markRedisDown();
    }
  }
  memSet(k, { v: value, exp: now() + ttlSeconds * 1000 });
}

/** Memoização com cache: devolve o valor cacheado ou calcula-o e guarda-o. */
export async function cached<T>(key: string, ttlSeconds: number, compute: () => Promise<T>): Promise<T> {
  const hit = await cacheGet<T>(key);
  if (hit !== null) return hit;
  const value = await compute();
  await cacheSet(key, value, ttlSeconds);
  return value;
}

/**
 * Invalida TODAS as entradas (chamar no fim de uma ingestão). Apaga por padrão
 * no Redis para funcionar entre processos (o processo de ingestão não conhece as
 * chaves escritas pelo processo da API).
 */
export async function cacheInvalidateAll(): Promise<void> {
  mem.clear();
  known.clear();
  gens.clear(); // gerações também resetam (as chaves gen:* são apagadas abaixo)
  maybeRetryRedis();
  if (redisHealthy) {
    try {
      const keys = ((await bunRedis.send("KEYS", [PREFIX + "*"])) as string[]) ?? [];
      if (keys.length) await bunRedis.send("DEL", keys);
    } catch {
      markRedisDown();
    }
  }
}

export const cacheBackend = () => (redisHealthy ? "redis" : "memory");

// ── Namespaces geracionais (DIA-0 Foundry) ─────────────────────────────────
// Invalidação O(1) sem KEYS*: cada namespace tem um contador de geração; a
// geração entra na chave, por isso INCR órfã instantaneamente todas as entradas
// antigas (que morrem pelo próprio TTL). Usado pela API de objetos (ns "obj"),
// cujas chaves explodem por combinação de filtros — apagar por padrão não escala.
const gens = new Map<string, number>(); // espelho local (e fonte única sem Redis)

async function nsGeneration(ns: string): Promise<number> {
  maybeRetryRedis();
  if (redisHealthy) {
    try {
      const v = await bunRedis.get(`${PREFIX}gen:${ns}`);
      const g = v ? Number(v) : 0;
      gens.set(ns, g); // mantém o espelho fresco para degradação
      return g;
    } catch {
      markRedisDown();
    }
  }
  return gens.get(ns) ?? 0;
}

/** Invalida um namespace inteiro em O(1) (INCR da geração — zero KEYS*). */
export async function nsInvalidate(ns: string): Promise<void> {
  gens.set(ns, (gens.get(ns) ?? 0) + 1);
  maybeRetryRedis();
  if (redisHealthy) {
    try {
      const g = await bunRedis.send("INCR", [`${PREFIX}gen:${ns}`]);
      gens.set(ns, Number(g));
    } catch {
      markRedisDown();
    }
  }
}

/** `cached()` com namespace geracional: chave = ns + geração + key. */
export async function cachedNs<T>(
  ns: string,
  key: string,
  ttlSeconds: number,
  compute: () => Promise<T>,
): Promise<T> {
  const g = await nsGeneration(ns);
  return cached(`ns:${ns}:g${g}:${key}`, ttlSeconds, compute);
}

// ── Lock distribuído (evita ingestões concorrentes) ───────────────────────
/** Tenta adquirir um lock (SET NX EX). Sem Redis, não bloqueia (devolve true). */
export async function acquireLock(name: string, ttlSeconds: number): Promise<boolean> {
  if (!redisHealthy) return true;
  try {
    const r = await bunRedis.send("SET", [`${PREFIX}lock:${name}`, String(now()), "NX", "EX", String(ttlSeconds)]);
    return r != null; // null = já existe (NX falhou)
  } catch {
    markRedisDown();
    return true;
  }
}
export async function releaseLock(name: string): Promise<void> {
  if (!redisHealthy) return;
  try { await bunRedis.del(`${PREFIX}lock:${name}`); } catch { markRedisDown(); }
}

/**
 * Adquire o lock, corre fn e liberta-o no fim (try/finally).
 * Se não conseguir adquirir, faz console.warn e devolve null (não lança erro).
 * Sem Redis (dev), nunca bloqueia — comporta-se como se o lock fosse sempre obtido.
 */
export async function withLock<T>(
  name: string,
  ttlSeconds: number,
  fn: () => Promise<T>,
): Promise<T | null> {
  if (!(await acquireLock(name, ttlSeconds))) {
    console.warn(`[lock] não foi possível adquirir o lock "${name}" — outra ingestão já a decorrer`);
    return null;
  }
  try {
    return await fn();
  } finally {
    await releaseLock(name);
  }
}

// ── Sorted sets para rankings instantâneos (top-N sem tocar no Postgres) ───
export async function zsetReplace(name: string, entries: { member: string; score: number }[]): Promise<void> {
  if (!redisHealthy || entries.length === 0) return;
  const key = `${PREFIX}rank:${name}`;
  try {
    await bunRedis.del(key);
    const args: string[] = [key];
    for (const e of entries) args.push(String(e.score), e.member);
    await bunRedis.send("ZADD", args);
    await bunRedis.expire(key, ANALYSIS_TTL);
  } catch {
    markRedisDown();
  }
}
export async function zsetTop(name: string, limit: number): Promise<{ member: string; score: number }[]> {
  if (!redisHealthy) return [];
  try {
    const raw = (await bunRedis.send("ZREVRANGE", [`${PREFIX}rank:${name}`, "0", String(limit - 1), "WITHSCORES"])) as any[];
    if (!Array.isArray(raw) || raw.length === 0) return [];
    // RESP3: array de pares [member, score]; RESP2: array plano [member, score, ...].
    if (Array.isArray(raw[0])) {
      return raw.map((pair: any[]) => ({ member: String(pair[0]), score: Number(pair[1]) }));
    }
    const out: { member: string; score: number }[] = [];
    for (let i = 0; i < raw.length; i += 2) out.push({ member: String(raw[i]), score: Number(raw[i + 1]) });
    return out;
  } catch {
    markRedisDown();
    return [];
  }
}
