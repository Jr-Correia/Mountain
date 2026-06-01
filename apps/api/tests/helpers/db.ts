import { sql } from "../../src/db/client";

export async function resetContracts() {
  await sql`TRUNCATE contracts`;
}
