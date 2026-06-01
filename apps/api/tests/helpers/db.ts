import { sql } from "../../src/db/client";
import munis from "../fixtures/municipalities.json";

export async function resetContracts() {
  await sql`TRUNCATE contracts`;
}

export async function resetMunicipalities() {
  await sql`TRUNCATE municipalities`;
  for (const m of munis) {
    await sql`INSERT INTO municipalities (name, population, unemployment_rate, purchasing_power, region)
      VALUES (${m.name}, ${m.population}, ${m.unemployment_rate}, ${m.purchasing_power}, ${m.region})`;
  }
}
