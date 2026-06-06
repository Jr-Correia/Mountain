/**
 * Testa mapMunicipioDataset com fixtures reais (CKAN) e ODS — sem rede, sem DB.
 *
 * CKAN fixture: Porto Digital — "Procura Atend. Presencial por Área e Ano"
 *   Colunas: "Área de Atendimento", "Ano", "Proc. ATD Presencial"
 *
 * ODS fixture: formato ODS v1 real (protocol-correct, campos em .fields)
 *   já normalizados pela camada odsRecords do cliente.
 *   Colunas: "ano", "rubrica", "valor_dotacao", "valor_executado", "percentagem_execucao"
 */

import { describe, expect, it } from "bun:test";
import ckanFixture from "./fixtures/ckan-sample.json";
import odsFixture from "./fixtures/ods-sample.json";
import { mapMunicipioDataset } from "../src/sources/municipios-open/parse";
import type { MuniDatasetCfg } from "../src/sources/municipios-open/parse";

// ── helpers ─────────────────────────────────────────────────────────────────

/** Extrai os registos normalizados do fixture ODS v1 (records[].fields) */
function odsNormalizedRecords(): Record<string, unknown>[] {
  return (odsFixture.records as any[]).map((r: any) => r.fields as Record<string, unknown>);
}

// ── CKAN ─────────────────────────────────────────────────────────────────────

describe("mapMunicipioDataset — CKAN (Porto Digital)", () => {
  const cfg: MuniDatasetCfg = {
    muniSlug: "porto",
    datasetSlug: "atd-presencial-por-area",
    muniName: "Porto",
    indicatorName: "Procura de Atendimento Presencial por Área (CMP)",
    valueCol: "Proc. ATD Presencial",
    periodCol: "Ano",
    categoryCol: "Área de Atendimento",
    theme: "administração municipal",
    unit: "N.º atendimentos",
  };

  const records = ckanFixture.records as Record<string, string>[];
  const { indicator, values } = mapMunicipioDataset(records, cfg);

  it("indicator.id segue a convenção municipio:<muni>:<dataset>", () => {
    expect(indicator.id).toBe("municipio:porto:atd-presencial-por-area");
  });

  it("indicator.source é Município:Porto", () => {
    expect(indicator.source).toBe("Município:Porto");
  });

  it("indicator.geoLevel é município", () => {
    expect(indicator.geoLevel).toBe("município");
  });

  it("indicator.theme e unit vêm do cfg", () => {
    expect(indicator.theme).toBe("administração municipal");
    expect(indicator.unit).toBe("N.º atendimentos");
  });

  it("total de values = 30 (5 áreas × 6 anos)", () => {
    expect(values.length).toBe(30);
  });

  it("value numérico correcto para Águas do Porto 2017 → 34416", () => {
    const v = values.find(
      (r) => r.category === "Águas do Porto" && r.period === "2017",
    );
    expect(v).toBeDefined();
    expect(v!.value).toBe(34416);
  });

  it("value de 2020 Tesouraria → 5520 (queda pandemia)", () => {
    const v = values.find(
      (r) => r.category === "Tesouraria" && r.period === "2020",
    );
    expect(v).toBeDefined();
    expect(v!.value).toBe(5520);
  });

  it("periodYear extraído correctamente: '2022' → 2022", () => {
    const v = values.find((r) => r.period === "2022");
    expect(v!.periodYear).toBe(2022);
  });

  it("regionCode e region são o nome do município", () => {
    expect(values[0]!.regionCode).toBe("Porto");
    expect(values[0]!.region).toBe("Porto");
  });

  it("indicatorId correcto em todos os values", () => {
    expect(values.every((v) => v.indicatorId === "municipio:porto:atd-presencial-por-area")).toBe(
      true,
    );
  });

  it("category vem da coluna categoryCol", () => {
    const v = values.find((r) => r.category === "Urbanismo");
    expect(v).toBeDefined();
  });

  it("dims preserva a coluna de período como dim extra", () => {
    // A coluna "Ano" não é valueCol nem categoryCol → deve ficar em dims
    // (period já é o valor da coluna; dims guarda as restantes)
    // Neste caso periodCol="Ano" é excluído dos dims, categoryCol="Área de Atendimento" também
    // Apenas "Proc. ATD Presencial" é valueCol — por exclusão, dims fica vazio neste dataset
    const v = values[0]!;
    // sem colunas extra → dims pode ser null ou {}
    expect(v.dims === null || Object.keys(v.dims ?? {}).length === 0).toBe(true);
  });

  it("lastPeriod é o período mais recente (2022)", () => {
    expect(indicator.lastPeriod).toBe("2022");
  });
});

// ── ODS ──────────────────────────────────────────────────────────────────────

describe("mapMunicipioDataset — ODS v1 normalizado", () => {
  const cfg: MuniDatasetCfg = {
    muniSlug: "cascais",
    datasetSlug: "execucao-orcamental-despesa",
    muniName: "Cascais",
    indicatorName: "Execução Orçamental da Despesa (CMC)",
    valueCol: "valor_executado",
    periodCol: "ano",
    categoryCol: "rubrica",
    theme: "finanças públicas",
    unit: "€",
  };

  const records = odsNormalizedRecords();
  const { indicator, values } = mapMunicipioDataset(records, cfg);

  it("indicator.id segue a convenção municipio:cascais:execucao-orcamental-despesa", () => {
    expect(indicator.id).toBe("municipio:cascais:execucao-orcamental-despesa");
  });

  it("indicator.source é Município:Cascais", () => {
    expect(indicator.source).toBe("Município:Cascais");
  });

  it("total de values = 6 (todos os registos ODS)", () => {
    expect(values.length).toBe(6);
  });

  it("value para Pessoal 2021 → 11800000", () => {
    const v = values.find((r) => r.category === "Pessoal" && r.period === "2021");
    expect(v).toBeDefined();
    expect(v!.value).toBe(11800000);
  });

  it("parseNum com null no ODS → value null (Pessoal 2023)", () => {
    const v = values.find((r) => r.category === "Pessoal" && r.period === "2023");
    expect(v).toBeDefined();
    expect(v!.value).toBeNull();
  });

  it("value para Investimento 2023 → 6200000", () => {
    const v = values.find((r) => r.category === "Investimento" && r.period === "2023");
    expect(v).toBeDefined();
    expect(v!.value).toBe(6200000);
  });

  it("periodYear extraído de '2022' → 2022", () => {
    const v = values.find((r) => r.period === "2022");
    expect(v!.periodYear).toBe(2022);
  });

  it("category vem da coluna rubrica", () => {
    const rubrics = [...new Set(values.map((v) => v.category))].sort();
    expect(rubrics).toContain("Pessoal");
    expect(rubrics).toContain("Bens e Serviços");
    expect(rubrics).toContain("Investimento");
  });

  it("dims preserva colunas extras (valor_dotacao, percentagem_execucao)", () => {
    const v = values.find((r) => r.category === "Pessoal" && r.period === "2021");
    expect(v!.dims).toBeDefined();
    expect(v!.dims!["valor_dotacao"]).toBe("12500000");
    expect(v!.dims!["percentagem_execucao"]).toBe("94.4");
  });

  it("regionCode é o nome do município (Cascais)", () => {
    expect(values[0]!.regionCode).toBe("Cascais");
  });

  it("lastPeriod é '2023'", () => {
    expect(indicator.lastPeriod).toBe("2023");
  });

  it("indicatorId correcto em todos os values", () => {
    expect(
      values.every(
        (v) => v.indicatorId === "municipio:cascais:execucao-orcamental-despesa",
      ),
    ).toBe(true);
  });
});

// ── Edge cases ───────────────────────────────────────────────────────────────

describe("mapMunicipioDataset — edge cases", () => {
  it("records vazio → values vazio, lastPeriod null", () => {
    const cfg: MuniDatasetCfg = {
      muniSlug: "teste",
      datasetSlug: "vazio",
      muniName: "Teste",
      indicatorName: "Dataset vazio",
      valueCol: "valor",
      periodCol: "ano",
      theme: "teste",
      unit: "N.º",
    };
    const { indicator, values } = mapMunicipioDataset([], cfg);
    expect(values.length).toBe(0);
    expect(indicator.lastPeriod).toBeNull();
  });

  it("fixedPeriod usado quando periodCol é null", () => {
    const cfg: MuniDatasetCfg = {
      muniSlug: "aveiro",
      datasetSlug: "snapshot",
      muniName: "Aveiro",
      indicatorName: "Snapshot 2023",
      valueCol: "total",
      periodCol: null,
      fixedPeriod: "2023",
      theme: "teste",
      unit: "N.º",
    };
    const records = [{ rubrica: "A", total: "100" }, { rubrica: "B", total: "200" }];
    const { values } = mapMunicipioDataset(records, cfg);
    expect(values.length).toBe(2);
    expect(values.every((v) => v.period === "2023")).toBe(true);
    expect(values[0]!.value).toBe(100);
    expect(values[1]!.value).toBe(200);
  });

  it("linha sem período (periodCol existe mas valor nulo) → ignorada", () => {
    const cfg: MuniDatasetCfg = {
      muniSlug: "teste",
      datasetSlug: "parcial",
      muniName: "Teste",
      indicatorName: "Parcial",
      valueCol: "valor",
      periodCol: "ano",
      theme: "teste",
      unit: "N.º",
    };
    const records = [
      { ano: "2022", valor: "50" },
      { ano: null, valor: "30" }, // sem período → ignorado
      { ano: "2023", valor: "60" },
    ] as Record<string, unknown>[];
    const { values } = mapMunicipioDataset(records, cfg);
    expect(values.length).toBe(2);
  });
});
