/**
 * Testes da parte PURA do conector OSM Overpass (buildQuery — sem IO/rede).
 * A ingestão live (ingestOsmInfra) faz fetch ao servidor partilhado da Overpass
 * e NÃO é exercida em testes (educado: não martelar). É validada por recon manual.
 */
import { describe, it, expect } from "bun:test";
import { buildQuery } from "../src/sources/osm-infra/connector";

describe("buildQuery — Overpass QL", () => {
  const q = buildQuery(['["amenity"="hospital"]']);

  it("restringe à área de Portugal (ISO3166-1=PT, admin_level=2)", () => {
    expect(q).toContain('area["ISO3166-1"="PT"][admin_level=2]->.pt;');
  });

  it("pede saída JSON com timeout", () => {
    expect(q).toContain("[out:json][timeout:120];");
  });

  it("inclui node E way para o seletor, dentro da área .pt", () => {
    expect(q).toContain('node(area.pt)["amenity"="hospital"];');
    expect(q).toContain('way(area.pt)["amenity"="hospital"];');
  });

  it("usa `out center tags` (center necessário para os ways)", () => {
    expect(q).toContain("out center tags;");
  });

  it("expande múltiplos seletores (ex.: shelter: amenity + emergency)", () => {
    const s = buildQuery(['["amenity"="shelter"]', '["emergency"="shelter"]']);
    expect(s).toContain('node(area.pt)["amenity"="shelter"];');
    expect(s).toContain('node(area.pt)["emergency"="shelter"];');
    expect(s).toContain('way(area.pt)["emergency"="shelter"];');
  });
});
