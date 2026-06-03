# Mountain OS — Redesign "Consola de Inteligência" (port do estilo TugaTir)

**Data:** 2026-06-03
**Estado:** desenho aprovado (aguarda revisão do spec → plano)

## Objetivo

Adotar **integralmente** o estilo da maqueta de referência (`C:\Users\jrafa\Downloads\TugaTir\mountain` — um protótipo HTML/JSX que é, na prática, uma maqueta de alta-fidelidade da própria Mountain). O resultado é reconstruir a app real (React 18 + Vite + Tailwind v4 + TypeScript + react-router; API Bun/Hono/Postgres/Redis) com esse sistema visual de "consola de inteligência", **preservando** a Rede 3D (three.js) e o mapa deck.gl por distrito, e **adicionando** a rede 2D (canvas) e o cartograma de mosaicos como alternativas.

### Decisões do utilizador (registadas no brainstorming)

1. **Identidade:** adoção **total** — acento ciano + moldura completa de consola (classbar, relógio Zulu, boot, statusbar, painel de Tweaks, scanlines).
2. **Rede & Mapa:** **manter** Rede 3D (three.js) e mapa deck.gl como *default*; **adicionar** rede 2D (canvas) e cartograma como vistas alternativas (toggle).
3. **Âmbito:** **tudo de uma vez** — as 19 vistas + moldura + sistema de design.

### Não-objetivos (YAGNI)

- Não abandonar o **react-router** nem o deep-linking (a referência usa `setView` single-page; nós mantemos rotas).
- Não introduzir dados fictícios em produção. **API real + estados vazios honestos** onde os dados forem esparsos (ética "cobertura honesta").
- Não reescrever o backend. Esta é uma intervenção de **frontend** (com, no máximo, um endpoint agregador novo se faltar — ver §8).
- Não remover já a Rede 3D nem o deck.gl.

## Abordagem técnica (escolhida: A)

**A) Port da camada CSS + biblioteca de componentes TSX.**
A maqueta é um sistema de design completo em `styles.css`. Portamos os tokens (`oklch`, densidade, fontes) e as classes estruturais (`.app.mtn`, `.nav`, `.panel`, `.kpi`, `.dt`, `.cartogram`, `.meter`, `.hbar`, boot, classbar, statusbar, tweaks) para o `index.css`, e recriamos o `ui.jsx` como **biblioteca TSX tipada**. O Tailwind v4 mantém-se para layout pontual.

Rejeitadas: **(B)** traduzir tudo para utilitários Tailwind (muito trabalho de tradução, risco de deriva face ao look aprovado); **(C)** copiar o shell single-page da referência (regressão de routing/deep-linking).

## Sistema de design (camada CSS)

Portar para `apps/web/src/index.css` (coexistindo com o `@theme` atual do Tailwind):

- **Tokens `oklch`** (superfícies azul-cinza frias): `--bg`, `--bg-deep`, `--panel`, `--panel-2`, `--panel-hi`, `--line`, `--line-soft`; texto `--ink`..`--ink-4`.
- **Acento + semânticos:** `--accent` (ciano, *tweakable*), `--accent-dim`, `--friendly`, `--neutral`, `--unknown`, `--watch`, `--hostile`, `--good`.
- **Densidade:** `[data-density="compact|regular|comfy"]` → `--fs`, `--row-h`, `--gap`.
- **Fontes:** IBM Plex Sans (UI) + IBM Plex Mono (dados). Já carregadas no projeto.
- **Mapeamento de nomes:** a app atual usa `--color-gold`/`--color-flag`/`--color-ok`/`text-faint`/`bg-surface`. Decisão: o **novo** sistema (`--accent`, `--ink-*`, `--panel*`) torna-se a fonte de verdade; mantemos *alias* dos nomes Tailwind antigos a apontar para os novos tokens durante a migração, para não partir páginas ainda não convertidas (mas como o âmbito é "tudo de uma vez", os alias são temporários e removidos no fim).

## Moldura (shell) — novo `AppShell`

Substitui o `flex` atual por uma grelha `.app.mtn` (`grid-template-areas: class / top / rail main / status`). Componentes:

- **Classbar** (topo): `DADOS PÚBLICOS · FONTES OFICIAIS // PROTÓTIPO — DADOS REAIS // MOUNTAIN OS · CÉLULA DE INTEGRIDADE`. (Texto "PROTÓTIPO" mantém-se enquanto a cobertura não estiver completa.)
- **Topbar:** marca (MOUNTAIN OS, clicável → Comando) · relógio Zulu UTC (atualiza 1/s) · KPIs vivos (contratos / entidades / sinais·alto / fontes) lidos de `/coverage` · LEDs `API/CACHE/DADOS` (reaproveitar o estado de `/coverage` que já alimenta os LEDs no `Header` atual) · crachá de operador (`ANALISTA · CLR-3`).
- **Nav agrupada** (evolução do `RailNav`): grupos **Centro / Investigar / Análise / Dossiers / Estado**, com **pesquisa** ("ir para…"), **ícones** (port dos `MICONS`) e **badges** (ex.: nº de sinais de severidade alta). Continua a usar `<NavLink>`/rotas reais e marca o ativo por rota.
- **Statusbar** (baixo): `SISTEMA NOMINAL` · `INGESTÃO {há…}` · `FILA {n} jobs` · `SEM DATA {n}` · `MÓDULO {vista}` · `UPTIME {%}`. Dados de `/coverage` (+ um campo de fila se disponível; senão omitir honestamente).
- **Boot overlay** animado (sequência de linhas + barra), dispensável por `?noboot`, com persistência "já arrancou nesta sessão" em `sessionStorage`.
- **Painel de Tweaks** (flutuante): acento (paleta incl. ciano + dourado), densidade (compact/regular/comfy), scanlines (on/off). Estado em **contexto React + `localStorage`**; aplica `--accent` e `data-density` no `<html>`; scanlines como overlay fixo.
- **Command Palette (⌘K):** mantém-se; integra a pesquisa da nav.

## Biblioteca de componentes (TSX tipado)

Em `apps/web/src/components/system/` (chrome/dados) e `apps/web/src/components/viz/` (gráficos). Port tipado do `ui.jsx`:

| Componente | Origem ref. | Notas |
|---|---|---|
| `Panel` | `Panel` | header com dot + ações à direita; substitui/funde com `Module` atual |
| `PageHead` | `PageHead` | crumb + título + desc + ações |
| `Kpi` | `KPI` | barra de acento + delta ▲▼ |
| `Spark` | `Spark` | sparkline SVG |
| `MiniBars` | `MiniBars` | barras compactas |
| `HBar` | `HBar` | distribuição horizontal |
| `Meter` | `Meter` | medidor de risco (cor por valor) |
| `Gauge` | `Gauge` | semicírculo (índice de alerta) |
| `LineChart` | `LineChart` | série temporal SVG |
| `Cartogram` | `Cartogram` | **mosaicos 5×7 por distrito** (novo) |
| `Net2D` | `RedeGraph` | **rede force-directed em canvas** (novo) |
| `EntAvatar`, `KindTag`, `RiscoChip`, `SevChip` | idem | identidade/risco |
| `SignalRow`, `EntityRow` | idem | linhas de lista |

**Reutilização/depreciação:** o `Module`, `MetricReadout`, `SignalPill`, `StatusLED`, `DataTable`, `Timeline` atuais são absorvidos pelos equivalentes novos (`Panel`, `Kpi`, `SevChip`/`tdot`, LED inline, `.dt`, `LineChart`/`MiniBars`). Componentes legados (`ChartCard`, `ProcedureChart`, `ValueChart`, `KpiCards`, `SignalCard`, `PowerBar`, etc.) são substituídos pelos novos onde as páginas os usam.

## Visualizações — coexistência (decisão 2)

- **`/rede`:** `SegControl` **3D (three.js — `GraphPage` atual) ⇄ 2D (canvas — `Net2D` novo)**. *Default:* 3D. Ambos consomem `/graph/explore` (nós pré-posicionados FA2) e `/network/ego` para a vizinhança. O painel lateral de detalhe (`DossierMini`) aplica-se a ambos.
- **Sociedade / Comando:** `SegControl` **Mapa (deck.gl — `RiskMap` atual) ⇄ Cartograma (`Cartogram` novo)**. *Default:* deck.gl. Ambos lidos de `/coverage/map` (`byDistrict`) e/ou `/society`.

## As 19 vistas → fonte de dados real

| Vista (rota) | Endpoints | Componentes-chave |
|---|---|---|
| **Comando** (`/`) | `/coverage`, `/signals`, `/signals/summary`, `/overview` | KPIs, SignalRow (altos), Spark (pulso), EntityRow (top-risco), HBar (setor), Cartogram/Mapa (toggle), ingestões |
| **Sinais** (`/sinais`) | `/signals`, `/signals/summary` | KPIs, filtros seg-ctrl, `.dt` ordenável, SevChip |
| **Perguntar** (`/perguntar`) | `POST /ask` + poll `/ask/:id`, `/ask/capabilities` | input + sugestões; **animação do planner** (passos = capacidades); blocos de resultado a partir do `AskResult.viz` (timeline/bar/map/network/table/kpi) |
| **Entidades** (`/entidades`) | `/entities` | filtros kind/sort, EntityRow + Meter |
| **Dossier** (`/entidades/:id`, `/investigar/:id`) | `/entities/:id`, `/entities/:id/contracts`, `/entities/:id/signals`, `/network/ego` | KPIs, Identificação (kv), Exposição (Meter), **Rede-ego** (Net2D), contratos (`.dt`), vínculos |
| **Rede** (`/rede`) | `/graph/explore`, `/network/ego` | toggle 3D/2D + painel `DossierMini` + legenda |
| **Explorar** (`/explorar`) | `/search`, `/entities`, `/contracts`, `/signals` | input + painéis de resultados por tipo |
| **Situação** (`/situacao`) | `/signals`, `/coverage` | Gauge (nível de alerta), fila operacional, saúde de dados, HBar por setor |
| **Sociedade** (`/sociedade`) | `/coverage/map`, `/society` | toggle Mapa/Cartograma + detalhe de distrito + EntityRow |
| **Panorama** (`/panorama`) | `/overview`, `/contracts/stats`, `/coverage` | KPIs, HBar (procedimentos), LineChart (volume anual), Cartograma (valor) |
| **Histórico** (`/historico`) | `/power` ("quem governava"), `/coverage` (byYear), `/events` | **Máquina do Tempo**: slider de anos + bandas de governos + contexto/catástrofes |
| **Indicadores** (`/indicadores`) | `/indicators`, `/indicators/themes`, `/indicators/:id` | grelha de cartões + Spark + delta |
| **Casos** (`/casos`) | `/jurisprudence` (`/cases`) | `.dt` de acórdãos + chip de sentido |
| **Integridade** (`/integridade`) | `/audits` (`/integrity`) | KPIs + `.dt` de auditorias + Meter de severidade |
| **Comparar** (`/comparar`) | `/entities` | 2 selects + confronto de métricas lado-a-lado |
| **Cobertura** (`/cobertura`) | `/coverage`, `/coverage/map` | KPIs, saúde do sistema, cobertura por ano (MiniBars), cartograma, `.dt` de fontes |
| **Estratégias** (`/estrategias`) | `/signals/strategies`, `/coverage` (runs) | `.dt` de ingestões |
| **Fontes** (`/fontes`) | `/coverage` (sources) | grelha de cartões por fonte + Meter de cobertura |

**Derivações:** o **Cartograma** usa uma **grelha estática de distritos** (`{code,nome,col,row}` — geografia fixa, definida uma vez) preenchida com valores reais de `/coverage/map`. **Governos/Máquina do Tempo** mapeiam de `/power`/coligações + agregados por ano de `/coverage.byYear`. **Gauge/deltas** derivam de dados reais (ex.: % de sinais de severidade alta).

## Honestidade de dados

API real; **estados vazios honestos** onde faltarem dados (ex.: `/society` esparso → cartograma com poucas células, mensagem clara). Sem mocks em produção. A classbar mantém o aviso de "protótipo" enquanto a cobertura não estiver completa.

## Testes & não-regressão

- **`bun:test`** para *mappers* puros (DB→props): `buildKpis`, grelha do cartograma (`districtGrid`), buckets por ano, derivação de governos, e o mapeamento `AskResult.viz`→blocos.
- **Testes de componente** para a nav (contagem dinâmica de links já existe), Tweaks (persistência), e LEDs.
- **Build verde** (`bun run build`) + **verificação no browser** via screenshots (deck.gl/three.js exigem ~8s de espera).
- **Não-regressão:** rotas, deep-linking, Rede 3D (`GraphPage`) e deck.gl (`RiskMap`) preservados e acessíveis.

## Estrutura de ficheiros (resumo)

**Novos (frontend):**
- `apps/web/src/index.css` — tokens + classes estruturais portadas.
- `apps/web/src/components/system/` — `Classbar`, `Topbar`, `GroupedNav` (evolui `RailNav`), `Statusbar`, `Boot`, `TweaksPanel`, `tweaks-context`, `Panel`, `PageHead`, `Kpi`, `Meter`, `Gauge`, `HBar`, `MiniBars`, `Spark`, `LineChart`, `SegControl`, `EntAvatar`, `KindTag`, `RiscoChip`, `SevChip`, `SignalRow`, `EntityRow`.
- `apps/web/src/components/viz/` — `Cartogram.tsx`, `Net2D.tsx` (+ `districtGrid.ts` estático).
- Helpers puros + testes em `apps/web/src/.../*.ts` e `apps/web/tests/*.test.ts`.

**Modificados:** `AppShell.tsx`, `RailNav.tsx`→nav agrupada, `Header.tsx`→topbar, `App.tsx` (sem novas rotas; já tem as 19), e cada `pages/*.tsx`.

**Preservados:** `pages/GraphPage.tsx` (Rede 3D), `components/viz/RiskMap.tsx` (deck.gl), `components/viz/NetworkGraph.tsx` (AntV/2D existente — avaliar fusão com `Net2D`).

## Ordem de execução (mesmo sendo "tudo de uma vez")

1. **Camada de design** (tokens + classes + densidade + alias temporários).
2. **Moldura** (classbar, topbar, nav agrupada, statusbar, boot, tweaks).
3. **Biblioteca de componentes** (Panel, Kpi, Meter, Gauge, HBar, charts, chips, rows, SegControl).
4. **Centro** (Comando, Sinais, Perguntar).
5. **Investigar** (Entidades, Dossier, Rede c/ toggle 3D/2D, Explorar).
6. **Análise** (Situação, Sociedade c/ toggle mapa/cartograma, Panorama, Histórico, Indicadores).
7. **Dossiers** (Casos, Integridade, Comparar).
8. **Estado** (Cobertura, Estratégias, Fontes).
9. **Limpeza** (remover componentes legados órfãos + alias), testes, build, verificação no browser.

## Riscos & mitigação

- **Deriva visual** face à referência → port direto do CSS minimiza.
- **Dados em falta** (society/governos) → estados vazios honestos + grelha estática de distritos.
- **Regressão de routing/3D/deck.gl** → preservados explicitamente + verificação no browser.
- **Esforço grande num só PR** → ordem de execução acima permite commits incrementais por fase.
