# Maven Track B — M1 Sala (Web)

> **Wave 2–3** · Até **3 agentes** (B1 ∥ B2 após gate A; B3 após B1+B2)  
> **Pré-req:** [Track A](2026-06-17-maven-track-A-m0-api.md) gate passed  
> **Skill:** superpowers:subagent-driven-development

**Goal:** `/sala` — COP 3 colunas: fila ranked + mapa geo + inspector Foundry.

---

## Ownership

| Agente | Ficheiros exclusivos |
|--------|---------------------|
| **B1** | `api.ts` (só funções queue), `components/maven/QueueList.tsx`, `QueueItemRow.tsx`, `QueueFilters.tsx` |
| **B2** | `components/maven/ObjectInspector.tsx`, refactor `ObjetoPage.tsx`, `components/maven/SalaContextPanel.tsx` |
| **B3** | `pages/SalaPage.tsx`, `App.tsx`, `rail.ts`, `pages/CommandCenterPage.tsx` (redirect) — **não** `command-actions.ts` (owner C1) |

**Proibido:** `apps/api/**` (excepto ler contratos), `ask/**`, `maven/` API

**WebGL:** Não testar Sigma/deck.gl em happy-dom — lógica pura testável; browser verify manual.

---

## Task B1 — Queue UI (Agente B1)

### B1-1: API client

**Files:** Modify `apps/web/src/api.ts`

- [ ] **Step 1:** Adicionar:
```ts
export async function getQueue(params?: Record<string, string>): Promise<QueueListResponse>
export async function getQueueItem(id: string): Promise<QueueItem>
export async function getQueueSummary(): Promise<QueueSummary>
export async function getQueueGeo(): Promise<QueueGeoBucket[]>
```

- [ ] **Step 2:** Usar tipos de `types/maven.ts`

### B1-2: QueueList

**Files:** Create `apps/web/src/components/maven/QueueList.tsx`, `QueueItemRow.tsx`, `QueueFilters.tsx`

- [ ] **Step 1:** `QueueFilters` — `SegControl` kind (all/signal/lead/discovery) + severity
- [ ] **Step 2:** `QueueItemRow` — score badge, title, kind chip, severity, confidence (EXATO/DERIVADO/PROVÁVEL)
- [ ] **Step 3:** `QueueList` — props: `items`, `selectedId`, `onSelect`, `loading`
- [ ] **Step 4:** Test `apps/web/tests/maven-queue-row.test.tsx` — render title/score (happy-dom)

- [ ] **Step 5:** Commit `feat(maven): track-B1 queue list components`

---

## Task B2 — Inspector + Mapa (Agente B2)

### B2-1: ObjectInspector extract

**Files:** Create `ObjectInspector.tsx`; Modify `ObjetoPage.tsx`

- [ ] **Step 1:** Extrair de `ObjetoPage`: props grid, link sections, badges EXATO/DERIVADO/PROVÁVEL, lazy links
- [ ] **Step 2:** Props: `{ type, id, compact?: boolean, onNavigate? }`
- [ ] **Step 3:** `ObjetoPage` = thin wrapper `<ObjectInspector />` — zero regressão visual
- [ ] **Step 4:** Manual verify `/objeto/entidade/:nif`

### B2-2: SalaContextPanel

**Files:** Create `SalaContextPanel.tsx`, optional `queue-geo-vm.ts` (pure)

- [ ] **Step 1:** Fetch `getQueueGeo()` on mount
- [ ] **Step 2:** Reutilizar `MunicipioMap` ou colunas district — color by `totalScore`
- [ ] **Step 3:** `onGeocodSelect(geocod)` callback
- [ ] **Step 4:** Placeholder topo: "Timeline político (M3)" — slot reservado
- [ ] **Step 5:** Commit `feat(maven): track-B2 inspector + context map`

---

## Task B3 — SalaPage compose (Agente B3)

**Pré-req:** B1 + B2 merged

### B3-1: SalaPage

**Files:** Create `pages/SalaPage.tsx`

- [ ] **Step 1:** Layout CSS grid:
```
grid-template-columns: 280px 1fr 360px;
grid-template-rows: auto 1fr;
```
- [ ] **Step 2:** State: `selected`, `filters`, `geocodFilter`
- [ ] **Step 3:** Fetch `getQueue({ ...filters, geocod })` + `getQueueSummary()`
- [ ] **Step 4:** Coluna esquerda: `QueueList`
- [ ] **Step 5:** Centro: `SalaContextPanel`
- [ ] **Step 6:** Direita: `ObjectInspector` se `foundryType+foundryId`; else summary card + sources list
- [ ] **Step 7:** KPIs: `PageHead` + summary counts
- [ ] **Step 8:** Ethical copy: "Pistas para investigação — não veredictos"

### B3-2: Routing

**Files:** Modify `App.tsx`, `rail.ts`, `CommandCenterPage.tsx`

- [ ] **Step 1:** Route `/sala` → `SalaPage`
- [ ] **Step 2:** `/` → `<Navigate to="/sala" replace />`
- [ ] **Step 3:** Rail: primeiro item "Sala" → `/sala`
- [ ] **Step 4:** ⌘K Sala/Sinais — já feito em Track C1; não duplicar em `command-actions.ts`
- [ ] **Step 5:** `CommandCenterPage`: optional keep at `/comando` as legacy or delete

### B3-3: Banners cross-link

- [ ] **Step 1:** `InsightsPage` + `LeadsPage` — banner link "Ver fila unificada na Sala →"

- [ ] **Step 2:** Commit `feat(maven): track-B3 Sala page`

---

## Gate Track B

```bash
cd apps/web && bun test tests/maven-queue-row.test.tsx
# Browser manual:
# 1. /sala loads queue
# 2. Click lead → inspector shows entity
# 3. Click map concelho → queue filters
# 4. / redirects to /sala
```

**Done B:** Tracer bullet M0+M1 — fila → mapa → entidade Foundry num ecrã.

---

## Coordenação B1/B2

Podem correr **em paralelo** desde gate A. B3 **espera** ambos.

**Conflitos evitados:** B1 só `components/maven/Queue*`; B2 só `ObjectInspector` + `SalaContextPanel`.
