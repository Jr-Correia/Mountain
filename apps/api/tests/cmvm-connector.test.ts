/**
 * Teste do conector CMVM no caminho de HTML injetado (browser headless / fixture).
 * Verifica o fluxo completo parse → upsert em regulated_entities, sem rede.
 */
import { describe, test, expect, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ingestCmvm } from "../src/sources/cmvm/connector";
import { resetRegulatedEntities } from "./helpers/db";
import { resetSourceFiles } from "./helpers/db";
import { sql } from "../src/db/client";

const FIX = (name: string) => readFileSync(join(import.meta.dir, "fixtures", name), "utf-8");

describe("ingestCmvm — HTML injetado (fixtures reais)", () => {
  beforeEach(async () => {
    await resetRegulatedEntities();
    await resetSourceFiles();
  });

  test("parseia ambas as listas e faz upsert (20 cards + 15 linhas = 35)", async () => {
    const res = await ingestCmvm({
      alertasCmvmHtml: FIX("cmvm-alertas-cmvm.html"),
      alertasOutrasHtml: FIX("cmvm-alertas-outras-autoridades.html"),
    });
    expect(res.alertasCmvm).toBe(20);
    expect(res.alertasOutras).toBe(15);
    expect(res.regulatedEntities).toBe(35);

    const [{ count }] = await sql`SELECT count(*)::int as count FROM regulated_entities WHERE category = 'nao-autorizado'`;
    expect(count).toBe(35);
  });

  test("arquiva o HTML cru em source_files", async () => {
    await ingestCmvm({
      alertasCmvmHtml: FIX("cmvm-alertas-cmvm.html"),
      alertasOutrasHtml: FIX("cmvm-alertas-outras-autoridades.html"),
    });
    const [{ count }] = await sql`SELECT count(*)::int as count FROM source_files WHERE source = 'CMVM'`;
    expect(count).toBe(2);
  });

  test("é idempotente — segunda corrida não duplica", async () => {
    const opts = {
      alertasCmvmHtml: FIX("cmvm-alertas-cmvm.html"),
      alertasOutrasHtml: FIX("cmvm-alertas-outras-autoridades.html"),
    };
    await ingestCmvm(opts);
    await ingestCmvm(opts);
    const [{ count }] = await sql`SELECT count(*)::int as count FROM regulated_entities`;
    expect(count).toBe(35);
  });

  test("guarda URL externa de alerta (outras autoridades)", async () => {
    // injeta ambas as listas (cmvm vazio com shell) para não tentar rede
    await ingestCmvm({
      alertasCmvmHtml: '<div id="reactContainer"></div>',
      alertasOutrasHtml: FIX("cmvm-alertas-outras-autoridades.html"),
    });
    const [r] = await sql`SELECT url FROM regulated_entities WHERE entity_name = 'SWELFBROKER'`;
    expect(r.url).toBe("https://www.fca.org.uk/news/warnings/swelfbroker");
  });

  test("HTML sem listas → 0 linhas, sem lançar (tolerante)", async () => {
    // Simula o shell SPA (React container, sem cards nem tabela): parser devolve [].
    const shell = '<html><body><div id="reactContainer"></div></body></html>';
    const res = await ingestCmvm({ alertasCmvmHtml: shell, alertasOutrasHtml: shell });
    expect(res.regulatedEntities).toBe(0);
    expect(res.alertasCmvm).toBe(0);
    expect(res.alertasOutras).toBe(0);
  });
});
