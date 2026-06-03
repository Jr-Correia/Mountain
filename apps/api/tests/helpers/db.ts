import { sql } from "../../src/db/client";
import { cacheInvalidateAll } from "../../src/cache";
import munis from "../fixtures/municipalities.json";

export async function resetContracts() {
  await sql`TRUNCATE contracts`;
  await cacheInvalidateAll(); // evita resultados cacheados stale entre testes
}

export async function resetEntities() {
  await sql`TRUNCATE entities`;
  await cacheInvalidateAll();
}

export async function resetAmendments() {
  await sql`TRUNCATE contract_amendments`;
}

export async function resetAnnouncements() {
  await sql`TRUNCATE announcements`;
  await cacheInvalidateAll();
}

export async function resetMunicipalities() {
  await sql`TRUNCATE municipalities`;
  for (const m of munis) {
    await sql`INSERT INTO municipalities (name, population, unemployment_rate, purchasing_power, region)
      VALUES (${m.name}, ${m.population}, ${m.unemployment_rate}, ${m.purchasing_power}, ${m.region})`;
  }
}

export async function resetAskJobs() {
  await sql`TRUNCATE ask_jobs`;
}
