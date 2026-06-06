/**
 * Testes do parser PURO do conector SNIRH (armazenamento mensal nas albufeiras).
 * Cobre parseTabelaGeral() + mapSnirhArmazenamento() + helpers — 100% puro (sem rede/BD).
 *
 * FIXTURE REAL: snirh-albufeiras-tabelageral-2024.html
 *   capturado ao vivo (05-Jun-2026) de
 *   https://snirh.apambiente.pt/snirh/_dadossintese/albufeiras/tabelas/tabelageral.php
 *       ?percOUvolum=0&anohi=2024
 *   ISO-8859-1; 12 bacias × 12 meses; blocos "Média", "2023/24", "2024/25".
 */

import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  parseTabelaGeral,
  mapSnirhArmazenamento,
  hydroPeriod,
  startYearOf,
  canonicalBacia,
} from "../src/sources/snirh/parse";

// ISO-8859-1 → string (latin1). A página declara charset=iso-8859-1.
const FIXTURE_PATH = join(
  import.meta.dir,
  "fixtures",
  "snirh-albufeiras-tabelageral-2024.html",
);
const html = readFileSync(FIXTURE_PATH, "latin1");

const BACIAS_ESPERADAS = [
  "ARADE", "AVE", "CÁVADO/RIBEIRAS COSTEIRAS", "DOURO", "GUADIANA", "LIMA",
  "MIRA", "MONDEGO", "RIBEIRAS DO ALGARVE", "RIBEIRAS DO OESTE", "SADO", "TEJO",
];

describe("helpers puros", () => {
  it("startYearOf extrai o 1.º ano civil do rótulo de bloco", () => {
    expect(startYearOf("2024/2025")).toBe(2024);
    expect(startYearOf("2023/2024")).toBe(2023);
    expect(startYearOf("Média")).toBeNull();
  });

  it("hydroPeriod mapeia mês hidrológico → período civil YYYY-MM", () => {
    // OUT/NOV/DEZ ficam no ano inicial; JAN..SET no seguinte.
    expect(hydroPeriod("OUT", 2024)).toEqual({ period: "2024-10", year: 2024 });
    expect(hydroPeriod("DEZ", 2024)).toEqual({ period: "2024-12", year: 2024 });
    expect(hydroPeriod("JAN", 2024)).toEqual({ period: "2025-01", year: 2025 });
    expect(hydroPeriod("SET", 2024)).toEqual({ period: "2025-09", year: 2025 });
    expect(hydroPeriod("XXX", 2024)).toBeNull();
  });

  it("canonicalBacia normaliza para maiúsculas e espaço único", () => {
    expect(canonicalBacia("  douro ")).toBe("DOURO");
    expect(canonicalBacia("ribeiras   do oeste")).toBe("RIBEIRAS DO OESTE");
  });
});

describe("parseTabelaGeral — estrutura da matriz (fixture REAL)", () => {
  const table = parseTabelaGeral(html);

  it("extrai exatamente as 12 bacias hidrográficas, na ordem das colunas", () => {
    expect(table.bacias).toEqual(BACIAS_ESPERADAS);
  });

  it("extrai a capacidade total (hm³) por bacia, alinhada com as bacias", () => {
    expect(table.capacidadesHm3).toHaveLength(12);
    // ARADE=233.1 ; DOURO=297.2 ; GUADIANA=4603.5 ; TEJO=2546.4
    expect(table.capacidadesHm3[0]).toBe(233.1);
    expect(table.capacidadesHm3[3]).toBe(297.2);
    expect(table.capacidadesHm3[4]).toBe(4603.5);
    expect(table.capacidadesHm3[11]).toBe(2546.4);
  });

  it("identifica 3 blocos: Média, 2023/2024 e 2024/2025", () => {
    const labels = table.blocks.map((b) => b.label);
    expect(labels).toEqual(["Média", "2023/2024", "2024/2025"]);
  });

  it("cada bloco tem 12 linhas mensais (OUT..SET)", () => {
    for (const b of table.blocks) {
      expect(b.rows).toHaveLength(12);
      expect(b.rows[0].mes).toBe("OUT");
      expect(b.rows[11].mes).toBe("SET");
      expect(b.rows[0].values).toHaveLength(12);
    }
  });
});

describe("mapSnirhArmazenamento — despivot → indicator + values (fixture REAL)", () => {
  const { indicator, values } = mapSnirhArmazenamento(html);

  it("devolve 1 indicador com metadados corretos", () => {
    expect(indicator.id).toBe("snirh:armazenamento-albufeiras-pct");
    expect(indicator.source).toBe("SNIRH");
    expect(indicator.theme).toBe("ambiente");
    expect(indicator.unit).toBe("%");
    expect(indicator.geoLevel).toBe("bacia hidrográfica");
    expect(indicator.periodicity).toBe("mensal");
    expect(indicator.sourceUrl).toContain("tabelageral.php");
  });

  it("ignora o bloco climatológico 'Média' (só blocos datados)", () => {
    // 2 blocos datados × 12 meses × 12 bacias = 288 observações
    expect(values.length).toBe(2 * 12 * 12);
  });

  it("period é civil YYYY-MM; lastPeriod = setembro do ano hidrológico mais recente", () => {
    expect(indicator.lastPeriod).toBe("2025-09");
  });

  it("observação ancorada: DOURO 2024-10 = 72.4 (bloco 2024/25, OUT)", () => {
    const v = values.find((r) => r.regionCode === "DOURO" && r.period === "2024-10");
    expect(v).toBeDefined();
    expect(v!.value).toBe(72.4);
    expect(v!.periodYear).toBe(2024);
    expect(v!.category).toBe("");
  });

  it("observação ancorada: GUADIANA 2025-04 = 97.4 (bloco 2024/25, ABR)", () => {
    const v = values.find((r) => r.regionCode === "GUADIANA" && r.period === "2025-04");
    expect(v).toBeDefined();
    expect(v!.value).toBe(97.4);
    expect(v!.periodYear).toBe(2025);
  });

  it("observação do ano hidrológico anterior: ARADE 2023-10 = 25.5 (bloco 2023/24, OUT)", () => {
    const v = values.find((r) => r.regionCode === "ARADE" && r.period === "2023-10");
    expect(v).toBeDefined();
    expect(v!.value).toBe(25.5);
  });

  it("dims preserva bacia, mês, ano hidrológico e capacidade (jsonb)", () => {
    const v = values.find((r) => r.regionCode === "DOURO" && r.period === "2024-10")!;
    expect(v.dims).toMatchObject({
      bacia: "DOURO",
      mes: "OUT",
      ano_hidrologico: "2024/2025",
      capacidade_hm3: "297.2", // DOURO cap = 297.2 hm³
    });
  });

  it("todas as observações pertencem ao mesmo indicador", () => {
    for (const v of values) {
      expect(v.indicatorId).toBe("snirh:armazenamento-albufeiras-pct");
    }
  });

  it("valores são percentagens plausíveis (0..100) ou null", () => {
    for (const v of values) {
      if (v.value != null) {
        expect(v.value).toBeGreaterThanOrEqual(0);
        expect(v.value).toBeLessThanOrEqual(100);
      }
    }
  });
});
