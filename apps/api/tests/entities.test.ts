import { test, expect } from "bun:test";
import { parseDadosGovEntity } from "../src/sources/dados-gov/entities";
import { matchResources, type DadosGovDataset } from "../src/sources/dados-gov/client";

test("parseDadosGovEntity mapeia entidade nacional com NIF", () => {
  const e = parseDadosGovEntity({
    nifEntidade: "501234567",
    desigEntidade: "Câmara Municipal de Lisboa",
    numContratos: 120,
    totAdjudicatario: 0,
    totValorContratIni: 0,
    totAdjudicante: 120,
    totAdjudicanteValorContratIni: 4500000,
    descPais: "Portugal",
    AliasPais: "PT",
  });
  expect(e.id).toBe("nif:501234567");
  expect(e.nif).toBe("501234567");
  expect(e.name).toBe("Câmara Municipal de Lisboa");
  expect(e.asAuthorityCount).toBe(120);
  expect(e.asAuthorityValue).toBe(4500000);
  expect(e.countryCode).toBe("PT");
});

test("entidade estrangeira sem NIF gera id estável por nome+país", () => {
  const raw = { nifEntidade: "-", desigEntidade: "Sandhill Scientific", descPais: "Estados Unidos", AliasPais: "US", numContratos: 1, totAdjudicatario: 1, totValorContratIni: 20922.9 };
  const a = parseDadosGovEntity(raw);
  const b = parseDadosGovEntity({ ...raw });
  expect(a.nif).toBeNull();
  expect(a.id.startsWith("name:")).toBe(true);
  expect(a.id).toBe(b.id); // determinístico
  expect(a.asContractorValue).toBe(20922.9);
});

test("campos numéricos em falta caem para 0", () => {
  const e = parseDadosGovEntity({ desigEntidade: "X" });
  expect(e.numContracts).toBe(0);
  expect(e.asContractorValue).toBe(0);
});

test("matchResources escolhe o recurso mais recente pelo timestamp do URL", () => {
  const ds: DadosGovDataset = {
    id: "d", resources: [
      { title: "entidades.json", format: "json", url: "https://x/20260101-000000/entidades.json" },
      { title: "entidades.json", format: "json", url: "https://x/20260531-091624/entidades.json" },
      { title: "entidades.xlsx", format: "xlsx", url: "https://x/20260601-125624/entidades.xlsx" },
    ],
  };
  const hits = matchResources(ds, /entidades\.json$/i);
  expect(hits.length).toBe(2);
  expect(hits[0].url).toContain("20260531-091624");
});
