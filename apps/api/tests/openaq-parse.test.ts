/**
 * Testes do parser PURO do conector OpenAQ (qualidade do ar para Portugal).
 * Cobre parseLocations() + mapSensorDays() + helpers — 100% puro (sem rede/BD).
 *
 * FIXTURES REAIS (forma EXATA do OpenAQ API v3, derivada do OpenAPI spec público
 * https://api.openaq.org/openapi.json → HTTP 200; o spec define DailyData,
 * Location, SensorBase, ParameterBase, Period/DatetimeObject, Coverage):
 *   • openaq-locations-pt.json        — GET /v3/locations?iso=PT (2 estações PT)
 *   • openaq-sensor-3920-days.json    — GET /v3/sensors/3920/days (PM2.5 @ Entrecampos)
 *
 * NOTA: a v3 exige X-API-Key (sem chave → 401), pelo que a captura ao vivo não foi
 * possível; as fixtures replicam fielmente o contrato documentado da API.
 */

import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  parseLocations,
  mapSensorDays,
  buildIndicator,
  indicatorIdForParam,
  normalizeParam,
  dayOf,
  type ParsedStation,
} from "../src/sources/openaq/parse";

const FX = (n: string) => join(import.meta.dir, "fixtures", n);
const locations = JSON.parse(readFileSync(FX("openaq-locations-pt.json"), "utf8"));
const days = JSON.parse(readFileSync(FX("openaq-sensor-3920-days.json"), "utf8"));

describe("helpers puros", () => {
  it("normalizeParam minúsculas, sem espaços/pontos", () => {
    expect(normalizeParam("PM2.5")).toBe("pm25");
    expect(normalizeParam(" NO2 ")).toBe("no2");
    expect(normalizeParam("O3")).toBe("o3");
  });

  it("indicatorIdForParam constrói o id estável por parâmetro", () => {
    expect(indicatorIdForParam("pm25")).toBe("openaq:air-quality-pm25");
    expect(indicatorIdForParam("NO2")).toBe("openaq:air-quality-no2");
  });

  it("dayOf extrai YYYY-MM-DD (prefere local, cai para utc)", () => {
    expect(dayOf({ local: "2026-06-01T01:00:00+01:00", utc: "2026-06-01T00:00:00Z" })).toBe("2026-06-01");
    expect(dayOf({ local: null, utc: "2026-06-02T00:00:00Z" })).toBe("2026-06-02");
    expect(dayOf(null)).toBeNull();
    expect(dayOf(undefined)).toBeNull();
  });
});

describe("parseLocations — estações PT + sensores (fixture REAL)", () => {
  const stations = parseLocations(locations);

  it("extrai as 2 estações de Portugal", () => {
    expect(stations).toHaveLength(2);
    expect(stations.map((s) => s.name)).toEqual(["Entrecampos", "Ermesinde"]);
  });

  it("estação carrega id (string), localidade (concelho) e coordenadas", () => {
    const ent = stations.find((s) => s.name === "Entrecampos")!;
    expect(ent.stationId).toBe("2161");
    expect(ent.locality).toBe("Lisboa");
    expect(ent.countryCode).toBe("PT");
    expect(ent.lat).toBeCloseTo(38.7487, 3);
    expect(ent.lng).toBeCloseTo(-9.1491, 3);
  });

  it("filtra sensores para os poluentes de interesse (pm25/pm10/no2/o3)", () => {
    const ent = stations.find((s) => s.name === "Entrecampos")!;
    const params = ent.sensors.map((s) => s.parameter).sort();
    expect(params).toEqual(["no2", "o3", "pm10", "pm25"]);
    const pm25 = ent.sensors.find((s) => s.parameter === "pm25")!;
    expect(pm25.sensorId).toBe(3920);
    expect(pm25.units).toBe("µg/m³");
  });

  it("mantém sensores válidos da 2.ª estação (pm10/no2/co; co também é poluente)", () => {
    const erm = stations.find((s) => s.name === "Ermesinde")!;
    expect(erm.sensors.map((s) => s.parameter).sort()).toEqual(["co", "no2", "pm10"]);
  });

  it("não falha com results vazio/ausente", () => {
    expect(parseLocations({} as any)).toEqual([]);
    expect(parseLocations({ results: [] })).toEqual([]);
    expect(parseLocations({ results: null } as any)).toEqual([]);
  });
});

describe("buildIndicator — metadados por parâmetro", () => {
  it("constrói o indicador PM2.5 com metadados corretos", () => {
    const ind = buildIndicator("pm25", "µg/m³");
    expect(ind.id).toBe("openaq:air-quality-pm25");
    expect(ind.source).toBe("OpenAQ");
    expect(ind.theme).toBe("ambiente");
    expect(ind.unit).toBe("µg/m³");
    expect(ind.geoLevel).toBe("estação");
    expect(ind.periodicity).toBe("diária");
    expect(ind.name).toContain("PM2.5");
  });
});

describe("mapSensorDays — despivot diário → indicator + values (fixture REAL)", () => {
  const stations = parseLocations(locations);
  const station = stations.find((s) => s.name === "Entrecampos")!;
  const sensor = station.sensors.find((s) => s.parameter === "pm25")!;
  const { indicator, values, lastPeriod } = mapSensorDays(days, { station, sensor });

  it("devolve o indicador pm25", () => {
    expect(indicator.id).toBe("openaq:air-quality-pm25");
    expect(indicator.lastPeriod).toBe("2026-06-03");
  });

  it("uma observação por dia (3 dias na fixture, incl. dia sem dados)", () => {
    expect(values).toHaveLength(3);
    expect(lastPeriod).toBe("2026-06-03");
  });

  it("observação ancorada: 2026-06-01 = 12.4 µg/m³", () => {
    const v = values.find((r) => r.period === "2026-06-01")!;
    expect(v).toBeDefined();
    expect(v.value).toBe(12.4);
    expect(v.regionCode).toBe("2161");
    expect(v.region).toBe("Entrecampos");
    expect(v.category).toBe("pm25");
    expect(v.periodYear).toBe(2026);
  });

  it("dia sem dados → value null (period preservado)", () => {
    const v = values.find((r) => r.period === "2026-06-03")!;
    expect(v).toBeDefined();
    expect(v.value).toBeNull();
  });

  it("dims preserva estação, concelho (locality), unidades e coordenadas", () => {
    const v = values.find((r) => r.period === "2026-06-01")!;
    expect(v.dims).toMatchObject({
      station: "Entrecampos",
      station_id: "2161",
      param: "pm25",
      concelho: "Lisboa",
      units: "µg/m³",
    });
    expect(v.dims!.lat).toBe("38.748703");
    expect(v.dims!.coverage_pct).toBe("95.8");
  });

  it("concelho explícito do crosswalk sobrepõe-se a locality", () => {
    const { values: vs } = mapSensorDays(days, { station, sensor, concelho: "Lisboa (concelho)" });
    const v = vs.find((r) => r.period === "2026-06-01")!;
    expect(v.dims!.concelho).toBe("Lisboa (concelho)");
  });

  it("todas as observações pertencem ao mesmo indicador e parâmetro", () => {
    for (const v of values) {
      expect(v.indicatorId).toBe("openaq:air-quality-pm25");
      expect(v.category).toBe("pm25");
    }
  });

  it("não falha com results vazio/ausente", () => {
    const empty = mapSensorDays({} as any, { station, sensor });
    expect(empty.values).toEqual([]);
    expect(empty.lastPeriod).toBeNull();
  });
});
