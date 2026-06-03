/** Cor (CSS var) por risco composto 0..1. */
export function riscoColor(v: number): string {
  return v > 0.66 ? "var(--hostile)" : v > 0.4 ? "var(--watch)" : "var(--good)";
}

/** Cor (CSS var) por severidade textual. */
export function sevColor(sev: string): string {
  return sev === "alto" ? "var(--hostile)" : sev === "medio" ? "var(--watch)" : "var(--neutral)";
}

const DAY = 86_400_000;

/** "hoje" / "há Nd" a partir de um timestamp (ms). `now` injetável para testes. */
export function daysAgo(ts: number, now: number = Date.now()): string {
  const d = Math.floor((now - ts) / DAY);
  return d <= 0 ? "hoje" : `há ${d}d`;
}

/** "há Nh" a partir de um número de horas (ou "—" se null). */
export function hoursAgo(h: number | null): string {
  return h == null ? "—" : `há ${Math.round(h)}h`;
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** Relógio Zulu HH:MM:SS em UTC. */
export function zulu(d: Date): string {
  return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
}

/** Data YYYY-MM-DD em UTC. */
export function dstr(d: Date): string {
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}
