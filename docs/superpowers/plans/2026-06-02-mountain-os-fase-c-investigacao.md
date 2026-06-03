# Mountain OS — Fase C (Workspace de Investigação) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Turn the entity page into a Palantir-style **investigation cockpit** at `/entidades/:id` (+ `/investigar/:id` alias): a dossier rail, a **G6 ego-network** centred on the entity (click any node → investigate it), a **timeline** of its contracts, and an **evidence** table — all composed from Fase A primitives + the G6 `NetworkGraph`.

**Architecture:** Zero new backend endpoints — composes `getEntityContracts` (entity + contracts), `getEntitySignals`, and `getNetworkEgo` (`/network/ego` → `{center, nodes, links}`). The ego graph nodes lack `sector`, so `NetworkGraph` gets a `colorBy: "type"` option (entidade vs empresa, centre emphasised). WebGL component (G6) is browser-verified; the data-shaping logic (timeline buckets, ego→graph adapter) lives in pure tested modules.

**Tech Stack:** React 18 + Vite + Tailwind v4 + react-router v6 + `@antv/g6` (already added). Tests: `bun test` from `apps/web/`. Browser-verify via the Chrome MCP / preview (G6 needs a real WebGL context).

**Builds on:** Fase A primitives (`Module`, `MetricReadout`, `SignalPill`, `DataTable`) + Fase B `components/viz/NetworkGraph.tsx` (G6) + `colors.ts`. Spec: `docs/superpowers/specs/2026-06-02-mountain-os-redesign-design.md`.

**Repo conventions:** web tests in `apps/web/tests/*.test.ts(x)`, run from `apps/web/`; happy-dom auto-registered. Commits end with `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`. GIT SAFETY: stage only the exact files per task, never `git add -A`; never reset/restore/checkout/stash/branch-switch; stay on `feat/expansao-osint`. `EntityDetailPage.tsx` + `App.tsx` are uncommitted user WIP — when committing files that reference them, keep HEAD self-contained (decouple like Fase A) or leave them in the working tree.

---

## File Structure
- Create: `apps/web/src/components/system/Timeline.tsx` — horizontal year-bars (count/value), generic.
- Create: `apps/web/src/components/viz/ego.ts` — `bucketByYear(contracts)` + `egoToExploreGraph(ego, centerId)` (pure).
- Modify: `apps/web/src/components/viz/NetworkGraph.tsx` — add `colorBy?: "sector" | "type"` + `centerId?` (emphasise centre).
- Modify: `apps/web/src/pages/EntityDetailPage.tsx` — rebuild as the cockpit.
- Modify: `apps/web/src/api.ts` — ensure `getNetworkEgo` returns the `{center,nodes,links}` shape (it does); add a typed `EgoGraph` if helpful.
- Modify: `apps/web/src/App.tsx` — add `/investigar/:id` alias to `EntityDetailPage`.

---

## Group C-G1 — pure logic + Timeline primitive

### Task 1: bucketByYear + egoToExploreGraph (pure) [TDD]
**Files:** Create `apps/web/src/components/viz/ego.ts`; Test `apps/web/tests/ego.test.ts`

- [ ] **Step 1: Failing test**
```ts
// apps/web/tests/ego.test.ts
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
    c({ publicationDate: null, valueEur: 999 }), // sem data → ignorado
  ]);
  expect(b.find((x) => x.year === 2022)).toEqual({ year: 2022, count: 2, value: 150 });
  expect(b.find((x) => x.year === 2024)).toEqual({ year: 2024, count: 1, value: 200 });
  expect(b.some((x) => x.value === 999)).toBe(false);
  // ordenado por ano ascendente
  expect(b.map((x) => x.year)).toEqual([2022, 2023, 2024]); // anos em falta preenchidos a 0
  expect(b.find((x) => x.year === 2023)).toEqual({ year: 2023, count: 0, value: 0 });
});

test("egoToExploreGraph adapta o ego para o formato do NetworkGraph e marca o centro", () => {
  const ego = {
    center: "509 - ACME",
    nodes: [
      { id: "509 - ACME", label: "ACME", type: "empresa", value: 100, count: 5, flagged: false },
      { id: "600 - Câmara X", label: "Câmara X", type: "entidade", value: 80, count: 3, flagged: true },
    ],
    links: [{ source: "509 - ACME", target: "600 - Câmara X", value: 80 }],
  };
  const g = egoToExploreGraph(ego, "509 - ACME");
  expect(g.nodes.length).toBe(2);
  expect(g.links.length).toBe(1);
  const center = g.nodes.find((n) => n.id === "509 - ACME")!;
  expect(center.isCenter).toBe(true);
  expect(g.nodes.every((n) => typeof n.sector === "string")).toBe(true); // sector preenchido (default)
});
```

- [ ] **Step 2: Run → FAIL** (`bun test tests/ego.test.ts`).

- [ ] **Step 3: Implement** `apps/web/src/components/viz/ego.ts`:
```ts
import type { Contract } from "../../types";

export interface YearBucket { year: number; count: number; value: number }

/** Agrega contratos por ano de publicação, preenchendo anos em falta a 0. */
export function bucketByYear(contracts: Contract[]): YearBucket[] {
  const m = new Map<number, YearBucket>();
  for (const c of contracts) {
    const y = c.publicationDate ? new Date(c.publicationDate).getFullYear() : NaN;
    if (!Number.isFinite(y)) continue;
    const b = m.get(y) ?? { year: y, count: 0, value: 0 };
    b.count++; b.value += c.valueEur ?? 0;
    m.set(y, b);
  }
  if (m.size === 0) return [];
  const years = [...m.keys()];
  const lo = Math.min(...years), hi = Math.max(...years);
  const out: YearBucket[] = [];
  for (let y = lo; y <= hi; y++) out.push(m.get(y) ?? { year: y, count: 0, value: 0 });
  return out;
}

export interface EgoNodeRaw { id: string; label: string; type: "empresa" | "entidade"; value: number; count: number; flagged: boolean }
export interface EgoGraphRaw { center: string; nodes: EgoNodeRaw[]; links: { source: string; target: string; value?: number }[] }
export interface EgoExploreNode { id: string; label: string; type: "empresa" | "entidade"; sector: string; value: number; count: number; flagged: boolean; isCenter: boolean }
export interface EgoExploreGraph { nodes: EgoExploreNode[]; links: { source: string; target: string; value: number }[]; sectors: string[] }

/** Adapta o ego-graph (/network/ego) ao formato consumido pelo NetworkGraph,
 *  marcando o nó central (isCenter) e preenchendo sector (default "Outros"). */
export function egoToExploreGraph(ego: EgoGraphRaw, centerId: string): EgoExploreGraph {
  const nodes = ego.nodes.map((n) => ({
    id: n.id, label: n.label, type: n.type, sector: "Outros",
    value: n.value, count: n.count, flagged: n.flagged, isCenter: n.id === centerId,
  }));
  const links = ego.links.map((l) => ({ source: l.source, target: l.target, value: l.value ?? 0 }));
  return { nodes, links, sectors: ["Outros"] };
}
```

- [ ] **Step 4: Run → PASS.** Commit:
```bash
git add apps/web/src/components/viz/ego.ts apps/web/tests/ego.test.ts
git commit -m "feat(web): add ego adapter + bucketByYear (pure)" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

### Task 2: Timeline primitive [TDD]
**Files:** Create `apps/web/src/components/system/Timeline.tsx`; Test `apps/web/tests/Timeline.test.tsx`

- [ ] **Step 1: Failing test**
```tsx
// apps/web/tests/Timeline.test.tsx
import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Timeline } from "../src/components/system/Timeline";

test("rende uma barra por ano com o ano no eixo", () => {
  render(<Timeline buckets={[{ year: 2022, count: 2, value: 150 }, { year: 2023, count: 0, value: 0 }, { year: 2024, count: 1, value: 200 }]} />);
  expect(screen.getByText("2022")).toBeDefined();
  expect(screen.getByText("2024")).toBeDefined();
});
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement** `apps/web/src/components/system/Timeline.tsx` — horizontal bars (height ∝ value, with count tooltip), year labels, dark/mono styling consistent with the system theme. Accept `buckets: {year,count,value}[]` and optional `onSelectYear?`. (No external deps; pure SVG/divs.)
```tsx
import type { YearBucket } from "../viz/ego";

export function Timeline({ buckets, onSelectYear }: { buckets: YearBucket[]; onSelectYear?: (year: number) => void }) {
  const max = Math.max(1, ...buckets.map((b) => b.value));
  if (buckets.length === 0) return <div className="text-xs text-faint">Sem datas nos contratos.</div>;
  return (
    <div className="flex h-full items-end gap-1">
      {buckets.map((b) => (
        <button key={b.year} onClick={() => onSelectYear?.(b.year)} title={`${b.year}: ${b.count} contrato(s)`}
          className="group flex flex-1 flex-col items-center justify-end gap-1">
          <div className="w-full rounded-t bg-gradient-to-t from-gold/30 to-gold/70 transition group-hover:from-gold/50 group-hover:to-gold"
            style={{ height: `${Math.max(2, (b.value / max) * 100)}%` }} />
          <span className="font-mono text-[9px] text-faint">{b.year}</span>
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Run → PASS.** Commit:
```bash
git add apps/web/src/components/system/Timeline.tsx apps/web/tests/Timeline.test.tsx
git commit -m "feat(web): add Timeline primitive (year bars)" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

### Task 3: NetworkGraph colorBy + center emphasis (browser-verified)
**Files:** Modify `apps/web/src/components/viz/NetworkGraph.tsx`

- [ ] **Step 1:** Add to `NetworkGraphProps`: `colorBy?: "sector" | "type"` (default `"sector"`) and accept nodes that may carry `isCenter`. In the node `fill` accessor: if `colorBy === "type"`, colour `entidade` → `#4ec5b8`, `empresa` → `#d8a64a`; if `d.data.isCenter` → keep `FLAG_COLOR`/a bright gold and force a larger size + label. Keep the existing sector behaviour as default (so `/rede` is unchanged). Pass node `data` through including `type` and `isCenter`.
- [ ] **Step 2:** `bun run build` (clean). No unit test (WebGL). Commit:
```bash
git add apps/web/src/components/viz/NetworkGraph.tsx
git commit -m "feat(web): NetworkGraph colorBy=type + center emphasis (for ego views)" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Group C-G2 — Investigation cockpit page

### Task 4: Rebuild EntityDetailPage as the cockpit
**Files:** Modify `apps/web/src/pages/EntityDetailPage.tsx`; Modify `apps/web/src/App.tsx` (add `/investigar/:id` alias)

No unit test (renders G6). Browser-verified in Task 5.

- [ ] **Step 1:** Keep the existing data loads (`getEntityContracts`, `getEntitySignals`) and add `getNetworkEgo(entity.name, 1)` once the entity is known. Build the cockpit layout inside the AppShell-wrapped page (the page renders `<Header right=…/>` then content):
  - **Dossier rail (left):** entity name, NIF, role badge (Adjudicante/Adjudicatário), KPIs via `MetricReadout` (contratos, € adjudicatário, € adjudicante, contrapartes), and signal tags via `SignalPill` (grouped by type, like the current `signalGroups`).
  - **Ego-network (centre, hero) in a `Module`:** `<NetworkGraph data={egoToExploreGraph(ego, ego.center)} colorBy="type" onNodeClick={(id) => navigate(\`/entidades/${nifOrId(id)}\`)} />`. Loading + empty states. Fall back to the counterparties bar-list if the ego fetch fails.
  - **Evidence (right or below) in a `Module`:** contracts via the Fase A `DataTable` (object, date, value → link to `/contratos/:id`).
  - **Timeline (bottom) in a `Module`:** `<Timeline buckets={bucketByYear(contracts)} onSelectYear={setYearFilter} />`; selecting a year filters the evidence table.
  - Keep the "pistas, não veredictos" note.
- [ ] **Step 2:** In `App.tsx`, add `<Route path="/investigar/:id" element={<EntityDetailPage />} />` (keep `/entidades/:id`). (If committing App.tsx, keep HEAD self-contained per Fase A note.)
- [ ] **Step 3:** `bun run build` clean; `bun test` all green (no test imports the page). Commit the page (+ App.tsx handled per git-safety note).

### Task 5: Browser verification
- [ ] Open `/entidades/<some nif>` (e.g. a hub like Infraestruturas de Portugal). Via Chrome MCP / preview_eval assert: dossier KPIs render, the ego-network `<canvas>` renders (G6), the timeline bars render, the evidence table lists contracts. Click an ego node → navigates to that entity's cockpit (drill). Console clean.

---

## Self-review checklist
- Spec coverage: dossier + ego-network + timeline + evidence + `/investigar/:id` — Tasks 1–5. ✓
- Pure logic (bucketByYear, egoToExploreGraph) unit-tested; Timeline render-tested; G6 cockpit browser-verified. ✓
- No new backend endpoints (composes existing getters). ✓
- Reuses Fase A/B primitives (Module, MetricReadout, SignalPill, DataTable, NetworkGraph). ✓
- Risk: `getNetworkEgo` matches by NAME; pass `entity.name`. A huge hub's depth-1 ego may be large but G6 handles it; if too big, cap nodes client-side or use depth 1 only.

## Notes for Fase D (out of scope)
- Estado/Cobertura page + `GET /coverage`; wire Header LEDs + RiskMap to real data; consolidate Fontes/Estratégias.
