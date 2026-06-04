import { test, expect, beforeEach } from "bun:test";
import { sql } from "../../src/db/client";
import { recordGap } from "../../src/repo/ask-gaps";

beforeEach(async () => { await sql`TRUNCATE ask_gaps RESTART IDENTITY`; });

test("recordGap insere uma lacuna", async () => {
  await recordGap("greves", "quantas greves houve?");
  const [row] = await sql`SELECT topic, question FROM ask_gaps`;
  expect(row).toEqual({ topic: "greves", question: "quantas greves houve?" });
});
