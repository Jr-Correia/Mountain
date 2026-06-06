/**
 * DB round-trip do repositório muni_crosswalk: mapeia o fixture real → upsert →
 * lê de volta por geocod e por município. Confirma idempotência e o COALESCE de
 * NUTS no re-upsert.
 *
 * NÃO chama sql.end() (conexão partilhada).
 */

import { test, expect, beforeEach, describe } from "bun:test";
import { sql } from "../src/db/client";
import {
  upsertMuniCrosswalk,
  byGeocod,
  byMunicipio,
  countMuniCrosswalk,
} from "../src/repo/muni-crosswalk";
import { mapCrosswalk } from "../src/sources/crosswalk/parse";
import fixture from "./fixtures/crosswalk-geoapi-sample.json";

const rows = mapCrosswalk(fixture as any[]);

beforeEach(async () => {
  await sql`TRUNCATE muni_crosswalk`;
});

describe("upsertMuniCrosswalk", () => {
  test("insere e devolve a contagem correcta", async () => {
    const n = await upsertMuniCrosswalk(rows);
    expect(n).toBe(rows.length);
    expect(await countMuniCrosswalk()).toBe(rows.length);
  });

  test("é idempotente (ON CONFLICT DO UPDATE não duplica)", async () => {
    await upsertMuniCrosswalk(rows);
    await upsertMuniCrosswalk(rows);
    expect(await countMuniCrosswalk()).toBe(rows.length);
  });

  test("re-upsert com nuts null preserva nuts já presente (COALESCE)", async () => {
    // 1) insere Lisboa com nuts2/nuts3 preenchidos
    await upsertMuniCrosswalk([
      {
        geocod: "1106",
        municipio: "Lisboa",
        distrito: "Lisboa",
        nuts2: "Grande Lisboa",
        nuts3: "Grande Lisboa",
        raw: { x: 1 },
      },
    ]);
    // 2) re-upsert com nuts null (como vem do endpoint freguesias)
    await upsertMuniCrosswalk([
      { geocod: "1106", municipio: "Lisboa", distrito: "Lisboa", nuts2: null, nuts3: null, raw: { x: 2 } },
    ]);
    const lx = await byGeocod("1106");
    expect(lx!.nuts2).toBe("Grande Lisboa");
    expect(lx!.nuts3).toBe("Grande Lisboa");
  });
});

describe("byGeocod", () => {
  test("devolve a linha por geocod exacto", async () => {
    await upsertMuniCrosswalk(rows);
    const lx = await byGeocod("1106");
    expect(lx).not.toBeNull();
    expect(lx!.municipio).toBe("Lisboa");
    expect(lx!.distrito).toBe("Lisboa");
  });

  test("normaliza input não-preenchido com zero à esquerda", async () => {
    await upsertMuniCrosswalk(rows);
    const ag = await byGeocod("101"); // → "0101"
    expect(ag!.municipio).toBe("Águeda");
  });

  test("devolve null para geocod inexistente", async () => {
    await upsertMuniCrosswalk(rows);
    expect(await byGeocod("9999")).toBeNull();
  });
});

describe("byMunicipio", () => {
  test("correspondência exacta case-insensitive", async () => {
    await upsertMuniCrosswalk(rows);
    const lx = await byMunicipio("lisboa");
    expect(lx!.geocod).toBe("1106");
    expect(lx!.distrito).toBe("Lisboa");
  });

  test("resolve via geocod → liga indicador INE a evento por nome", async () => {
    await upsertMuniCrosswalk(rows);
    const porto = await byMunicipio("Porto");
    expect(porto!.geocod).toBe("1312");
    expect(porto!.distrito).toBe("Porto");
  });

  test("devolve null para município desconhecido", async () => {
    await upsertMuniCrosswalk(rows);
    expect(await byMunicipio("Cidade Inexistente")).toBeNull();
  });
});
