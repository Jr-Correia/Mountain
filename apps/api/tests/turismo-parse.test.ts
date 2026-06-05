/**
 * Testa o mapper PURO do Turismo de Portugal contra fixtures REAIS.
 * - Empreendimentos Turísticos: features REAIS capturadas ao vivo de
 *   services3.arcgis.com/.../ET_Existentes/FeatureServer/0 (2026-06-05).
 * - AL/Casinos/Agências/Bingos: features no formato real (nomes de campos
 *   verificados ao vivo via metadata ArcGIS Hub) — exercitam cada config.
 * Sem rede, sem BD — só lógica de transformação.
 */

import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  mapTurismoFeature,
  parseLatLongField,
  isPlausiblePtCoord,
  extractNif,
  type TurismoDatasetConfig,
} from "../src/sources/turismo/parse";
import { TURISMO_DATASETS } from "../src/sources/turismo/connector";

const ET = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures/turismo-et-existentes-sample.json"), "utf-8"),
) as { features: { attributes: Record<string, unknown>; geometry: any }[] };

const SAMPLES = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures/turismo-datasets-sample.json"), "utf-8"),
) as Record<string, { attributes: Record<string, unknown>; geometry: any }>;

const cfgFor = (slug: string): TurismoDatasetConfig =>
  TURISMO_DATASETS.find((d) => d.slug === slug)!.config;

describe("helpers puros", () => {
  it("parseLatLongField — formato TdP 'lat ; lng' com vírgula decimal", () => {
    expect(parseLatLongField("40,75017921 ; -8,39845223")).toEqual({
      lat: 40.75017921,
      lng: -8.39845223,
    });
  });

  it("parseLatLongField — formato 'lat, lng' com ponto decimal", () => {
    expect(parseLatLongField("38.7, -9.1")).toEqual({ lat: 38.7, lng: -9.1 });
  });

  it("parseLatLongField — lixo/nulo → nulls", () => {
    expect(parseLatLongField(null)).toEqual({ lat: null, lng: null });
    expect(parseLatLongField("")).toEqual({ lat: null, lng: null });
    expect(parseLatLongField("sem coords")).toEqual({ lat: null, lng: null });
  });

  it("isPlausiblePtCoord aceita Portugal e rejeita fora/null", () => {
    expect(isPlausiblePtCoord(41.15, -8.61)).toBe(true); // Porto
    expect(isPlausiblePtCoord(38.7, -27.2)).toBe(true); // Açores
    expect(isPlausiblePtCoord(null, -8.6)).toBe(false);
    expect(isPlausiblePtCoord(51.5, -0.1)).toBe(false); // Londres
  });

  it("extractNif extrai 9 dígitos quando presentes", () => {
    expect(extractNif("NIPC 501234567")).toBe("501234567");
    expect(extractNif("Estoril Sol III, S.A.")).toBeNull();
    expect(extractNif(null)).toBeNull();
  });
});

describe("mapTurismoFeature — Empreendimentos Turísticos (fixture REAL)", () => {
  const cfg = cfgFor("empreendimentos-turisticos");
  const first = ET.features[0];
  const row = mapTurismoFeature(first.attributes, cfg)!;

  it("mapeia campos chave do primeiro ET real", () => {
    expect(row.kind).toBe("empreendimento");
    expect(row.name).toBe("Moleiro da Costa Má - Wellness & Spa");
    expect(row.registrationNum).toBe("7859"); // RNET
    expect(row.municipality).toBe("Sever do Vouga");
    expect(row.district).toBe("Aveiro");
    expect(row.status).toBe("ETExistente"); // Situacao
  });

  it("id é determinístico '<kind>:<registo>'", () => {
    expect(row.id).toBe("empreendimento:7859");
  });

  it("coordenadas vêm do campo LatLong (WGS84) e são plausíveis", () => {
    expect(row.lat).toBeCloseTo(40.75017921, 5);
    expect(row.lng).toBeCloseTo(-8.39845223, 5);
    expect(isPlausiblePtCoord(row.lat, row.lng)).toBe(true);
  });

  it("raw preserva os attributes integrais", () => {
    expect(row.raw).toHaveProperty("Promotor");
    expect(row.raw).toHaveProperty("RNET");
  });

  it("mapeia todas as 3 features reais com id e nome", () => {
    for (const f of ET.features) {
      const r = mapTurismoFeature(f.attributes, cfg)!;
      expect(r).not.toBeNull();
      expect(r.id).toMatch(/^empreendimento:/);
      expect(r.name).toBeTruthy();
    }
  });
});

describe("mapTurismoFeature — Alojamento Local", () => {
  const cfg = cfgFor("alojamento-local");
  const row = mapTurismoFeature(SAMPLES["alojamento-local"].attributes, cfg)!;

  it("usa NrRNAL como registo e Modalidade como status", () => {
    expect(row.kind).toBe("alojamento-local");
    expect(row.name).toBe("Casa do Mirante");
    expect(row.registrationNum).toBe("123456");
    expect(row.id).toBe("alojamento-local:123456");
    expect(row.status).toBe("Apartamento");
    expect(row.municipality).toBe("Porto");
  });
});

describe("mapTurismoFeature — Casinos / Bingos (sem nº registo → id por OBJECTID)", () => {
  it("Casino: id por OBJECTID, exploradora no status", () => {
    const cfg = cfgFor("casinos");
    const row = mapTurismoFeature(SAMPLES["casino"].attributes, cfg)!;
    expect(row.kind).toBe("casino");
    expect(row.name).toBe("Casino Estoril");
    expect(row.registrationNum).toBeNull();
    expect(row.id).toBe("casino:7"); // OBJECTID
    expect(row.status).toBe("Estoril Sol III - Turismo, Animação e Jogo, S.A.");
    expect(row.municipality).toBe("Cascais");
  });

  it("Bingo sem LatLong cai para a geometria convertida (Web Mercator → WGS84)", () => {
    const cfg = cfgFor("bingos");
    const s = SAMPLES["bingo-sem-coordenadas"];
    // Sem LatLong → usa lat/lng do adaptador (geometria). Simulamos a conversão.
    const row = mapTurismoFeature(s.attributes, cfg, { lat: 40.205, lng: -9.083 })!;
    expect(row.kind).toBe("bingo");
    expect(row.id).toBe("bingo:3");
    expect(row.lat).toBeCloseTo(40.205, 3);
    expect(row.lng).toBeCloseTo(-9.083, 3);
  });
});

describe("mapTurismoFeature — Agências de Viagens (RNAVT)", () => {
  const cfg = cfgFor("agencias-viagens");
  const row = mapTurismoFeature(SAMPLES["agencia-viagens"].attributes, cfg)!;

  it("usa NrRNAVT (Double) como registo", () => {
    expect(row.kind).toBe("agencia-viagens");
    expect(row.name).toBe("Viagens Abreu, S.A.");
    expect(row.registrationNum).toBe("2345");
    expect(row.id).toBe("agencia-viagens:2345");
  });
});

describe("mapTurismoFeature — robustez", () => {
  it("devolve null sem chave estável (sem registo nem OBJECTID)", () => {
    const cfg = cfgFor("casinos");
    expect(mapTurismoFeature({ Denominacao: "Sem id" }, cfg)).toBeNull();
  });

  it("ignora coordenadas implausíveis do LatLong", () => {
    const cfg = cfgFor("casinos");
    const row = mapTurismoFeature(
      { OBJECTID: 9, Denominacao: "X", LatLong: "0 ; 0" },
      cfg,
    )!;
    expect(row.lat).toBeNull();
    expect(row.lng).toBeNull();
  });
});
