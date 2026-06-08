import { sql } from "./db/client";
import { geocodCoverage } from "./repo/contract-geocod";

const cov = await geocodCoverage();
const [row] = await sql`
  SELECT count(*) FILTER (WHERE geocod IS NULL)::bigint AS remaining FROM contracts`;
console.log(JSON.stringify({
  total: cov.total,
  withGeocod: cov.withGeocod,
  remaining: Number(row.remaining),
  pct: cov.pct.toFixed(2),
  at: new Date().toISOString(),
}));
await sql.end();
