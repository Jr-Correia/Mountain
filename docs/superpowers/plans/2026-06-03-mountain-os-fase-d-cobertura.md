# Mountain OS — Fase D: Estado / Cobertura Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a consolidated "Estado / Cobertura" page at `/cobertura` backed by a new `GET /coverage` endpoint, wire the Header status LEDs to real system status, and finally mount the (built-but-unused) deck.gl `RiskMap` on the page.

**Architecture:** Backend adds a pure status-derivation helper (`analysis/coverage-status.ts`) + an aggregator (`analysis/coverage.ts`, composing existing `contractCoverage`/`entitySummary`/`getSourcesHealth`/`recentRuns` + a freshness query) exposed via `routes/coverage.ts` mounted in `app.ts`, cached 60s. Frontend adds `getCoverage()` to `api.ts`, a pure `coverageYearBuckets()` mapper (reuses the Fase C `Timeline`), a new `CoberturaPage` (KPIs + system-status LEDs + RiskMap + coverage-by-year + sources table + runs table), and rewires `Header.tsx` LEDs from the live status.

**Tech Stack:** Bun + Hono + postgres.js + Bun.redis (backend); React 18 + Vite + Tailwind v4 + deck.gl/maplibre + AntV G6 (frontend); bun:test.

**Non-destructive decision:** `/cobertura` is ADDED as the consolidated Estado page; `/fontes`, `/estrategias`, `/sociedade` stay reachable. The rail "ESTADO" group gets a new "Cobertura" entry pointing at `/cobertura`.

**Commit hygiene:** The working tree has unrelated user WIP. Commit ONLY the files listed per task. `apps/web/src/App.tsx` is entangled (it imports an untracked `IndicadoresPage`), so the `/cobertura` Route is added to the working tree but `App.tsx` is **left uncommitted** (same strategy as Fase C). Everything else touched here is on clean tracked files or new files and IS committed.

---

## File Structure

**Backend (new):**
- `apps/api/src/analysis/coverage-status.ts` — pure `deriveSystemStatus()` → `{api,cache,data}` LED states.
- `apps/api/tests/coverage-status.test.ts` — unit tests for the pure helper.
- `apps/api/src/analysis/coverage.ts` — `getCoverage()` aggregator + `CoverageData` type.
- `apps/api/src/routes/coverage.ts` — `GET /coverage`.

**Backend (modify, clean tracked):**
- `apps/api/src/cache.ts` — add `cacheBackend()` introspection export.
- `apps/api/src/app.ts` — import + mount `coverage`.

**Frontend (new):**
- `apps/web/src/components/viz/coverage-buckets.ts` — pure `coverageYearBuckets()` mapper to `YearBucket`.
- `apps/web/tests/coverage-buckets.test.ts` — unit test.
- `apps/web/src/pages/CoberturaPage.tsx` — the page.

**Frontend (modify, clean tracked):**
- `apps/web/src/api.ts` — `CoverageData` type + `getCoverage()`.
- `apps/web/src/components/Header.tsx` — live LEDs (API / Cache / Dados).
- `apps/web/src/components/system/rail.ts` — add "Cobertura" to ESTADO group.
- `apps/web/src/components/system/command-actions.ts` — add `/cobertura` action.

**Frontend (modify, NOT committed — entangled WIP):**
- `apps/web/src/App.tsx` — add `<Route path="/cobertura" element={<CoberturaPage />} />`.

---

## Task 1: Backend — cache backend introspection

**Files:**
- Modify: `apps/api/src/cache.ts` (add export near top-level state)

- [ ] **Step 1: Add `cacheBackend()` export**

In `apps/api/src/cache.ts`, after the `cached()` function, add:

```ts
/** Estado atual do backend de cache: "redis" se a ligação está saudável, senão "memory". */
export function cacheBackend(): "redis" | "memory" {
  return redisHealthy ? "redis" : "memory";
}
```

(`redisHealthy` is the existing module-level mutable flag that flips to `false` on the first Redis error.)

- [ ] **Step 2: Sanity typecheck**

Run: `cd apps/api && bun build src/cache.ts --target=bun > /dev/null && echo OK`
Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/cache.ts
git commit -m "feat(coverage): expose cacheBackend() for system status"
```

---

## Task 2: Backend — pure system-status derivation (TDD)

**Files:**
- Create: `apps/api/src/analysis/coverage-status.ts`
- Test: `apps/api/tests/coverage-status.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/api/tests/coverage-status.test.ts`:

```ts
import { test, expect } from "bun:test";
import { deriveSystemStatus } from "../src/analysis/coverage-status";

test("tudo operacional: db ok, redis, dados frescos", () => {
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "redis", freshnessHours: 12 }))
    .toEqual({ api: "ok", cache: "ok", data: "ok" });
});

test("cache em memória → cache em atenção", () => {
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "memory", freshnessHours: 1 }).cache).toBe("warn");
});

test("db inacessível → api em erro", () => {
  expect(deriveSystemStatus({ dbOk: false, cacheBackend: "redis", freshnessHours: 1 }).api).toBe("error");
});

test("dados: <=48h ok, <=14d atenção, mais velho/null erro", () => {
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "redis", freshnessHours: 48 }).data).toBe("ok");
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "redis", freshnessHours: 100 }).data).toBe("warn");
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "redis", freshnessHours: 24 * 30 }).data).toBe("error");
  expect(deriveSystemStatus({ dbOk: true, cacheBackend: "redis", freshnessHours: null }).data).toBe("error");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/api && bun test tests/coverage-status.test.ts`
Expected: FAIL — `Cannot find module '../src/analysis/coverage-status'`.

- [ ] **Step 3: Write minimal implementation**

Create `apps/api/src/analysis/coverage-status.ts`:

```ts
export type Led = "ok" | "warn" | "error";
export interface SystemStatus {
  api: Led;
  cache: Led;
  data: Led;
}

/**
 * Deriva o estado dos LEDs do sistema a partir de sinais simples:
 * - api: "ok" se a BD respondeu, "error" caso contrário.
 * - cache: "ok" com Redis, "warn" em fallback de memória (não partilha entre processos).
 * - data: frescura da última ingestão — <=48h "ok", <=14 dias "warn", mais velho/sem dados "error".
 */
export function deriveSystemStatus(input: {
  dbOk: boolean;
  cacheBackend: "redis" | "memory";
  freshnessHours: number | null;
}): SystemStatus {
  const api: Led = input.dbOk ? "ok" : "error";
  const cache: Led = input.cacheBackend === "redis" ? "ok" : "warn";
  let data: Led;
  if (input.freshnessHours == null) data = "error";
  else if (input.freshnessHours <= 48) data = "ok";
  else if (input.freshnessHours <= 24 * 14) data = "warn";
  else data = "error";
  return { api, cache, data };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/api && bun test tests/coverage-status.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/analysis/coverage-status.ts apps/api/tests/coverage-status.test.ts
git commit -m "feat(coverage): pure deriveSystemStatus() with tests"
```

---

## Task 3: Backend — getCoverage() aggregator + route + mount

**Files:**
- Create: `apps/api/src/analysis/coverage.ts`
- Create: `apps/api/src/routes/coverage.ts`
- Modify: `apps/api/src/app.ts` (import + mount)

- [ ] **Step 1: Write the aggregator**

Create `apps/api/src/analysis/coverage.ts`:

```ts
import { cached, cacheBackend } from "../cache";
import { sql } from "../db/client";
import { contractCoverage, recentRuns, entitySummary } from "../repo/ingestion";
import { getSourcesHealth, type SourceHealth } from "./overview";
import { deriveSystemStatus, type SystemStatus } from "./coverage-status";

export interface CoverageData {
  totals: {
    contracts: number;
    withoutDate: number;
    entities: number;
    withNif: number;
    authorities: number;
    contractors: number;
  };
  byYear: { year: number; count: number; totalValue: number }[];
  sources: SourceHealth[];
  runs: unknown[];
  freshness: { lastIngest: string | null; hours: number | null };
  status: SystemStatus;
  cacheBackend: "redis" | "memory";
}

/** Estado consolidado da plataforma: cobertura, fontes, runs e estado do sistema. */
export async function getCoverage(): Promise<CoverageData> {
  return cached("coverage", 60, async () => {
    const [cov, ent, sources, runs, fresh] = await Promise.all([
      contractCoverage(),
      entitySummary(),
      getSourcesHealth(),
      recentRuns(20),
      sql`SELECT to_char(max(ingested_at), 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last,
                 extract(epoch FROM (now() - max(ingested_at))) / 3600 AS hours
          FROM contracts`,
    ]);
    const f = (fresh as any[])[0] ?? {};
    const hours = f.hours != null ? Number(f.hours) : null;
    const backend = cacheBackend();
    return {
      totals: {
        contracts: cov.total,
        withoutDate: cov.withoutDate,
        entities: ent.total,
        withNif: ent.with_nif,
        authorities: ent.authorities,
        contractors: ent.contractors,
      },
      byYear: (cov.byYear as any[]).map((r) => ({ year: r.year, count: r.count, totalValue: r.total_value })),
      sources,
      runs: runs as unknown[],
      freshness: { lastIngest: f.last ?? null, hours },
      status: deriveSystemStatus({ dbOk: true, cacheBackend: backend, freshnessHours: hours }),
      cacheBackend: backend,
    };
  });
}
```

- [ ] **Step 2: Write the route**

Create `apps/api/src/routes/coverage.ts`:

```ts
import { Hono } from "hono";
import { getCoverage } from "../analysis/coverage";

export const coverage = new Hono();

coverage.get("/", async (c) => c.json(await getCoverage()));
```

- [ ] **Step 3: Mount in app.ts**

In `apps/api/src/app.ts`, add the import next to the other route imports:

```ts
import { coverage } from "./routes/coverage";
```

and the mount next to the other `app.route(...)` lines (e.g. after `app.route("/ingest", ingest);`):

```ts
app.route("/coverage", coverage);
```

- [ ] **Step 4: Verify endpoint returns shape (DB must be up: `docker compose up -d`)**

Run:
```bash
curl -s http://localhost:3001/coverage | bun -e 'const d=JSON.parse(await Bun.stdin.text()); console.log(JSON.stringify({status:d.status, totals:d.totals, years:d.byYear?.length, sources:d.sources?.length, runs:d.runs?.length, freshness:d.freshness, backend:d.cacheBackend}))'
```
Expected: a JSON line with `status:{api,cache,data}`, numeric `totals`, `years>0`, `sources>0`, freshness hours numeric.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/analysis/coverage.ts apps/api/src/routes/coverage.ts apps/api/src/app.ts
git commit -m "feat(coverage): GET /coverage consolidated platform status endpoint"
```

---

## Task 4: Frontend — getCoverage() + CoverageData type

**Files:**
- Modify: `apps/web/src/api.ts` (add type + fetcher; define the type INLINE in api.ts to avoid touching the WIP `types.ts`)

- [ ] **Step 1: Add the type + fetcher**

In `apps/web/src/api.ts`, after the existing `getIngestStatus`/`getSociety` helpers, add:

```ts
export type Led = "ok" | "warn" | "error";

export interface SourceHealthRow {
  source: string;
  recordCount: number;
  lastRun: { startedAt: string | null; finishedAt: string | null; status: string | null; recordsUpserted: number | null } | null;
}

export interface IngestRunRow {
  id: number;
  source: string;
  started_at: string | null;
  finished_at: string | null;
  records_seen: number | null;
  records_upserted: number | null;
  status: string | null;
  error: string | null;
}

export interface CoverageData {
  totals: { contracts: number; withoutDate: number; entities: number; withNif: number; authorities: number; contractors: number };
  byYear: { year: number; count: number; totalValue: number }[];
  sources: SourceHealthRow[];
  runs: IngestRunRow[];
  freshness: { lastIngest: string | null; hours: number | null };
  status: { api: Led; cache: Led; data: Led };
  cacheBackend: "redis" | "memory";
}

export async function getCoverage(): Promise<CoverageData> {
  const r = await fetch(`${BASE}/coverage`);
  return r.json();
}
```

- [ ] **Step 2: Typecheck (web build)**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: no new errors referencing `api.ts`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/api.ts
git commit -m "feat(coverage): getCoverage() client + CoverageData types"
```

---

## Task 5: Frontend — coverage→YearBucket mapper (TDD)

**Files:**
- Create: `apps/web/src/components/viz/coverage-buckets.ts`
- Test: `apps/web/tests/coverage-buckets.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/tests/coverage-buckets.test.ts`:

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/web && bun test tests/coverage-buckets.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

Create `apps/web/src/components/viz/coverage-buckets.ts`:

```ts
import type { YearBucket } from "./ego";

/** Converte o `byYear` de /coverage em YearBucket[] (reaproveita o <Timeline/>),
 *  preenchendo anos em falta a zero. `value` = valor total (altura da barra). */
export function coverageYearBuckets(byYear: { year: number; count: number; totalValue: number }[]): YearBucket[] {
  if (byYear.length === 0) return [];
  const m = new Map<number, YearBucket>();
  for (const r of byYear) m.set(r.year, { year: r.year, count: r.count, value: r.totalValue });
  const years = [...m.keys()];
  const lo = Math.min(...years), hi = Math.max(...years);
  const out: YearBucket[] = [];
  for (let y = lo; y <= hi; y++) out.push(m.get(y) ?? { year: y, count: 0, value: 0 });
  return out;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/web && bun test tests/coverage-buckets.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/viz/coverage-buckets.ts apps/web/tests/coverage-buckets.test.ts
git commit -m "feat(coverage): coverageYearBuckets() mapper with tests"
```

---

## Task 6: Frontend — CoberturaPage + route + rail + command action

**Files:**
- Create: `apps/web/src/pages/CoberturaPage.tsx`
- Modify: `apps/web/src/components/system/rail.ts`
- Modify: `apps/web/src/components/system/command-actions.ts`
- Modify (NOT committed): `apps/web/src/App.tsx`

- [ ] **Step 1: Write the page**

Create `apps/web/src/pages/CoberturaPage.tsx`:

```tsx
import { useEffect, useState } from "react";
import { Header } from "../components/Header";
import { Module } from "../components/system/Module";
import { MetricReadout } from "../components/system/MetricReadout";
import { StatusLED } from "../components/system/StatusLED";
import { DataTable, type Column } from "../components/system/DataTable";
import { Timeline } from "../components/system/Timeline";
import { RiskMap } from "../components/viz/RiskMap";
import { coverageYearBuckets } from "../components/viz/coverage-buckets";
import { getCoverage, getSociety, type CoverageData, type SourceHealthRow, type IngestRunRow } from "../api";
import type { MunicipalityImpact } from "../types";
import { num, eur, dateLabel } from "../format";

const runState = (s: string | null): "ok" | "warn" | "error" =>
  s === "ok" ? "ok" : s === "error" ? "error" : "warn";

export function CoberturaPage() {
  const [cov, setCov] = useState<CoverageData | null>(null);
  const [society, setSociety] = useState<MunicipalityImpact[]>([]);

  useEffect(() => {
    getCoverage().then(setCov).catch(() => {});
    getSociety().then(setSociety).catch(() => {});
  }, []);

  const buckets = cov ? coverageYearBuckets(cov.byYear) : [];
  const activeSources = cov ? cov.sources.filter((s) => s.recordCount > 0).length : 0;

  const sourceCols: Column<SourceHealthRow>[] = [
    { key: "source", label: "Fonte", render: (s) => <span className="text-text">{s.source}</span> },
    { key: "recordCount", label: "Registos", align: "right", render: (s) => num(s.recordCount) },
    { key: "status", label: "Estado", render: (s) => (
      <span className="inline-flex items-center gap-1.5"><StatusLED state={runState(s.lastRun?.status ?? null)} label={s.lastRun?.status ?? "sem dados"} /></span>
    ) },
    { key: "last", label: "Última corrida", render: (s) => <span className="text-faint">{dateLabel(s.lastRun?.finishedAt ?? s.lastRun?.startedAt ?? null)}</span> },
  ];

  const runCols: Column<IngestRunRow>[] = [
    { key: "source", label: "Fonte", render: (r) => <span className="text-text">{r.source}</span> },
    { key: "status", label: "Estado", render: (r) => <StatusLED state={runState(r.status)} label={r.status ?? "—"} /> },
    { key: "records_upserted", label: "Gravados", align: "right", render: (r) => num(r.records_upserted ?? 0) },
    { key: "finished_at", label: "Fim", render: (r) => <span className="text-faint">{dateLabel(r.finished_at ?? r.started_at ?? null)}</span> },
  ];

  return (
    <div className="flex h-dvh flex-col">
      <Header right={cov?.freshness.lastIngest ? <span className="font-mono text-xs text-faint">última ingestão {dateLabel(cov.freshness.lastIngest)}</span> : undefined} />
      <div className="grid flex-1 grid-cols-1 gap-3 overflow-auto p-3 lg:grid-cols-[360px_1fr]">

        {/* coluna esquerda: KPIs + estado do sistema + cobertura por ano */}
        <div className="flex flex-col gap-3">
          <Module title="Cobertura">
            <div className="grid grid-cols-2 gap-3">
              <MetricReadout label="Contratos" value={cov ? num(cov.totals.contracts) : "…"} />
              <MetricReadout label="Entidades" value={cov ? num(cov.totals.entities) : "…"} />
              <MetricReadout label="Fontes ativas" value={cov ? num(activeSources) : "…"} />
              <MetricReadout label="Sem data" value={cov ? num(cov.totals.withoutDate) : "…"} />
            </div>
          </Module>

          <Module title="Estado do sistema">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between"><span className="text-xs text-muted">API</span><StatusLED state={cov?.status.api ?? "warn"} label={cov?.status.api ?? "…"} /></div>
              <div className="flex items-center justify-between"><span className="text-xs text-muted">Cache</span><StatusLED state={cov?.status.cache ?? "warn"} label={cov ? cov.cacheBackend : "…"} /></div>
              <div className="flex items-center justify-between"><span className="text-xs text-muted">Dados</span><StatusLED state={cov?.status.data ?? "warn"} label={cov?.freshness.hours != null ? `${Math.round(cov.freshness.hours)}h` : "…"} /></div>
            </div>
          </Module>

          <Module title="Cobertura por ano (valor)" className="flex-1">
            <div className="h-[180px]">
              <Timeline buckets={buckets} />
            </div>
          </Module>
        </div>

        {/* coluna direita: mapa de risco por distrito */}
        <Module title="Mapa de risco por distrito" className="min-h-[320px]">
          <div className="h-[58vh] overflow-hidden rounded-md">
            {society.length === 0 ? (
              <div className="grid h-full place-items-center text-xs text-faint">Sem dados de sociedade para o mapa.</div>
            ) : (
              <RiskMap society={society} />
            )}
          </div>
        </Module>

        {/* tabelas em baixo, largura total */}
        <Module title="Fontes" className="lg:col-span-2">
          <DataTable columns={sourceCols} rows={cov?.sources ?? []} keyField="source" />
        </Module>
        <Module title="Ingestões recentes" className="lg:col-span-2">
          <DataTable columns={runCols} rows={cov?.runs ?? []} keyField="id" />
        </Module>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Add the route (working tree only — DO NOT COMMIT App.tsx)**

In `apps/web/src/App.tsx`, add the import:

```tsx
import { CoberturaPage } from "./pages/CoberturaPage";
```

and a Route inside `<Routes>` (e.g. after the `/estrategias` route):

```tsx
<Route path="/cobertura" element={<CoberturaPage />} />
```

- [ ] **Step 3: Add the rail entry**

In `apps/web/src/components/system/rail.ts`, in the "ESTADO" group's `items` array, add (use the icon already imported in that file for status; if `Activity` is available use it, otherwise reuse an existing imported lucide icon like `Gauge`):

```ts
{ to: "/cobertura", label: "Cobertura", icon: Activity },
```

If `Activity` is not imported, add it to the lucide-react import line at the top of `rail.ts`:

```ts
import { /* …existing… */ Activity } from "lucide-react";
```

- [ ] **Step 4: Add the command-palette action**

In `apps/web/src/components/system/command-actions.ts`, in the `DEFAULT_ACTIONS` array, add:

```ts
{ id: "cobertura", label: "Cobertura & Estado", to: "/cobertura", keywords: ["estado", "cobertura", "fontes", "saúde", "ingestão"] },
```

(Match the exact shape of the other entries in that array — if they use `group`/`section` fields, include the same field set.)

- [ ] **Step 5: Update RailNav test expectation is automatic**

`RailNav.test.tsx` now counts links dynamically (Fase C), so adding a rail item needs no test change. Run to confirm:

Run: `cd apps/web && bun test tests/RailNav.test.tsx`
Expected: PASS.

- [ ] **Step 6: Build the web app**

Run: `cd apps/web && bun run build`
Expected: `✓ built`.

- [ ] **Step 7: Browser verification (DB + dev servers up)**

Open `http://localhost:5173/cobertura`. Via Chrome MCP screenshot, assert:
- KPIs render (Contratos/Entidades/Fontes ativas/Sem data are numbers, not "…").
- "Estado do sistema" shows 3 LEDs with real states (API ok, Cache redis/memory, Dados Nh).
- The RiskMap `<canvas>` renders columns over Portugal (deck.gl) — give it a moment; if `society` is sparse, few columns is expected/honest.
- "Cobertura por ano" Timeline shows bars across multiple years.
- "Fontes" and "Ingestões recentes" tables list rows.
- Console clean (no thrown errors).

Note: deck.gl/WebGL screenshots can be slow — wait ~8s after navigation before screenshotting (Fase C lesson). If the map container shows 0-height issues, confirm the `h-[58vh]` wrapper is present (definite height, not `h-full`).

- [ ] **Step 8: Commit (everything EXCEPT App.tsx)**

```bash
git add apps/web/src/pages/CoberturaPage.tsx apps/web/src/components/system/rail.ts apps/web/src/components/system/command-actions.ts
git commit -m "feat(fase-d): CoberturaPage — KPIs, system LEDs, RiskMap, sources/runs tables"
```

(Leave `apps/web/src/App.tsx` modified-but-uncommitted; report this to the user.)

---

## Task 7: Wire the Header status LEDs to live data

**Files:**
- Modify: `apps/web/src/components/Header.tsx`

- [ ] **Step 1: Replace hardcoded LEDs with a live poll**

Rewrite `apps/web/src/components/Header.tsx`:

```tsx
import { useEffect, useState, type ReactNode } from "react";
import { useCommandPalette } from "./system/command-palette-context";
import { StatusLED, type LedState } from "./system/StatusLED";
import { getCoverage } from "../api";

export function Header({ right }: { right?: ReactNode }) {
  const { setOpen } = useCommandPalette();
  const [status, setStatus] = useState<{ api: LedState; cache: LedState; data: LedState }>({ api: "warn", cache: "warn", data: "warn" });

  useEffect(() => {
    let alive = true;
    const tick = () =>
      getCoverage()
        .then((c) => { if (alive) setStatus(c.status); })
        .catch(() => { if (alive) setStatus((s) => ({ ...s, api: "error" })); });
    tick();
    const id = setInterval(tick, 60_000); // /coverage é cacheado 60s no servidor
    return () => { alive = false; clearInterval(id); };
  }, []);

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-ink/80 backdrop-blur-md">
      <div className="flex items-center justify-between gap-4 px-6 py-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-md border border-line bg-surface/60 px-3 py-1.5 text-sm text-faint transition hover:border-gold/40 hover:text-muted"
        >
          <span>Pesquisar ou saltar…</span>
          <kbd className="rounded border border-line bg-ink px-1.5 py-0.5 font-mono text-[10px] text-muted">⌘K</kbd>
        </button>
        <div className="flex items-center gap-4">
          {right}
          <div className="hidden items-center gap-3 md:flex">
            <StatusLED state={status.api} label="API" />
            <StatusLED state={status.cache} label="Cache" />
            <StatusLED state={status.data} label="Dados" />
          </div>
        </div>
      </div>
      <div className="h-px w-full bg-gradient-to-r from-gold/60 via-gold/10 to-transparent" />
    </header>
  );
}
```

- [ ] **Step 2: Build**

Run: `cd apps/web && bun run build`
Expected: `✓ built`.

- [ ] **Step 3: Browser verification**

Reload any page (e.g. `/`). Within ~1s the three header LEDs (API / Cache / Dados) should reflect real status (green when DB up + redis + fresh). Stop the DB (`docker compose stop db`) and reload → API LED should go red within the poll; restart (`docker compose start db`) → back to green. (Optional destructive check — only if convenient.)

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/Header.tsx
git commit -m "feat(fase-d): wire Header API/Cache/Dados LEDs to /coverage status"
```

---

## Task 8: Final verification

- [ ] **Step 1: Full backend tests**

Run: `cd apps/api && bun test`
Expected: all pass (includes new `coverage-status.test.ts`).

- [ ] **Step 2: Full web tests**

Run: `cd apps/web && bun test`
Expected: all pass (includes `coverage-buckets.test.ts`; RailNav dynamic count holds).

- [ ] **Step 3: Web build**

Run: `cd apps/web && bun run build`
Expected: `✓ built`.

- [ ] **Step 4: Report**

Summarize to the user (PT-PT): what `/cobertura` shows, that Header LEDs are now live, that the RiskMap is finally mounted, the test/build status, and that `App.tsx` (the `/cobertura` Route) remains uncommitted WIP alongside their other working-tree changes.

---

## Self-Review

**Spec coverage:**
- `/cobertura` page → Task 6 ✓
- `GET /coverage` endpoint → Task 3 ✓
- `analysis/coverage.ts` (stats agregadas: contagens, por ano, MV/cache) → Task 3 ✓ (counts via entitySummary/contractCoverage; cache backend via Task 1)
- `routes/coverage.ts` → Task 3 ✓
- Consolidates Fontes/Estratégias → Task 6 (sources table = Fontes; coverage-by-year + runs = Estratégias) ✓
- Wire Header LEDs → Task 7 ✓
- Wire RiskMap to real data → Task 6 (RiskMap fed by `getSociety()`) ✓

**Placeholder scan:** rail.ts/command-actions.ts steps say "match the exact shape of existing entries / use an existing imported icon" because those files' exact field set is read at execution time; this is a deliberate follow-established-pattern instruction, not a missing implementation. All code-bearing steps include full code.

**Type consistency:** `Led`/`SystemStatus` (`{api,cache,data}`) consistent backend (`coverage-status.ts`) ↔ frontend (`api.ts` `CoverageData.status`). `YearBucket` reused from `ego.ts` (Fase C). `SourceHealthRow`/`IngestRunRow` field names match backend `SourceHealth`/`recentRuns` SELECT (snake_case for runs: `records_upserted`, `finished_at`, `started_at`; camelCase for sources lastRun: `startedAt`/`finishedAt` per `SourceLastRun`). `getCoverage`/`getSociety`/`CoverageData` exported from `api.ts` and imported in page + Header.

**Known data caveat:** if `/society` is still sparse (the redesign note flagged a "3-row stub"), the RiskMap shows few columns. That's honest coverage, not a bug; verify actual `/society` row count during Task 6 Step 7 and note it if sparse.
