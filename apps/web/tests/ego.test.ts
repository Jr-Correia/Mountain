import { test, expect } from "bun:test";
import { bucketByYear, egoToExploreGraph } from "../src/components/viz/ego";
import type { Contract } from "../src/types";

const c = (over: Partial<Contract>): Contract => ({
  id: "x", publicationDate: null, procedureType: null, contractingAuthority: null,
  contractor: null, objectDescription: null, valueEur: null, ...over,
} as Contract);

test("bucketByYear agrega contratos por ano (contagem + valor)", () => {
  const b = bucketByYear([
    c({ publicationDate: "2022-03-01", valueEur: 100 }),
    c({ publicationDate: "2022-09-01", valueEur: 50 }),
    c({ publicationDate: "2024-01-01", valueEur: 200 }),
    c({ publicationDate: null, valueEur: 999 }),
  ]);
  expect(b.find((x) => x.year === 2022)).toEqual({ year: 2022, count: 2, value: 150 });
  expect(b.find((x) => x.year === 2024)).toEqual({ year: 2024, count: 1, value: 200 });
  expect(b.some((x) => x.value === 999)).toBe(false);
  expect(b.map((x) => x.year)).toEqual([2022, 2023, 2024]);
  expect(b.find((x) => x.year === 2023)).toEqual({ year: 2023, count: 0, value: 0 });
});

test("bucketByYear sem datas devolve vazio", () => {
  expect(bucketByYear([c({ publicationDate: null })])).toEqual([]);
});

test("egoToExploreGraph adapta o ego e marca o centro", () => {
  const ego = {
    center: "509 - ACME",
    nodes: [
      { id: "509 - ACME", label: "ACME", type: "empresa" as const, value: 100, count: 5, flagged: false },
      { id: "600 - Câmara X", label: "Câmara X", type: "entidade" as const, value: 80, count: 3, flagged: true },
    ],
    links: [{ source: "509 - ACME", target: "600 - Câmara X", value: 80 }],
  };
  const g = egoToExploreGraph(ego, "509 - ACME");
  expect(g.nodes.length).toBe(2);
  expect(g.links.length).toBe(1);
  expect(g.nodes.find((n) => n.id === "509 - ACME")!.isCenter).toBe(true);
  expect(g.nodes.find((n) => n.id === "600 - Câmara X")!.isCenter).toBe(false);
  expect(g.nodes.every((n) => typeof n.sector === "string")).toBe(true);
});
