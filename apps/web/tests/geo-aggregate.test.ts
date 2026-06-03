import { test, expect } from "bun:test";
import { aggregateByDistrict } from "../src/components/viz/geo-aggregate";
import type { MunicipalityImpact } from "../src/types";

const C = { "Lisboa": [-9.14, 38.74] as [number, number], "Porto": [-8.61, 41.15] as [number, number] };
const mk = (over: Partial<MunicipalityImpact>): MunicipalityImpact => ({
  name: "x", population: 0, unemployment: 0, purchasingPower: 0, region: "Lisboa",
  totalSpending: 0, perCapita: 0, contractCount: 0, ajusteShare: 0, signalCount: 0, tensionIndex: 0, ...over,
});

test("agrega municípios por distrito e soma métricas", () => {
  const r = aggregateByDistrict([
    mk({ region: "Lisboa", totalSpending: 100, signalCount: 2, contractCount: 5, tensionIndex: 40 }),
    mk({ region: "Lisboa", totalSpending: 50, signalCount: 1, contractCount: 3, tensionIndex: 60 }),
    mk({ region: "Porto", totalSpending: 30, signalCount: 0, contractCount: 1, tensionIndex: 10 }),
  ], C);
  const lx = r.find((d) => d.district === "Lisboa")!;
  expect(lx.spending).toBe(150);
  expect(lx.signals).toBe(3);
  expect(lx.lng).toBe(-9.14);
  expect(lx.tension).toBe(60);
  expect(r.length).toBe(2);
});

test("ignora regiões sem centróide conhecido", () => {
  const r = aggregateByDistrict([mk({ region: "Atlântida", totalSpending: 999 })], C);
  expect(r.length).toBe(0);
});
