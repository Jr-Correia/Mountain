# Maven Track D — M2 COA + Ask Multi-cap

> **Wave 4** · **1–2 agentes** (D1 ∥ D2 após D1 types)  
> **Pré-req:** Gate A + Gate B (Sala com botão placeholder OK)  
> **Skill:** superpowers:subagent-driven-development

**Goal:** Ask executa `PlanStep[]`; `POST /queue/:id/coa` gera roteiro de investigação.

---

## Ownership

| Agente | Scope |
|--------|-------|
| **D1** | `apps/api/src/ask/types.ts`, `planner.ts`, `executor.ts`, `pipeline.ts`, `tests/ask-multi-cap*.ts` |
| **D2** | `apps/api/src/maven/coa-templates.ts`, `coa.ts`, `routes/queue.ts` (+coa routes), `apps/web/CoaPanel.tsx`, `SalaPage.tsx` (+button) |

**Proibido D1:** `maven/coa*`, web  
**Proibido D2:** alterar lógica core do planner excepto COA-specific prompts

---

## Task D1 — Ask multi-cap (Agente D1)

### D1-1: Types

**Files:** Modify `apps/api/src/ask/types.ts`

- [ ] **Step 1:**
```ts
export interface PlanStep {
  capabilityId: string;
  params: unknown;
  label: string;
}
export interface Plan {
  capabilityId: string | null;
  mode?: "specific" | "generic" | "multi";
  params: unknown;
  steps?: PlanStep[];  // when mode=multi
  unanswerableReason?: string;
  confidence?: number;
}
```

### D1-2: Planner

**Files:** Modify `apps/api/src/ask/planner.ts`

- [ ] **Step 1:** New export `planMultiQuestion(question, catalog): Promise<Plan>`
- [ ] **Step 2:** System prompt: max 4 steps, each capabilityId from catalog
- [ ] **Step 3:** Zod validate steps array
- [ ] **Step 4:** Existing single-cap path unchanged

### D1-3: Executor

**Files:** Modify `apps/api/src/ask/executor.ts`, `pipeline.ts`

- [ ] **Step 1:** `executeMultiPlan(steps: PlanStep[]): Promise<CapabilityResult>`
  - Sequential await each `run(params)`
  - Merge `sources` (dedupe by kind+id)
  - `summary` = array of step summaries
  - `viz` = last non-empty viz

- [ ] **Step 2:** `answerQuestion` — if `plan.mode === "multi"` → multi path

- [ ] **Step 3:** Tests with mock capabilities (no LLM):
```ts
// register test caps that return fixed summary
```

- [ ] **Step 4:** Commit `feat(maven): track-D1 ask multi-cap`

---

## Task D2 — COA layer (Agente D2)

**Pré-req:** D1 merged

### D2-1: coa-templates.ts

**Files:** Create `apps/api/src/maven/coa-templates.ts`

- [ ] **Step 1:** Template map (spec §4.4):
```ts
export function resolveCoaTemplate(item: QueueItem): PlanStep[]
```
| Pattern | Steps |
|---------|-------|
| `signal:fracionamento` | sinais, redes_decisor_beneficiario |
| `signal:concentracao` | sinais, redes_decisor_beneficiario |
| `lead:sancao` | `sinais` (params: entity NIF) + `quem_governava` |
| `lead:eleito` | `redes_decisor_beneficiario` |
| `lead:media` | `sinais` |
| `discovery:*` | **passo directo** `relate(x_id,y_id)` em `coa.ts` — não Ask capability |
| `*` fallback | `sinais` with authority filter |

- [ ] **Step 2:** Tests `maven-coa-templates.test.ts`

### D2-2: coa.ts

**Files:** Create `apps/api/src/maven/coa.ts`

- [ ] **Step 1:** `startCoaJob(itemId: string): Promise<{ jobId }>`
  - Load queue item
  - Build steps from template (fill params from item)
  - Create ask_job with `question: "COA:${itemId}"`, plan mode multi
  - Enqueue

- [ ] **Step 2:** Reuse existing worker — no new queue

### D2-3: Routes

**Files:** Modify `routes/queue.ts`

- [ ] **Step 1:** `POST /:id/coa` → `{ jobId }`
- [ ] **Step 2:** `GET /:id/coa/:jobId` → poll ask job result + format `CoaResult`

### D2-4: CoaPanel UI

**Files:** Create `CoaPanel.tsx`; Modify `SalaPage.tsx`

- [ ] **Step 1:** Button "Gerar roteiro" when item selected
- [ ] **Step 2:** POST coa → poll GET ask/:jobId (reuse Perguntar poll logic)
- [ ] **Step 3:** Render narrative markdown + numbered steps with deep links
- [ ] **Step 4:** System prompt COA: imperativo, "pista não veredicto", cite sources

- [ ] **Step 5:** Commit `feat(maven): track-D2 COA`

---

## Gate Track D

```bash
bun test apps/api/tests/ask-multi-cap.test.ts
bun test apps/api/tests/maven-coa-templates.test.ts
# Manual: lead sancao → Gerar roteiro → 2+ steps with links
```

**Done D:** COA num lead sanção com 3 passos verificáveis.

---

## LLM sem rede em CI

- D1 tests: mock planner returning fixed Plan
- D2 integration: optional `@requires-ollama` skip tag
