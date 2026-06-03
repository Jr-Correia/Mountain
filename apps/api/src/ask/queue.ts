// Fila leve de jobs: lista no Redis (LPUSH/RPOP = FIFO). Sem REDIS_URL, cai para
// um array em memória do processo — mesmo comportamento FIFO, sem persistência.
import { redis as bunRedis } from "bun";

const KEY = "mountain:ask:queue";
let healthy = !!process.env.REDIS_URL;
const mem: string[] = [];

export async function enqueue(jobId: string): Promise<void> {
  if (healthy) {
    try { await bunRedis.send("LPUSH", [KEY, jobId]); return; }
    catch { healthy = false; }
  }
  mem.push(jobId);
}

export async function dequeue(): Promise<string | null> {
  if (healthy) {
    try { return ((await bunRedis.send("RPOP", [KEY])) as string | null) ?? null; }
    catch { healthy = false; }
  }
  return mem.shift() ?? null;
}
