import { sql } from "../src/db/client";
import { sources } from "../src/realtime/registry";
import { upsertEvents } from "../src/realtime/store";

for (const s of sources) {
  try {
    const n = await upsertEvents(await s.run());
    console.log(s.name, "→", n, "eventos");
  } catch (e: any) {
    console.error(s.name, "erro:", e?.message ?? e);
  }
}
await sql.end();
