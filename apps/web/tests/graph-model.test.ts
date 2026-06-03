import { test, expect } from "bun:test";
import { buildGraphModel } from "../src/components/viz/graph-model";
import type { ExploreGraph } from "../src/api";

const sample: ExploreGraph = {
  nodes: [
    { id: "A", label: "Câmara A", type: "entidade", sector: "Obras", value: 1_000_000, count: 10, flagged: false },
    { id: "B", label: "Empresa B", type: "empresa", sector: "Obras", value: 800_000, count: 8, flagged: true },
    { id: "C", label: "Empresa C", type: "empresa", sector: "Saúde", value: 50_000, count: 2, flagged: false },
  ],
  links: [ { source: "A", target: "B", value: 800_000 }, { source: "A", target: "C", value: 50_000 } ],
  sectors: ["Obras", "Saúde"],
};

test("constrói um grafo com todos os nós e arestas", () => {
  const g = buildGraphModel(sample);
  expect(g.order).toBe(3);
  expect(g.size).toBe(2);
});

test("cada nó tem posição, tamanho positivo, cor e comunidade", () => {
  const g = buildGraphModel(sample);
  for (const n of g.nodes()) {
    const a = g.getNodeAttributes(n);
    expect(typeof a.x).toBe("number");
    expect(typeof a.y).toBe("number");
    expect(a.size).toBeGreaterThan(0);
    expect(typeof a.color).toBe("string");
    expect(a.community).toBeDefined();
  }
});

test("nó sinalizado fica com cor de alerta", () => {
  const g = buildGraphModel(sample);
  expect(g.getNodeAttribute("B", "color")).toBe("#e5575b");
});

test("é determinístico (mesma entrada → mesmas posições)", () => {
  const g1 = buildGraphModel(sample), g2 = buildGraphModel(sample);
  expect(g1.getNodeAttribute("A", "x")).toBe(g2.getNodeAttribute("A", "x"));
});
