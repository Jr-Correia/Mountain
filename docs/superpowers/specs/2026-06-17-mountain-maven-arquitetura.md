# Mountain Maven — Arquitetura-norte

- **Data:** 2026-06-17
- **Estado:** arquitetura aprovada (análise de código + specs irmãs concluída)
- **Âmbito:** doc de arquitetura-norte que decompõe a camada **Maven** (fusão operacional, fila de investigação, roteiros de ação) em **6 fases (M0–M5)** + dependências cruzadas com Foundry SP2/SP3 e Ask v2. Cada fase terá tasks no plano de implementação.
- **Relação com specs irmãs:**
  - [Foundry](2026-06-11-mountain-foundry-arquitetura.md) — ontologia de objetos (SP1 ✅, SP2/SP3 pendentes)
  - [Observatório](2026-06-07-observatorio-nacional-autonomo-arquitetura.md) — relate + lentes + loop (Sub-projetos 1–5 ✅)
  - [Motor Pergunta](2026-06-02-motor-pergunta-ia-design.md) — Ask single-cap ✅, multi-cap pendente
  - [Command Center](2026-06-02-mountain-os-redesign-design.md) — `/` parcial ✅, evolui para **Sala**

---

## 0. Visão

> Adaptar a lógica do **Palantir Maven Smart System** ao Mountain: **fundir fontes dispersas num quadro operacional único**, **priorizar pistas de investigação**, **sugerir linhas de ação verificáveis**, com **supervisão humana** e **pista ≠ veredicto**.

Maven militar = sensores → COP → targeting → COA → strike.  
**Mountain Maven** = fontes públicas → **Sala** → **fila unificada** → **roteiro de investigação** → **decisão humana** (guardar/descartar/aprofundar).

---

## 1. Análise do estado atual (grounding verificado 2026-06-17)

### 1.1 O que já existe e funciona

| Capacidade Maven | Implementação Mountain | Ficheiros / rotas |
|------------------|------------------------|-------------------|
| Fusão multi-fonte | Ingestão ~30 conectores + Postgres | `apps/api/src/ingest*.ts`, `GET /ingest/status` |
| Deteção de anomalias | 17 detetores (10 core + 7 extra) | `analysis/signals.ts`, `signals-extra.ts`, `GET /signals` |
| Cruzamentos prováveis | 8 `mv_lead_*` + juiz-IA | `analysis/leads.ts`, `judge-leads.ts`, `GET /leads` |
| Correlação estatística | `relate(x,y)` + loop descobertas | `analysis/relate.ts`, `loop-run.ts`, `GET /relate`, `/discoveries` |
| Ontologia consultável | Foundry SP1 (3 tipos, 3 links) | `ontology/`, `GET /ontology`, `/objects/*` |
| IA com guardas | Ask: planner → executor → narrador | `ask/`, `POST /ask`, 7 capacidades |
| Contexto político | `whoGoverned`, timeline | `analysis/power.ts`, `GET /power/*` |
| Visualização | Rede (G6/Sigma), mapas (deck.gl), timeline | `GraphPage`, `RiskMap`, `HistoricoPage` |
| Centro parcial | Command Center `/` | `CommandCenterPage.tsx` — KPIs + 7 sinais + rede preview |

**Conclusão:** ~80% da **infra de dados** Maven já existe. Falta a **camada de fusão operacional** que junta tudo num fluxo contínuo.

### 1.2 Fragmentação (o problema Maven resolve)

Hoje o investigador salta entre **12+ páginas** sem fila unificada:

| Página | Rota | Dados |
|--------|------|-------|
| Centro de Comando | `/` | sinais alto (7), rede preview |
| Sinais | `/sinais` | lista completa sinais |
| Leads | `/leads` | cruzamentos internacionais |
| Descobertas | `/descobertas` | loop estatístico |
| Rede | `/rede` | grafo entidade↔entidade |
| Entidade | `/entidades/:id` | dossier + ego + timeline contratos |
| Foundry | `/objeto/:type/:id` | ontologia genérica |
| Bancada | `/bancada` | análise multi-série |
| Perguntar | `/perguntar` | Ask ad-hoc |
| Lentes | `/lentes` | KPIs por audiência |
| Situação | `/situacao` | globe eventos |
| Casos | `/casos` | catálogo judicial P6 (≠ pastas de investigação) |

**Gaps UX confirmados:**
- `SearchBar.tsx` — global search implementado, **órfão** (não ligado ao ⌘K)
- `CommandPalette` — navegação estática incompleta vs `rail.ts`
- `VizRenderer` — `map`/`network` no Ask caem em JSON `<pre>`
- Leads **não aparecem** no Centro de Comando
- Descobertas **não aparecem** na fila operacional
- `nsInvalidate("obj")` — infra pronta, **nunca chamada** pós-ingestão

### 1.3 O que está planeado mas não implementado

| Item | Spec | Bloqueia Maven? |
|------|------|-----------------|
| Foundry SP2 (Evento, Eleito, Sanção, Indicador) | Foundry §5.1 | **Sim** — COA precisa de links prováveis na ontologia |
| Foundry SP3 (objsets, aggregate router) | Foundry §8 | **Parcial** — pivots "abrir conjunto" na Sala |
| Ask multi-cap | Motor Pergunta §6 | **Sim** — COA = 2–3 capacidades encadeadas |
| Pessoa canónica (Foundry v2) | Foundry D3 | Não para v1 — Eleito grão=mandato basta |
| Loop com LLM | Observatório | Não para v1 — descobertas estatísticas entram na fila |

### 1.4 Distinção crítica: `cases` ≠ pastas de investigação

- **`cases` (P6):** catálogo de **processos judiciais públicos** (`GET /cases`) — registo histórico, ética processual.
- **`investigation_boards` (Maven M4):** **pastas de trabalho** do utilizador — itens da fila guardados, notas, decisões (descartado/aprofundar/exportar).

Nunca misturar. Um board pode **referenciar** um `case` P6 como fonte, mas são domínios separados.

### 1.5 Volumetria relevante para performance da fila

| Fonte | Volume | Notas |
|-------|--------|-------|
| Sinais | ~dezenas–centenas (detetores on-the-fly, cache 24h) | Agregável em memória |
| Leads | 8 kinds × max 500/kind | ~4000 max, MV-backed |
| Descobertas | `hypothesis_pairs` filtradas BH-FDR | Centenas–milhares |
| Entidades | 207k | Nunca listar live na fila |
| Contratos | 2,17M | Só via deep-link |

**Regra:** fila = **top-N pré-computado** (default 200), score em TS, cache `ANALYSIS_TTL` com invalidação geracional `nsInvalidate("queue")`.

---

## 2. Princípios inegociáveis (herdados + Maven)

1. **Pista ≠ veredicto** — fila diz "merece olhar"; COA diz "verificar X"; nunca "é corrupto".
2. **Código prioriza; LLM explica** — score, ranking, detetores = TS determinístico; LLM só narra COAs.
3. **Fontes sempre** — cada item da fila traz `sources[]` auditáveis (contratos, MV, URL externa).
4. **Humano no loop** — boards com decisão explícita; nada auto-publicável.
5. **Reutilizar antes de construir** — `getSignals`, `getLeads`, `listDiscoveries`, Foundry resolvers, Ask capabilities; **zero SQL de relação fora do registry**.
6. **Gramática de confiança** — EXATO / DERIVADO / PROVÁVEL visível na Sala (herda Foundry §7).
7. **Counts nunca live na fila** — scores usam campos pré-computados (`exposure`, `score`, `severity`).

---

## 3. Decisões (registo)

| # | Decisão | Escolha |
|---|---------|---------|
| D1 | Nome da camada | **`maven/`** no API; UI **Sala** (`/sala`) |
| D2 | Relação com `/` | **`/sala` é a COP**; `/` redirecciona para `/sala` (301) ou evolui in-place — **implementação: evoluir `CommandCenterPage` → `SalaPage` in-place em `/sala`, `/` redirect** |
| D3 | Modelo de fila | **`QueueItem` unificado** — union tipada de Signal + Lead + Discovery (+ futuro: alertas ingest) |
| D4 | Scoring | **Determinístico, ponderado, configurável em código** — ver §4.2 |
| D5 | COA | **Ask multi-cap v2** — planner devolve `PlanStep[]`; executor encadeia; narrador resume roteiro |
| D6 | Pastas | **`investigation_boards`** — novo domínio; não tocar em `cases` P6 |
| D7 | Refresh | **`maven/refresh.ts`** chamado pós-ingestão relevante + `nsInvalidate("queue")` + `nsInvalidate("obj")` |
| D8 | Mapa na Sala | **Reutilizar `MunicipioMap` / agregação geo** — contratos por geocod via `mv_series_contracts_muni`, não mapa militar |
| D9 | Timeline político | **`powerTimelineCached`** no painel lateral — já existe em `power.ts` |
| D10 | Foundry na Sala | **Painel objeto = Foundry detail embed** — reutilizar `ObjetoPage` slots ou componente `ObjectInspector` extraído |
| D11 | COA discovery | **`relate()` directo em coa.ts**, não capability Ask (até `relate_series` opcional) |
| D12 | Boards auth | **v1 sem auth** (dev solo); **gate obrigatório** antes de deploy público — ver §8 risk register |

---

## 4. Arquitetura

### 4.1 Camadas

```
┌─────────────────────────────────────────────────────────────────┐
│  SALA (/sala)                                                    │
│  ┌──────────┬─────────────────────┬──────────────────────────┐  │
│  │ Fila     │ Mapa / Timeline     │ Inspector (Foundry embed) │  │
│  │ ranked   │ contexto geo+polít. │ links + sinais + COA btn │  │
│  └──────────┴─────────────────────┴──────────────────────────┘  │
└────────────────────────────┬────────────────────────────────────┘
                             │
┌────────────────────────────▼────────────────────────────────────┐
│  MAVEN CORE — apps/api/src/maven/                                │
│  types.ts      QueueItem, QueueScore, CoaPlan, Board              │
│  normalize.ts  Signal/Lead/Discovery → QueueItem                  │
│  score.ts      ranking determinístico                             │
│  queue.ts      getQueue(), getQueueItem(id)                       │
│  coa.ts        buildCoa(item) → Ask multi-cap                     │
│  boards.ts     CRUD investigation_boards                          │
│  refresh.ts    onIngestComplete(source) → invalidate              │
└────────────────────────────┬────────────────────────────────────┘
                             │
     ┌───────────────────────┼───────────────────────┐
     ▼                       ▼                       ▼
  signals.ts            leads.ts              loop-run / discoveries
  foundry/ontology      ask/ (multi-cap)      power.ts
```

### 4.2 Scoring (determinístico)

```ts
interface QueueScoreBreakdown {
  base: number;        // score nativo do item (signal.score, lead.score, discovery strength)
  severity: number;    // alto=30, medio=15, baixo=0
  exposure: number;    // log10(eur+1) *wan 20 (leads/signals com valor)
  recency: number;     // 0–10 decay por idade (contratos recentes, lead refresh)
  confidence: number;  // EXATO=20, DERIVADO=10, PROVÁVEL=5; verdict provável +10, coincidência -15
  kind: number;        // peso por tipo: sancao=25, fracionamento=20, discovery q<0.01=15, …
}
// scoreFinal = sum(breakdown), cap 100, sort DESC
```

Config em `maven/score-config.ts` — testável, sem ML.

### 4.3 QueueItem (union tipada)

```ts
type QueueItemKind = "signal" | "lead" | "discovery";

interface QueueItem {
  id: string;              // "signal:fracionamento:abc" | "lead:sancao:123" | "discovery:pair:xyz"
  kind: QueueItemKind;
  score: number;
  scoreBreakdown: QueueScoreBreakdown;
  severity: "alto" | "medio" | "baixo";
  title: string;
  summary: string;
  // Âncora para drill-down (pelo menos uma)
  entityNif?: string;
  entityId?: string;
  authority?: string;
  contractor?: string;
  geocod?: string;
  // Foundry pivot
  foundryType?: string;
  foundryId?: string;
  // Metadados
  confidenceKind?: "exato" | "derivado" | "provavel";
  verdict?: string | null;
  sources: Source[];       // reutiliza ask/types Source
  payload?: Signal | Lead | DiscoveryRowLite;  // raw para COA; opcional em listagens
  payloadKind: string;
}
```

### 4.4 COA (Courses of Investigation)

Para cada `QueueItem`, `POST /queue/:id/coa`:

1. **Template por kind** (código, não LLM adivinha) — só `capabilityId` registados em `ask/runtime.ts` **ou** passo directo `relate()`:
   - `signal:fracionamento` → `sinais` + `redes_decisor_beneficiario` + deep-link Foundry ego
   - `lead:sancao` → `sinais` (filtro entidade/NIF) + `quem_governava` + link Foundry sanção (SP2)
   - `discovery:*` → **`coa.ts` chama `relate(x_id,y_id)` directamente** (não Ask — `relate` não está no registry; capability `relate_series` é stretch M2 opcional)
2. **Planner v2** recebe template + item → valida params
3. **Executor v2** corre steps sequencialmente; acumula `sources` + `viz`
4. **Narrador** → roteiro markdown com links `/objeto/…`, `/rede?focus=…`

Output: `CoaResult { steps[], narrative, sources[], suggestedLinks[] }`

### 4.5 Investigation boards (M4)

```sql
-- migration 061_investigation_boards.sql
CREATE TABLE investigation_boards (
  id text PRIMARY KEY,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'open',  -- open|archived
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE investigation_board_items (
  board_id text REFERENCES investigation_boards(id) ON DELETE CASCADE,
  queue_item_id text NOT NULL,
  snapshot jsonb NOT NULL,              -- QueueItem congelado no momento do save
  note text,
  decision text,                        -- null|reviewing|deeper|dismissed|exported
  decided_at timestamptz,
  PRIMARY KEY (board_id, queue_item_id)
);
CREATE TABLE investigation_board_events (
  id bigserial PRIMARY KEY,
  board_id text NOT NULL,
  event_type text NOT NULL,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

### 4.6 Refresh pipeline (M5)

```
ingest.ts (e variantes) ──sucesso──► refreshMatViews()
                                  ──► cacheInvalidateAll()     [existente]
                                  ──► mavenRefresh(source)     [NOVO]
                                        ├─ nsInvalidate("queue")
                                        ├─ nsInvalidate("obj")  [se entidades/contratos]
                                        └─ se leads-affecting: schedule refreshLeadMatViews (async)
```

Fontes que disparam refresh Maven:

| Source ingest | Invalida queue | Invalida obj |
|---------------|----------------|--------------|
| contracts | ✅ | ✅ |
| entities | ✅ | ✅ |
| sanctions, GLEIF, TED, … | ✅ (leads) | — |
| elected_officials | ✅ | ✅ (SP2) |
| loop:discovery | ✅ | — |

---

## 5. API nova

| Método | Path | Fase |
|--------|------|------|
| GET | `/queue` | M0 — `{ items[], meta:{ total, truncated, refreshedAt } }` |
| GET | `/queue/:id` | M0 |
| GET | `/queue/summary` | M0 — counts por kind/severity |
| POST | `/queue/:id/coa` | M2 — async job (reutiliza ask_jobs ou `coa_jobs`) |
| GET | `/boards` | M4 |
| POST | `/boards` | M4 |
| GET | `/boards/:id` | M4 |
| POST | `/boards/:id/items` | M4 — body `{ queueItemId, note? }` |
| PATCH | `/boards/:id/items/:qid` | M4 — `{ decision, note? }` |
| DELETE | `/boards/:id/items/:qid` | M4 |

Montar em `app.ts`: `app.route("/queue", queue)`, `app.route("/boards", boards)`.

---

## 6. UI — Sala (`/sala`)

Layout **3 colunas** (responsive: fila | main | inspector):

| Zona | Componentes reutilizados | Novo |
|------|--------------------------|------|
| Esquerda — Fila | `SignalRow`, severity badges | `QueueList` com filtros kind/severity |
| Centro — Contexto | `MunicipioMap` ou `RiskMap`, `TimeScrubber` slim | `SalaContextPanel` — mapa+timeline político |
| Direita — Inspector | Extrair de `ObjetoPage` → `ObjectInspector` | `CoaPanel`, botão "Guardar no board" |
| Topo | `PageHead`, KPIs de `buildKpis` | `queue/summary` KPIs |

Interacções Maven:
- Clicar fila → carrega inspector (Foundry se NIF/geocod; senão resumo + sources)
- Clicar mapa → filtra fila por geocod
- Scrubber timeline → `whoGoverned(date)` no painel + filtro temporal na fila
- "Gerar roteiro" → COA async → painel roteiro
- "Guardar" → modal escolher/criar board

---

## 7. Ordem de construção e dependências

```
Foundry SP1 ✅
     │
     ▼
   M0 Queue API ──────────────────────────────┐
     │                                        │
     ├─► M1 Sala UI                          │
     │                                        │
Foundry SP2 (paralelo) ──► enriquece inspector│
     │                                        │
Ask multi-cap v2 ──► M2 COA ◄────────────────┤
     │                                        │
power.ts ✅ ──► M3 Timeline na Sala ◄────────┤
     │                                        │
     └─► M4 Boards ◄─────────────────────────┤
               │                              │
               └─► M5 Refresh ◄───────────────┘
Foundry SP3 (paralelo) ──► pivots "abrir conjunto" na Sala (pós-M1)
```

**Tracer bullet:** M0 + M1 — fila unificada + Sala navegável com drill-down Foundry em <2s.

---

## 8. Risk register

| Risco | Sev. | Mitigação |
|-------|------|-----------|
| Fila demasiado grande / lenta | média | top-N cap; cache geracional; score pré-computado |
| Score opaco / gaming | média | breakdown exposto na UI; config testada |
| COA inventa factos | **alta** | multi-cap só capabilities registadas; narrador com `numbersConsistent` |
| Confundir boards com cases P6 | **alta** | nomes distintos; UI "Pastas" vs "Casos judiciais" |
| Boards sem auth em deploy público | **alta** | Gate D12: auth obrigatório antes de expor; v1 local-only |
| Duplicar Command Center + Sala | baixa | redirect `/` → `/sala`; deprecate label "Centro de Comando" |
| SP2 atrasa M1 | média | M1 funciona com SP1; inspector enriquece quando SP2 chega |
| Refresh over-invalidation | baixa | namespaces separados; só fontes relevantes |

---

## 9. Fora de âmbito (v1 Maven)

- Automatização n8n para fila (fica ingest/alertas de fundo)
- Loop LLM-aberto no COA
- Pessoa canónica Foundry v2
- Mobile-native Sala
- Export PDF de boards (v2)

---

## 10. Proveniência

Análise grounded em auditoria do codebase 2026-06-17: API (~90 rotas), web (28 rotas), Foundry SP1 ✅, Observatório Sub1–5 ✅, gaps UX (SearchBar órfão, VizRenderer parcial, palette incompleta).
