// Preload de testes: aponta a BD para uma base SEPARADA (mountain_test) e aplica
// as migrações. Assim `bun test` nunca toca nos dados reais (os testes fazem
// TRUNCATE às tabelas). Cria a base se não existir.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";

const base = process.env.DATABASE_URL ?? "postgres://mountain:mountain@localhost:5433/mountain";
const testUrl = process.env.TEST_DATABASE_URL ?? base.replace(/\/[^/?]+(\?|$)/, "/mountain_test$1");
const dbname = testUrl.replace(/\?.*$/, "").split("/").pop()!;

// 1) Garante que a base de testes existe (CREATE DATABASE fora de transação).
const adminUrl = base.replace(/\/[^/?]+(\?|$)/, "/postgres$1");
const admin = postgres(adminUrl, { onnotice: () => {} });
const [exists] = await admin`SELECT 1 FROM pg_database WHERE datname = ${dbname}`;
if (!exists) await admin.unsafe(`CREATE DATABASE ${dbname}`);
await admin.end();

// 2) A partir daqui, todo o código (db/client.ts) usa a base de testes.
process.env.DATABASE_URL = testUrl;
// Os testes NUNCA devem tocar no Redis de produção (é partilhado) — força cache
// em memória, isolada por processo de teste.
delete process.env.REDIS_URL;

// 3) Aplica migrações na base de testes.
const sql = postgres(testUrl, { onnotice: () => {} });
await sql`CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
const dir = join(import.meta.dir, "../migrations");
const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
for (const f of files) {
  const [done] = await sql`SELECT 1 FROM _migrations WHERE name = ${f}`;
  if (done) continue;
  const text = await readFile(join(dir, f), "utf8");
  await sql.begin(async (tx) => {
    await tx.unsafe(text);
    await tx`INSERT INTO _migrations (name) VALUES (${f})`;
  });
}
await sql.end();
