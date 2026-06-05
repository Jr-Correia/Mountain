import { test, expect, describe, beforeEach } from "bun:test";
import { resetElectedOfficials } from "./helpers/db";
import {
  upsertElectedOfficials,
  countElectedOfficials,
  byMunicipality,
  type ElectedOfficial,
} from "../src/repo/elected-officials";
import { sql } from "../src/db/client";

const mk = (over: Partial<ElectedOfficial> = {}): ElectedOfficial => ({
  id: "sgmai-eleitos:presidente_camara_municipal-agueda",
  personName: "JORGE HENRIQUE FERNANDES DE ALMEIDA",
  party: "PPD/PSD.MPT.CDS-PP",
  office: "presidente_camara_municipal",
  municipality: "ÁGUEDA",
  parish: null,
  district: "AVEIRO",
  electionType: "autarquicas",
  mandateStart: "2025-10-12",
  mandateEnd: null,
  url: "https://www.sg.mai.gov.pt/.../ListaPresidentesCM.pdf",
  raw: { source: "sg.mai.gov.pt/SIREL", municipality: "ÁGUEDA" },
  ...over,
});

describe("upsertElectedOfficials — round-trip DB", () => {
  beforeEach(async () => {
    await resetElectedOfficials();
  });

  test("insere 2 eleitos e devolve a contagem", async () => {
    const n = await upsertElectedOfficials([
      mk({ id: "e:1", municipality: "ÁGUEDA" }),
      mk({ id: "e:2", municipality: "AVEIRO", personName: "LUÍS MANUEL SOUTO DE MIRANDA" }),
    ]);
    expect(n).toBe(2);
    expect(await countElectedOfficials()).toBe(2);
  });

  test("upsert idempotente — segunda chamada não duplica", async () => {
    const e = mk({ id: "e:idem" });
    await upsertElectedOfficials([e]);
    await upsertElectedOfficials([e]);
    expect(await countElectedOfficials()).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertElectedOfficials([mk({ id: "e:upd", party: "PS" })]);
    await upsertElectedOfficials([mk({ id: "e:upd", party: "PPD/PSD" })]);
    const [row] = await sql`SELECT party FROM elected_officials WHERE id = 'e:upd'`;
    expect(row.party).toBe("PPD/PSD");
  });

  test("lê de volta todos os campos críticos", async () => {
    await upsertElectedOfficials([mk({ id: "e:full" })]);
    const [row] = await sql`SELECT * FROM elected_officials WHERE id = 'e:full'`;
    expect(row.person_name).toBe("JORGE HENRIQUE FERNANDES DE ALMEIDA");
    expect(row.party).toBe("PPD/PSD.MPT.CDS-PP");
    expect(row.office).toBe("presidente_camara_municipal");
    expect(row.municipality).toBe("ÁGUEDA");
    expect(row.district).toBe("AVEIRO");
    expect(row.election_type).toBe("autarquicas");
    expect(row.mandate_start.toISOString().slice(0, 10)).toBe("2025-10-12");
    expect(row.mandate_end).toBeNull();
    expect(row.raw).toMatchObject({ source: "sg.mai.gov.pt/SIREL" });
  });

  test("person_name nulo é aceite (placeholder 'a)' = não comunicado)", async () => {
    const n = await upsertElectedOfficials([
      mk({ id: "e:null", personName: null, party: null, municipality: "MEALHADA" }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT person_name FROM elected_officials WHERE id = 'e:null'`;
    expect(row.person_name).toBeNull();
  });

  test("byMunicipality devolve os eleitos do município (case-insensitive)", async () => {
    await upsertElectedOfficials([
      mk({ id: "e:cm", municipality: "ÁGUEDA", office: "presidente_camara_municipal", parish: null }),
      mk({
        id: "e:jf",
        municipality: "ÁGUEDA",
        office: "presidente_junta_freguesia",
        parish: "Borralha",
        personName: "JORGE DA SILVA MENDES",
      }),
    ]);
    const found = await byMunicipality("águeda");
    expect(found.length).toBe(2);
    expect(found.map((r) => r.office).sort()).toEqual([
      "presidente_camara_municipal",
      "presidente_junta_freguesia",
    ]);
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertElectedOfficials([])).toBe(0);
  });
});
