/**
 * Testa o parser puro do conector ICNF — Áreas Ardidas — contra um fixture REAL
 * capturado do serviço WFS público https://si.icnf.pt/wfs/areas_ardidas em
 * 2026-06-06 (camadas BDG:ardida_2024 e BDG:ardida_1990_1999).
 *
 * O fixture cobre os DOIS esquemas reais:
 *   - per-fire (2024): concelho, distrito, NUTS3, datas ISO, causa, AreaHaSIG;
 *   - agregado (1990-1999): só { Ano, AreaHaSIG }.
 *
 * Sem rede, sem BD — só transformação determinística.
 */

import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  mapIcnf,
  mapBurnFeature,
  fireYear,
  fireAreaHa,
  fireOccurredAt,
  fireSeverity,
  fireGeocod,
  geometryCentroid,
  type IcnfFeatureCollection,
  type IcnfFireProperties,
} from "../src/sources/icnf/parse";

const FIXTURE = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures/icnf-areas-ardidas.json"), "utf-8"),
) as IcnfFeatureCollection;

describe("fireYear — extrai o ano de várias fontes", () => {
  it("usa o campo Ano quando presente", () => {
    expect(fireYear({ Ano: 2024 })).toBe(2024);
    expect(fireYear({ Ano: "2019" })).toBe(2019);
  });
  it("cai para o ano da data DH_Inicio", () => {
    expect(fireYear({ DH_Inicio: "2017-06-17T00:00:00Z" })).toBe(2017);
  });
  it("cai para o ano embebido no id da feature", () => {
    expect(fireYear({}, "ardida_2024.91316")).toBe(2024);
  });
  it("rejeita anos absurdos e devolve null sem pistas", () => {
    expect(fireYear({ Ano: 12 })).toBeNull();
    expect(fireYear({})).toBeNull();
  });
});

describe("fireAreaHa — área ardida em hectares", () => {
  it("usa AreaHaSIG (fallback AreaHaSGIF)", () => {
    expect(fireAreaHa({ AreaHaSIG: 49.27 })).toBeCloseTo(49.27, 2);
    expect(fireAreaHa({ AreaHaSGIF: 12.5 })).toBeCloseTo(12.5, 2);
    expect(fireAreaHa({})).toBeNull();
  });
});

describe("fireOccurredAt — timestamp", () => {
  it("usa DH_Inicio (ISO) quando per-fire", () => {
    expect(fireOccurredAt({ DH_Inicio: "2024-02-04T14:45:00Z" }, 2024)).toBe(
      "2024-02-04T14:45:00Z",
    );
  });
  it("cai para <ano>-01-01 no esquema agregado (sem data)", () => {
    expect(fireOccurredAt({}, 1990)).toBe("1990-01-01T00:00:00Z");
  });
  it("sem data nem ano → null", () => {
    expect(fireOccurredAt({}, null)).toBeNull();
  });
});

describe("fireSeverity — escalão por área ardida", () => {
  it(">= 1000 ha → vermelho", () => expect(fireSeverity(9994)).toBe("vermelho"));
  it(">= 100 ha → laranja", () => expect(fireSeverity(250)).toBe("laranja"));
  it("< 100 ha → verde", () => expect(fireSeverity(49.27)).toBe("verde"));
  it("sem área → null", () => expect(fireSeverity(null)).toBeNull());
});

describe("fireGeocod — concelho (4 díg.) a partir do DICOFRE de freguesia (6 díg.)", () => {
  it("trunca os 6 díg. de freguesia para 4 díg. de concelho", () => {
    expect(fireGeocod({ PI_DICOFRE: "160304" })).toBe("1603"); // Melgaço
  });
  it("tolera ausência/lixo", () => {
    expect(fireGeocod({})).toBeNull();
    expect(fireGeocod({ PI_DICOFRE: "x" })).toBeNull();
  });
});

describe("geometryCentroid — média dos vértices (EPSG:4326)", () => {
  it("calcula centroide de um polígono simples", () => {
    const c = geometryCentroid({
      type: "Polygon",
      coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]],
    });
    expect(c).not.toBeNull();
    expect(c!.lng).toBeCloseTo(0.8, 3); // (0+2+2+0+0)/5
    expect(c!.lat).toBeCloseTo(0.8, 3);
  });
  it("desce MultiPolygon aninhado", () => {
    const c = geometryCentroid({
      type: "MultiPolygon",
      coordinates: [[[[10, 20], [10, 20]]]],
    });
    expect(c!.lng).toBeCloseTo(10, 5);
    expect(c!.lat).toBeCloseTo(20, 5);
  });
  it("geometria nula/vazia → null", () => {
    expect(geometryCentroid(null)).toBeNull();
    expect(geometryCentroid({ type: "Polygon", coordinates: [] })).toBeNull();
  });
});

describe("mapBurnFeature — feature per-fire real (2024)", () => {
  const feat = FIXTURE.features!.find((f) => f.id === "ardida_2024.91316")!;
  const rec = mapBurnFeature(feat)!;

  it("id determinístico icnf-<codSGIF>", () => {
    expect(rec.id).toBe("icnf-20240149151");
  });
  it("type=incêndio, historic=true, metricUnit=ha", () => {
    expect(rec.type).toBe("incêndio");
    expect(rec.historic).toBe(true);
    expect(rec.metricUnit).toBe("ha");
  });
  it("metricValue = área ardida (AreaHaSIG)", () => {
    expect(rec.metricValue).toBeCloseTo(49.2685, 3);
  });
  it("municipality e district normalizados (join key crosswalk)", () => {
    expect(rec.municipality).toBe("Melgaço");
    expect(rec.district).toBe("Viana do Castelo");
    expect(rec.region).toBe("Alto Minho"); // NUTS3
  });
  it("occurredAt = DH_Inicio (ISO)", () => {
    expect(rec.occurredAt).toBe("2024-02-04T14:45:00Z");
  });
  it("centroide em Portugal continental (lat ~42, lng ~-8)", () => {
    expect(rec.lat).toBeGreaterThan(36);
    expect(rec.lat).toBeLessThan(43);
    expect(rec.lng).toBeGreaterThan(-10);
    expect(rec.lng).toBeLessThan(-6);
  });
  it("severity por escalão (< 100 ha → verde)", () => {
    expect(rec.severity).toBe("verde");
  });
  it("descrição inclui a causa real", () => {
    expect(rec.description).toContain("Causa:");
    expect(rec.description).toContain("Queimadas");
  });
  it("raw preserva propriedades + geocod de concelho", () => {
    expect((rec.raw as any).Cod_SGIF).toBe("20240149151");
    expect((rec.raw as any)._geocod).toBe("1603");
  });
});

describe("mapBurnFeature — feature agregada real (1990-1999, esquema mínimo)", () => {
  const feat = FIXTURE.features!.find((f) => f.id === "ardida_1990_1999.12655")!;
  const rec = mapBurnFeature(feat)!;

  it("usa o featureId quando não há código SGIF", () => {
    expect(rec.id).toBe("icnf-ardida_1990_1999.12655");
  });
  it("tem ano e área mas sem concelho/causa", () => {
    expect(rec.metricValue).toBeCloseTo(9994.08, 1);
    expect(rec.municipality).toBeNull();
    expect(rec.description).toBeNull();
  });
  it("occurredAt = <ano>-01-01 (sem data exata)", () => {
    expect(rec.occurredAt).toBe("1990-01-01T00:00:00Z");
  });
  it("severity vermelho (>= 1000 ha)", () => {
    expect(rec.severity).toBe("vermelho");
  });
});

describe("mapIcnf — FeatureCollection real completa", () => {
  const out = mapIcnf(FIXTURE);

  it("mapeia todas as features do fixture", () => {
    expect(out.length).toBe(FIXTURE.features!.length);
  });
  it("ids únicos com prefixo icnf-", () => {
    for (const r of out) expect(r.id).toMatch(/^icnf-/);
    expect(new Set(out.map((r) => r.id)).size).toBe(out.length);
  });
  it("source uniforme e todos type=incêndio historic=true", () => {
    for (const r of out) {
      expect(r.source).toBe("icnf.areas_ardidas");
      expect(r.type).toBe("incêndio");
      expect(r.historic).toBe(true);
    }
  });
  it("todos têm occurredAt ISO e metricValue numérico", () => {
    for (const r of out) {
      expect(String(r.occurredAt)).toMatch(/^\d{4}-\d{2}-\d{2}/);
      expect(typeof r.metricValue).toBe("number");
    }
  });
  it("tolera coleção vazia/nula", () => {
    expect(mapIcnf({})).toEqual([]);
    expect(mapIcnf({ features: [] })).toEqual([]);
    expect(mapIcnf(null)).toEqual([]);
  });
  it("descarta feature sem id nem ano nem área", () => {
    const fc: IcnfFeatureCollection = {
      features: [
        { id: undefined, properties: {} as IcnfFireProperties, geometry: null },
      ],
    };
    expect(mapIcnf(fc)).toEqual([]);
  });
});
