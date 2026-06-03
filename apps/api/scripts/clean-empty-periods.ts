// Limpeza pontual: remove observações de indicadores sem período válido
// (linhas-fantasma period="" que o bug do array BPstat criou antes da correção).
import { sql } from "../src/db/client";
import { cacheInvalidateAll } from "../src/cache";

const before = await sql`SELECT count(*)::int AS n FROM indicator_values WHERE period = '' OR period IS NULL`;
const del = await sql`DELETE FROM indicator_values WHERE period = '' OR period IS NULL`;
const tot = await sql`SELECT count(*)::int AS n FROM indicator_values`;
console.log("period vazio antes:", before[0].n, "| apagadas:", del.count, "| total agora:", tot[0].n);
await cacheInvalidateAll();
await sql.end();
