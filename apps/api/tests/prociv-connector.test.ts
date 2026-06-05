/**
 * Testa ingestProciv com fetch/sleep INJETADOS (sem rede, sem esperas reais).
 * Verifica: delay entre endpoints, archiveRaw do JSON cru, map+upsert na tabela
 * `events`, dedupe entre endpoints, tolerância a falhas por endpoint, e o
 * round-trip BD (linhas realmente persistidas e legíveis).
 */

import { test, expect, describe, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetEvents, resetSourceFiles } from "./helpers/db";
import { ingestProciv } from "../src/sources/prociv/connector";
import { sql } from "../src/db/client";

const FIXTURE_TEXT = readFileSync(
  join(import.meta.dir, "fixtures/prociv-occurrences.json"),
  "utf-8",
);

function mkFetch(
  handler: (url: string) => { status?: number; body?: string },
): typeof fetch {
  return (async (input: any) => {
    const url = typeof input === "string" ? input : input.url;
    const { status = 200, body = FIXTURE_TEXT } = handler(url);
    return new Response(body, { status });
  }) as unknown as typeof fetch;
}

describe("ingestProciv — fetch/sleep injetados", () => {
  beforeEach(async () => {
    await resetEvents();
    await resetSourceFiles();
  });

  test("ingere fixture: upsert em events + archiveRaw + sleep entre endpoints", async () => {
    const sleeps: number[] = [];
    const calls: string[] = [];
    const res = await ingestProciv({
      fetchImpl: mkFetch((url) => {
        calls.push(url);
        return {};
      }),
      sleepImpl: async (ms) => {
        sleeps.push(ms);
      },
      delayMs: 1500,
    });

    expect(res.endpoints).toBe(2);
    // 8 ocorrências no fixture; ambos os endpoints devolvem o mesmo fixture →
    // dedupe por id → 8 únicas (não 16).
    expect(res.occurrences).toBe(8);
    expect(res.rows).toBe(8);
    expect(res.filesArchived).toBe(2);

    // 2 endpoints → 1 sleep ENTRE eles (não antes do primeiro).
    expect(sleeps).toEqual([1500]);
    expect(calls.length).toBe(2);
    expect(calls[0]).toContain("incidents/active");
    expect(calls[1]).toContain("search?all=1");

    // Round-trip BD: as 8 ocorrências estão persistidas com source correto.
    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM events WHERE source = 'prociv.anepc'`;
    expect(count).toBe(8);

    // archiveRaw gravou os 2 JSON crus em source_files.
    const [{ files }] = await sql`
      SELECT count(*)::int AS files FROM source_files WHERE source = 'prociv.anepc'`;
    expect(files).toBe(2);
  });

  test("persiste campos-chave (type, lat/lng, region, occurred_at) corretamente", async () => {
    await ingestProciv({
      fetchImpl: mkFetch(() => ({})),
      sleepImpl: async () => {},
    });

    // Um fogo ativo conhecido do fixture (Idanha-a-Nova).
    const [fire] = await sql`
      SELECT id, type, lat, lng, region, occurred_at, title
      FROM events WHERE id = 'prociv-20260776303'`;
    expect(fire).toBeTruthy();
    expect(fire.type).toBe("incêndio");
    expect(Number(fire.lat)).toBeCloseTo(40.011343, 4);
    expect(Number(fire.lng)).toBeCloseTo(-7.053722, 4);
    expect(fire.region).toBe("Castelo Branco");
    expect(fire.occurred_at).toBeTruthy();

    // A ocorrência habitacional (Riscos Tecnológicos) → incêndio-urbano.
    const [urban] = await sql`
      SELECT type FROM events WHERE id = 'prociv-2022150005349'`;
    expect(urban.type).toBe("incêndio-urbano");
  });

  test("é idempotente: re-ingerir não duplica (ON CONFLICT DO UPDATE)", async () => {
    const opts = { fetchImpl: mkFetch(() => ({})), sleepImpl: async () => {} };
    await ingestProciv(opts);
    await ingestProciv(opts);

    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM events WHERE source = 'prociv.anepc'`;
    expect(count).toBe(8); // não 16
  });

  test("tolera um endpoint em baixo (HTTP 500) e ingere o outro", async () => {
    const res = await ingestProciv({
      fetchImpl: mkFetch((url) =>
        url.includes("active") ? { status: 500 } : {},
      ),
      sleepImpl: async () => {},
    });

    expect(res.endpoints).toBe(1);       // só o "recent" respondeu
    expect(res.occurrences).toBe(8);
    expect(res.rows).toBe(8);

    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM events WHERE source = 'prociv.anepc'`;
    expect(count).toBe(8);
  });

  test("tolera JSON inválido sem rebentar", async () => {
    const res = await ingestProciv({
      fetchImpl: mkFetch(() => ({ body: "isto não é json {{{" })),
      sleepImpl: async () => {},
    });
    expect(res.endpoints).toBe(2);
    expect(res.occurrences).toBe(0);
    expect(res.rows).toBe(0);
  });
});
