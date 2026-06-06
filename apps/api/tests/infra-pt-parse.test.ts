/**
 * Testes do parser PURO do conector Infraestruturas de Portugal (IP) —
 * dataset "Estações e Apeadeiros" (dados.gov.pt, org infraestruturas-de-portugal-s-a-1).
 *
 * Fixture REAL: tests/fixtures/infra-pt-estacoes-sample.xlsx — cabeçalho + 12
 * linhas FIÉIS do ficheiro oficial estacoes-e-apeadeiros.xlsx (subconjunto do
 * head real, verificado ao vivo 2026-06-06). Preserva os nomes reais das colunas
 * ("Designação", "Desiggrupo", "Designação Linha", ...), ambos os tipos
 * (Estação/Apeadeiro), e o caso real "Garvão " com espaço à direita.
 *
 * O parser opera sobre a matriz 2D (string[][]) extraída da sheet pelo conector
 * (XLSX.utils.sheet_to_json header:1) — mantém-se 100% puro (sem rede/BD/XLSX).
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { mapInfraEstacoes } from "../src/sources/infra-pt/parse";

const FIXTURE = join(import.meta.dir, "fixtures", "infra-pt-estacoes-sample.xlsx");

function fixtureMatrix(): string[][] {
  const wb = XLSX.read(readFileSync(FIXTURE), { type: "buffer" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<string[]>(ws, {
    header: 1,
    defval: null,
    raw: false,
  }) as any;
}

describe("mapInfraEstacoes", () => {
  const matrix = fixtureMatrix();
  const rows = mapInfraEstacoes(matrix);

  it("produz uma linha por estação/apeadeiro (12 no fixture)", () => {
    expect(rows.length).toBe(12);
  });

  it("normaliza o tipo (Desiggrupo) para minúsculas com acento", () => {
    const kinds = new Set(rows.map((r) => r.kind));
    expect(kinds.has("estação")).toBe(true);
    expect(kinds.has("apeadeiro")).toBe(true);
    // sem outros valores inesperados
    expect([...kinds].every((k) => k === "estação" || k === "apeadeiro")).toBe(true);
  });

  it("mapeia nome, linha, freguesia, município e distrito reais", () => {
    const maceda = rows.find((r) => r.name === "Maceda");
    expect(maceda).toBeDefined();
    expect(maceda!.kind).toBe("estação");
    expect(maceda!.line).toBe("Linha do Norte");
    expect(maceda!.status).toBe("Com Exploração");
    expect(maceda!.parish).toBe("Maceda");
    expect(maceda!.municipality).toBe("OVAR");
    expect(maceda!.district).toBe("AVEIRO");
  });

  it("apara espaços à direita no nome (caso real 'Garvão ')", () => {
    const garvao = rows.find((r) => r.name === "Garvão");
    expect(garvao).toBeDefined();
    expect(garvao!.name).toBe("Garvão"); // sem o espaço final do XLSX
    expect(garvao!.kind).toBe("apeadeiro");
    expect(garvao!.line).toBe("Linha do Sul");
  });

  it("gera um id determinístico, estável e único por (kind,name,line)", () => {
    const maceda = rows.find((r) => r.name === "Maceda")!;
    expect(maceda.id).toBe("ip:estacoes:estacao:maceda:linha-do-norte");
    // unicidade no lote
    const ids = new Set(rows.map((r) => r.id));
    expect(ids.size).toBe(rows.length);
  });

  it("define source e dataset constantes", () => {
    for (const r of rows) {
      expect(r.source).toBe("infraestruturas-portugal");
      expect(r.dataset).toBe("estacoes-e-apeadeiros");
    }
  });

  it("deixa lat/lng a null (XLSX não traz geometria)", () => {
    expect(rows.every((r) => r.lat === null && r.lng === null)).toBe(true);
  });

  it("preserva a linha crua em raw (header→valor)", () => {
    const tadim = rows.find((r) => r.name === "Tadim")!;
    expect(tadim.raw["Designação"]).toBe("Tadim");
    expect(tadim.raw["Designação Linha"]).toBe("Ramal de Braga");
    expect(tadim.raw["Distrito"]).toBe("BRAGA");
  });

  it("ignora linhas sem nome (linha vazia / sublinha de continuação)", () => {
    const withBlank = [
      ["Designação", "Estado", "Desiggrupo", "Designação Linha", "Freguesia", "Município", "Distrito"],
      ["", "Com Exploração", "Estação", "Linha do Norte", "x", "X", "X"],
      [null, null, null, null, null, null, null],
      ["Nine", "Com Exploração", "Estação", "Linha do Minho", "Nine", "FAMALICÃO", "BRAGA"],
    ];
    const out = mapInfraEstacoes(withBlank as any);
    expect(out.length).toBe(1);
    expect(out[0].name).toBe("Nine");
  });

  it("é tolerante a matriz vazia / só cabeçalho", () => {
    expect(mapInfraEstacoes([])).toEqual([]);
    expect(
      mapInfraEstacoes([
        ["Designação", "Estado", "Desiggrupo", "Designação Linha", "Freguesia", "Município", "Distrito"],
      ]),
    ).toEqual([]);
  });

  it("resolve colunas por nome de cabeçalho (robusto a reordenação)", () => {
    // Cabeçalho com colunas trocadas de ordem — o parser deve seguir os NOMES.
    const reordered = [
      ["Distrito", "Município", "Freguesia", "Designação Linha", "Desiggrupo", "Estado", "Designação"],
      ["AVEIRO", "OVAR", "Maceda", "Linha do Norte", "Estação", "Com Exploração", "Maceda"],
    ];
    const out = mapInfraEstacoes(reordered as any);
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe("Maceda");
    expect(out[0].district).toBe("AVEIRO");
    expect(out[0].line).toBe("Linha do Norte");
  });
});
