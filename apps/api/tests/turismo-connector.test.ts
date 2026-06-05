/**
 * Testa ingestTurismo com fetch INJECTADO (sem rede).
 * Verifica: fetch→archiveRaw→map→upsert por dataset; tolerância à falha de um
 * dataset; fallback para mirror quando o primário falha.
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetTourism, resetSourceFiles } from "./helpers/db";
import { ingestTurismo, TURISMO_DATASETS } from "../src/sources/turismo/connector";
import { countTourismEstablishments } from "../src/repo/tourism";
import { sql } from "../src/db/client";

const ET = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures/turismo-et-existentes-sample.json"), "utf-8"),
) as { features: any[]; spatialReference: any };

// Resposta ArcGIS a partir de uma lista de features (página única).
function arcgisPage(features: any[], exceeded = false) {
  return JSON.stringify({
    spatialReference: { wkid: 102100, latestWkid: 3857 },
    exceededTransferLimit: exceeded,
    features,
  });
}

function mkFetch(handler: (url: string) => { status?: number; body: string }): typeof fetch {
  return (async (input: any) => {
    const url = typeof input === "string" ? input : input.url;
    const { status = 200, body } = handler(url);
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
}

const etDataset = TURISMO_DATASETS.find((d) => d.slug === "empreendimentos-turisticos")!;

describe("ingestTurismo — fetch injectado", () => {
  beforeEach(async () => {
    await resetTourism();
    await resetSourceFiles();
  });

  test("ingere 1 dataset ET (features reais): map+upsert+archiveRaw", async () => {
    const calls: string[] = [];
    const res = await ingestTurismo({
      datasets: [etDataset],
      fetchImpl: mkFetch((url) => {
        calls.push(url);
        // 1ª página: as 3 features reais; 2ª página: vazia → para.
        const u = new URL(url);
        const offset = Number(u.searchParams.get("resultOffset") ?? "0");
        return { body: arcgisPage(offset === 0 ? ET.features : []) };
      }),
    });

    expect(res.datasets).toBe(1);
    expect(res.featuresSeen).toBe(3);
    expect(res.upserted).toBe(3);
    expect(res.failed).toEqual([]);
    expect(await countTourismEstablishments()).toBe(3);

    // Confirma um registo concreto e o kind.
    const [row] = await sql`SELECT kind, name, registration_num FROM tourism_establishments WHERE id = 'empreendimento:7859'`;
    expect(row.kind).toBe("empreendimento");
    expect(row.registration_num).toBe("7859");

    // archiveRaw gravou o JSON cru das features.
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM source_files WHERE source = 'turismo-portugal'`;
    expect(count).toBe(1);
    // Pediu o /query no FeatureServer.
    expect(calls.some((u) => /\/query/.test(u))).toBe(true);
  });

  test("dataset que falha não interrompe os restantes", async () => {
    const ok = { ...etDataset, slug: "ok-ds" };
    const bad = { ...etDataset, slug: "bad-ds", featureServerUrl: "https://bad/FeatureServer/0", mirrorUrls: [] };
    const res = await ingestTurismo({
      datasets: [bad, ok],
      fetchImpl: mkFetch((url) => {
        if (url.includes("bad")) return { status: 500, body: "boom" };
        const u = new URL(url);
        const offset = Number(u.searchParams.get("resultOffset") ?? "0");
        return { body: arcgisPage(offset === 0 ? ET.features : []) };
      }),
    });

    expect(res.failed).toEqual(["bad-ds"]);
    expect(res.upserted).toBe(3); // só o ok-ds entrou
    expect(await countTourismEstablishments()).toBe(3);
  });

  test("fallback para mirror quando o primário falha", async () => {
    const ds = {
      ...etDataset,
      slug: "mirror-ds",
      featureServerUrl: "https://primary-down/FeatureServer/0",
      mirrorUrls: ["https://mirror-up/FeatureServer/0"],
    };
    const hits: string[] = [];
    const res = await ingestTurismo({
      datasets: [ds],
      fetchImpl: mkFetch((url) => {
        hits.push(url);
        if (url.includes("primary-down")) return { status: 503, body: "down" };
        const u = new URL(url);
        const offset = Number(u.searchParams.get("resultOffset") ?? "0");
        return { body: arcgisPage(offset === 0 ? ET.features : []) };
      }),
    });

    expect(res.upserted).toBe(3);
    expect(res.failed).toEqual([]);
    expect(hits.some((u) => u.includes("primary-down"))).toBe(true);
    expect(hits.some((u) => u.includes("mirror-up"))).toBe(true);
  });

  test("TURISMO_DATASETS cobre os 5 alvos de alto valor", () => {
    const slugs = TURISMO_DATASETS.map((d) => d.slug).sort();
    expect(slugs).toEqual(
      ["agencias-viagens", "alojamento-local", "bingos", "casinos", "empreendimentos-turisticos"].sort(),
    );
    // Casinos e Bingos presentes (alto valor).
    expect(TURISMO_DATASETS.some((d) => d.config.kind === "casino")).toBe(true);
    expect(TURISMO_DATASETS.some((d) => d.config.kind === "bingo")).toBe(true);
  });
});
