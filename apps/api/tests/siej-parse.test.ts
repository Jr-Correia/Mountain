/**
 * Testes do parser PURO do conector SIEJ — "Crimes registados pelas autoridades
 * policiais por município" (DGPJ / Estatísticas da Justiça).
 *
 * Fixture REAL: tests/fixtures/siej-crimes-municipio-sample.xlsx — subconjunto
 * fiel do ficheiro oficial Crimesregistados20141993porlocalizacao.xlsx
 * (dados.gov.pt), preservando o cabeçalho, valores com separador de milhares
 * por vírgula ("1,392"), o segredo estatístico ("..") e a linha "N.E.".
 *
 * O parser opera sobre a matriz 2D (string[][]) extraída da sheet pelo conector
 * (XLSX.utils.sheet_to_json header:1) — mantém-se 100% puro (sem rede/BD/XLSX).
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { mapSiejCrimesMunicipio } from "../src/sources/siej/parse";

const FIXTURE = join(import.meta.dir, "fixtures", "siej-crimes-municipio-sample.xlsx");

function fixtureMatrix(): string[][] {
  const wb = XLSX.read(readFileSync(FIXTURE), { type: "buffer" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: null, raw: false }) as any;
}

describe("mapSiejCrimesMunicipio", () => {
  const matrix = fixtureMatrix();
  const { indicator, values } = mapSiejCrimesMunicipio(matrix);

  it("produz exatamente 1 indicador com metadados corretos", () => {
    expect(indicator.id).toBe("siej:crimes-registados-municipio");
    expect(indicator.source).toBe("SIEJ");
    expect(indicator.code).toBe("crimes-registados-municipio");
    expect(indicator.theme).toBe("justiça");
    expect(indicator.unit).toBe("N.º");
    expect(indicator.geoLevel).toBe("município");
    expect(indicator.periodicity).toBe("anual");
    expect(indicator.sourceUrl).toContain("dados.gov.pt");
  });

  it("despivota a matriz com dedupe por município: 6 municípios distintos × 22 anos", () => {
    // 7 linhas de dados, mas Funchal aparece 2× (linha detalhada + rollup);
    // o dedupe colapsa-as → 6 municípios distintos × 22 colunas de ano.
    // Distintos: Águeda, Albergaria, Aveiro, Funchal, Porto Santo, N.E.
    expect(values.length).toBe(6 * 22);
    const munis = new Set(values.map((v) => v.region));
    expect(munis.size).toBe(6);
  });

  it("prefere o valor real ao segredo '..' quando um município aparece 2× (Funchal 2014 = 2936)", () => {
    // Funchal: linha "Ilha da Madeira" 2014 = "2,936" (real);
    //          linha "Ilhas da Madeira e Porto Santo" 2014 = ".." (segredo).
    // O dedupe tem de manter 2936, NÃO null (last-wins descartaria o real).
    const fun = values.filter((v) => v.region === "Funchal" && v.period === "2014");
    expect(fun).toHaveLength(1);
    expect(fun[0].value).toBe(2936);
  });

  it("parseia valores com separador de milhares por vírgula", () => {
    const v = values.find((x) => x.region === "Águeda" && x.period === "2014");
    expect(v).toBeDefined();
    expect(v!.value).toBe(1392); // "1,392" → 1392 (NÃO 1.392)
    expect(v!.regionCode).toBe("Águeda");
    expect(v!.periodYear).toBe(2014);
    expect(v!.category).toBe("");
  });

  it("preserva distrito e município em dims", () => {
    const v = values.find((x) => x.region === "Águeda" && x.period === "2013");
    expect(v!.value).toBe(1657);
    expect(v!.dims).toBeDefined();
    expect(v!.dims!["distrito"]).toBe("Aveiro");
    expect(v!.dims!["municipio"]).toBe("Águeda");
  });

  it("mapeia o segredo estatístico '..' para value=null (preservando a observação)", () => {
    const v = values.find((x) => x.region === "Porto Santo" && x.period === "2014");
    expect(v).toBeDefined();
    expect(v!.value).toBeNull();
  });

  it("preserva valores reais não-nulos na mesma linha de segredo", () => {
    // Porto Santo 1999 = "3" (valor real ao lado de várias células "..").
    const v = values.find((x) => x.region === "Porto Santo" && x.period === "1999");
    expect(v!.value).toBe(3);
  });

  it("inclui a linha N.E. (Não Especificado) como observação real", () => {
    const v = values.find((x) => x.region === "N.E." && x.period === "2014");
    expect(v).toBeDefined();
    expect(v!.value).toBe(2510);
    expect(v!.dims!["distrito"]).toBe("N.E.");
  });

  it("cada valor cobre um ano do intervalo 1993–2014", () => {
    const years = new Set(values.map((v) => v.periodYear));
    expect(years.has(1993)).toBe(true);
    expect(years.has(2014)).toBe(true);
    expect([...years].every((y) => y! >= 1993 && y! <= 2014)).toBe(true);
  });

  it("define lastPeriod como o ano mais recente (2014)", () => {
    expect(indicator.lastPeriod).toBe("2014");
  });

  it("é tolerante a matriz vazia / só cabeçalho", () => {
    const empty = mapSiejCrimesMunicipio([
      ["Distrito (Infração)", "Município (Infração)", "2014 Nº Crimes"],
    ]);
    expect(empty.values).toHaveLength(0);
  });
});
