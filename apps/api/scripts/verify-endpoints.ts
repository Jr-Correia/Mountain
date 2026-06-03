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
  "/overview",
  "/overview/sources-health",
  "/centrality/communities?min=3",
  "/integrity/revolving-door",
  "/signals",            // inclui agora o detetor perto-do-limite por-entidade (lim_ent:)
  "/events/live?limit=5", // feed tempo-real via Redis LIST (fallback Postgres)
];

for (const p of paths) await hit(p);
process.exit(0);
