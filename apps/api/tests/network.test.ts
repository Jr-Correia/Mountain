/**
 * Testes de funções PURAS de rede (sem DB, sem I/O).
 * Cobre: buildAdjacency, egoGraph, shortestPath.
 *
 * Executa com: bun test apps/api/tests/network.test.ts
 */

import { describe, test, expect } from "bun:test";
import {
  buildAdjacency,
  egoGraph,
  shortestPath,
  type Edge,
} from "../src/analysis/network";

// ── Grafo de teste ─────────────────────────────────────────────────────────────
//
//   A ── B ── D
//   |         |
//   C ─────── E
//
// Arestas (não-dirigidas; A/C = authorities, B/D/E = contractors para simplificar):
const EDGES: Edge[] = [
  { authority: "A", contractor: "B", value: 1000, count: 5 },
  { authority: "A", contractor: "C", value: 500,  count: 2 },
  { authority: "B", contractor: "D", value: 800,  count: 3 },
  { authority: "C", contractor: "E", value: 200,  count: 1 },
  { authority: "D", contractor: "E", value: 300,  count: 2 },
];

// Grafo desconexo: nó isolado F
const EDGES_WITH_ISOLATED: Edge[] = [
  ...EDGES,
  { authority: "F", contractor: "G", value: 100, count: 1 },
];

// ── buildAdjacency ─────────────────────────────────────────────────────────────

describe("buildAdjacency", () => {
  test("constrói adjacências bidirecionais", () => {
    const adj = buildAdjacency(EDGES);

    // A conhece B e C
    expect([...adj.get("A")!.keys()].sort()).toEqual(["B", "C"]);
    // B conhece A e D (bidirecional)
    expect([...adj.get("B")!.keys()].sort()).toEqual(["A", "D"]);
    // E conhece C e D
    expect([...adj.get("E")!.keys()].sort()).toEqual(["C", "D"]);
  });

  test("agrega value e count corretamente", () => {
    const adj = buildAdjacency(EDGES);
    const ab = adj.get("A")!.get("B")!;
    expect(ab.value).toBe(1000);
    expect(ab.count).toBe(5);
  });

  test("array vazio devolve mapa vazio", () => {
    expect(buildAdjacency([]).size).toBe(0);
  });
});

// ── egoGraph ──────────────────────────────────────────────────────────────────

describe("egoGraph", () => {
  test("depth=1 a partir de A inclui apenas A, B, C", () => {
    const { reachedNodes } = egoGraph(EDGES, "A", 1);
    expect([...reachedNodes].sort()).toEqual(["A", "B", "C"]);
  });

  test("depth=2 a partir de A inclui A, B, C, D, E", () => {
    const { reachedNodes } = egoGraph(EDGES, "A", 2);
    expect([...reachedNodes].sort()).toEqual(["A", "B", "C", "D", "E"]);
  });

  test("depth=1 inclui só arestas internas ao subgrafo alcançado", () => {
    const { reachedEdges } = egoGraph(EDGES, "A", 1);
    // Só A–B e A–C estão completamente dentro do subgrafo depth=1
    expect(reachedEdges).toHaveLength(2);
    const pairs = reachedEdges.map((e) => `${e.authority}-${e.contractor}`).sort();
    expect(pairs).toEqual(["A-B", "A-C"]);
  });

  test("depth=2 inclui todas as arestas do grafo de teste", () => {
    const { reachedEdges } = egoGraph(EDGES, "A", 2);
    expect(reachedEdges).toHaveLength(EDGES.length);
  });

  test("nó isolado não é alcançado", () => {
    const { reachedNodes } = egoGraph(EDGES_WITH_ISOLATED, "A", 3);
    expect(reachedNodes.has("F")).toBe(false);
    expect(reachedNodes.has("G")).toBe(false);
  });

  test("centro inexistente devolve apenas o próprio centro e sem arestas", () => {
    const { reachedNodes, reachedEdges } = egoGraph(EDGES, "Z", 2);
    expect([...reachedNodes]).toEqual(["Z"]);
    expect(reachedEdges).toHaveLength(0);
  });

  test("depth=0 devolve apenas o centro", () => {
    const { reachedNodes, reachedEdges } = egoGraph(EDGES, "A", 0);
    expect([...reachedNodes]).toEqual(["A"]);
    expect(reachedEdges).toHaveLength(0);
  });
});

// ── shortestPath ──────────────────────────────────────────────────────────────

describe("shortestPath", () => {
  test("mesmo nó devolve caminho de comprimento 1", () => {
    const { found, path } = shortestPath(EDGES, "A", "A");
    expect(found).toBe(true);
    expect(path).toEqual(["A"]);
  });

  test("vizinho direto — distância 1", () => {
    const { found, path } = shortestPath(EDGES, "A", "B");
    expect(found).toBe(true);
    expect(path).toHaveLength(2);
    expect(path[0]).toBe("A");
    expect(path[path.length - 1]).toBe("B");
  });

  test("A → D : caminho mais curto é A-B-D (comprimento 3)", () => {
    const { found, path } = shortestPath(EDGES, "A", "D");
    expect(found).toBe(true);
    expect(path).toHaveLength(3);
    expect(path).toEqual(["A", "B", "D"]);
  });

  test("A → E : caminho mais curto tem comprimento 3 (A-C-E ou A-B-D-E)", () => {
    const { found, path } = shortestPath(EDGES, "A", "E");
    expect(found).toBe(true);
    // BFS garante o mais curto; tanto A-C-E como A-B-D-E têm 3 nós.
    expect(path).toHaveLength(3);
    expect(path[0]).toBe("A");
    expect(path[2]).toBe("E");
  });

  test("nós desconexos devolvem found=false e path vazio", () => {
    const { found, path } = shortestPath(EDGES_WITH_ISOLATED, "A", "F");
    expect(found).toBe(false);
    expect(path).toHaveLength(0);
  });

  test("nó inexistente devolve found=false", () => {
    const { found, path } = shortestPath(EDGES, "A", "Z");
    expect(found).toBe(false);
    expect(path).toHaveLength(0);
  });

  test("grafo vazio devolve found=false", () => {
    const { found } = shortestPath([], "A", "B");
    expect(found).toBe(false);
  });

  test("a distância é simétrica (from↔to dá o mesmo comprimento)", () => {
    const ab = shortestPath(EDGES, "A", "E");
    const ba = shortestPath(EDGES, "E", "A");
    expect(ab.path).toHaveLength(ba.path.length);
  });
});
