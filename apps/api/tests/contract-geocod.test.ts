import { describe, expect, it, beforeEach } from "bun:test";
import { sql } from "../src/db/client";
import {
  parseExecutionMunicipality,
  firstExecutionLocationPart,
  resolveGeocodFromLookup,
  geocodForContract,
} from "../src/analysis/contract-geocod";
import type { MuniCrosswalk } from "../src/repo/muni-crosswalk";
import { upsertMuniCrosswalk } from "../src/repo/muni-crosswalk";
import { upsertContracts } from "../src/repo/contracts";
import { backfillContractGeocods } from "../src/repo/contract-geocod";

const lookup: MuniCrosswalk[] = [
  { geocod: "1106", municipio: "Lisboa", distrito: "Lisboa", nuts2: null, nuts3: null, raw: {} },
  { geocod: "1312", municipio: "Porto", distrito: "Porto", nuts2: null, nuts3: null, raw: {} },
  { geocod: "0303", municipio: "Braga", distrito: "Braga", nuts2: null, nuts3: null, raw: {} },
];

describe("contract-geocod", () => {
  it("parseExecutionMunicipality extrai o 3.º campo", () => {
    expect(parseExecutionMunicipality("Portugal, Lisboa, Lisboa")).toBe("Lisboa");
    expect(parseExecutionMunicipality("Portugal, Porto, Porto")).toBe("Porto");
  });

  it("firstExecutionLocationPart ignora HTML e multi-localização", () => {
    const raw = "Portugal, Porto, Porto<BR/>Portugal, Lisboa, Lisboa";
    expect(firstExecutionLocationPart(raw)).toBe("Portugal, Porto, Porto");
    expect(parseExecutionMunicipality(raw)).toBe("Porto");
  });

  it("resolveGeocodFromLookup: exacta e prefixo único", () => {
    expect(resolveGeocodFromLookup("Lisboa", lookup)).toBe("1106");
    expect(resolveGeocodFromLookup("Port", lookup)).toBe("1312");
    const amb: MuniCrosswalk[] = [...lookup, { geocod: "0805", municipio: "Portimão", distrito: "Faro", nuts2: null, nuts3: null, raw: {} }];
    expect(resolveGeocodFromLookup("Port", amb)).toBeNull();
  });

  it("geocodForContract usa execution_location e fallback autoridade", () => {
    expect(geocodForContract("Portugal, Lisboa, Lisboa", null, lookup)).toBe("1106");
    expect(geocodForContract(null, "123 - Município de Braga", lookup)).toBe("0303");
    expect(geocodForContract("Portugal, X, Inexistente", null, lookup)).toBeNull();
  });
});

describe("contract-geocod — DB", () => {
  beforeEach(async () => {
    await sql`DELETE FROM contracts WHERE id LIKE 'geocod-test:%'`;
    await upsertMuniCrosswalk([
      { geocod: "1106", municipio: "Lisboa", distrito: "Lisboa", nuts2: null, nuts3: null, raw: {} },
    ]);
  });

  it("upsertContracts preenche geocod na ingestão", async () => {
    await upsertContracts([{
      id: "geocod-test:1", source: "test",
      publicationDate: "2024-01-01", signingDate: null,
      contractType: null, procedureType: null,
      contractingAuthority: "Município de Lisboa", contractingAuthorityNif: null,
      contractor: "X", contractorNif: null,
      objectDescription: null, cpv: null, valueEur: 100,
      executionLocation: "Portugal, Lisboa, Lisboa",
      raw: {},
    }]);
    const [row] = await sql`SELECT geocod FROM contracts WHERE id = 'geocod-test:1'`;
    expect(row.geocod).toBe("1106");
  });

  it("backfillContractGeocods preenche linhas antigas", async () => {
    await sql`
      INSERT INTO contracts (id, source, publication_date, execution_location, contracting_authority, value_eur, raw)
      VALUES ('geocod-test:2', 'test', '2023-01-01', 'Portugal, Lisboa, Lisboa', 'Camara', 1, '{}')`;
    await sql`UPDATE contracts SET geocod = NULL WHERE id = 'geocod-test:2'`;
    const res = await backfillContractGeocods({ batchSize: 100, maxBatches: 1 });
    expect(res.updated).toBeGreaterThanOrEqual(1);
    const [row] = await sql`SELECT geocod FROM contracts WHERE id = 'geocod-test:2'`;
    expect(row.geocod).toBe("1106");
  });
});
