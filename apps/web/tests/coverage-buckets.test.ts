import { test, expect } from "bun:test";
import { coverageYearBuckets } from "../src/components/viz/coverage-buckets";

test("mapeia byYear (count + totalValue) para YearBucket usando o valor como altura", () => {
  const b = coverageYearBuckets([
    { year: 2023, count: 10, totalValue: 5000 },
    { year: 2025, count: 4, totalValue: 200 },
  ]);
  // preenche o ano em falta (2024) a zero e usa totalValue como `value`
  expect(b.map((x) => x.year)).toEqual([2023, 2024, 2025]);
  expect(b.find((x) => x.year === 2023)).toEqual({ year: 2023, count: 10, value: 5000 });
  expect(b.find((x) => x.year === 2024)).toEqual({ year: 2024, count: 0, value: 0 });
});

test("lista vazia devolve vazio", () => {
  expect(coverageYearBuckets([])).toEqual([]);
});
