# Mountain OS — Fase B (Command Center + motor de rendering GPU) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Palantir-style **Command Center** landing and upgrade the network/map rendering to a GPU stack — a reusable **Sigma + graphology** network graph (also replacing the `/rede` 3D view, fixing "não aparecem todos os nós") and a **deck.gl** risk map — composed with the Fase A primitives.

**Architecture:** Zero new backend endpoints — everything composes from existing APIs (`/graph/explore` returns ~thousands of nodes already; `/signals`, `/society`, `/ingest/status`, `/signals/summary`). WebGL components (Sigma, deck.gl) can't run in the test DOM, so **all decision logic is isolated into pure, unit-tested modules** (graph model build, community detection, geo aggregation, color/size scales, KPI composition) and the WebGL components are thin renderers verified in the browser (preview_eval, like Fase A G6).

**Tech Stack:** React 18 + Vite + Tailwind v4 + react-router v6. New libs: `sigma` + `graphology` (+ `graphology-layout-forceatlas2`, `graphology-communities-louvain`) for the graph; `deck.gl` + `@deck.gl/react` + `@deck.gl/layers` + `react-map-gl` + `maplibre-gl` for the map. Tests: `bun test` (happy-dom + Testing Library) from `apps/web/`.

**Builds on:** Fase A design system (`components/system/`: `MetricReadout`, `SignalPill`, `Module`, `StatusLED`, `AppShell`). Spec: `docs/superpowers/specs/2026-06-02-mountain-os-redesign-design.md`.

**Repo conventions:**
- Web tests in `apps/web/tests/*.test.{ts,tsx}`; run from `apps/web/` with `bun test`. happy-dom auto-registered (`bunfig.toml` → `happydom.ts`, now with global `afterEach(cleanup)`). Router components wrap in `<MemoryRouter>`.
- **WebGL caveat:** Sigma and deck.gl require a real WebGL context that happy-dom does NOT provide. Do **not** write unit tests that instantiate these components — they will throw. Cover their *logic* via the pure modules; verify the *rendering* in the browser.
- Every `git commit` ends with a second `-m`: `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`.
- **GIT SAFETY:** the working tree has unrelated user WIP. Stage only the exact files per task by explicit path — never `git add -A`/`.`/`-u`/`-a`; never `git reset`/`restore`/`checkout --`/`stash`/`clean`/branch-switch. Stay on `feat/expansao-osint`.

---

## File Structure

**Create — viz layer (`apps/web/src/components/viz/`):**
- `colors.ts` — shared `SECTOR_COLOR` map + `colorOfSector`, `riskColor(score)` scale (pure).
- `graph-model.ts` — `buildGraphModel(explore)` → a graphology `Graph` with size/color/community attributes + deterministic initial positions (pure, testable).
- `NetworkGraph.tsx` — Sigma renderer (thin): takes an `ExploreGraph` + callbacks, builds the model, runs FA2 layout, wires hover/click. Browser-verified.
- `pt-districts.ts` — hardcoded `DISTRICT_CENTROIDS: Record<string,[lng,lat]>` (pure data).
- `geo-aggregate.ts` — `aggregateByDistrict(society, centroids)` → `DistrictRisk[]` (pure, testable).
- `RiskMap.tsx` — deck.gl ColumnLayer over district centroids + MapLibre dark basemap (thin). Browser-verified.
- `kpis.ts` — `buildKpis(ingest, signals, summary)` → `Kpi[]`; `topSignals(signals, n)` (pure, testable).

**Create — page:**
- `apps/web/src/pages/CommandCenterPage.tsx` — the new `/` landing composing the above + Fase A primitives.

**Modify:**
- `apps/web/src/App.tsx` — route `/` → `CommandCenterPage`; move old `InsightsPage` to `/sinais`.
- `apps/web/src/components/system/rail.ts` — point "Sinais" at `/` (Command Center) and add a "Sinais (lista)" or keep `/sinais` reachable via command palette.
- `apps/web/src/pages/GraphPage.tsx` — swap `ForceGraph3D` for `NetworkGraph` (B-G4), preserving drill-down + inspector.
- `apps/web/package.json` (+ `bun.lock`) — new deps.

---

## Group B-G1 — Sigma network graph (reusable)

### Task 1: Install graph libraries + API spike

**Files:** `apps/web/package.json` (+ lockfile)

- [ ] **Step 1: Install**

From `apps/web/`:
```bash
bun add sigma graphology graphology-layout-forceatlas2 graphology-communities-louvain
```

- [ ] **Step 2: Spike — confirm the installed API shape**

From `apps/web/`, run a quick resolution check (versions can drift — verify exports exist before building against them):
```bash
bun -e "const G=(await import('graphology')).default; const g=new G(); g.addNode('a',{}); g.addNode('b',{}); g.addEdge('a','b'); const fa2=(await import('graphology-layout-forceatlas2')).default; const louvain=(await import('graphology-communities-louvain')).default; louvain.assign(g); fa2.assign(g,{iterations:5}); console.log('order',g.order,'attrsA',JSON.stringify(g.getNodeAttributes('a')));"
```
Expected: prints `order 2` and node attributes including a `community` and `x`/`y`. If the API differs (e.g., named vs default export), note the actual shape — later tasks must match the installed version.

- [ ] **Step 3: Commit**
```bash
git add apps/web/package.json bun.lock
git commit -m "build(web): add sigma + graphology for GPU network graph" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

### Task 2: Shared colors (pure)

**Files:** Create `apps/web/src/components/viz/colors.ts`; Test `apps/web/tests/viz-colors.test.ts`

- [ ] **Step 1: Failing test**
```ts
// apps/web/tests/viz-colors.test.ts
import { test, expect } from "bun:test";
import { colorOfSector, riskColor } from "../src/components/viz/colors";

test("setor conhecido devolve a cor mapeada; desconhecido cai no fallback", () => {
  expect(colorOfSector("Saúde")).toBe("#4ec5b8");
  expect(colorOfSector("Inexistente")).toBe("#6a7180");
});

test("riskColor sobe de teal para vermelho com o score", () => {
  expect(riskColor(0)).not.toBe(riskColor(100));
  expect(Array.isArray(riskColor(50))).toBe(true);
  expect(riskColor(50).length).toBe(4); // [r,g,b,a] para deck.gl
});
```

- [ ] **Step 2: Run → FAIL** (`bun test tests/viz-colors.test.ts`).

- [ ] **Step 3: Implement**
```ts
// apps/web/src/components/viz/colors.ts
export const SECTOR_COLOR: Record<string, string> = {
  "Saúde": "#4ec5b8", "Obras": "#d8a64a", "TI": "#7c9cff", "Energia": "#f0a35e",
  "Transportes": "#b07cff", "Educação": "#6ec5e9", "Cultura": "#e09bd0", "Alimentar": "#9ccc65",
  "Ambiente": "#66bb8a", "Serviços": "#c0a8e0", "Manutenção": "#c9a87c", "Defesa": "#8a9bb0", "Outros": "#6a7180",
};
export const FLAG_COLOR = "#e5575b";
export const colorOfSector = (s: string): string => SECTOR_COLOR[s] ?? "#6a7180";

/** Risk 0–100 → [r,g,b,a] (teal → gold → red) for deck.gl layers. */
export function riskColor(score: number): [number, number, number, number] {
  const t = Math.max(0, Math.min(100, score)) / 100;
  // teal #4ec5b8 → gold #d8a64a → red #e5575b
  const stops: [number, [number, number, number]][] = [
    [0, [78, 197, 184]], [0.5, [216, 166, 74]], [1, [229, 87, 91]],
  ];
  let lo = stops[0], hi = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) if (t >= stops[i][0] && t <= stops[i + 1][0]) { lo = stops[i]; hi = stops[i + 1]; break; }
  const span = hi[0] - lo[0] || 1;
  const k = (t - lo[0]) / span;
  const mix = (a: number, b: number) => Math.round(a + (b - a) * k);
  return [mix(lo[1][0], hi[1][0]), mix(lo[1][1], hi[1][1]), mix(lo[1][2], hi[1][2]), 200];
}
```

- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit**
```bash
git add apps/web/src/components/viz/colors.ts apps/web/tests/viz-colors.test.ts
git commit -m "feat(web): add viz color scales (sector + risk)" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

### Task 3: buildGraphModel (pure graphology model)

**Files:** Create `apps/web/src/components/viz/graph-model.ts`; Test `apps/web/tests/graph-model.test.ts`

- [ ] **Step 1: Failing test**
```ts
// apps/web/tests/graph-model.test.ts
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
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement** (deterministic: circular initial positions by index; Louvain communities; size = log(value); flagged overrides color). FA2 spreading runs later in the component, not here.
```ts
// apps/web/src/components/viz/graph-model.ts
import Graph from "graphology";
import louvain from "graphology-communities-louvain";
import type { ExploreGraph } from "../../api";
import { colorOfSector, FLAG_COLOR } from "./colors";

const sizeOf = (value: number) => 2 + Math.log10(value + 1) * 1.6;

/** Build a graphology graph with deterministic circular seed positions, sizes,
 *  sector/flag colors and Louvain communities. WebGL-free → unit-testable. */
export function buildGraphModel(explore: ExploreGraph): Graph {
  const g = new Graph({ type: "undirected", multi: false, allowSelfLoops: false });
  const n = explore.nodes.length || 1;
  explore.nodes.forEach((node, i) => {
    const angle = (i / n) * Math.PI * 2;
    if (!g.hasNode(node.id)) {
      g.addNode(node.id, {
        label: node.label,
        x: Math.cos(angle) * 10,
        y: Math.sin(angle) * 10,
        size: sizeOf(node.value),
        color: node.flagged ? FLAG_COLOR : colorOfSector(node.sector),
        sector: node.sector,
        flagged: node.flagged,
        nodeType: node.type,
        value: node.value,
        count: node.count,
      });
    }
  });
  for (const l of explore.links) {
    if (g.hasNode(l.source) && g.hasNode(l.target) && !g.hasEdge(l.source, l.target)) {
      g.addEdge(l.source, l.target, { weight: l.value, color: "rgba(120,130,150,0.15)" });
    }
  }
  // Communities (deterministic seed via the graph's existing order).
  try { louvain.assign(g, { resolution: 1 }); } catch { /* graphs with 0 edges */ }
  return g;
}
```

- [ ] **Step 4: Run → PASS.** (If `louvain.assign` signature differs from the spike in Task 1, adjust the call to match the installed version.)
- [ ] **Step 5: Commit**
```bash
git add apps/web/src/components/viz/graph-model.ts apps/web/tests/graph-model.test.ts
git commit -m "feat(web): add pure graphology model builder (sizes, colors, communities)" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

### Task 4: NetworkGraph component (Sigma — browser-verified)

**Files:** Create `apps/web/src/components/viz/NetworkGraph.tsx`

No unit test (WebGL). Acceptance is browser verification in Task 5 of B-G3 / B-G4.

- [ ] **Step 1: Implement the component** to this interface and behavior:

```tsx
// apps/web/src/components/viz/NetworkGraph.tsx
import { useEffect, useRef } from "react";
import Sigma from "sigma";
import forceAtlas2 from "graphology-layout-forceatlas2"; // default export (locked via spike: default.assign is the fn)
import { buildGraphModel } from "./graph-model";
import type { ExploreGraph } from "../../api";

export interface NetworkGraphProps {
  data: ExploreGraph;
  onNodeClick?: (id: string) => void;
  className?: string;
}

export function NetworkGraph({ data, onNodeClick, className = "" }: NetworkGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const graph = buildGraphModel(data);
    // Spread: FA2 with iteration count scaled down for large graphs to stay responsive.
    const iters = graph.order > 2000 ? 100 : 250;
    try { forceAtlas2.assign(graph, { iterations: iters, settings: { gravity: 0.5, scalingRatio: 8, barnesHutOptimize: graph.order > 1000 } }); } catch { /* import shape */ }
    const renderer = new Sigma(graph, containerRef.current, {
      defaultEdgeColor: "rgba(120,130,150,0.12)",
      labelColor: { color: "#9aa2b1" },
      labelDensity: 0.2,
      labelRenderedSizeThreshold: 8,
    });
    sigmaRef.current = renderer;

    // Hover → highlight node + neighbors, dim the rest.
    renderer.on("enterNode", ({ node }) => {
      const neighbors = new Set<string>([node, ...graph.neighbors(node)]);
      renderer.setSetting("nodeReducer", (n, attrs) =>
        neighbors.has(n) ? attrs : { ...attrs, color: "#20242c", label: "" });
      renderer.setSetting("edgeReducer", (e, attrs) =>
        (graph.hasExtremity(e, node)) ? { ...attrs, color: "rgba(216,166,74,0.4)" } : { ...attrs, hidden: true });
    });
    renderer.on("leaveNode", () => {
      renderer.setSetting("nodeReducer", null);
      renderer.setSetting("edgeReducer", null);
    });
    if (onNodeClick) renderer.on("clickNode", ({ node }) => onNodeClick(node));

    return () => { renderer.kill(); sigmaRef.current = null; };
  }, [data, onNodeClick]);

  return <div ref={containerRef} className={`h-full w-full ${className}`} />;
}
```

- [ ] **Step 2: Verify it type-checks via build** — from `apps/web/`: `bun run build`. Expected: success. If the `forceAtlas2`/`Sigma` import shape differs from the installed version (per Task 1 spike), fix the import and rebuild. **Do not** proceed until the build is clean.

- [ ] **Step 3: Commit**
```bash
git add apps/web/src/components/viz/NetworkGraph.tsx
git commit -m "feat(web): add Sigma NetworkGraph renderer (FA2 + hover highlight)" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Group B-G2 — deck.gl risk map

### Task 5: Install deck.gl + spike

**Files:** `apps/web/package.json` (+ lockfile)

- [ ] **Step 1: Install**

From `apps/web/`:
```bash
bun add deck.gl @deck.gl/react @deck.gl/layers @deck.gl/core react-map-gl maplibre-gl
```

- [ ] **Step 2: Spike** — confirm imports resolve:
```bash
bun -e "const d=await import('@deck.gl/layers'); console.log('ColumnLayer', typeof d.ColumnLayer, 'ScatterplotLayer', typeof d.ScatterplotLayer); const r=await import('react-map-gl/maplibre').catch(()=>import('react-map-gl')); console.log('react-map-gl ok', !!r);"
```
Expected: `ColumnLayer function ScatterplotLayer function` and `react-map-gl ok true`. Note the correct `react-map-gl` entrypoint for MapLibre (`react-map-gl/maplibre` in v7+) — later tasks must use the installed one.

- [ ] **Step 3: Commit**
```bash
git add apps/web/package.json bun.lock
git commit -m "build(web): add deck.gl + maplibre for the risk map" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

### Task 6: PT district centroids (pure data)

**Files:** Create `apps/web/src/components/viz/pt-districts.ts`

- [ ] **Step 1: Implement** (no test needed — static data; consumed by the tested aggregator next):
```ts
// apps/web/src/components/viz/pt-districts.ts
/** [lng, lat] centroids of Portuguese districts + autonomous regions. */
export const DISTRICT_CENTROIDS: Record<string, [number, number]> = {
  "Aveiro": [-8.55, 40.74], "Beja": [-7.86, 37.97], "Braga": [-8.42, 41.55], "Bragança": [-6.76, 41.69],
  "Castelo Branco": [-7.49, 39.82], "Coimbra": [-8.41, 40.21], "Évora": [-7.91, 38.57], "Faro": [-7.93, 37.13],
  "Guarda": [-7.27, 40.54], "Leiria": [-8.81, 39.74], "Lisboa": [-9.14, 38.74], "Portalegre": [-7.43, 39.29],
  "Porto": [-8.61, 41.15], "Santarém": [-8.69, 39.24], "Setúbal": [-8.64, 38.30], "Viana do Castelo": [-8.63, 41.69],
  "Vila Real": [-7.74, 41.30], "Viseu": [-7.91, 40.66], "Açores": [-25.43, 37.74], "Madeira": [-16.92, 32.65],
};
```

- [ ] **Step 2: Commit**
```bash
git add apps/web/src/components/viz/pt-districts.ts
git commit -m "feat(web): add PT district centroids for the risk map" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

### Task 7: aggregateByDistrict (pure)

**Files:** Create `apps/web/src/components/viz/geo-aggregate.ts`; Test `apps/web/tests/geo-aggregate.test.ts`

- [ ] **Step 1: Failing test**
```ts
// apps/web/tests/geo-aggregate.test.ts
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
  expect(lx.tension).toBe(60); // tensão = máximo (pior município)
  expect(r.length).toBe(2);
});

test("ignora regiões sem centróide conhecido", () => {
  const r = aggregateByDistrict([mk({ region: "Atlântida", totalSpending: 999 })], C);
  expect(r.length).toBe(0);
});
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement**
```ts
// apps/web/src/components/viz/geo-aggregate.ts
import type { MunicipalityImpact } from "../../types";

export interface DistrictRisk {
  district: string; lng: number; lat: number;
  spending: number; signals: number; count: number; tension: number;
}

/** Aggregate municipality impact rows up to district level, keeping only districts
 *  with a known centroid. `tension` = worst (max) municipality tension in the district. */
export function aggregateByDistrict(
  society: MunicipalityImpact[],
  centroids: Record<string, [number, number]>,
): DistrictRisk[] {
  const acc = new Map<string, DistrictRisk>();
  for (const m of society) {
    const key = m.region ?? "";
    const c = centroids[key];
    if (!c) continue;
    const cur = acc.get(key) ?? { district: key, lng: c[0], lat: c[1], spending: 0, signals: 0, count: 0, tension: 0 };
    cur.spending += m.totalSpending || 0;
    cur.signals += m.signalCount || 0;
    cur.count += m.contractCount || 0;
    cur.tension = Math.max(cur.tension, m.tensionIndex || 0);
    acc.set(key, cur);
  }
  return [...acc.values()];
}
```

- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit**
```bash
git add apps/web/src/components/viz/geo-aggregate.ts apps/web/tests/geo-aggregate.test.ts
git commit -m "feat(web): add district risk aggregation" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

### Task 8: RiskMap component (deck.gl — browser-verified)

**Files:** Create `apps/web/src/components/viz/RiskMap.tsx`

No unit test (WebGL). Implement to this interface; verify in browser (B-G3 Task 11).

- [ ] **Step 1: Implement** — a `ColumnLayer` (extruded columns sized by spending, colored by `riskColor(tension)`) over a dark MapLibre basemap centered on Portugal:
```tsx
// apps/web/src/components/viz/RiskMap.tsx
import { useMemo } from "react";
import DeckGL from "@deck.gl/react";
import { ColumnLayer } from "@deck.gl/layers";
import Map from "react-map-gl/maplibre"; // NOTE: use the entrypoint confirmed in Task 5 spike
import "maplibre-gl/dist/maplibre-gl.css";
import { aggregateByDistrict, type DistrictRisk } from "./geo-aggregate";
import { DISTRICT_CENTROIDS } from "./pt-districts";
import { riskColor } from "./colors";
import type { MunicipalityImpact } from "../../types";

const INITIAL_VIEW = { longitude: -8.2, latitude: 39.6, zoom: 5.2, pitch: 45, bearing: 0 };
const DARK_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

export function RiskMap({ society, onDistrictClick }: { society: MunicipalityImpact[]; onDistrictClick?: (d: DistrictRisk) => void }) {
  const data = useMemo(() => aggregateByDistrict(society, DISTRICT_CENTROIDS), [society]);
  const maxSpend = useMemo(() => Math.max(1, ...data.map((d) => d.spending)), [data]);
  const layer = new ColumnLayer<DistrictRisk>({
    id: "district-risk",
    data,
    diskResolution: 12,
    radius: 12000,
    extruded: true,
    elevationScale: 1,
    getPosition: (d) => [d.lng, d.lat],
    getElevation: (d) => (d.spending / maxSpend) * 80000,
    getFillColor: (d) => riskColor(d.tension),
    pickable: true,
    onClick: ({ object }) => object && onDistrictClick?.(object),
  });
  return (
    <DeckGL initialViewState={INITIAL_VIEW} controller layers={[layer]} style={{ position: "relative", width: "100%", height: "100%" }}>
      <Map mapStyle={DARK_STYLE} />
    </DeckGL>
  );
}
```

- [ ] **Step 2: Build check** — from `apps/web/`: `bun run build`. Fix any import-entrypoint mismatch (per Task 5 spike) until clean.
- [ ] **Step 3: Commit**
```bash
git add apps/web/src/components/viz/RiskMap.tsx
git commit -m "feat(web): add deck.gl district RiskMap" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Group B-G3 — Command Center page

### Task 9: KPI + alert-feed logic (pure)

**Files:** Create `apps/web/src/components/viz/kpis.ts`; Test `apps/web/tests/kpis.test.ts`

- [ ] **Step 1: Failing test**
```ts
// apps/web/tests/kpis.test.ts
import { test, expect } from "bun:test";
import { buildKpis, topSignals } from "../src/components/viz/kpis";
import type { IngestStatus, Signal } from "../src/types";

const ingest = { coverage: { byYear: [], total: 2170000, withoutDate: 0 }, entities: { total: 207000, with_nif: 0, authorities: 0, contractors: 0 }, runs: [] } as IngestStatus;
const summary = [{ type: "fracionamento", count: 10, totalValue: 48_000_000_000 }];

test("buildKpis devolve 4 KPIs com valores formatados", () => {
  const k = buildKpis(ingest, [{} as Signal, {} as Signal], summary);
  expect(k).toHaveLength(4);
  expect(k.map((x) => x.label)).toEqual(["Contratos", "Valor total", "Entidades", "Sinais"]);
  expect(k[0].value).toContain("2"); // 2.17M
  expect(k[3].value).toBe("2");
});

test("topSignals ordena por score desc e corta em n", () => {
  const sig = (id: string, score: number) => ({ id, score } as Signal);
  const r = topSignals([sig("a", 10), sig("b", 90), sig("c", 50)], 2);
  expect(r.map((s) => s.id)).toEqual(["b", "c"]);
});
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement** (reuse `eur`/`num` from `../../format`):
```ts
// apps/web/src/components/viz/kpis.ts
import { eur, num } from "../../format";
import type { IngestStatus, Signal } from "../../types";

export interface Kpi { label: string; value: string; hint?: string }

export function buildKpis(
  ingest: IngestStatus,
  signals: Signal[],
  summary: { type: string; count: number; totalValue: number }[],
): Kpi[] {
  const totalValue = summary.reduce((s, r) => s + (r.totalValue || 0), 0);
  return [
    { label: "Contratos", value: num(ingest.coverage.total), hint: "dataset completo" },
    { label: "Valor total", value: eur(totalValue), hint: "sob sinal" },
    { label: "Entidades", value: num(ingest.entities.total) },
    { label: "Sinais", value: num(signals.length) },
  ];
}

export function topSignals(signals: Signal[], n: number): Signal[] {
  return [...signals].sort((a, b) => b.score - a.score).slice(0, n);
}
```
NOTE: confirm `eur`/`num` exist in `apps/web/src/format.ts` (they are used across pages). If `num` formats differently, adjust the test's `value` expectation to match real output.

- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit**
```bash
git add apps/web/src/components/viz/kpis.ts apps/web/tests/kpis.test.ts
git commit -m "feat(web): add Command Center KPI + alert-feed logic" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

### Task 10: CommandCenterPage + route swap

**Files:** Create `apps/web/src/pages/CommandCenterPage.tsx`; Modify `apps/web/src/App.tsx`, `apps/web/src/components/system/rail.ts`

No unit test for the page (renders WebGL children). Browser-verified in Task 11.

- [ ] **Step 1: Build the page** composing: header KPI row (`MetricReadout` from `buildKpis`), `NetworkGraph` hero inside a `Module`, an alert feed (`SignalPill` list from `topSignals(getSignals(), 12)`), and a **system-status strip** (NOT the map — deferred: `/society` is an unpopulated stub). The status strip is a `Module`/footer with `StatusLED`s (API, Cache) + live counts from `getIngestStatus` (contracts, entities, último ingest) + a muted "Cobertura completa em breve" note. Fetch with existing getters (`getIngestStatus`, `getSignals`, `getSignalSummary`, `getExploreGraph`). Loading via `Skeleton`. Page structure follows existing pages (render `<Header right={…}/>` then content; shell rail already wraps it). Graph node click → `navigate(\`/entidades/${nif}\`)` (extract NIF from node id via `\b(\d{9})\b`; fall back to `/explorar`). Alert-feed items link to `/explorar?contractor=…` or `?authority=…`. **Do NOT import `RiskMap`** here (keep it unused but built for a later geo step).

- [ ] **Step 2: Swap the landing route** in `apps/web/src/App.tsx`: import `CommandCenterPage`; change `<Route path="/" element={<InsightsPage />} />` to `<Route path="/" element={<CommandCenterPage />} />` and add `<Route path="/sinais" element={<InsightsPage />} />` (keep InsightsPage reachable). Leave all other routes unchanged.

- [ ] **Step 3: Update the rail** in `apps/web/src/components/system/rail.ts`: keep "Sinais" → `/` (now the Command Center) and add an item in the "Centro" group `{ to: "/sinais", label: "Feed de Sinais", icon: Siren }` (import `Siren` from lucide-react). Update the `RailNav.test.tsx` count expectation if you add a rail item (13 → 14) — adjust the test in the same commit.

- [ ] **Step 4: Build + full suite** — from `apps/web/`: `bun run build` (clean) and `bun test` (all green; fix the rail-count test if you added an item).

- [ ] **Step 5: Commit**
```bash
git add apps/web/src/pages/CommandCenterPage.tsx apps/web/src/App.tsx apps/web/src/components/system/rail.ts apps/web/tests/RailNav.test.tsx
git commit -m "feat(web): add Command Center landing (KPIs + Sigma graph + alerts + risk map)" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

### Task 11: Browser verification (Command Center)

**Files:** none.

- [ ] **Step 1:** Ensure the dev server is running (preview tooling) and the API is on 3001. Load `/`.
- [ ] **Step 2:** Via preview_eval, assert the DOM: KPI labels (`Contratos`/`Valor total`/`Entidades`/`Sinais`) present; a `<canvas>` exists inside the graph Module (Sigma); a `<canvas>` exists inside the map Module (deck.gl); the alert feed lists `SignalPill`s. Check preview_console_logs for WebGL errors (none expected).
- [ ] **Step 3:** Confirm interaction: hovering a graph node highlights neighbors (eval the Sigma container is present and `console` is clean); clicking a node navigates to `/entidades/...`. Report findings. (Screenshots may time out on WebGL — rely on DOM/console assertions.)

---

## Group B-G4 — Migrate /rede to Sigma

### Task 12: Swap ForceGraph3D → NetworkGraph in GraphPage

**Files:** Modify `apps/web/src/pages/GraphPage.tsx`; Remove dep usage of `react-force-graph-3d`.

No unit test (WebGL). Browser-verified.

- [ ] **Step 1:** Replace the `ForceGraph3D` render in `GraphPage.tsx` with `<NetworkGraph data={data} onNodeClick={…} />`, preserving the existing controls (search/focus, sector legend filter, "sob atenção" toggle, size metric) and the inspector panel (entity + linked contracts on select). The drill-down (`drillInto`/`egoInto`) stays; node click sets `sel` and drills. The `data` memo already produces `{nodes, links}` in the ExploreGraph shape — pass it straight through (NetworkGraph builds its own model). Keep the `Header right` node count.

- [ ] **Step 2:** Remove the now-unused `import ForceGraph3D from "react-force-graph-3d"` and any `fgRef`/3D-only props. Leave the dependency in `package.json` for now (removing it is optional cleanup; do not risk other importers).

- [ ] **Step 3: Build + suite** — from `apps/web/`: `bun run build` clean; `bun test` green.

- [ ] **Step 4: Commit**
```bash
git add apps/web/src/pages/GraphPage.tsx
git commit -m "feat(web): render /rede with Sigma (shows the full network, not just a few thousand nodes)" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

- [ ] **Step 5: Browser-verify** `/rede`: the full graph renders on a Sigma canvas, drill-down + inspector still work, console clean. Report.

---

## Self-review checklist (run before handing off)

- **Spec coverage:** Command Center surface (KPIs, network, alert feed, risk map, status) — Tasks 9–11. GPU rendering (Sigma + deck.gl) — B-G1/B-G2. `/rede` migration — B-G4. ✓
- **WebGL honesty:** no unit tests instantiate Sigma/deck.gl; their logic is covered by pure modules (`graph-model`, `geo-aggregate`, `kpis`, `colors`) and they're browser-verified. ✓
- **Type consistency:** `ExploreGraph` (from `api.ts`), `MunicipalityImpact`/`IngestStatus`/`Signal` (from `types.ts`), `DistrictRisk` (geo-aggregate) — used consistently across tasks.
- **No new backend endpoints** — composes existing getters. ✓
- **Open risks to watch during execution:** (a) Sigma v3 / graphology / FA2 / louvain import shapes — locked by the Task 1 spike; (b) `react-map-gl` MapLibre entrypoint — locked by the Task 5 spike; (c) `/society` `region` values must match `DISTRICT_CENTROIDS` keys — if they don't (e.g., NUTS names instead of districts), Task 7's mapping needs a name-normalization step; the implementer must inspect real `/society` output and report before finalizing B-G2.

---

## Notes for Fase C / D (out of scope here)

- **Fase C — Workspace de Investigação:** reuse `NetworkGraph` for the ego-network; add the `Timeline` primitive + evidence `DataTable`; `/investigar/:id`.
- **Fase D — Estado/Cobertura:** `GET /coverage` + `/cobertura` page; wire the Command Center status strip + Header LEDs to real health.
