/**
 * Testes do parser PURO do CMVM (sem IO).
 * Fixtures REAIS capturados por recon live (2026-06-05) do Portal do Investidor (OutSystems SPA):
 *   - cmvm-alertas-cmvm.html               → lista de cards (GCCardLayout) de alertas CMVM
 *   - cmvm-alertas-outras-autoridades.html → tabela paginada de alertas ESMA/IOSCO
 *
 * O parser deve detetar AUTOMATICAMENTE o layout (cards vs tabela) e devolver
 * RegulatedEntity[] com category='nao-autorizado'.
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  parseCmvmAlertas,
  parseCmvmAlertasCmvm,
  parseCmvmAlertasOutrasAutoridades,
} from "../src/sources/cmvm/parse";

const FIX = (name: string) =>
  readFileSync(join(import.meta.dir, "fixtures", name), "utf-8");

const cmvmHtml = FIX("cmvm-alertas-cmvm.html");
const outrasHtml = FIX("cmvm-alertas-outras-autoridades.html");

describe("parseCmvmAlertasCmvm — fixture real (cards GCCardLayout)", () => {
  const rows = parseCmvmAlertasCmvm(cmvmHtml);

  it("extrai os 20 alertas da lista", () => {
    expect(rows.length).toBe(20);
  });

  it("classifica tudo como nao-autorizado / regulador CMVM", () => {
    expect(rows.every((r) => r.category === "nao-autorizado")).toBe(true);
    expect(rows.every((r) => r.regulator === "CMVM")).toBe(true);
    expect(rows.every((r) => r.status === "alerta")).toBe(true);
  });

  it("limpa o prefixo 'CMVM alerta os investidores sobre a/o' do nome", () => {
    const first = rows[0];
    expect(first.entityName).toBe("Roctec Futures Limited");
    // entidade sem artigo ("sobre Gonçalo...") também é tratada
    const goncalo = rows.find((r) => /Gonçalo Sousa Pereira/.test(r.entityName ?? ""));
    expect(goncalo).toBeDefined();
    expect(goncalo!.entityName).toBe("Gonçalo Sousa Pereira (James Pereira)");
  });

  it("converte o mês PT abreviado para data ISO", () => {
    // 19 Jan 2026 → detail.alertDate ISO
    expect(rows[0].detail?.alertDate).toBe("2026-01-19");
    const fin = rows.find((r) => r.entityName === "Financeiro Trader");
    expect(fin!.detail?.alertDate).toBe("2024-03-19");
  });

  it("gera id determinístico e estável (slug do nome)", () => {
    const a = parseCmvmAlertasCmvm(cmvmHtml);
    const b = parseCmvmAlertasCmvm(cmvmHtml);
    expect(a[0].id).toBe(b[0].id);
    expect(a[0].id.startsWith("cmvm:nao-autorizado:")).toBe(true);
  });

  it("mantém o título bruto em raw", () => {
    expect(rows[0].raw.title).toContain("CMVM alerta os investidores");
  });

  it("nif é null (alertas não trazem NIF)", () => {
    expect(rows.every((r) => r.nif === null)).toBe(true);
  });
});

describe("parseCmvmAlertasOutrasAutoridades — fixture real (tabela paginada)", () => {
  const rows = parseCmvmAlertasOutrasAutoridades(outrasHtml);

  it("extrai as 15 linhas da página", () => {
    expect(rows.length).toBe(15);
  });

  it("classifica tudo como nao-autorizado", () => {
    expect(rows.every((r) => r.category === "nao-autorizado")).toBe(true);
  });

  it("extrai entidade, autoridade e URL externa de alerta", () => {
    const r0 = rows[0];
    expect(r0.entityName).toBe("Finlink Limited (C 79794)");
    expect(r0.detail?.authority).toContain("MFSA");
    expect(r0.detail?.alertDate).toBe("2026-05-22");
    expect(r0.url).toBe(
      "https://www.mfsa.mt/news-item/mfsa-warning-finlink-limited-c-79794-unlicensed-entity/",
    );
  });

  it("converte data dd-mm-aaaa para ISO em detail.alertDate", () => {
    expect(rows.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(String(r.detail?.alertDate)))).toBe(true);
  });

  it("preserva FCA/FINMA/CySEC como autoridade de origem", () => {
    const fca = rows.find((r) => r.entityName === "SWELFBROKER");
    expect(fca!.detail?.authority).toContain("FCA");
    const finma = rows.find((r) => r.entityName?.startsWith("immostich"));
    expect(finma!.detail?.authority).toContain("Swiss Financial Market");
  });

  it("id determinístico por autoridade+entidade+data", () => {
    const a = parseCmvmAlertasOutrasAutoridades(outrasHtml);
    expect(a[0].id).toBe(rows[0].id);
    expect(rows[0].id.startsWith("cmvm:nao-autorizado:")).toBe(true);
  });
});

describe("parseCmvmAlertas — auto-deteção de layout", () => {
  it("detecta layout de cards", () => {
    const rows = parseCmvmAlertas(cmvmHtml);
    expect(rows.length).toBe(20);
    expect(rows[0].entityName).toBe("Roctec Futures Limited");
  });

  it("detecta layout de tabela", () => {
    const rows = parseCmvmAlertas(outrasHtml);
    expect(rows.length).toBe(15);
    expect(rows[0].url).toContain("mfsa.mt");
  });
});

describe("parseCmvm — robustez", () => {
  it("HTML vazio → []", () => {
    expect(parseCmvmAlertas("")).toEqual([]);
    expect(parseCmvmAlertasCmvm("")).toEqual([]);
    expect(parseCmvmAlertasOutrasAutoridades("")).toEqual([]);
  });

  it("HTML sem cards/tabela → []", () => {
    expect(parseCmvmAlertas("<html><body>nada</body></html>")).toEqual([]);
  });

  it("ignora cards sem título", () => {
    const html = `<div class="list"><div class="gc-card-layout">
      <div class="gc-date"><span class="gc-date__day">01</span><span class="gc-date__month">Jan</span><span class="gc-date__year">2025</span></div>
      <div class="gc-card-layout__title"><span></span></div></div></div>`;
    expect(parseCmvmAlertasCmvm(html)).toEqual([]);
  });

  it("nomes únicos geram ids únicos", () => {
    const rows = parseCmvmAlertasCmvm(cmvmHtml);
    const ids = new Set(rows.map((r) => r.id));
    expect(ids.size).toBe(rows.length);
  });
});
