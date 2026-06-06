/**
 * Testa ingestInfraPt com fetch INJECTADO (sem rede).
 * Verifica: resolve URL → fetch XLSX → magic-bytes → archiveRaw → map → upsert;
 * arquivo dos shapefiles .zip (sem parsing); tolerância a falhas.
 *
 * O conector usa o cliente dados-gov (resolveResourceUrl/getDataset) que chama o
 * `fetch` GLOBAL; o download de recursos usa o `fetchImpl` injectado. Por isso o
 * teste substitui ambos pelo mesmo mock (e restaura o global no fim).
 */
import { test, expect, describe, beforeEach, afterEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetInfraNetwork, resetSourceFiles } from "./helpers/db";
import { ingestInfraPt, SHAPEFILE_SLUGS } from "../src/sources/infra-pt/connector";
import { countInfraNetwork, countInfraNetworkByKind } from "../src/repo/infra-network";
import { sql } from "../src/db/client";

const XLSX_BYTES = readFileSync(
  join(import.meta.dir, "fixtures", "infra-pt-estacoes-sample.xlsx"),
);

// ZIP mínimo válido (apenas magic-bytes PK\x03\x04 + padding) — o conector só
// verifica o magic e arquiva os bytes; não parseia a geometria.
const FAKE_ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x00, 0x00]);

// Metadata uData de um dataset (resources com a URL pedida).
function datasetJson(slug: string, resources: any[]) {
  return JSON.stringify({ id: slug, slug, title: slug, resources });
}

const ESTACOES_XLSX_URL = "https://dados.gov.pt/s/resources/estacoes-e-apeadeiros/x/estacoes-e-apeadeiros.xlsx";

function mkFetch(opts: { failShapefiles?: boolean } = {}): typeof fetch {
  return (async (input: any) => {
    const url = typeof input === "string" ? input : input.url;

    // 1) Metadata do dataset de estações (para resolveResourceUrl).
    if (url.includes("/datasets/estacoes-e-apeadeiros/")) {
      return new Response(
        datasetJson("estacoes-e-apeadeiros", [
          { format: "xlsx", title: "estacoes-e-apeadeiros.xlsx", url: ESTACOES_XLSX_URL, last_modified: "2026-04-15T17:19:46Z" },
          { format: "zip", title: "estacoes-e-apeadeiros.zip", url: "https://x/estacoes.zip", last_modified: "2026-04-15T17:20:52Z" },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    // 2) Metadata dos datasets de shapefile (getDataset).
    for (const slug of SHAPEFILE_SLUGS) {
      if (url.includes(`/datasets/${slug}/`)) {
        return new Response(
          datasetJson(slug, [
            { format: "zip", title: `${slug}.zip`, url: `https://x/${slug}.zip` },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
    }

    // 3) Download do XLSX de estações.
    if (url === ESTACOES_XLSX_URL) {
      return new Response(XLSX_BYTES, {
        status: 200,
        headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      });
    }

    // 4) Download dos shapefiles .zip.
    if (/\/(rede-rodoviaria-nacional|rede-ferroviaria-nacional|ecopistas)\.zip$/.test(url)) {
      if (opts.failShapefiles) return new Response("erro", { status: 500 });
      return new Response(FAKE_ZIP, { status: 200, headers: { "content-type": "application/zip" } });
    }

    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
}

describe("ingestInfraPt — fetch injectado", () => {
  const realFetch = globalThis.fetch;

  beforeEach(async () => {
    await resetInfraNetwork();
    await resetSourceFiles();
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test("ingere estações/apeadeiros do XLSX real: map+upsert+archiveRaw", async () => {
    const f = mkFetch();
    globalThis.fetch = f;
    const res = await ingestInfraPt({ fetchImpl: f, archiveShapefiles: false, delayMs: 0 });

    // 12 linhas no fixture real.
    expect(res.upserted).toBe(12);
    expect(res.failed).toEqual([]);
    expect(await countInfraNetwork()).toBe(12);

    const byKind = await countInfraNetworkByKind();
    expect(byKind["estação"]).toBeGreaterThan(0);
    expect(byKind["apeadeiro"]).toBeGreaterThan(0);

    // Registo concreto.
    const [row] = await sql`
      SELECT kind, name, line, municipality, district
      FROM infra_network WHERE id = 'ip:estacoes:estacao:maceda:linha-do-norte'`;
    expect(row.kind).toBe("estação");
    expect(row.name).toBe("Maceda");
    expect(row.line).toBe("Linha do Norte");
    expect(row.municipality).toBe("OVAR");

    // archiveRaw gravou o XLSX cru.
    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM source_files WHERE source = 'infraestruturas-portugal' AND kind = 'xlsx'`;
    expect(count).toBe(1);
  });

  test("arquiva os 3 shapefiles .zip sem parsing de geometria", async () => {
    const f = mkFetch();
    globalThis.fetch = f;
    const res = await ingestInfraPt({ fetchImpl: f, archiveShapefiles: true, delayMs: 0 });

    expect(res.shapefilesArchived).toBe(3);
    const [{ count }] = await sql`
      SELECT count(*)::int AS count FROM source_files WHERE source = 'infraestruturas-portugal' AND kind = 'shapefile-zip'`;
    expect(count).toBe(3);
    // nenhuma geometria foi para infra_network além dos nós do XLSX.
    expect(await countInfraNetwork()).toBe(12);
  });

  test("tolerante: falha no download dos shapefiles não impede a ingestão do XLSX", async () => {
    const f = mkFetch({ failShapefiles: true });
    globalThis.fetch = f;
    const res = await ingestInfraPt({ fetchImpl: f, archiveShapefiles: true, delayMs: 0 });

    expect(res.upserted).toBe(12);
    expect(res.shapefilesArchived).toBe(0);
    expect(res.failed.length).toBe(3);
    expect(await countInfraNetwork()).toBe(12);
  });

  test("upsert é idempotente entre duas ingestões", async () => {
    const f = mkFetch();
    globalThis.fetch = f;
    await ingestInfraPt({ fetchImpl: f, archiveShapefiles: false, delayMs: 0 });
    await ingestInfraPt({ fetchImpl: f, archiveShapefiles: false, delayMs: 0 });
    expect(await countInfraNetwork()).toBe(12);
  });
});
