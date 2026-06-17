# Mountain Maven — Orquestrador Multi-Agente

> **Ponto de entrada para coordenação de vários agentes Cursor/Claude.**  
> **Spec:** [2026-06-17-mountain-maven-arquitetura.md](../specs/2026-06-17-mountain-maven-arquitetura.md)  
> **Plano detalhado (single-agent):** [2026-06-17-mountain-maven-plano-completo.md](2026-06-17-mountain-maven-plano-completo.md)

**Goal:** Implementar Maven (M0–M5 + MX + Foundry SP2) com **até 6 agentes em paralelo**, minimizando conflitos de merge via tracks com ownership de ficheiros, waves sequenciais e gates de verificação.

**Skill obrigatória por agente:** `superpowers:subagent-driven-development` ou `superpowers:executing-plans`

---

## 1. Mapa de tracks

| Track | Ficheiro | Agentes max | Wave | Depende de |
|-------|----------|-------------|------|------------|
| **0** | [track-0-contrato.md](2026-06-17-maven-track-0-contrato.md) | 1 | 0 | — |
| **A** | [track-A-m0-api.md](2026-06-17-maven-track-A-m0-api.md) | 2 (A1∥A2) | 1–2 | Track 0 |
| **B** | [track-B-m1-sala-web.md](2026-06-17-maven-track-B-m1-sala-web.md) | 3 (B1∥B2→B3) | 2–3 | Gate A |
| **C** | [track-C-mx-cross-cutting.md](2026-06-17-maven-track-C-mx-cross-cutting.md) | 1 | 1–4 | — (C1/C4 desde Wave 1) |
| **D** | [track-D-m2-coa-ask.md](2026-06-17-maven-track-D-m2-coa-ask.md) | 2 (D1→D2) | 4 | Gate A+B |
| **E** | [track-E-m4-boards.md](2026-06-17-maven-track-E-m4-boards.md) | 2 (E1→E2) | 5 | Gate B |
| **F** | [track-F-m3-m5-infra.md](2026-06-17-maven-track-F-m3-m5-infra.md) | 2 (F1∥F2) | 5–6 | Gate B |
| **G** | [track-G-foundry-sp2.md](2026-06-17-maven-track-G-foundry-sp2.md) | 1 | 1–6 | Foundry SP1 ✅ |

---

## 2. Diagrama de waves (Gantt lógico)

```mermaid
gantt
  title Maven Multi-Agent Waves
  dateFormat X
  axisFormat %s

  section Wave0
  Track0 Contrato           :t0, 0, 1

  section Wave1
  TrackA1 Score+Normalize   :a1, 1, 2
  TrackC1 Palette           :c1, 1, 2
  TrackC4 Strategies        :c4, 1, 2
  TrackG1 ObjectTypes start :g1, 1, 4

  section Wave2
  TrackA2 Queue API         :a2, 2, 3
  TrackB1 Queue UI          :b1, 3, 4
  TrackB2 Inspector+Map     :b2, 3, 4
  TrackC2 Global Search     :c2, 3, 4

  section Wave3
  Gate A                    :milestone, ga, 3, 0
  TrackB3 SalaPage          :b3, 4, 5
  TrackC3 VizRenderer       :c3, 4, 5

  section Wave4
  Gate B Tracer bullet      :milestone, gb, 5, 0
  TrackD1 Ask multi-cap     :d1, 5, 6
  TrackG2 Links             :g2, 4, 6

  section Wave5
  TrackD2 COA               :d2, 6, 7
  TrackE1 Boards API        :e1, 6, 7
  TrackF1 M3 Timeline       :f1, 6, 7
  TrackF2 M5 Refresh        :f2, 6, 7

  section Wave6
  TrackE2 Pastas UI         :e2, 7, 8
  TrackG3 SP2 tests         :g3, 7, 8
```

---

## 3. Matriz de paralelismo por wave

### Wave 0 — Contrato (sequencial, 1 agente)

```
Agent-0 → Track 0 → MERGE → desbloqueia Wave 1
```

**Prompt seed para Agent-0:**
```
Implementa docs/superpowers/plans/2026-06-17-maven-track-0-contrato.md completo.
Scope: apps/api/src/maven/types.ts, contract-version.ts, index.ts, apps/web/src/types/maven.ts.
Não implementes queue, score, UI. Marca checkboxes. Commit por task.
```

---

### Wave 1 — Até 4 agentes paralelos

| Agente | Track | Prompt seed |
|--------|-------|-------------|
| Agent-A1 | A1 | `Implementa track-A-m0-api.md Task A1 (score-config, score, normalize + tests). Não toques queue.ts nem routes.` |
| Agent-C1 | C1+C4 | `Implementa track-C-mx-cross-cutting.md Task C1 e C4. Só command-actions.ts e strategies.ts.` |
| Agent-G1 | G1 start | `Implementa track-G-foundry-sp2.md Task G1 object types evento+eleito. Não toques maven/ nem links ainda.` |

**Proibido Wave 1:** Agent-A2 (queue) até A1 merge.

---

### Wave 2 — Até 5 agentes paralelos

| Agente | Track | Pré-req |
|--------|-------|---------|
| Agent-A2 | A2 queue + routes | A1 merged |
| Agent-B1 | B1 QueueList | Gate A **ou** mock API types from Track 0 |
| Agent-B2 | B2 ObjectInspector | Gate A optional (extract ObjetoPage first) |
| Agent-C2 | C2 ⌘K search | C1 merged |
| Agent-G1 | G1 rest types | continue |

**Gate A (coordenador corre):**
```bash
bun test apps/api/tests/maven-score.test.ts apps/api/tests/maven-normalize.test.ts \
  apps/api/tests/maven-queue.test.ts apps/api/tests/queue-routes.test.ts
curl -s localhost:3001/queue/summary
```

---

### Wave 3 — Sala compose

| Agente | Track |
|--------|-------|
| Agent-B3 | B3 SalaPage + routing (após B1+B2 merge) |
| Agent-C3 | C3 VizRenderer |
| Agent-G2 | G2 LinkTypes |

**Gate B — Tracer bullet:**
```
Browser: /sala → fila → click item → inspector → / redirects /sala
```

---

### Wave 4 — COA foundation

| Agente | Track |
|--------|-------|
| Agent-D1 | D1 Ask multi-cap |
| Agent-G2/G3 | continue SP2 |

---

### Wave 5 — Pastas + Infra

| Agente | Track | Paralelo? |
|--------|-------|-----------|
| Agent-D2 | D2 COA | após D1 |
| Agent-E1 | E1 boards API | ∥ F1, F2 |
| Agent-F1 | F1 M3 timeline | ∥ E1, F2 |
| Agent-F2 | F2 M5 refresh | ∥ E1, F1 |

---

### Wave 6 — Fecho

| Agente | Track |
|--------|-------|
| Agent-E2 | E2 Pastas UI |
| Agent-G3 | G3 SP2 tests + docs |

---

## 4. Ownership de ficheiros (anti-conflito)

### Ficheiros partilhados — regras

| Ficheiro | Owner primário | Outros podem |
|----------|----------------|--------------|
| `apps/api/src/app.ts` | A2 (mount /queue), E1 (+/boards) | +1 linha mount por track, coordenador merge |
| `apps/web/src/App.tsx` | B3 (routes), E2 (+/pastas) | +1 route por PR |
| `apps/web/src/api.ts` | B1 (queue fns), E2 (board fns) | secções disjoint |
| `apps/web/src/rail.ts` | B3 | E2 adds Pastas |
| `SalaPage.tsx` | B3 | D2 (+Coa btn), E2 (+save btn), F2 (+freshness) — **sequencial pós-B3** |
| `routes/queue.ts` | A2 | D2 (+coa routes), F1 (+date filters) — **F1 após A2 merge** |
| `maven/queue.ts` | A2 (core) | F1 (+date filter logic) — **F1 PR rebased on A2** |
| `command-actions.ts` | **C1** (Wave 1) | B3 **não edita** — só `rail.ts` |
| `maven/types.ts` | Track 0 only | bump `MAVEN_CONTRACT_VERSION` se mudar (**1.0.1** pós-Bugbot) |

### Zonas proibidas cruzadas

- **API agents** nunca editam `apps/web/**` (except Track 0 web types)
- **Web agents** nunca editam `apps/api/**` (except C4 strategies)
- **Track G** nunca edita `maven/**`
- **Track D1** não edita `maven/coa*`

---

## 5. Protocolo Git multi-agente

```bash
# Cada agente:
git checkout -b maven/track-<X>-<agent-id>   # ex. maven/track-A1-score

# Stage EXPLICIT paths only — NUNCA git add -A
git add apps/api/src/maven/score.ts apps/api/tests/maven-score.test.ts

# Commits atómicos por task
git commit -m "feat(maven): track-A1 scoring engine"

# Push e PR pequeno por track
git push -u origin maven/track-A1-score
```

**Ordem de merge recomendada:**
1. Track 0
2. A1 → A2 (ou A1+A2 rebase chain)
3. C1, C4, G1 (any order)
4. B1, B2 (parallel)
5. B3
6. C2, C3
7. D1 → D2
8. E1 → E2
9. F1, F2 (parallel)
10. G3

**Rebase:** Antes de B3, rebase branch onto latest main com A2+B1+B2.

---

## 6. Gates de qualidade (coordenador)

| Gate | Quando | Comandos | Bloqueia |
|------|--------|----------|----------|
| **G0** | Track 0 done | types compile | Wave 1 API |
| **GA** | A2 done | maven tests + curl /queue | Track B |
| **GB** | B3 done | browser tracer bullet | D, E, F |
| **GD** | D2 done | COA manual test | release M2 |
| **GE** | E2 done | boards manual test | release M4 |
| **GF** | F1+F2 done | ingest refresh test | release M5 |
| **GG** | G3 done | ontology 7 types | SP2 complete |

### Suite completa pré-release

```bash
# API
bun test apps/api/tests/maven-*.test.ts
bun test apps/api/tests/queue-routes.test.ts
bun test apps/api/tests/boards-routes.test.ts
bun test apps/api/tests/ask-multi-cap.test.ts
bun test apps/api/tests/ontology-*.test.ts

# Web
cd apps/web && bun test tests/maven-*.test.tsx

# Smoke
curl -s localhost:3001/queue?limit=3
curl -s localhost:3001/boards
curl -s localhost:3001/ontology
```

---

## 7. Briefs copy-paste por agente

### Agent-0 (Contrato)
```
Lê docs/superpowers/specs/2026-06-17-mountain-maven-arquitetura.md §4.
Executa docs/superpowers/plans/2026-06-17-maven-track-0-contrato.md task a task.
Output: MAVEN_CONTRACT_VERSION=1.0.0, types em API e web mirror.
```

### Agent-A1 (Score)
```
Pré-req: Track 0 merged.
Executa track-A-m0-api.md Task A1 only.
TDD: maven-score.test.ts, maven-normalize.test.ts green.
Não criar queue.ts nem routes.
```

### Agent-A2 (Queue API)
```
Pré-req: A1 merged.
Executa track-A-m0-api.md Task A2.
Mount /queue in app.ts. Integration tests with Postgres.
curl /queue/summary must work.
```

### Agent-B1 (Queue UI)
```
Pré-req: Gate GA (or stub fetch for dev).
Executa track-B-m1-sala-web.md Task B1.
Components in apps/web/src/components/maven/Queue*.tsx only.
```

### Agent-B2 (Inspector)
```
Executa track-B-m1-sala-web.md Task B2.
Extract ObjectInspector from ObjetoPage without visual regression.
SalaContextPanel with MunicipioMap + getQueueGeo().
```

### Agent-B3 (Sala)
```
Pré-req: B1+B2 merged.
Executa track-B-m1-sala-web.md Task B3.
/sala live, / redirects. Tracer bullet is your acceptance test.
```

### Agent-C (Cross-cutting)
```
Executa track-C-mx-cross-cutting.md.
Start C1+C4 in parallel with Wave 1. C2 after C1. C3 after Gate B.
Fix Sinais → /sinais in command-actions.
```

### Agent-D1 (Ask multi-cap)
```
Executa track-D-m2-coa-ask.md Task D1.
Plan.steps[] without breaking single-cap path.
Tests with mock capabilities, no live Ollama in CI.
```

### Agent-D2 (COA)
```
Pré-req: D1 merged + Gate GB.
Executa track-D-m2-coa-ask.md Task D2.
POST /queue/:id/coa → CoaPanel in Sala.
```

### Agent-E1 / E2 (Boards)
```
Executa track-E-m4-boards.md.
E1: migration 061 + API. E2: PastasPage + BoardPicker.
Never confuse with /cases judicial catalog.
```

### Agent-F1 / F2 (Timeline + Refresh)
```
Executa track-F-m3-m5-infra.md.
F1 and F2 parallel. mavenRefresh() in ingest.ts.
PoliticalScrubber in SalaContextPanel.
```

### Agent-G (Foundry SP2)
```
Executa track-G-foundry-sp2.md in parallel entire program.
Follow Foundry spec §5 SP2. Bind params, countStrategy, experimental states.
Do not touch maven/ module.
```

---

## 8. Riscos de coordenação

| Risco | Mitigação |
|-------|-----------|
| Dois agentes editam `app.ts` | Mount lines only; coordenador merge |
| B3 blocked on A2 | B1/B2 can proceed; use mock `getQueue` until GA |
| Contract drift API/web | Track 0 frozen; bump `MAVEN_CONTRACT_VERSION` |
| SP2 breaks ontology boot | G agent runs validate.ts locally before PR |
| Ollama down blocks D2 | COA UI ships with graceful error; D1 tests mock |
| ingest hook conflicts | F2 owns all ingest hooks; single PR |

---

## 9. Definição de "Done" global

- [ ] **G0–GA:** `GET /queue` production-ready
- [ ] **GB:** `/sala` tracer bullet (fila → mapa → Foundry)
- [ ] **GD:** COA num lead sanção
- [ ] **GE:** Pastas guardam snapshot + decisão
- [ ] **GF:** Ingest contratos invalida fila
- [ ] **GG:** Foundry 7 tipos na ontologia
- [ ] **MX:** ⌘K completo + VizRenderer map/network
- [ ] `docs/data-catalog.md` atualizado
- [ ] Zero regressão: `bun test apps/api` + `cd apps/web && bun test`

---

## 10. Índice de ficheiros do programa

```
docs/superpowers/
  specs/2026-06-17-mountain-maven-arquitetura.md      ← visão + análise
  plans/2026-06-17-mountain-maven-plano-completo.md   ← plano single-agent
  plans/2026-06-17-maven-orquestrador-multi-agente.md ← ESTE FICHEIRO
  plans/2026-06-17-maven-track-0-contrato.md
  plans/2026-06-17-maven-track-A-m0-api.md
  plans/2026-06-17-maven-track-B-m1-sala-web.md
  plans/2026-06-17-maven-track-C-mx-cross-cutting.md
  plans/2026-06-17-maven-track-D-m2-coa-ask.md
  plans/2026-06-17-maven-track-E-m4-boards.md
  plans/2026-06-17-maven-track-F-m3-m5-infra.md
  plans/2026-06-17-maven-track-G-foundry-sp2.md
```

**Como arrancar:** Coordenador lança **Agent-0** → após merge lança **Wave 1** (A1 + C1 + G1 em paralelo).
