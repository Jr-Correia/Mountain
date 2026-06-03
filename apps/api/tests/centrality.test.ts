/**
 * Testes unitários das funções PURAS de centrality.ts.
 * Sem DB — tudo em memória.
 *
 * Corre com: bun test apps/api/tests/centrality.test.ts
 */

import { describe, it, expect } from "bun:test";
import {
  degreeCentrality,
  connectedComponents,
  rankCommunities,
  type DegreeNode,
  type Component,
} from "../src/analysis/centrality";
import type { Edge } from "../src/analysis/network";

// ── Fixtures ──────────────────────────────────────────────────────────────────

/**
 * Grafo simples:
 *   entA ─(100,2)─ empX
 *   entA ─(200,3)─ empY
 *   entB ─(150,1)─ empX
 *   entC ─(50, 1)─ empZ   ← componente isolada de entA/entB
 */
const baseEdges: Edge[] = [
  { authority: "entA", contractor: "empX", value: 100, count: 2 },
  { authority: "entA", contractor: "empY", value: 200, count: 3 },
  { authority: "entB", contractor: "empX", value: 150, count: 1 },
  { authority: "entC", contractor: "empZ", value:  50, count: 1 },
];

// ── degreeCentrality ──────────────────────────────────────────────────────────

describe("degreeCentrality", () => {
  it("devolve um nó por nó único no grafo", () => {
    const result = degreeCentrality(baseEdges);
    // Nós únicos: entA, empX, empY, entB, entC, empZ → 6
    expect(result).toHaveLength(6);
  });

  it("entA tem grau 2 (ligada a empX e empY)", () => {
    const result = degreeCentrality(baseEdges);
    const entA = result.find((n) => n.id === "entA");
    expect(entA).toBeDefined();
    expect(entA!.degree).toBe(2);
  });

  it("empX tem grau 2 (ligada a entA e entB)", () => {
    const result = degreeCentrality(baseEdges);
    const empX = result.find((n) => n.id === "empX");
    expect(empX!.degree).toBe(2);
  });

  it("entC tem grau 1 (só ligada a empZ)", () => {
    const result = degreeCentrality(baseEdges);
    const entC = result.find((n) => n.id === "entC");
    expect(entC!.degree).toBe(1);
  });

  it("o valor acumulado de entA é 300 (100+200)", () => {
    const result = degreeCentrality(baseEdges);
    const entA = result.find((n) => n.id === "entA");
    expect(entA!.value).toBeCloseTo(300);
  });

  it("o count acumulado de entA é 5 (2+3)", () => {
    const result = degreeCentrality(baseEdges);
    const entA = result.find((n) => n.id === "entA");
    expect(entA!.count).toBe(5);
  });

  it("resultado ordenado por grau desc", () => {
    const result = degreeCentrality(baseEdges);
    for (let i = 0; i < result.length - 1; i++) {
      expect(result[i].degree).toBeGreaterThanOrEqual(result[i + 1].degree);
    }
  });

  it("grafo vazio devolve array vazio", () => {
    expect(degreeCentrality([])).toHaveLength(0);
  });

  it("aresta única → 2 nós, cada um com grau 1", () => {
    const result = degreeCentrality([{ authority: "A", contractor: "B", value: 10, count: 1 }]);
    expect(result).toHaveLength(2);
    expect(result.every((n) => n.degree === 1)).toBe(true);
  });
});

// ── connectedComponents ───────────────────────────────────────────────────────

describe("connectedComponents", () => {
  it("devolve 2 componentes no grafo base", () => {
    const comps = connectedComponents(baseEdges);
    expect(comps).toHaveLength(2);
  });

  it("a componente maior tem 4 membros (entA, empX, empY, entB)", () => {
    const comps = connectedComponents(baseEdges);
    const sizes = comps.map((c) => c.members.length).sort((a, b) => b - a);
    expect(sizes[0]).toBe(4);
  });

  it("a componente menor tem 2 membros (entC, empZ)", () => {
    const comps = connectedComponents(baseEdges);
    const sizes = comps.map((c) => c.members.length).sort((a, b) => a - b);
    expect(sizes[0]).toBe(2);
  });

  it("totalValue da componente maior é 450 (100+200+150)", () => {
    const comps = connectedComponents(baseEdges);
    const big = comps.find((c) => c.members.length === 4);
    expect(big!.totalValue).toBeCloseTo(450);
  });

  it("totalValue da componente menor é 50", () => {
    const comps = connectedComponents(baseEdges);
    const small = comps.find((c) => c.members.length === 2);
    expect(small!.totalValue).toBeCloseTo(50);
  });

  it("grafo sem arestas devolve array vazio", () => {
    expect(connectedComponents([])).toHaveLength(0);
  });

  it("grafo totalmente conexo → 1 componente", () => {
    const edges: Edge[] = [
      { authority: "A", contractor: "B", value: 1, count: 1 },
      { authority: "B", contractor: "C", value: 1, count: 1 },
      { authority: "C", contractor: "D", value: 1, count: 1 },
    ];
    const comps = connectedComponents(edges);
    expect(comps).toHaveLength(1);
    expect(comps[0].members).toHaveLength(4);
  });

  it("cada nó pertence a exactamente uma componente", () => {
    const comps = connectedComponents(baseEdges);
    const all = comps.flatMap((c) => c.members);
    const unique = new Set(all);
    // Sem duplicados
    expect(all.length).toBe(unique.size);
    // Todos os 6 nós presentes
    expect(unique.size).toBe(6);
  });
});

// ── rankCommunities ───────────────────────────────────────────────────────────

describe("rankCommunities", () => {
  const comps: Component[] = [
    { members: ["A", "B", "C"], totalValue: 300, count: 5 },
    { members: ["D", "E"],      totalValue: 100, count: 2 },
    { members: ["F", "G", "H", "I"], totalValue: 500, count: 8 },
  ];

  it("filtra componentes com menos de minSize membros", () => {
    const result = rankCommunities(comps, 3);
    expect(result).toHaveLength(2);
    // "D","E" (size=2) deve ter sido excluído
    expect(result.every((c) => c.size >= 3)).toBe(true);
  });

  it("ordena por totalValue desc", () => {
    const result = rankCommunities(comps, 3);
    expect(result[0].totalValue).toBe(500);
    expect(result[1].totalValue).toBe(300);
  });

  it("cada entrada tem id no formato 'comm:<índice>'", () => {
    const result = rankCommunities(comps, 2);
    result.forEach((c, i) => expect(c.id).toBe(`comm:${i}`));
  });

  it("campo size igual ao comprimento de members", () => {
    const result = rankCommunities(comps, 2);
    result.forEach((c) => expect(c.size).toBe(c.members.length));
  });

  it("minSize maior que todos → array vazio", () => {
    expect(rankCommunities(comps, 10)).toHaveLength(0);
  });

  it("minSize=2 inclui todas as 3 componentes (sem maxSize explícito, default=200)", () => {
    expect(rankCommunities(comps, 2)).toHaveLength(3);
  });

  // ── Testes do novo parâmetro maxSize ────────────────────────────────────────

  it("maxSize=3 exclui a componente de 4 membros (mercado gigante)", () => {
    // F,G,H,I tem 4 membros → excluída por maxSize=3
    const result = rankCommunities(comps, 2, 3);
    expect(result).toHaveLength(2);
    expect(result.every((c) => c.size <= 3)).toBe(true);
  });

  it("maxSize=4 inclui componentes de 2, 3 e 4 membros", () => {
    const result = rankCommunities(comps, 2, 4);
    expect(result).toHaveLength(3);
  });

  it("maxSize=2 exclui componentes de 3 e 4 membros", () => {
    const result = rankCommunities(comps, 2, 2);
    expect(result).toHaveLength(1);
    expect(result[0].size).toBe(2);
  });

  it("componente gigante (>200 membros) excluída pelo default maxSize=200", () => {
    // Simula a componente gigante do mercado real (ex.: 3160 membros)
    const giant = Array.from({ length: 250 }, (_, i) => `node${i}`);
    const compsWithGiant: Component[] = [
      ...comps,
      { members: giant, totalValue: 9_000_000, count: 500 },
    ];
    // Sem maxSize explícito → default 200 → gigante excluída
    const result = rankCommunities(compsWithGiant, 2);
    expect(result.every((c) => c.size <= 200)).toBe(true);
    // A gigante (250 membros) não deve aparecer
    expect(result.find((c) => c.size === 250)).toBeUndefined();
  });

  it("maxSize=Infinity inclui a componente gigante", () => {
    const giant = Array.from({ length: 250 }, (_, i) => `node${i}`);
    const compsWithGiant: Component[] = [
      ...comps,
      { members: giant, totalValue: 9_000_000, count: 500 },
    ];
    const result = rankCommunities(compsWithGiant, 2, Infinity);
    expect(result.find((c) => c.size === 250)).toBeDefined();
  });

  it("minSize=3 e maxSize=3 → só a componente de exactamente 3 membros", () => {
    const result = rankCommunities(comps, 3, 3);
    expect(result).toHaveLength(1);
    expect(result[0].size).toBe(3);
    expect(result[0].totalValue).toBe(300);
  });
});
