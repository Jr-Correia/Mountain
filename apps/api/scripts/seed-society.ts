import { sql } from "../src/db/client";
import munis from "../tests/fixtures/municipalities.json";

for (const m of munis) {
  await sql`
    INSERT INTO municipalities (name, population, unemployment_rate, purchasing_power, region)
    VALUES (${m.name}, ${m.population}, ${m.unemployment_rate}, ${m.purchasing_power}, ${m.region})
    ON CONFLICT (name) DO UPDATE SET
      population = EXCLUDED.population, unemployment_rate = EXCLUDED.unemployment_rate,
      purchasing_power = EXCLUDED.purchasing_power, region = EXCLUDED.region`;
}
console.log("municípios seed:", munis.length);
await sql.end();
