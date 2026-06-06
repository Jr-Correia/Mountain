import { test, expect } from "bun:test";
import { pickBarColumns } from "../src/components/VizRenderer";

test("pickBarColumns: valor é a coluna numérica mesmo com numéricos-em-string e ordem trocada (jsonb)", () => {
  // Postgres devolve numéricos como string; o jsonb reordena (valor_total tem menos
  // caracteres que adjudicatario, por isso vinha primeiro) → o fallback antigo apanhava o nome.
  const data = [
    { valor_total: "1661362811.55", adjudicatario: "Empresa A" },
    { valor_total: "100", adjudicatario: "Empresa B" },
  ];
  const { labelKey, valueKey } = pickBarColumns(data);
  expect(valueKey).toBe("valor_total"); // NÃO o nome → sem NaN
  expect(labelKey).toBe("adjudicatario");
});

test("pickBarColumns: ordem label,value (number real) também funciona", () => {
  const data = [{ partido: "PS", n: 10 }, { partido: "PSD", n: 5 }];
  const { labelKey, valueKey } = pickBarColumns(data);
  expect(valueKey).toBe("n");
  expect(labelKey).toBe("partido");
});
