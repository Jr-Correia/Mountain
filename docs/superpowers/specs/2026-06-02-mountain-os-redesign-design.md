# Mountain OS — Redesign visual tipo-sistema (Palantir-style) — Design

**Data:** 2026-06-02
**Estado:** aprovado em brainstorming ("sim confirmo, avança"), a aguardar revisão do spec
**Âmbito:** camada de **apresentação** (React/Vite/Tailwind) + 1 endpoint de stats novo.
Sem mudança de stack, servidor ou infraestrutura.

---

## 1. Contexto e objetivo

A Mountain tem backend rico e rápido (2,17M contratos, 207k entidades, 78k aditamentos,
235k anúncios, ~25 rotas, 16 detetores de sinais, cache Redis quente) e um frontend
funcional com **paleta dark "investigative terminal" já definida** (`index.css`:
ink `#0a0c10`, gold `#d8a64a`, flag `#e5575b`, teal `#4ec5b8`, IBM Plex Mono/Sans,
Fraunces display). Mas a interface **não comunica que é um sistema de inteligência** —
parece um conjunto de páginas de dashboard, com nav horizontal de 13 separadores.

O objetivo: fazer a Mountain **parecer e funcionar como um sistema** ao estilo Palantir
Gotham/Foundry — consola de missão, workspace de investigação com *drill-down*, e prova
visível de cobertura de dados. Tudo por cima do backend existente.

### O problema que isto NÃO é (correção factual fixada no brainstorming)
- **Não é** falta de dados nem de capacidade. Os 2,17M contratos **estão todos
  carregados**; as vistas resumem/paginam **por design** (nenhum sistema despeja 2M de
  nós num ecrã — mostra top-N + drill-down). O Postgres aguenta; o Redis são ~9MB.
- **Não é** preciso mudar infra/servidor/stack. O *bottleneck* percebido é de
  **apresentação/UX**, e resolve-se na camada React. A peça que mata a sensação de
  "não aparece tudo" é o **Painel de Estado/Cobertura** (§9), não mais hardware.

---

## 2. Decisões fixadas (do brainstorming)

| Decisão | Escolha |
|---|---|
| Direção visual | Palantir Gotham/Foundry — consola escura, densa, mono, com chrome de sistema |
| Âmbito | **"Faz tudo"** — linguagem visual + Command Center + Workspace de investigação |
| Sensação de "não aparece tudo" | Resolver com **Painel de Estado/Cobertura** dentro do sistema |
| Stack/infra | **Sem alterações** — só camada de apresentação + 1 endpoint de stats |
| Base de design | Reusar tokens existentes (paleta/tipografia já servem); criar **chrome + componentes** |
| Faseamento | A (design system + chrome) → B (Command Center) → C (Investigação) → D (Cobertura) |
| Referência visual | 4 concepts gerados no Higgsfield (2× command-center, 2× link-analysis) |

---

## 3. O que já existe vs o que falta (honestidade de base)

**Já existe e reusa-se:**
- Tokens de cor/tipografia (`index.css` `@theme`), atmosfera (glow radial + grão).
- 15 rotas / páginas (Sinais `/`, Situação, Sociedade, Rede 3D `/rede`, Explorar,
  Entidades + detalhe, Estratégias, Panorama, Histórico, Casos, Integridade, Comparar,
  Fontes), `Header` com `SearchBar`, `lazy` da vista 3D.
- Componentes: `KpiCards`, `ChartCard`, `ContractTable`, `SignalCard`, `EventGlobe`,
  `EventMap`, `TimeScrubber`, `PowerBar`, `HazardHeatStrip`, `Skeleton`.
- Endpoints para tudo o que as superfícies precisam (`/graph`, `/signals`, `/risk-map`,
  `/overview`, `/sources-health`, ego-network, etc.).

**Falta (o trabalho deste spec):**
1. **Chrome de sistema** — nav horizontal de 13 tabs → **rail lateral de ícones** +
   **barra de comando** com **⌘K command palette** (a `SearchBar` evolui para "saltar
   para entidade/contrato/ação").
2. **Linguagem de componentes densa** — `Module` (painel com header + ticks de canto),
   `StatusLED`, `SignalPill`, `DataTable` denso, `MetricReadout` — para o look "consola".
3. **Command Center** — landing tipo ecrã de missão (hoje `/` é só "Sinais").
4. **Workspace de Investigação** — `EntityDetailPage` evolui para cockpit (dossier +
   grafo + timeline + evidências).
5. **Painel de Estado/Cobertura** — não existe; consolida/eleva Estratégias + Fontes.

---

## 4. Sistema de design "Mountain OS"

Os tokens de cor/tipo **mantêm-se** (já são bons). Acrescenta-se semântica e densidade:

**Cor (semântica explícita, mapeada aos tokens existentes):**
- Fundo `ink #0a0c10`, painéis `surface #14181f` / `surface-2 #1a1f28`, hairlines
  `line #262c38` / `line-soft #1e242e`.
- `gold #d8a64a` = marca / foco / seleção. `flag #e5575b` = severidade ALTO.
- **Novo token** `--color-amber: #e0a23a` = severidade MÉDIO (hoje só há gold/flag).
- `teal #4ec5b8` = ligações/info. **Novo** `--color-ok: #4a9d6b` = saudável/OK (LEDs).
- `text #ecebe6`, `muted #9aa2b1`, `faint #5f6675`.

**Tipografia:** mono (`IBM Plex Mono`) para **dados/labels/IDs/números** (com `.tnum`);
sans (`IBM Plex Sans`) para texto corrido; `Fraunces` só para títulos de marca. Rótulos
de módulo em `UPPERCASE` + `tracking` largo + tamanho pequeno (a "etiqueta de consola").

**Densidade & chrome:** espaçamentos compactos, hairlines em vez de sombras, **ticks de
canto** nos módulos (4 cantos a `gold/30`), grelha de fundo fina opcional, animação
`rise` já existente para entrada de painéis.

---

## 5. Chrome / layout (a maior mudança estrutural)

**`AppShell`** (novo) — substitui o layout atual de `Header` por página:

```
┌──────────────────────────────────────────────────────────────────┐
│  TOPBAR: Mountain•  │  ⌘K pesquisar/saltar…   │  estado ● ● ●  (LEDs)│
├──┬───────────────────────────────────────────────────────────────┤
│R │                                                                 │
│A │                    < conteúdo da rota >                         │
│I │                                                                 │
│L │                                                                 │
└──┴───────────────────────────────────────────────────────────────┘
```

- **Rail lateral** (ícones + tooltip, colapsável) agrupa as 15 rotas em módulos:
  **Centro** (Command Center), **Investigar** (Entidades/Rede/Explorar),
  **Análise** (Situação/Sociedade/Panorama/Histórico), **Dossiers**
  (Casos/Integridade/Comparar), **Estado** (Cobertura/Fontes/Estratégias).
  *Só reorganiza navegação — não funde páginas.*
- **Topbar** com **⌘K command palette** (evolução da `SearchBar`): pesquisa entidades/
  contratos via `/search` e oferece **ações** ("ir para Rede", "abrir Cobertura").
  Atalho de teclado global. Mantém a pesquisa por texto que já existe.
- **LEDs de estado** na topbar (verde/âmbar/vermelho): API viva, cache quente, último
  ingest — leitura rápida de saúde, liga ao Painel de Estado (§9).

---

## 6. Componentes reutilizáveis (novos, em `components/system/`)

| Componente | Papel |
|---|---|
| `Module` | painel base: header UPPERCASE + ações + ticks de canto + slot de conteúdo |
| `MetricReadout` / `KpiTile` | número grande mono + label + delta/sparkline (evolui `KpiCards`) |
| `SignalPill` | etiqueta de severidade ALTO/MÉDIO/BAIXO (cores §4) — usada em feed/dossier |
| `StatusLED` | ponto de estado (ok/aviso/erro) + label, para topbar e Cobertura |
| `DataTable` | tabela densa mono, zebra subtil, header fixo (refina `ContractTable`) |
| `Timeline` | scrubber temporal reutilizável (generaliza `TimeScrubber`) |
| `CommandPalette` | overlay ⌘K (pesquisa + ações) |
| `RailNav` | rail lateral de navegação por módulos |

Princípio: as páginas passam a **compor `Module`s**; o visual "sistema" vem de toda a
gente usar a mesma moldura.

---

## 7. Superfície 1 — Command Center (landing `/`)  [Concept A]

Ecrã de missão. Substitui a atual landing "Sinais" (que passa a módulo / rota própria):

- **Topo:** fila de `KpiTile` vivos — `2.17M CONTRATOS · 48 MIL M€ · 207k ENTIDADES ·
  N SINAIS` (de `/overview`).
- **Centro:** rede 3D resumida (reusa `GraphPage`, top-N, `lazy`), nós de risco a vermelho.
- **Direita:** **feed de alertas** (de `/signals`, ordenado por score) — cada item é
  `SignalPill` + entidade + valor, clicável → Workspace de Investigação.
- **Baixo:** mapa de Portugal com heatmap de risco (reusa `EventGlobe`/`/risk-map`).
- **Rodapé:** tira de **estado do sistema** (LEDs + contagens) → liga a `/cobertura`.

## 8. Superfície 2 — Workspace de Investigação (`/investigar/:id`)  [Concept B]

`EntityDetailPage` evolui para cockpit de analista (mantém a rota `/entidades/:id` como
alias/redirect):

- **Rail esquerdo — dossier:** nome, NIF, totais, tags de sinais (`SignalPill`),
  ligações principais. (reusa dados de entidade + `getEntitySignals`.)
- **Centro — grafo de ligações ego-network** (reusa `getNetworkEgo`/`graph:explore`):
  clicar num nó re-centra a investigação (drill-down).
- **Baixo — `Timeline` scrubber** (período dos contratos da entidade) que filtra o grafo.
- **Direita — evidências:** contratos/aditamentos/anúncios do nó focado (`DataTable`),
  cada linha → `/contratos/:id`.

## 9. Superfície 3 — Estado / Cobertura (`/cobertura`)  [resposta à Q2]

Prova visível de que **está tudo lá** (mata a sensação de "não aparece tudo"):

- Contagens vivas por tabela (contratos/entidades/aditamentos/anúncios).
- **Cobertura por ano** — barra 2008→2026 com volume por ano (de uma query de stats).
- **Último ingest por fonte** + estado (reusa `/sources-health`), `StatusLED` por fonte.
- Frescura das materialized views, hit-rate/estado da cache, último `warm`.
- Consolida e eleva o que hoje está disperso em **Estratégias** e **Fontes**.

**Backend:** 1 endpoint novo `GET /coverage` (stats agregadas: contagens, min/max datas,
contagem por ano, estado das MV) — barato, cacheável. Decidir reuso vs novo no plano.

---

## 10. Reuso — mapa do existente → novo

| Existente | Vai para |
|---|---|
| `Header`/nav horizontal | `AppShell` (topbar + `RailNav`) |
| `SearchBar` | `CommandPalette` (⌘K), mantém pesquisa de texto |
| `InsightsPage` ("Sinais") | feed de alertas dentro do Command Center + rota própria |
| `GraphPage` (3D) | módulo central do Command Center (continua `lazy`) |
| `EntityDetailPage` | Workspace de Investigação |
| `KpiCards` | `KpiTile`/`MetricReadout` |
| `ContractTable` | `DataTable` |
| `TimeScrubber` | `Timeline` |
| `EventGlobe`/`/risk-map` | mapa de risco do Command Center |
| `FontesPage` + `EstrategiasPage` | Painel de Estado/Cobertura |

---

## 11. Faseamento (entregável e navegável a cada passo)

- **Fase A — Design system + chrome.** Tokens novos (`amber`, `ok`), `components/system/`
  (`Module`, `StatusLED`, `SignalPill`, `MetricReadout`, `DataTable`, `Timeline`),
  `AppShell` + `RailNav` + `CommandPalette` (⌘K). Migrar todas as páginas atuais para o
  shell. **Maior salto de "sistema" por menos esforço; nada de lógica nova.**
- **Fase B — Command Center** (landing `/`, reusa graph/signals/overview/risk-map).
- **Fase C — Workspace de Investigação** (evolui `EntityDetailPage` + ego-network + timeline).
- **Fase D — Estado/Cobertura** (`/cobertura` + endpoint `GET /coverage`; consolida
  Fontes/Estratégias).

Cada fase fecha com a app a correr e verificável no browser (preview_eval; a 3D não tira
screenshot — limitação conhecida do ambiente).

---

## 12. Acessibilidade, performance e não-regressão

- Manter contraste AA no tema escuro (texto `#ecebe6` sobre `#0a0c10` passa folgado).
- ⌘K e rail navegáveis por teclado; `aria-label` nos ícones do rail.
- Não regredir performance: 3D continua `lazy`; listas continuam paginadas/top-N;
  o Command Center usa os endpoints **já cacheados** (sem novas queries pesadas no 1º paint).
- `GET /coverage` tem de ser barato (contagens via `reltuples`/agregados) e cacheado.

## 13. Testes / verificação

- Componentes `system/` — testes de render/estado simples (Vitest/RTL se existir; senão
  smoke via preview_eval).
- `GET /coverage` — teste de rota (bun test, DB de teste isolada): devolve contagens e
  cobertura por ano coerentes com o fixture.
- Verificação manual por fase no browser (preview_eval): rail navega, ⌘K abre e salta,
  Command Center pinta KPIs + feed + mapa, Workspace faz drill-down, Cobertura mostra estado.

## 14. Estrutura de ficheiros

```
apps/web/src/
  components/system/
    AppShell.tsx  RailNav.tsx  CommandPalette.tsx
    Module.tsx  StatusLED.tsx  SignalPill.tsx  MetricReadout.tsx
    DataTable.tsx  Timeline.tsx
  pages/
    CommandCenterPage.tsx        # nova landing (/)
    InvestigarPage.tsx           # workspace (/investigar/:id; alias de /entidades/:id)
    CoberturaPage.tsx            # estado/cobertura (/cobertura)
  index.css                      # + tokens amber/ok, classes de chrome (ticks, grelha)
apps/api/src/
  routes/coverage.ts             # GET /coverage (Fase D)
  analysis/coverage.ts           # stats agregadas (contagens, por ano, MV/cache)
```

## 15. Fora de âmbito (YAGNI nesta iteração)

- Mudança de stack/infra/servidor (explicitamente excluída — não é o problema).
- Re-skin do motor "Perguntar aos Dados" (tem o seu próprio spec; herdará o design system).
- Temas claros / multi-tema (só dark).
- Novas fontes de dados (este spec é só apresentação + 1 endpoint de stats).
- Renderização de >top-N nós no grafo (continua top-N + drill-down, por design).
