export type Led = "ok" | "warn" | "error";
export interface SystemStatus {
  api: Led;
  cache: Led;
  data: Led;
}

/**
 * Deriva o estado dos LEDs do sistema a partir de sinais simples:
 * - api: "ok" se a BD respondeu, "error" caso contrário.
 * - cache: "ok" com Redis, "warn" em fallback de memória (não partilha entre processos).
 * - data: frescura da última ingestão — <=48h "ok", <=14 dias "warn", mais velho/sem dados "error".
 */
export function deriveSystemStatus(input: {
  dbOk: boolean;
  cacheBackend: "redis" | "memory";
  freshnessHours: number | null;
}): SystemStatus {
  const api: Led = input.dbOk ? "ok" : "error";
  const cache: Led = input.cacheBackend === "redis" ? "ok" : "warn";
  let data: Led;
  if (input.freshnessHours == null) data = "error";
  else if (input.freshnessHours <= 48) data = "ok";
  else if (input.freshnessHours <= 24 * 14) data = "warn";
  else data = "error";
  return { api, cache, data };
}
