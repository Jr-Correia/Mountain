import { describe, it, expect } from "bun:test";
import { mapAvisos } from "../src/realtime/sources/ipma-avisos";

const FIXTURE = [
  // aviso vermelho em Lisboa — deve ser incluído
  {
    idAreaAviso: "LSB",
    awarenessLevelID: "red",
    awarenessTypeName: "Chuva",
    startTime: "2026-01-15T06:00:00",
    endTime: "2026-01-15T18:00:00",
    text: "Chuva muito intensa esperada na região de Lisboa.",
  },
  // aviso laranja no Porto — deve ser incluído
  {
    idAreaAviso: "PTO",
    awarenessLevelID: "orange",
    awarenessTypeName: "Vento",
    startTime: "2026-01-15T09:00:00",
    endTime: "2026-01-15T21:00:00",
    text: "Vento forte com rajadas até 100 km/h.",
  },
  // aviso amarelo em Faro — deve ser incluído (yellow)
  {
    idAreaAviso: "FAR",
    awarenessLevelID: "yellow",
    awarenessTypeName: "Trovoada",
    startTime: "2026-01-15T12:00:00",
    endTime: "2026-01-15T20:00:00",
    text: null,
  },
  // aviso verde em Braga — deve ser IGNORADO
  {
    idAreaAviso: "BRG",
    awarenessLevelID: "green",
    awarenessTypeName: "Chuva",
    startTime: "2026-01-15T00:00:00",
    endTime: "2026-01-15T12:00:00",
    text: "Chuva fraca.",
  },
  // área desconhecida — deve ser IGNORADA
  {
    idAreaAviso: "DESCONHECIDO",
    awarenessLevelID: "red",
    awarenessTypeName: "Calor",
    startTime: "2026-01-15T10:00:00",
    endTime: "2026-01-15T22:00:00",
    text: "Calor extremo.",
  },
];

describe("mapAvisos", () => {
  const result = mapAvisos(FIXTURE);

  it("filtra green e áreas desconhecidas — devolve 3 eventos", () => {
    expect(result).toHaveLength(3);
  });

  it("aviso vermelho Lisboa — campos corretos", () => {
    const ev = result.find((e) => e.region === "Lisboa");
    expect(ev).toBeDefined();
    expect(ev!.id).toBe("ipma-aviso-LSB-Chuva-2026-01-15T06:00:00");
    expect(ev!.source).toBe("ipma.pt");
    expect(ev!.type).toBe("aviso-meteo");
    expect(ev!.severity).toBe("vermelho");
    expect(ev!.title).toBe("Chuva — Lisboa");
    expect(ev!.lat).toBeCloseTo(38.72);
    expect(ev!.lng).toBeCloseTo(-9.14);
    expect(ev!.occurredAt).toBe("2026-01-15T06:00:00");
    expect(ev!.description).toContain("Lisboa");
  });

  it("aviso laranja Porto — severidade laranja", () => {
    const ev = result.find((e) => e.region === "Porto");
    expect(ev).toBeDefined();
    expect(ev!.severity).toBe("laranja");
    expect(ev!.title).toBe("Vento — Porto");
  });

  it("aviso yellow Faro — severidade amarelo, descrição null", () => {
    const ev = result.find((e) => e.region === "Faro");
    expect(ev).toBeDefined();
    expect(ev!.severity).toBe("amarelo");
    expect(ev!.description).toBeNull();
  });

  it("array vazio → devolve []", () => {
    expect(mapAvisos([])).toEqual([]);
  });

  it("null/undefined no array → não explode", () => {
    expect(() => mapAvisos([null as any, undefined as any])).not.toThrow();
  });
});
