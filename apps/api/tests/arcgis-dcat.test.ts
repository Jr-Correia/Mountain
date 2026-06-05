/**
 * Testa o adaptador REUTILIZÁVEL ArcGIS-DCAT (sources/arcgis-dcat/client.ts):
 *  - fetchDcatFeed contra um fixture DCAT REAL do Turismo de Portugal (2026-06-05);
 *  - fetchArcgisFeatures: paginação por resultOffset + exceededTransferLimit;
 *  - geometryToLatLng: conversão Web Mercator → WGS84;
 *  - buildQueryUrl: layer embutida vs serviço.
 * fetch INJECTADO — sem rede.
 */

import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  fetchDcatFeed,
  fetchArcgisFeatures,
  pickFeatureServerUrl,
  buildQueryUrl,
  geometryToLatLng,
  mercatorYToLat,
  mercatorXToLng,
} from "../src/sources/arcgis-dcat/client";

const DCAT_TEXT = readFileSync(
  join(import.meta.dir, "fixtures/turismo-dcat-sample.json"),
  "utf-8",
);

function jsonFetch(handler: (url: string) => { status?: number; body: string }): typeof fetch {
  return (async (input: any) => {
    const url = typeof input === "string" ? input : input.url;
    const { status = 200, body } = handler(url);
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

describe("pickFeatureServerUrl / buildQueryUrl", () => {
  it("escolhe a distribuição ArcGIS REST (Feature/MapServer)", () => {
    const url = pickFeatureServerUrl([
      { accessURL: "https://x/page" },
      { accessURL: "https://h/arcgis/rest/services/TDP/OpenData_AL/MapServer/6" },
    ]);
    expect(url).toBe("https://h/arcgis/rest/services/TDP/OpenData_AL/MapServer/6");
  });

  it("buildQueryUrl mantém a layer embutida (.../MapServer/6)", () => {
    const u = buildQueryUrl("https://h/arcgis/rest/services/TDP/OpenData_AL/MapServer/6");
    expect(u).toContain("/MapServer/6/query");
    expect(u).not.toContain("/6/0/query");
  });

  it("buildQueryUrl acrescenta a layer quando o URL é o serviço (.../FeatureServer)", () => {
    const u = buildQueryUrl("https://h/arcgis/rest/services/X/FeatureServer", 0);
    expect(u).toContain("/FeatureServer/0/query");
  });

  it("buildQueryUrl inclui where/outFields/f por defeito", () => {
    const u = buildQueryUrl("https://h/X/FeatureServer/0");
    expect(u).toContain("where=1%3D1");
    expect(u).toContain("outFields=*");
    expect(u).toContain("f=json");
  });
});

describe("geometryToLatLng — Web Mercator → WGS84", () => {
  it("converte um ponto mercator do Porto para WGS84", () => {
    const { lat, lng } = geometryToLatLng(
      { x: -959275.5498, y: 5032306.2771 },
      { wkid: 102100, latestWkid: 3857 },
    );
    expect(lat).toBeCloseTo(41.135, 2);
    expect(lng).toBeCloseTo(-8.617, 2);
  });

  it("reconhece graus quando |x|<=180 e |y|<=90", () => {
    const { lat, lng } = geometryToLatLng({ x: -8.61, y: 41.15 });
    expect(lat).toBe(41.15);
    expect(lng).toBe(-8.61);
  });

  it("devolve nulls para geometria não-ponto ou ausente", () => {
    expect(geometryToLatLng(null)).toEqual({ lat: null, lng: null });
    expect(geometryToLatLng({ rings: [] })).toEqual({ lat: null, lng: null });
  });

  it("inversa básica mercator↔graus", () => {
    expect(mercatorYToLat(0)).toBeCloseTo(0, 6);
    expect(mercatorXToLng(0)).toBeCloseTo(0, 6);
  });
});

describe("fetchDcatFeed — fixture REAL", () => {
  it("lê datasets e enriquece featureServerUrl", async () => {
    const datasets = await fetchDcatFeed(
      "https://dadosabertos.turismodeportugal.pt/api/feed/dcat-us/1.1.json",
      { fetchImpl: jsonFetch(() => ({ body: DCAT_TEXT })) },
    );
    expect(datasets.length).toBe(5);
    const al = datasets.find((d) => d.title === "Estabelecimentos de Alojamento Local")!;
    expect(al.featureServerUrl).toContain("OpenData_AL/MapServer/6");
    // O dataset 'sigtur' não tem FeatureServer → null.
    const sigtur = datasets.find((d) => d.title === "sigtur")!;
    expect(sigtur.featureServerUrl).toBeNull();
  });

  it("acrescenta o caminho do feed quando recebe só a base do portal", async () => {
    let called = "";
    await fetchDcatFeed("https://dadosabertos.turismodeportugal.pt", {
      fetchImpl: jsonFetch((url) => {
        called = url;
        return { body: DCAT_TEXT };
      }),
    });
    expect(called).toBe(
      "https://dadosabertos.turismodeportugal.pt/api/feed/dcat-us/1.1.json",
    );
  });
});

describe("fetchArcgisFeatures — paginação + exceededTransferLimit", () => {
  // Servidor simulado: 2500 features, página de 1000, exceededTransferLimit nas
  // páginas cheias. Verifica que pagina por resultOffset até esvaziar.
  function makeServer(total: number, pageSize: number) {
    const calls: number[] = [];
    const fetchImpl = jsonFetch((url) => {
      const u = new URL(url);
      const offset = Number(u.searchParams.get("resultOffset") ?? "0");
      const count = Number(u.searchParams.get("resultRecordCount") ?? String(pageSize));
      calls.push(offset);
      const remaining = Math.max(0, total - offset);
      const n = Math.min(count, remaining);
      const features = Array.from({ length: n }, (_, i) => ({
        attributes: { OBJECTID: offset + i + 1, Denominacao: `F${offset + i + 1}` },
        geometry: { x: -959275.5, y: 5032306.2 },
      }));
      return {
        body: JSON.stringify({
          spatialReference: { wkid: 102100, latestWkid: 3857 },
          exceededTransferLimit: offset + n < total,
          features,
        }),
      };
    });
    return { fetchImpl, calls };
  }

  it("recolhe todas as features paginando por resultOffset", async () => {
    const { fetchImpl, calls } = makeServer(2500, 1000);
    const recs = await fetchArcgisFeatures(
      "https://h/arcgis/rest/services/X/FeatureServer/0",
      { pageSize: 1000, fetchImpl },
    );
    expect(recs.length).toBe(2500);
    expect(calls).toEqual([0, 1000, 2000]); // 3 páginas (1000,1000,500)
    // attributes preservados + lat/lng convertidos do mercator.
    expect(recs[0].attributes.Denominacao).toBe("F1");
    expect(recs[0].lat).toBeCloseTo(41.135, 2);
    expect(recs[0].lng).toBeCloseTo(-8.617, 2);
  });

  it("para quando a página vem vazia (sem exceededTransferLimit)", async () => {
    const { fetchImpl, calls } = makeServer(800, 1000);
    const recs = await fetchArcgisFeatures("https://h/X/FeatureServer/0", {
      pageSize: 1000,
      fetchImpl,
    });
    expect(recs.length).toBe(800);
    expect(calls).toEqual([0]); // página única < pageSize → para
  });

  it("propaga erro lógico do ArcGIS (HTTP 200 com {error})", async () => {
    const fetchImpl = jsonFetch(() => ({
      body: JSON.stringify({ error: { code: 400, message: "Invalid query" } }),
    }));
    await expect(
      fetchArcgisFeatures("https://h/X/FeatureServer/0", { fetchImpl }),
    ).rejects.toThrow(/ArcGIS error 400/);
  });
});
