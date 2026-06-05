/**
 * Round-trip DB para upsertTourismEstablishments.
 * Cobre: insert, dedupe-no-lote, idempotência, update, nulls, jsonb, filtros.
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { resetTourism } from "./helpers/db";
import {
  upsertTourismEstablishments,
  countTourismEstablishments,
  listTourismEstablishments,
  type TourismEstablishment,
} from "../src/repo/tourism";
import { sql } from "../src/db/client";

const mk = (over: Partial<TourismEstablishment> = {}): TourismEstablishment => ({
  id: "empreendimento:7859",
  kind: "empreendimento",
  name: "Moleiro da Costa Má - Wellness & Spa",
  registrationNum: "7859",
  municipality: "Sever do Vouga",
  district: "Aveiro",
  nif: null,
  lat: 40.75017921,
  lng: -8.39845223,
  status: "ETExistente",
  raw: { Denominacao: "Moleiro da Costa Má - Wellness & Spa", RNET: 7859 },
  ...over,
});

describe("upsertTourismEstablishments — round-trip DB", () => {
  beforeEach(async () => {
    await resetTourism();
  });

  test("insere 2 e devolve contagem", async () => {
    const n = await upsertTourismEstablishments([
      mk({ id: "casino:7", kind: "casino" }),
      mk({ id: "bingo:3", kind: "bingo" }),
    ]);
    expect(n).toBe(2);
    expect(await countTourismEstablishments()).toBe(2);
  });

  test("dedupe por id dentro do lote", async () => {
    const n = await upsertTourismEstablishments([
      mk({ id: "dup:1" }),
      mk({ id: "dup:1", name: "outro" }),
    ]);
    expect(n).toBe(1);
    expect(await countTourismEstablishments()).toBe(1);
  });

  test("upsert idempotente — segunda chamada não duplica", async () => {
    const r = mk({ id: "idem:1" });
    await upsertTourismEstablishments([r]);
    await upsertTourismEstablishments([r]);
    expect(await countTourismEstablishments()).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertTourismEstablishments([mk({ id: "upd:1", status: "antigo" })]);
    await upsertTourismEstablishments([mk({ id: "upd:1", status: "novo" })]);
    const [row] = await sql`SELECT status FROM tourism_establishments WHERE id = 'upd:1'`;
    expect(row.status).toBe("novo");
  });

  test("lê de volta campos críticos + jsonb + coords", async () => {
    await upsertTourismEstablishments([mk()]);
    const [row] = await sql`SELECT * FROM tourism_establishments WHERE id = 'empreendimento:7859'`;
    expect(row.kind).toBe("empreendimento");
    expect(row.name).toBe("Moleiro da Costa Má - Wellness & Spa");
    expect(row.registration_num).toBe("7859");
    expect(row.municipality).toBe("Sever do Vouga");
    expect(row.district).toBe("Aveiro");
    expect(Number(row.lat)).toBeCloseTo(40.75017921, 5);
    expect(Number(row.lng)).toBeCloseTo(-8.39845223, 5);
    expect(row.raw).toMatchObject({ RNET: 7859 });
  });

  test("campos nulos aceites (nif/lat/lng/status null)", async () => {
    const n = await upsertTourismEstablishments([
      mk({ id: "nul:1", nif: null, lat: null, lng: null, status: null }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT nif, lat, lng, status FROM tourism_establishments WHERE id = 'nul:1'`;
    expect(row.nif).toBeNull();
    expect(row.lat).toBeNull();
    expect(row.status).toBeNull();
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertTourismEstablishments([])).toBe(0);
  });

  test("filtros: kind, municipality, q (nome)", async () => {
    await upsertTourismEstablishments([
      mk({ id: "casino:7", kind: "casino", name: "Casino Estoril", municipality: "Cascais" }),
      mk({ id: "al:1", kind: "alojamento-local", name: "Casa do Mirante", municipality: "Porto" }),
    ]);
    const casinos = await listTourismEstablishments({ kind: "casino" });
    expect(casinos.length).toBe(1);
    expect(casinos[0].name).toBe("Casino Estoril");

    const porto = await listTourismEstablishments({ municipality: "Porto" });
    expect(porto.length).toBe(1);

    const byName = await listTourismEstablishments({ q: "estoril" });
    expect(byName.length).toBe(1);
    expect(byName[0].kind).toBe("casino");
  });
});
