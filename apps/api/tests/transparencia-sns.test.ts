/**
 * TDD do mapeador puro mapSnsRecords — fixtures REAIS do Portal Transparência SNS
 * (transparencia.sns.gov.pt, ODS v2.1), fatias obtidas ao vivo em 2026-06-05.
 *
 * Três shapes distintos no fixture:
 *   - monitorizacao-sazonal-csh: periodo (YYYY-MM-DD) + ars + indicador(category) + valor
 *   - conta-do-servico-nacional-de-saude: tempo (YYYY-MM), nacional, muitas colunas numéricas
 *   - demora-media-antes-da-cirurgia: tempo + regiao/instituicao + valor + localizacao_geografica(objecto)
 */

import { describe, expect, it } from "bun:test";
import fixture from "./fixtures/transparencia-sns-sample.json";
import { mapSnsRecords } from "../src/sources/transparencia-sns/parse";
import type { SnsDatasetCfg } from "../src/sources/transparencia-sns/parse";

const cshRecords = (fixture as any)["monitorizacao-sazonal-csh"] as Record<string, unknown>[];
const contaRecords = (fixture as any)["conta-do-servico-nacional-de-saude"] as Record<string, unknown>[];
const demoraRecords = (fixture as any)["demora-media-antes-da-cirurgia"] as Record<string, unknown>[];

// ── monitorizacao-sazonal-csh (período/região/categoria/valor) ────────────────

describe("mapSnsRecords — monitorizacao-sazonal-csh (ARS + indicador)", () => {
  const cfg: SnsDatasetCfg = {
    dataset: "monitorizacao-sazonal-csh",
    name: "Atividade nos Cuidados Saúde Hospitalares — Monitorização Sazonal",
    valueCol: "valor",
    periodCol: "periodo",
    regionCols: ["ars"],
    categoryCol: "indicador",
    theme: "saúde",
    unit: "vários",
    periodicity: "diária", // dataset diário → preserva dia? NÃO: queremos colapsar p/ mês
  };
  // override: este dataset é mensal na prática mas tem datas diárias; testamos colapso
  const cfgMensal: SnsDatasetCfg = { ...cfg, periodicity: "mensal" };

  const { indicator, values } = mapSnsRecords(cshRecords, cfgMensal);

  it("indicator.id segue a convenção sns:<dataset>", () => {
    expect(indicator.id).toBe("sns:monitorizacao-sazonal-csh");
  });

  it("indicator.source é SNS", () => {
    expect(indicator.source).toBe("SNS");
  });

  it("indicator.sourceUrl aponta para o explore do dataset", () => {
    expect(indicator.sourceUrl).toBe(
      "https://transparencia.sns.gov.pt/explore/dataset/monitorizacao-sazonal-csh",
    );
  });

  it("geoLevel é instituição (tem regionCols)", () => {
    expect(indicator.geoLevel).toBe("instituição");
  });

  it("mapeia todos os 8 registos do fixture", () => {
    expect(values.length).toBe(8);
  });

  it("period colapsa o dia: 2016-11-01 → 2016-11 (periodicidade mensal)", () => {
    expect(values.every((v) => v.period === "2016-11")).toBe(true);
  });

  it("periodYear extraído correctamente (2016)", () => {
    expect(values.every((v) => v.periodYear === 2016)).toBe(true);
  });

  it("region vem de ars", () => {
    const v = values.find((r) => r.region === "ARS Centro");
    expect(v).toBeDefined();
    expect(v!.regionCode).toBe("ARS Centro");
  });

  it("category vem da coluna indicador", () => {
    const v = values.find(
      (r) => r.category === "Número estimado de episódios de urgência" && r.region === "ARS Alentejo",
    );
    expect(v).toBeDefined();
    expect(v!.value).toBe(1001);
  });

  it("valor numérico correcto (ARS Centro / tempo médio triagem)", () => {
    const v = values.find(
      (r) =>
        r.region === "ARS Centro" &&
        r.category ===
          "Tempo médio de espera entre a triagem e a primeira observação médica (rede de urgência hospitalar)",
    );
    expect(v!.value).toBeCloseTo(39.27749, 4);
  });

  it("dims preserva unidade e id (colunas restantes)", () => {
    const v = values.find((r) => r.region === "ARS Centro" && r.category.startsWith("Tempo"));
    expect(v!.dims).toBeDefined();
    expect(v!.dims!["unidade"]).toBe("minuto");
    expect(typeof v!.dims!["id"]).toBe("string");
  });

  it("lastPeriod é 2016-11", () => {
    expect(indicator.lastPeriod).toBe("2016-11");
  });
});

// ── conta-do-servico-nacional-de-saude (nacional, sem região) ─────────────────

describe("mapSnsRecords — conta-do-servico-nacional-de-saude (nacional)", () => {
  const cfg: SnsDatasetCfg = {
    dataset: "conta-do-servico-nacional-de-saude",
    name: "Conta do Serviço Nacional de Saúde — Despesa efectiva acumulada",
    valueCol: "execucao_acumulada_despesa_efectiva",
    periodCol: "tempo",
    // sem regionCols → nacional
    theme: "finanças públicas",
    unit: "M€",
    periodicity: "mensal",
  };

  const { indicator, values } = mapSnsRecords(contaRecords, cfg);

  it("geoLevel é país quando não há regionCols", () => {
    expect(indicator.geoLevel).toBe("país");
  });

  it("region é Portugal e regionCode PT", () => {
    expect(values.every((v) => v.region === "Portugal" && v.regionCode === "PT")).toBe(true);
  });

  it("mapeia os 3 meses do fixture", () => {
    expect(values.length).toBe(3);
  });

  it("period preserva YYYY-MM (2014-01)", () => {
    const v = values.find((r) => r.period === "2014-01");
    expect(v).toBeDefined();
  });

  it("valor da despesa efectiva acumulada (2014-03 → 2071.4999…)", () => {
    const v = values.find((r) => r.period === "2014-03");
    expect(v!.value).toBeCloseTo(2071.5, 1);
  });

  it("dims preserva outras colunas orçamentais (orcamento_despesa_efectiva)", () => {
    const v = values.find((r) => r.period === "2014-01");
    expect(v!.dims).toBeDefined();
    expect(v!.dims!["orcamento_despesa_efectiva"]).toBe("8043.1");
  });

  it("lastPeriod é 2014-03", () => {
    expect(indicator.lastPeriod).toBe("2014-03");
  });
});

// ── demora-media-antes-da-cirurgia (instituicao + objecto aninhado) ───────────

describe("mapSnsRecords — demora-media-antes-da-cirurgia (instituição)", () => {
  const cfg: SnsDatasetCfg = {
    dataset: "demora-media-antes-da-cirurgia",
    name: "Demora Média antes da Cirurgia",
    valueCol: "demora_media_antes_da_cirurgia",
    periodCol: "tempo",
    regionCols: ["instituicao", "regiao"],
    theme: "saúde",
    unit: "dias",
    periodicity: "mensal",
  };

  const { indicator, values } = mapSnsRecords(demoraRecords, cfg);

  it("region prefere instituicao sobre regiao", () => {
    const v = values[0]!;
    expect(v.region).toBe("Unidade Local de Saúde do Litoral Alentejano, EPE");
  });

  it("valor numérico (Litoral Alentejano 2013-01 → 0.81)", () => {
    const v = values.find((r) => r.region === "Unidade Local de Saúde do Litoral Alentejano, EPE");
    expect(v!.value).toBeCloseTo(0.81, 2);
  });

  it("objecto aninhado localizacao_geografica é serializado em dims (JSON)", () => {
    const v = values[0]!;
    expect(v.dims).toBeDefined();
    const geo = v.dims!["localizacao_geografica"];
    expect(typeof geo).toBe("string");
    expect(JSON.parse(geo)).toHaveProperty("lat");
  });

  it("regiao fica em dims (não é a regionCol escolhida, mas é consumida)", () => {
    // regiao está em regionCols → consumida → NÃO aparece em dims
    const v = values[0]!;
    expect(v.dims!["regiao"]).toBeUndefined();
  });

  it("period colapsa para mês (2013-01)", () => {
    expect(values.every((v) => v.period === "2013-01")).toBe(true);
  });

  it("4 registos mapeados", () => {
    expect(values.length).toBe(4);
  });
});

// ── edge cases ────────────────────────────────────────────────────────────────

describe("mapSnsRecords — edge cases", () => {
  const baseCfg: SnsDatasetCfg = {
    dataset: "teste",
    name: "Teste",
    valueCol: "valor",
    periodCol: "tempo",
    regionCols: ["instituicao"],
    theme: "teste",
    unit: "N.º",
  };

  it("records vazio → 0 valores, lastPeriod null", () => {
    const { indicator, values } = mapSnsRecords([], baseCfg);
    expect(values.length).toBe(0);
    expect(indicator.lastPeriod).toBeNull();
  });

  it("linha sem período é ignorada", () => {
    const recs = [
      { tempo: "2020-05", instituicao: "X", valor: 10 },
      { tempo: null, instituicao: "Y", valor: 20 },
      { instituicao: "Z", valor: 30 },
    ] as Record<string, unknown>[];
    const { values } = mapSnsRecords(recs, baseCfg);
    expect(values.length).toBe(1);
  });

  it("valor não-numérico → value null mas linha mantida", () => {
    const recs = [{ tempo: "2021", instituicao: "X", valor: "n/d" }] as Record<string, unknown>[];
    const { values } = mapSnsRecords(recs, baseCfg);
    expect(values.length).toBe(1);
    expect(values[0]!.value).toBeNull();
    expect(values[0]!.period).toBe("2021");
  });

  it("periodicidade diária preserva o dia (contratos)", () => {
    const cfg: SnsDatasetCfg = {
      ...baseCfg,
      periodCol: "data_de_celebracao_do_contrato",
      periodicity: "diária",
    };
    const recs = [
      { data_de_celebracao_do_contrato: "2016-01-12", instituicao: "Hosp", valor: 100 },
    ] as Record<string, unknown>[];
    const { values } = mapSnsRecords(recs, cfg);
    expect(values[0]!.period).toBe("2016-01-12");
  });

  it("region cai para fallback regiao quando instituicao vazia", () => {
    const cfg: SnsDatasetCfg = { ...baseCfg, regionCols: ["instituicao", "regiao"] };
    const recs = [
      { tempo: "2022", instituicao: "", regiao: "Norte", valor: 5 },
    ] as Record<string, unknown>[];
    const { values } = mapSnsRecords(recs, cfg);
    expect(values[0]!.region).toBe("Norte");
  });
});
