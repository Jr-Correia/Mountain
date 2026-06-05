/**
 * Teste do conector Registo de Interesses com fetch injetado (sem rede real).
 * Valida o fluxo: discover (falha → fallback) → fetch JSON → parse → upsert.
 * Round-trip à BD de testes.
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resetMpInterests } from "./helpers/db";
import { ingestRegistoInteresses } from "../src/sources/registo-interesses/connector";
import { countMpInterests, byDeputy } from "../src/repo/mp-interests";

const fixtureJson = readFileSync(
  join(import.meta.dir, "fixtures", "registo-interesses-xv-sample.json"),
  "utf-8",
);

// fetch falso: a página da pasta (DARegistoBiografico) devolve HTML SEM o href
// (força o fallback para o URL conhecido); o doc.txt devolve o JSON da fixture.
function makeFetch(): typeof fetch {
  return (async (input: any) => {
    const url = String(input);
    if (url.includes("doc.txt")) {
      return new Response(fixtureJson, { status: 200, headers: { "content-type": "text/plain" } });
    }
    // página da pasta → HTML sem link útil
    return new Response("<html><body>sem link</body></html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
  }) as unknown as typeof fetch;
}

describe("ingestRegistoInteresses — fluxo com fetch injetado", () => {
  beforeEach(async () => {
    await resetMpInterests();
  });

  test("ingere a legislatura XV via fallback e grava na BD", async () => {
    const res = await ingestRegistoInteresses({
      legislaturas: ["XV"],
      fetchImpl: makeFetch(),
    });

    expect(res.legislaturasProcessed).toBe(1);
    expect(res.legislaturasParsed).toBe(1);
    expect(res.rows).toBeGreaterThan(20);
    expect(res.byLegislatura["XV"]).toBeGreaterThan(20);

    // persistiu na BD
    const total = await countMpInterests();
    expect(total).toBe(res.rows);

    // o Deputado rico tem participações sociais e cargos gravados
    const pedro = await byDeputy("Pedro Artur Barreirinhas Sales Guedes Coimbra");
    expect(pedro.length).toBeGreaterThan(15);
    expect(pedro.some((r) => r.category === "participacao-social" && r.entityName === "Banco Comercial Português")).toBe(true);
    expect(pedro.some((r) => r.category === "cargo")).toBe(true);
  });

  test("idempotente — segunda ingestão não duplica", async () => {
    const f = makeFetch();
    await ingestRegistoInteresses({ legislaturas: ["XV"], fetchImpl: f });
    const first = await countMpInterests();
    await ingestRegistoInteresses({ legislaturas: ["XV"], fetchImpl: f });
    const second = await countMpInterests();
    expect(second).toBe(first);
  });

  test("tolerante: resposta não-JSON é ignorada sem rebentar", async () => {
    const badFetch = (async (input: any) => {
      const url = String(input);
      if (url.includes("doc.txt")) {
        return new Response("<html>erro SharePoint</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }
      return new Response("<html></html>", { status: 200, headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;

    const res = await ingestRegistoInteresses({ legislaturas: ["XV"], fetchImpl: badFetch });
    expect(res.legislaturasProcessed).toBe(0);
    expect(res.rows).toBe(0);
    expect(await countMpInterests()).toBe(0);
  });
});
