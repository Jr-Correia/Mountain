# Maven Track A — M0 Fila Unificada (API)

> **Wave 1–2** · Até **2 agentes** em paralelo (A1 ∥ A2 após A1 types)  
> **Pré-req:** [Track 0](2026-06-17-maven-track-0-contrato.md) merged  
> **Skill:** superpowers:subagent-driven-development

**Goal:** `GET /queue`, `/queue/summary`, `/queue/:id`, `/queue/geo` — agrega signals + leads + discoveries com scoring determinístico.

---

## Ownership

| Agente | Ficheiros exclusivos |
|--------|---------------------|
| **A1** | `score-config.ts`, `score.ts`, `normalize.ts`, `tests/maven-score*.ts`, `tests/maven-normalize*.ts` |
| **A2** | `queue.ts`, `routes/queue.ts`, `tests/maven-queue*.ts`, `tests/queue-routes.test.ts`, `app.ts` (+1 mount) |

**Shared read-only:** `maven/types.ts` (Track 0)

**Proibido:** `apps/web/**`, `ask/**`, `ingest*.ts`, `ontology/**`

---

## Task A1 — Scoring (Agente A1)

### A1-1: score-config.ts

**Files:** Create `apps/api/src/maven/score-config.ts`

- [ ] **Step 1:** Constantes documentadas:
```ts
export const SEVERITY_WEIGHT = { alto: 30, medio: 15, baixo: 0 } as const;
export const CONFIDENCE_WEIGHT = { exato: 20, derivado: 10, provavel: 5 } as const;
export const VERDICT_ADJUST = { provavel: 10, coincidencia: -15, incerto: 0 } as const;
export const KIND_WEIGHT: Record<string, number> = {
  sancao: 25, fracionamento: 20, concentracao: 18, ted: 15,
  eleito: 15, media: 12, discovery: 12, /* default */ _default: 8,
};
export const SCORE_CAP = 100;
```

- [ ] **Step 2:** Test `maven-score-config.test.ts` — keys exist

### A1-2: score.ts (TDD)

**Files:** Create `apps/api/src/maven/score.ts`, `tests/maven-score.test.ts`

- [ ] **Step 1:** Failing tests (5 casos do spec §4.2)
- [ ] **Step 2:** `computeBreakdown(input): QueueScoreBreakdown`
- [ ] **Step 3:** `finalScore(b): number` — sum capped SCORE_CAP
- [ ] **Step 4:** `compareQueueItems(a,b)` for stable sort (score desc, id asc)
- [ ] **Step 5:** Green tests

### A1-3: normalize.ts (TDD)

**Files:** Create `apps/api/src/maven/normalize.ts`, `tests/maven-normalize.test.ts`

- [ ] **Step 1:** `signalToQueueItem(s: Signal): QueueItem`
  - id: `signal:${s.type}:${s.id}`
  - extract NIF regex `\b(\d{9})\b` from authority/contractor
  - `foundryType: "entidade"`, `foundryId: nif` when NIF found
  - sources: `{ kind: "signal", id, label: s.title }`

- [ ] **Step 2:** `leadToQueueItem(l: Lead): QueueItem`
  - id: `lead:${l.kind}:${l.id}`
  - confidenceKind: exact kinds → exato; trgm → provavel
  - map verdict to confidence bump via score.ts

- [ ] **Step 3:** `discoveryToQueueItem(d: DiscoveryRowLite): QueueItem`
  - id: `discovery:${d.id}`
  - labels: `(d.result?.xLabel as string)` / `(d.result?.yLabel as string)` fallback `d.x_id` / `d.y_id`
  - base score from `-log10(q_value ?? 1)*10` capped
  - summary includes `r_diff`, `n_obs`
  - `payload: d`, `payloadKind: "discovery"`

- [ ] **Step 4:** Unit tests with fixtures (no DB)

- [ ] **Step 5:** Commit `feat(maven): track-A1 score + normalize`

**Handoff A1 → A2:** normalize exports ready; score imports work.

---

## Task A2 — Queue + HTTP (Agente A2)

**Pré-req A1 merged** (or cherry-pick normalize+score)

### A2-1: queue.ts

**Files:** Create `apps/api/src/maven/queue.ts`, `tests/maven-queue.test.ts`

- [ ] **Step 1:** Import aggregators:
```ts
import { getSignals } from "../analysis/signals";
import { getLeads } from "../analysis/leads";
import { listDiscoveries } from "../repo/hypothesis-pairs";
```

- [ ] **Step 2:** `buildQueueItems(): Promise<QueueItem[]>` — map all → sort `compareQueueItems`

- [ ] **Step 3:** `getQueue(opts)`:
  - filters: `kind`, `severity`, `geocod` (match item.geocod)
  - `limit` default 100 max 200
  - cursor: base64 `{score,id}` keyset (optional v1: offset ok with cap)
  - cache: `cachedNs("queue", cacheKey, ANALYSIS_TTL, ...)`

- [ ] **Step 4:** `getQueueItem(id: string)` — parse prefix, find in built list or fetch single source

- [ ] **Step 5:** `getQueueSummary()` from cached full list

- [ ] **Step 6:** `getQueueGeo(): Promise<QueueGeoBucket[]>` — aggregate by geocod; join label from `muni_crosswalk` cache

- [ ] **Step 7:** Integration test (needs Postgres + sample data)

### A2-2: routes/queue.ts

**Files:** Create `apps/api/src/routes/queue.ts`

- [ ] **Step 1:**
```ts
queueRoutes.get("/", ...);
queueRoutes.get("/summary", ...);
queueRoutes.get("/geo", ...);
queueRoutes.get("/:id", ...);  // register AFTER /summary and /geo
```

- [ ] **Step 2:** Mount in `app.ts`: `app.route("/queue", queueRoutes)`

- [ ] **Step 3:** `tests/queue-routes.test.ts` via `app.request`

### A2-3: data-catalog

**Files:** Modify `docs/data-catalog.md`

- [ ] **Step 1:** Secção "Maven Queue (M0)" — endpoints, scoring, contract version

- [ ] **Step 2:** Commit `feat(maven): track-A2 queue API`

---

## Gate Track A (obrigatório antes Track B)

```bash
docker compose up -d   # se necessário
bun test apps/api/tests/maven-score.test.ts
bun test apps/api/tests/maven-normalize.test.ts
bun test apps/api/tests/maven-queue.test.ts
bun test apps/api/tests/queue-routes.test.ts
curl -s http://localhost:3001/queue?limit=5 | head -c 500
curl -s http://localhost:3001/queue/summary
```

**Done A:** JSON com `items[]`, `meta.contractVersion`, mix de kinds quando DB populada.

---

## Blockers conhecidos

| Issue | Owner | Workaround |
|-------|-------|------------|
| `listDiscoveries` row shape | A2 | Map campos reais de `hypothesis-pairs.ts` → `DiscoveryRowLite` |
| Signals sem geocod | A2 | geocod optional; geo bucket só items com geocod |
| DB vazia em CI | A2 | tests usam fixtures mock em normalize; queue test skip se no PG |
