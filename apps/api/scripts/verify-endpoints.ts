// Verificação rápida dos endpoints da Fase 1 contra a BD real (sem arrancar servidor HTTP).
// Usa app.request() da Hono: exercita rota → análise → Postgres.
import { app } from "../src/app";
import { cacheInvalidateAll } from "../src/cache";

await cacheInvalidateAll(); // limpa cache (Redis/memória) para vermos dados frescos

async function hit(path: string) {
  const res = await app.request(path);
  const body = await res.json().catch(() => null);
  const preview = Array.isArray(body)
    ? `array[${body.length}]  primeiro=${JSON.stringify(body[0] ?? null)}`
    : JSON.stringify(body);
  console.log(`\n[${res.status}] ${path}\n  ${String(preview).slice(0, 700)}`);
}

const paths = [
  "/centrality/hubs?limit=8",
  "/centrality/communities?min=3",
  "/integrity/offshore",
  "/integrity/pre-election?windowDays=90",
  "/integrity/revolving-door",
  "/jurisprudence/stats",
  "/audits/stats",
];

for (const p of paths) await hit(p);
process.exit(0);
