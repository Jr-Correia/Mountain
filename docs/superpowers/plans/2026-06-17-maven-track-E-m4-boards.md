# Maven Track E — M4 Pastas de Investigação

> **Wave 5** · **2 agentes** (E1 API ∥ E2 Web após migration)  
> **Pré-req:** Gate B (SalaPage exists)  
> **Skill:** superpowers:subagent-driven-development

**Goal:** CRUD `investigation_boards`; guardar snapshots da fila; decisões auditáveis.

**⚠️ Não confundir com `/cases` (P6 judicial).**

---

## Ownership

| Agente | Scope |
|--------|-------|
| **E1** | `migrations/061_*`, `repo/investigation-boards.ts`, `maven/boards.ts`, `routes/boards.ts`, `app.ts`, tests |
| **E2** | `BoardPicker.tsx`, `PastasPage.tsx`, `api.ts`, `App.tsx`, `rail.ts`, `SalaPage.tsx` |

---

## Task E1 — API (Agente E1)

### E1-1: Migration

**Files:** Create `apps/api/migrations/061_investigation_boards.sql`

- [ ] **Step 1:** SQL conforme spec §4.5:
  - `investigation_boards`
  - `investigation_board_items` (snapshot jsonb NOT NULL)
  - `investigation_board_events`

- [ ] **Step 2:** `bun run apps/api/src/db/migrate.ts`

### E1-2: Repo

**Files:** Create `apps/api/src/repo/investigation-boards.ts`

- [ ] **Step 1:** `createBoard(title)`, `listBoards()`, `getBoard(id)`
- [ ] **Step 2:** `addItem(boardId, queueItem: QueueItem, note?)` — snapshot full JSON
- [ ] **Step 3:** `updateItemDecision(boardId, queueItemId, decision, note?)`
- [ ] **Step 4:** `removeItem(...)`, `logEvent(boardId, type, payload)`
- [ ] **Step 5:** Decisions enum: `reviewing | deeper | dismissed | exported`

### E1-3: maven/boards.ts + routes

**Files:** Create `maven/boards.ts`, `routes/boards.ts`

- [ ] **Step 1:** HTTP:
```
GET    /boards
POST   /boards          { title }
GET    /boards/:id
POST   /boards/:id/items     { queueItemId }  → resolves live item → snapshot
PATCH  /boards/:id/items/:qid { decision?, note? }
DELETE /boards/:id/items/:qid
```

- [ ] **Step 2:** Mount `app.route("/boards", boardsRoutes)`

- [ ] **Step 3:** **Auth v1:** sem auth (dev solo). Documentar gate D12 — auth antes de deploy público.

- [ ] **Step 4:** Tests `boards-routes.test.ts`

- [ ] **Step 5:** Commit `feat(maven): track-E1 investigation boards API`

---

## Task E2 — UI (Agente E2)

**Pré-req:** E1 migration + routes merged

### E2-1: API client

- [ ] **Step 1:** Types `InvestigationBoard`, `BoardItem`
- [ ] **Step 2:** `listBoards`, `createBoard`, `getBoard`, `addBoardItem`, `updateBoardItem`

### E2-2: BoardPicker modal

**Files:** Create `BoardPicker.tsx`

- [ ] **Step 1:** Props: `queueItem`, `onClose`, `onSaved`
- [ ] **Step 2:** List boards + "Nova pasta" inline
- [ ] **Step 3:** POST item on select

### E2-3: PastasPage

**Files:** Create `PastasPage.tsx`

- [ ] **Step 1:** Route `/pastas`
- [ ] **Step 2:** List boards; drill-down items with decision dropdown
- [ ] **Step 3:** Show frozen snapshot title/score/kind (not live queue)
- [ ] **Step 4:** Disclaimer: "Pastas privadas de trabalho — distinto de Casos judiciais (/casos)"

### E2-4: Sala integration

- [ ] **Step 1:** "Guardar na pasta" button in inspector → `BoardPicker`
- [ ] **Step 2:** Rail + command-actions entry Pastas
- [ ] **Step 3:** Commit `feat(maven): track-E2 pastas UI`

---

## Gate Track E

```bash
bun test apps/api/tests/boards-routes.test.ts
# Manual: save lead → /pastas → mark "apaprofundar"
```
