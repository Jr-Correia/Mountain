import { test, expect, beforeEach } from "bun:test";
import { join } from "node:path";
import { resetContracts } from "./helpers/db";
import { runIngest } from "../src/ingest";
import { fileJsonSource } from "../src/sources/base-gov/source";
import { countContracts } from "../src/repo/contracts";

beforeEach(async () => { await resetContracts(); });

test("runIngest carrega a fixture e é idempotente", async () => {
  const src = () => fileJsonSource(join(import.meta.dir, "fixtures/base-sample.json"));
  const r1 = await runIngest(src());
  expect(r1.seen).toBe(5);
  expect(r1.upserted).toBe(5);
  expect(await countContracts({})).toBe(5);
  await runIngest(src());
  expect(await countContracts({})).toBe(5);
});
