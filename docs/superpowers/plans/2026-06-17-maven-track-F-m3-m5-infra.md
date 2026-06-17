# Maven Track F — M3 Timeline + M5 Refresh

> **Wave 5–6** · **1 agente** (ou F1 ∥ F2)  
> **Pré-req:** Gate B (SalaContextPanel exists)  
> **Skill:** superpowers:subagent-driven-development

**Goal:** Scrubber político filtra fila; ingest invalida cache Maven.

---

## Ownership

| Agente | Scope |
|--------|-------|
| **F1 (M3)** | `maven/queue.ts` date filters, `SalaContextPanel.tsx`, new `PoliticalScrubber.tsx`, `power` API client |
| **F2 (M5)** | `maven/refresh.ts`, `ingest.ts`, `ingest-*.ts` hooks, `SalaPage` freshness badge |

**Proibido:** COA, boards, Foundry SP2

---

## Task F1 — M3 Timeline (Agente F1)

### F1-1: API date filter

**Files:** Modify `apps/api/src/maven/queue.ts`, `routes/queue.ts`

- [ ] **Step 1:** Query params `dateFrom`, `dateTo` (ISO date)
- [ ] **Step 2:** Filter logic v1:
  - **signals:** lookup min/max `publication_date` from `contractIds` (batch SQL or skip if empty)
  - **leads:** include if `exposure > 0` in range OR always include with `meta.dateFilterApplied: partial`
  - **discoveries:** always include
- [ ] **Step 3:** Document limitation in response meta
- [ ] **Step 4:** Test with fixture contracts

### F1-2: PoliticalScrubber component

**Files:** Create `apps/web/src/components/maven/PoliticalScrubber.tsx`

- [ ] **Step 1:** Extract slim slider from `HistoricoPage` / `TimeScrubber` — years 1974–2026
- [ ] **Step 2:** On change debounced → `GET /power/at?date=` (existing route)
- [ ] **Step 3:** Display PM name + parties chip

### F1-3: Wire SalaContextPanel

- [ ] **Step 1:** Replace placeholder with `PoliticalScrubber`
- [ ] **Step 2:** `onDateRangeChange(from, to)` → refetch queue
- [ ] **Step 3:** Commit `feat(maven): track-F1 political timeline filter`

---

## Task F2 — M5 Refresh (Agente F2)

### F2-1: maven/refresh.ts

**Files:** Create `apps/api/src/maven/refresh.ts`

- [ ] **Step 1:**
```ts
const CONTRACT_SOURCES = new Set(["base", "contracts", "base-gov", ...]);
const LEAD_SOURCES = new Set(["sanctions", "gleif", "ted", "eu-grants", ...]);

export function mavenRefresh(source: string): void {
  nsInvalidate("queue");
  if ([...CONTRACT_SOURCES].some(s => source.includes(s))) nsInvalidate("obj");
}
```

- [ ] **Step 2:** Test `maven-refresh.test.ts` — mock nsInvalidate

### F2-2: Ingest hooks

**Files:** Modify `ingest.ts`, `ingest-entities.ts`, `ingest-sanctions*.ts`, etc.

- [ ] **Step 1:** After successful `cacheInvalidateAll()` + matviews:
```ts
import { mavenRefresh } from "./maven/refresh";
mavenRefresh(sourceName);
```

- [ ] **Step 2:** List sources touched (minimum: `ingest.ts` main contracts path)

### F2-3: UI freshness

**Files:** Modify `SalaPage.tsx`

- [ ] **Step 1:** Show `meta.refreshedAt` humanized
- [ ] **Step 2:** Poll `getIngestStatus()` 60s; on new run → refetch queue
- [ ] **Step 3:** Manual refresh button "Actualizar fila"
- [ ] **Step 4:** Commit `feat(maven): track-F2 ingest refresh pipeline`

---

## Gate Track F

```bash
bun test apps/api/tests/maven-refresh.test.ts
# Manual: ingest sample → queue changes; scrubber 2015 → power context updates
```

**F1 e F2 podem correr em paralelo** (ficheiros disjoint).
