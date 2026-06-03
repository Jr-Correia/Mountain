import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "./client";

const dir = join(import.meta.dir, "../../migrations");

await sql`CREATE TABLE IF NOT EXISTS _migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
)`;

const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
for (const f of files) {
  const [done] = await sql`SELECT 1 FROM _migrations WHERE name = ${f}`;
  if (done) { console.log("skip", f); continue; }
  const text = await readFile(join(dir, f), "utf8");
  await sql.begin(async (tx) => {
    await tx.unsafe(text);
    await tx`INSERT INTO _migrations (name) VALUES (${f})`;
  });
  console.log("applied", f);
}
await sql.end();
