/**
 * Testa ingestIcnf com fetch/sleep INJETADOS (sem rede, sem esperas reais).
 * Verifica: URL GetFeature por camada, delay entre camadas, archiveRaw do GeoJSON
 * cru, map+upsert na tabela `events` (com colunas de hazards), idempotência,
 * tolerância a falhas por camada, e o round-trip BD.
 */

import { test, expect, describe, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetEvents, resetSourceFiles } from "./helpers/db";
import { ingestIcnf, buildLayers } from "../src/sources/icnf/connector";
import { countBurnEvents } from "../src/repo/events-burn";
import { sql } from "../src/db/client";

const FIXTURE_TEXT = readFileSync(
  join(import.meta.dir, "fixtures/icnf-areas-ardidas.json"),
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

describe("buildLayers — monta a lista de camadas", () => {
  test("anuais + agregadas", () => {
    const layers = buildLayers({ fromYear: 2023, toYear: 2024, includeAggregate: true });
    expect(layers).toContain("ardida_1975_1989");
    expect(layers).toContain("ardida_1990_1999");
    expect(layers).toContain("ardida_2000_2008");
    expect(layers).toContain("ardida_2023");
    expect(layers).toContain("ardida_2024");
  });
  test("só anuais quando includeAggregate=false", () => {
    const layers = buildLayers({ fromYear: 2024, toYear: 2024, includeAggregate: false });
    expect(layers).toEqual(["ardida_2024"]);
  });
});

describe("ingestIcnf — fetch/sleep injetados", () => {
  beforeEach(async () => {
    await resetEvents();
    await resetSourceFiles();
  });

  test("ingere fixture: upsert em events + archiveRaw + sleep entre camadas", async () => {
    const sleeps: number[] = [];
    const calls: string[] = [];
    const res = await ingestIcnf({
      layers: ["ardida_2024", "ardida_1990_1999"],
      fetchImpl: mkFetch((url) => {
        calls.push(url);
        return {};
      }),
      sleepImpl: async (ms) => {
        sleeps.push(ms);
      },
      delayMs: 1500,
    });

    expect(res.layers).toBe(2);
    // 5 features no fixture; cada camada devolve o mesmo fixture. res.rows conta
    // operações de upsert (2 camadas × 5 = 10); a deduplicação real acontece na
    // BD por chave primária → 5 linhas DISTINTAS (verificado abaixo).
    expect(res.rows).toBe(10);
    expect(res.fires).toBe(10);
    expect(res.filesArchived).toBe(2);

    // 2 camadas → 1 sleep ENTRE elas (não antes da primeira).
    expect(sleeps).toEqual([1500]);
    expect(calls.length).toBe(2);
    // URL GetFeature correta (GeoJSON + EPSG:4326 + typeNames da camada).
    expect(calls[0]).toContain("request=GetFeature");
    expect(calls[0]).toContain("outputFormat=application%2Fjson");
    expect(calls[0]).toContain("typeNames=BDG%3Aardida_2024");

    // Round-trip BD.
    expect(await countBurnEvents()).toBe(5);

    // archiveRaw gravou os 2 GeoJSON crus.
    const [{ files }] = await sql`
      SELECT count(*)::int AS files FROM source_files WHERE source = 'icnf.areas_ardidas'`;
    expect(files).toBe(2);
  });

  test("persiste colunas de hazards (historic, metric_value/unit, municipality, district)", async () => {
    await ingestIcnf({
      layers: ["ardida_2024"],
      fetchImpl: mkFetch(() => ({})),
      sleepImpl: async () => {},
      archive: false,
    });

    // Incêndio per-fire conhecido do fixture (Melgaço, 2024).
    const [fire] = await sql`
      SELECT id, type, historic, metric_value, metric_unit, municipality, district, occurred_at, severity, lat, lng
      FROM events WHERE id = 'icnf-20240149151'`;
    expect(fire).toBeTruthy();
    expect(fire.type).toBe("incêndio");
    expect(fire.historic).toBe(true);
    expect(Number(fire.metric_value)).toBeCloseTo(49.2685, 2);
    expect(fire.metric_unit).toBe("ha");
    expect(fire.municipality).toBe("Melgaço");
    expect(fire.district).toBe("Viana do Castelo");
    expect(fire.severity).toBe("verde");
    expect(Number(fire.lat)).toBeGreaterThan(40);
    expect(fire.occurred_at).toBeTruthy();

    // Área agregada histórica (1990) → sem concelho, vermelho (>1000 ha).
    const [agg] = await sql`
      SELECT historic, metric_value, metric_unit, municipality, severity
      FROM events WHERE id = 'icnf-ardida_1990_1999.12655'`;
    expect(agg.historic).toBe(true);
    expect(Number(agg.metric_value)).toBeGreaterThan(1000);
    expect(agg.metric_unit).toBe("ha");
    expect(agg.municipality).toBeNull();
    expect(agg.severity).toBe("vermelho");
  });

  test("é idempotente: re-ingerir não duplica (ON CONFLICT DO UPDATE)", async () => {
    const opts = {
      layers: ["ardida_2024"],
      fetchImpl: mkFetch(() => ({})),
      sleepImpl: async () => {},
      archive: false,
    };
    await ingestIcnf(opts);
    await ingestIcnf(opts);
    expect(await countBurnEvents()).toBe(5);
  });

  test("tolera uma camada em baixo (HTTP 500) e ingere a outra", async () => {
    const res = await ingestIcnf({
      layers: ["ardida_2024", "ardida_2023"],
      fetchImpl: mkFetch((url) =>
        url.includes("ardida_2024") ? { status: 500 } : {},
      ),
      sleepImpl: async () => {},
      archive: false,
    });
    expect(res.layers).toBe(1); // só a 2023 respondeu
    expect(res.rows).toBe(5);
    expect(await countBurnEvents()).toBe(5);
  });

  test("tolera GeoJSON inválido sem rebentar", async () => {
    const res = await ingestIcnf({
      layers: ["ardida_2024"],
      fetchImpl: mkFetch(() => ({ body: "isto não é json {{{" })),
      sleepImpl: async () => {},
      archive: false,
    });
    expect(res.layers).toBe(1);
    expect(res.fires).toBe(0);
    expect(res.rows).toBe(0);
  });

  test("maxLayers limita o nº de camadas processadas", async () => {
    const calls: string[] = [];
    await ingestIcnf({
      fromYear: 2020,
      toYear: 2024,
      includeAggregate: true,
      maxLayers: 2,
      fetchImpl: mkFetch((url) => {
        calls.push(url);
        return {};
      }),
      sleepImpl: async () => {},
      archive: false,
    });
    expect(calls.length).toBe(2);
  });
});
