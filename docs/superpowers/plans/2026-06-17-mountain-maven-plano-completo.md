# Mountain Maven — Plano de Implementação Completo (M0–M5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Multi-agente (recomendado para acelerar):** usar o [Orquestrador Multi-Agente](2026-06-17-maven-orquestrador-multi-agente.md) — 8 tracks paralelos (0, A–G), ownership de ficheiros, waves e briefs copy-paste. Este ficheiro é a visão **single-agent** consolidada; os tracks têm o detalhe operacional por agente.

**Goal:** Implementar a camada **Mountain Maven** — fila unificada de investigação, **Sala** operacional (Common Operating Picture), roteiros de investigação (COA), pastas de trabalho, e refresh pós-ingestão — reutilizando signals, leads, discoveries, Foundry, Ask e power.

**Architecture:** módulo `apps/api/src/maven/` + rotas `/queue`, `/boards` + página `SalaPage` + evolução Ask multi-cap. Ver spec: [2026-06-17-mountain-maven-arquitetura.md](../specs/2026-06-17-mountain-maven-arquitetura.md).

**Tech Stack:** Bun + TS, Hono, Postgres, Redis cache geracional, React, `bun:test`.

**Dependências externas ao Maven (paralelo ou pré-requisito):**

| Dependência | Spec | Necessário para |
|-------------|------|-----------------|
| Foundry SP1 | ✅ feito | M1 inspector |
| Foundry SP2 | Foundry §5.1, §9 SP2 | Inspector completo (Evento, Eleito, Sanção) |
| Foundry SP3 | Foundry §8 | Pivot "abrir conjunto" na Sala |
| Ask multi-cap v2 | Motor Pergunta §6 | M2 COA |

---

## Resumo das fases

| Fase | Nome | Done demonstrável | Estimativa relativa |
|------|------|-------------------|---------------------|
| **M0** | Fila unificada (API) | `GET /queue` devolve sinais+leads+descobertas ranqueados | 1× |
| **M1** | Sala (UI) | Navegar fila → mapa → entidade Foundry num ecrã | 2× |
| **M2** | COA (roteiros) | "Gerar roteiro" num lead sanção → 3 passos com links | 2× |
| **M3** | Timeline político | Scrubber na Sala filtra por governo vigente | 1× |
| **M4** | Pastas de investigação | Guardar item da fila + decisão + audit trail | 1.5× |
| **M5** | Refresh pós-ingestão | Ingest contratos → fila atualizada sem restart | 1× |
| **MX** | Cross-cutting | ⌘K, SearchBar, VizRenderer, STRATEGIES | 1× (paralelo) |

**Tracer bullet (prioridade máxima):** M0 + M1.

---

## File Structure (visão global)

| Ficheiro | Fase | Responsabilidade |
|----------|------|------------------|
| `apps/api/src/maven/types.ts` | M0 | `QueueItem`, `QueueScoreBreakdown`, `CoaTemplate` |
| `apps/api/src/maven/score-config.ts` | M0 | Pesos por kind/severity/confidence |
| `apps/api/src/maven/score.ts` | M0 | `scoreItem()`, `compareQueueItems()` |
| `apps/api/src/maven/normalize.ts` | M0 | `signalToQueueItem`, `leadToQueueItem`, `discoveryToQueueItem` |
| `apps/api/src/maven/queue.ts` | M0 | `getQueue()`, `getQueueItem()`, `getQueueSummary()` |
| `apps/api/src/maven/coa-templates.ts` | M2 | Mapa kind → steps de capabilities |
| `apps/api/src/maven/coa.ts` | M2 | `buildCoa()`, integração Ask |
| `apps/api/src/maven/boards.ts` | M4 | CRUD boards + items + events |
| `apps/api/src/maven/refresh.ts` | M5 | `mavenRefresh(source)` |
| `apps/api/src/routes/queue.ts` | M0 | HTTP `/queue` |
| `apps/api/src/routes/boards.ts` | M4 | HTTP `/boards` |
| `apps/api/migrations/061_investigation_boards.sql` | M4 | Tabelas boards |
| `apps/api/migrations/062_ask_multi_cap.sql` | M2 | `plan_steps jsonb` em ask_jobs (se necessário) |
| `apps/api/tests/maven-*.test.ts` | M0+ | TDD scoring, normalize, queue |
| `apps/web/src/pages/SalaPage.tsx` | M1 | COP 3 colunas |
| `apps/web/src/components/maven/QueueList.tsx` | M1 | Fila ranked |
| `apps/web/src/components/maven/SalaContextPanel.tsx` | M1/M3 | Mapa + timeline |
| `apps/web/src/components/maven/ObjectInspector.tsx` | M1 | Extraído de ObjetoPage |
| `apps/web/src/components/maven/CoaPanel.tsx` | M2 | Roteiro async |
| `apps/web/src/components/maven/BoardPicker.tsx` | M4 | Guardar na pasta |

---

# FASE M0 — Fila unificada (API)

**Pré-requisitos:** nenhum (usa APIs de análise existentes).

**Goal:** `GET /queue` agrega `getSignals()`, `getLeads()`, `listDiscoveries()` numa lista única scored e paginada.

### Task M0-1: Tipos e score-config

**Files:** Create `apps/api/src/maven/types.ts`, `apps/api/src/maven/score-config.ts`

- [ ] **Step 1:** Definir `QueueItem`, `QueueItemKind`, `QueueScoreBreakdown`, `QueueMeta` conforme spec §4.3.
- [ ] **Step 2:** `score-config.ts` — exportar pesos constantes (`SEVERITY_WEIGHT`, `KIND_WEIGHT`, `CONFIDENCE_WEIGHT`, `VERDICT_ADJUST`).
- [ ] **Step 3:** Test `apps/api/tests/maven-score-config.test.ts` — verificar pesos somam expectativa para fixture conhecida.

### Task M0-2: Scoring puro (TDD)

**Files:** Create `apps/api/src/maven/score.ts`, `apps/api/tests/maven-score.test.ts`

- [ ] **Step 1:** Failing tests:
  - lead `sancao` alto com exposure 1M€ > lead `lei` medio
  - signal `fracionamento` alto > signal `baixo`
  - discovery q=0.001 > discovery q=0.05
  - verdict `coincidencia` penaliza vs `provavel`
- [ ] **Step 2:** Implementar `scoreItem(input: ScoreInput): QueueScoreBreakdown` e `finalScore(b: QueueScoreBreakdown): number`.
- [ ] **Step 3:** `bun test apps/api/tests/maven-score.test.ts` green.

### Task M0-3: Normalizers

**Files:** Create `apps/api/src/maven/normalize.ts`, `apps/api/tests/maven-normalize.test.ts`

- [ ] **Step 1:** `signalToQueueItem(s: Signal): QueueItem` — id `signal:${s.type}:${s.id}`; extrair NIF de authority/contractor; `sources` com contratos.
- [ ] **Step 2:** `leadToQueueItem(l: Lead): QueueItem` — id `lead:${l.kind}:${l.id}`; `foundryType=entidade`, `foundryId=l.nif`; mapear confidence de verdict.
- [ ] **Step 3:** `discoveryToQueueItem(d: DiscoveryRow): QueueItem` — id `discovery:${d.id}`; link para `/relacionar?x=&y=`.
- [ ] **Step 4:** Tests com fixtures de `signals-sample.json` e leads mock.

### Task M0-4: Queue aggregator

**Files:** Create `apps/api/src/maven/queue.ts`, `apps/api/tests/maven-queue.test.ts`

- [ ] **Step 1:** `getQueue(opts?: { kind?, severity?, geocod?, limit?, cursor? })`:
  ```ts
  const [signals, leads, discoveries] = await Promise.all([
    getSignals(), getLeads(), listDiscoveries(200)
  ]);
  const items = [...signals.map(signalToQueueItem), ...].sort((a,b) => b.score - a.score);
  return { items: items.slice(0, limit), meta: { total, truncated } };
  ```
- [ ] **Step 2:** Cache: `cachedNs("queue", key, ANALYSIS_TTL, fn)`.
- [ ] **Step 3:** `getQueueItem(id)` — parse prefix `signal:|lead:|discovery:` e buscar original ou recompute single.
- [ ] **Step 4:** `getQueueSummary()` — `{ byKind, bySeverity, topScore, refreshedAt }`.
- [ ] **Step 5:** Integration test com DB fixture (precisa Postgres).

### Task M0-5: Rotas HTTP

**Files:** Create `apps/api/src/routes/queue.ts`; Modify `apps/api/src/app.ts`

- [ ] **Step 1:** `GET /` → query params `kind`, `severity`, `geocod`, `limit` (default 100, max 200), `cursor`.
- [ ] **Step 2:** `GET /summary`, `GET /:id`.
- [ ] **Step 3:** Mount `app.route("/queue", queue)`.
- [ ] **Step 4:** `apps/api/tests/queue-routes.test.ts` via `app.request`.
- [ ] **Step 5:** Documentar em `docs/data-catalog.md` secção Maven Queue.

**Done M0:** `curl http://localhost:3001/queue?limit=10` devolve mix de kinds sorted by score.

---

# FASE M1 — Sala (UI)

**Pré-requisitos:** M0 ✅. Foundry SP1 ✅.

**Goal:** Página `/sala` — fila + mapa + inspector; fluxo contínuo sem saltar 5 páginas.

### Task M1-1: API client web

**Files:** Modify `apps/web/src/types.ts`, `apps/web/src/api.ts`

- [ ] **Step 1:** Tipos `QueueItem`, `QueueList`, `QueueSummary`.
- [ ] **Step 2:** `getQueue(params)`, `getQueueItem(id)`, `getQueueSummary()`.

### Task M1-2: Extrair ObjectInspector

**Files:** Create `apps/web/src/components/maven/ObjectInspector.tsx`; Modify `apps/web/src/pages/ObjetoPage.tsx`

- [ ] **Step 1:** Extrair de `ObjetoPage` o bloco props + links + badges → `ObjectInspector({ type, id })`.
- [ ] **Step 2:** `ObjetoPage` passa a usar `<ObjectInspector />` — zero regressão visual.
- [ ] **Step 3:** Adicionar prop opcional `compact?: boolean` para painel lateral da Sala.

### Task M1-3: QueueList

**Files:** Create `apps/web/src/components/maven/QueueList.tsx`, `QueueItemRow.tsx`

- [ ] **Step 1:** Lista com `SegControl` filtros kind/severity.
- [ ] **Step 2:** Row mostra: score, title, kind badge, severity, confidence badge (EXATO/DERIVADO/PROVÁVEL).
- [ ] **Step 3:** Click → `onSelect(item)`; highlight selected.
- [ ] **Step 4:** Loading skeleton + empty state.

### Task M1-4: SalaContextPanel (mapa)

**Files:** Create `apps/web/src/components/maven/SalaContextPanel.tsx`

- [ ] **Step 1:** Reutilizar `MunicipioMap` ou agregador geo — dados de `GET /objects/municipio` + `mv_series_contracts_muni` via novo endpoint leve `GET /queue/geo` **OU** client-side aggregate dos items com geocod.
- [ ] **Step 2:** Decisão v1: **`GET /queue/geo`** retorna `{ geocod, count, totalScore }[]` — implementar em `maven/queue.ts` (Task M1-4a API).
- [ ] **Step 3:** Click concelho → filtra fila (`geocod` param).
- [ ] **Step 4:** Browser verify: mapa renderiza com deck.gl (sem teste WebGL).

### Task M1-4a: Endpoint geo (API)

**Files:** Modify `apps/api/src/maven/queue.ts`, `apps/api/src/routes/queue.ts`

- [ ] **Step 1:** `GET /queue/geo` — agrega items da fila por geocod (pré-computado no getQueue cache).

### Task M1-5: SalaPage composição

**Files:** Create `apps/web/src/pages/SalaPage.tsx`; Modify `apps/web/src/App.tsx`, `rail.ts`, `command-actions.ts`

- [ ] **Step 1:** Layout CSS grid 3 colunas: `280px | 1fr | 360px` (collapsible em mobile).
- [ ] **Step 2:** Estado: `selectedItem`, `geocodFilter`, data de `getQueue` + `getQueueSummary`.
- [ ] **Step 3:** Inspector: se `selectedItem.foundryType+foundryId` → `<ObjectInspector compact />`; senão resumo + sources + links.
- [ ] **Step 4:** KPIs topo: total fila, altos, leads sanção, última ingestão.
- [ ] **Step 5:** Rota `/sala` em `App.tsx`; **`/` redirect → `/sala`**; rail "Sala" como primeiro item.
- [ ] **Step 6:** Manter `CommandCenterPage` como alias deprecated ou remover após paridade — **preferência: substituir conteúdo por redirect**.

### Task M1-6: Integração sinais/leads existentes

- [ ] **Step 1:** `/sinais` e `/leads` mantêm-se; adicionar banner "Ver na Sala unificada →".
- [ ] **Step 2:** `SignalRow` click na Sala → seleciona item fila (não navega away).

**Done M1:** Browser: `/sala` → clicar lead sanção → inspector entidade → clicar link Foundry → contratos; mapa filtra por concelho.

---

# FASE M2 — COA (Roteiros de investigação)

**Pré-requisitos:** M0 ✅, M1 ✅ (botão placeholder OK). **Ask multi-cap v2**.

**Goal:** `POST /queue/:id/coa` gera roteiro de 2–4 passos com narrativa e deep-links.

### Task M2-1: Ask multi-cap (fundacao)

**Files:** Modify `apps/api/src/ask/types.ts`, `planner.ts`, `executor.ts`, `pipeline.ts`

- [ ] **Step 1:** Novo tipo:
  ```ts
  interface PlanStep { capabilityId: string; params: unknown; label: string }
  interface MultiPlan { steps: PlanStep[]; unanswerableReason?: string }
  ```
- [ ] **Step 2:** Planner v2: prompt pede `steps[]` (max 4); validar cada step contra registry.
- [ ] **Step 3:** `executeMultiPlan(steps)` — sequencial; merge `sources`, `viz` principal = último step com viz não-vazio.
- [ ] **Step 4:** `answerQuestion` detecta `plan.steps?.length > 1` → multi path.
- [ ] **Step 5:** Migration opcional `062_ask_multi_cap.sql` — `plan jsonb` já suporta steps (sem migration se JSON flexível).
- [ ] **Step 6:** Tests `apps/api/tests/ask-multi-cap.test.ts`.

### Task M2-2: COA templates

**Files:** Create `apps/api/src/maven/coa-templates.ts`, `apps/api/tests/maven-coa-templates.test.ts`

- [ ] **Step 1:** Mapa estático:
  ```ts
  COA_TEMPLATES: Record<string, PlanStep[]> = {
    "signal:fracionamento": [{ capabilityId: "sinais", ... }, { capabilityId: "redes_decisor_beneficiario", ... }],
    "lead:sancao": [...],
    "lead:eleito": [...],
    "discovery:*": [{ capabilityId: "relate", ... }],
  }
  ```
- [ ] **Step 2:** `resolveTemplate(item: QueueItem): PlanStep[]` — match exact kind prefix, fallback generic.
- [ ] **Step 3:** Preencher params a partir de `item.entityNif`, `item.authority`, etc.

### Task M2-3: COA executor

**Files:** Create `apps/api/src/maven/coa.ts`; Modify `apps/api/src/routes/queue.ts`

- [ ] **Step 1:** `buildCoa(itemId: string): Promise<CoaResult>` — load item → template → `executeMultiPlan` → narrador com system prompt COA ("roteiro de investigação, imperativo, links markdown").
- [ ] **Step 2:** `POST /queue/:id/coa` — cria ask_job com flag `kind: "coa"` ou job dedicado; retorna `{ jobId }`.
- [ ] **Step 3:** `GET /queue/:id/coa/:jobId` — poll result.
- [ ] **Step 4:** Test integração com mock LLM.

### Task M2-4: CoaPanel UI

**Files:** Create `apps/web/src/components/maven/CoaPanel.tsx`; Modify `SalaPage.tsx`

- [ ] **Step 1:** Botão "Gerar roteiro" no inspector quando item selecionado.
- [ ] **Step 2:** Poll job; render markdown narrative + lista steps com links.
- [ ] **Step 3:** Reutilizar estilos de `AnswerPanel` / `PerguntarPage`.

**Done M2:** Lead sanção → COA → 3 passos: sanções, quem governava, rede decisor.

---

# FASE M3 — Timeline político na Sala

**Pré-requisitos:** M1 ✅. `power.ts` ✅.

**Goal:** Scrubber temporal filtra fila e mostra governo vigente.

### Task M3-1: Filtro temporal na fila

**Files:** Modify `apps/api/src/maven/queue.ts`, `apps/api/src/routes/queue.ts`

- [ ] **Step 1:** Query params `dateFrom`, `dateTo` — filtra items com contratos/eventos no intervalo (signals com `contractIds` lookup min/max date; leads por exposure period).
- [ ] **Step 2:** v1 simplificado: filtrar só signals com contratos no range; leads/discoveries passam always (documentar limitação).

### Task M3-2: SalaContextPanel timeline

**Files:** Modify `apps/web/src/components/maven/SalaContextPanel.tsx`

- [ ] **Step 1:** Embutir slim `TimeScrubber` ou reutilizar de `HistoricoPage` (componente extraído `PoliticalScrubber.tsx`).
- [ ] **Step 2:** On change → `GET /power/at?date=YYYY-MM-DD` → mostra governo PM + partidos.
- [ ] **Step 3:** Aplica filtro temporal à fila.

**Done M3:** Arrastar scrubber para 2015 → painel mostra governo Passos Coelho; fila restringe sinais do período.

---

# FASE M4 — Pastas de investigação

**Pré-requisitos:** M1 ✅ (botão guardar).

**Goal:** CRUD boards; guardar snapshots da fila; decisões auditáveis.

### Task M4-1: Migration

**Files:** Create `apps/api/migrations/061_investigation_boards.sql`

- [ ] **Step 1:** Tabelas conforme spec §4.5.
- [ ] **Step 2:** `bun run apps/api/src/db/migrate.ts`.

### Task M4-2: Boards repo + analysis

**Files:** Create `apps/api/src/maven/boards.ts`, `apps/api/src/repo/investigation-boards.ts`

- [ ] **Step 1:** `createBoard(title)`, `listBoards()`, `getBoard(id)`, `addItem(boardId, queueItem snapshot)`, `updateItemDecision(...)`, `logEvent(...)`.
- [ ] **Step 2:** Snapshot = JSON completo do `QueueItem` no momento do save (imutável).
- [ ] **Step 3:** Tests com DB.

### Task M4-3: Rotas boards

**Files:** Create `apps/api/src/routes/boards.ts`; Modify `app.ts`

- [ ] **Step 1:** Endpoints conforme spec §5.
- [ ] **Step 2:** Auth v1: **single-user** (sem auth, como resto da plataforma) — documentar rever se público.

### Task M4-4: UI boards

**Files:** Create `BoardPicker.tsx`, `BoardsPage.tsx` ou drawer na Sala; Modify `SalaPage.tsx`, `App.tsx`

- [ ] **Step 1:** Botão "Guardar na pasta" → modal `BoardPicker` (lista boards + criar nova).
- [ ] **Step 2:** Página `/pastas` — lista boards, items, decisões (dropdown: reviewing/deeper/dismissed/exported).
- [ ] **Step 3:** Rail entry "Pastas" — **não** confundir com `/casos` (judicial).
- [ ] **Step 4:** Ethical copy: "Pastas de investigação privadas" vs "Casos judiciais públicos".

**Done M4:** Guardar lead na pasta "Op X" → marcar "apaprofundar" → aparece em `/pastas`.

---

# FASE M5 — Refresh pós-ingestão

**Pré-requisitos:** M0 ✅.

**Goal:** Ingestão de contratos invalida fila + objetos Foundry automaticamente.

### Task M5-1: mavenRefresh

**Files:** Create `apps/api/src/maven/refresh.ts`

- [ ] **Step 1:**
  ```ts
  export function mavenRefresh(source: string): void {
    nsInvalidate("queue");
    if (CONTRACT_LIKE.has(source)) nsInvalidate("obj");
    if (LEAD_LIKE.has(source)) void runLeadsRefresh(); // async via leads-pipeline; não bloqueia ingest
  }
  ```
- [ ] **Step 2:** Sets `CONTRACT_LIKE`, `LEAD_LIKE` documentados.

### Task M5-2: Hook ingest

**Files:** Modify `apps/api/src/ingest.ts` + principais `ingest-*.ts` (contracts, entities, sanctions, elected_officials, eu-grants)

- [ ] **Step 1:** Após `cacheInvalidateAll()` + matviews, chamar `mavenRefresh(source)`.
- [ ] **Step 2:** Test: ingest fixture → `getQueue` cache miss → new data reflected.

### Task M5-3: UI freshness indicator

**Files:** Modify `SalaPage.tsx`

- [ ] **Step 1:** Mostrar `meta.refreshedAt` + badge "Atualizado há X min" no PageHead.
- [ ] **Step 2:** Poll `GET /ingest/status` a cada 60s; se run recente → refetch queue.

**Done M5:** Ingerir contratos → Sala reflete novos sinais sem restart API.

---

# FASE MX — Cross-cutting (paralelo a M1+)

### Task MX-1: Command palette completo

**Files:** Modify `apps/web/src/components/system/command-actions.ts`, `CommandPalette.tsx`

- [ ] **Step 1:** Adicionar: `/sala`, `/leads`, `/bancada`, `/lentes`, `/descobertas`, `/relacionar`, `/perguntar`, `/pastas`.
- [ ] **Step 2:** Fix bug: "Ir para Sinais" → `/sinais` (não `/`).

### Task MX-2: SearchBar → ⌘K

**Files:** Modify `CommandPalette.tsx`; Delete or wire `SearchBar.tsx`

- [ ] **Step 1:** Portar lógica `globalSearch()` debounced para palette (mode search).
- [ ] **Step 2:** Grupos por tipo (entidade, contrato, município) top 5.
- [ ] **Step 3:** Remover `SearchBar.tsx` órfão ou deprecate.

### Task MX-3: VizRenderer map/network

**Files:** Modify `apps/web/src/components/VizRenderer.tsx`

- [ ] **Step 1:** `kind: "network"` → mini `NetworkGraph` (limit 100).
- [ ] **Step 2:** `kind: "map"` → mini `MunicipioMap` ou district aggregate.
- [ ] **Step 3:** Beneficia COA + Perguntar.

### Task MX-4: STRATEGIES catalog sync

**Files:** Modify `apps/api/src/analysis/strategies.ts`

- [ ] **Step 1:** Registar 7 extra detectors de `signals-extra.ts` no catálogo STRATEGIES.
- [ ] **Step 2:** `GET /signals/strategies` inclui todos os 17.

### Task MX-5: Foundry SP2 (dependência enriquecimento)

**Spec:** [2026-06-11-mountain-foundry-arquitetura.md](../specs/2026-06-11-mountain-foundry-arquitetura.md) §9 SP2

- [ ] **Step 1:** ObjectTypes: Evento, Sanção-empresas, Indicador (metadata), Eleito.
- [ ] **Step 2:** LinkTypes derivados/prováveis com gramática confiança.
- [ ] **Step 3:** Inspector Sala ganha slots leads juiz-IA automaticamente.

### Task MX-6: Foundry SP3 (pivots Sala)

- [ ] **Step 1:** `POST /objects/:type/aggregate` router (spec Foundry §6).
- [ ] **Step 2:** Botão "Abrir conjunto" na Sala → lista filtrada `/objetos/:type?f...`.

---

## Ordem de execução recomendada

```
Semana lógica 1:  M0 (completo) → M1 Tasks 1-3
Semana lógica 2:  M1 Tasks 4-6 → MX-1, MX-2
Semana lógica 3:  M2 (Ask multi-cap + COA)
Semana lógica 4:  M3 + M4
Semana lógica 5:  M5 + MX-3, MX-4
Paralelo contínuo: MX-5 (Foundry SP2), MX-6 (SP3)
```

**Prioridade se tempo limitado:** M0 → M1 → M5 → M2 → M4 → M3 → MX.

---

## Testes (critérios de aceitação globais)

| Área | Teste |
|------|-------|
| Score | Determinismo: same input → same score; order stable |
| Queue | Integration: returns ≥1 item per kind when DB populated |
| Queue routes | 400 on bad filters; pagination stable |
| COA | Only registered capabilities; no hallucinated numbers |
| Boards | Snapshot immutable; decision logged |
| Refresh | `nsInvalidate("queue")` called post-ingest contracts |
| Sala E2E | Manual: fila → inspector → foundry link < 2s p95 |
| Ethics | UI never says "corrupto"; only "pista"/"indício" |

---

## Riscos e mitigação (execução)

1. **Ask multi-cap atrasa M2** — ship M1 com botão COA disabled + tooltip "brevemente".
2. **Mapa lento** — `GET /queue/geo` cached; limit 308 municípios.
3. **Fila stale** — M5 + freshness indicator; manual refresh button.
4. **Scope creep Foundry SP2** — MX-5 é track paralelo; M1 não bloqueia.

---

## Referências

- Spec: [2026-06-17-mountain-maven-arquitetura.md](../specs/2026-06-17-mountain-maven-arquitetura.md)
- Foundry: [2026-06-11-mountain-foundry-arquitetura.md](../specs/2026-06-11-mountain-foundry-arquitetura.md)
- Observatório: [2026-06-07-observatorio-nacional-autonomo-arquitetura.md](../specs/2026-06-07-observatorio-nacional-autonomo-arquitetura.md)
- Ask: [2026-06-02-motor-pergunta-ia-design.md](../specs/2026-06-02-motor-pergunta-ia-design.md)
- Command Center (predecessor): [2026-06-02-mountain-os-fase-b-command-center.md](2026-06-02-mountain-os-fase-b-command-center.md)
