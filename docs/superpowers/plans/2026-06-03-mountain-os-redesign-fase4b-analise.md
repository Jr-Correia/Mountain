# Mountain OS Redesign — Fase 4B: Análise (Situação · Panorama · Histórico · Indicadores)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enquadrar as 4 vistas de Análise restantes na moldura de consola. Hoje usam `min-h-screen` + coluna centrada (`mx-auto max-w-*`), o que dentro do `.main` (grelha, `overflow:hidden`) **corta** o conteúdo e não permite scroll. A migração troca o invólucro para `.work`/`.work-pad` + um `PageHead` de consola — corrige o clipping/scroll E dá-lhes o cabeçalho da consola — mantendo TODA a lógica e os componentes de funcionalidade (EventGlobe, TimeScrubber, PowerBar, HazardHeatStrip, recharts, etc.).

**Architecture:** Por página: (1) adicionar `import { PageHead } from "../components/system/Panel"`; (2) substituir o invólucro externo `min-h-screen`/`mx-auto max-w-*` + o bloco de título `.rise`/`<h1>`/`<p>` por `<div className="work"><div className="work-pad"> <PageHead …/> … </div></div>`, preservando todo o conteúdo interno e o seu espaçamento. Os cartões internos (estilo `rounded-xl border border-line bg-surface/70`) mantêm-se — legíveis no tema escuro; o polish fino para `.panel` é um micro-passo posterior opcional. SEM alterar lógica, fetches ou componentes de funcionalidade.

**Tech Stack:** React 18 + Vite + Tailwind v4 + TS. `PageHead` da Fase 1. WebGL (EventGlobe) e recharts preservados.

**Spec:** `docs/superpowers/specs/2026-06-03-mountain-os-redesign-consola.md` (§5 Análise).

**Branch:** `feat/expansao-osint`. WIP não relacionado — **commitar só o ficheiro de cada tarefa** (as 4 páginas são tracked limpas; **`App.tsx` é WIP, NÃO tocar**).

**Regra de edição (todas as tarefas):** o subagente faz `Read` do ficheiro atual e aplica `Edit`s exatos. NÃO reescrever lógica/sub-componentes. Só: (a) import do `PageHead`; (b) invólucro externo; (c) bloco de título → `PageHead`; (d) fechar com `</div></div>`. Manter qualquer `space-y-*`/`grid` interno (se o invólucro o tinha, preservar num `<div>` interno).

---

## File Structure

**Modificados (edição dirigida, NÃO reescrita total):**
- `apps/web/src/pages/SituacaoPage.tsx`
- `apps/web/src/pages/PanoramaPage.tsx`
- `apps/web/src/pages/HistoricoPage.tsx`
- `apps/web/src/pages/IndicadoresPage.tsx`

**Não tocar:** `App.tsx`, componentes de funcionalidade (`EventGlobe`, `TimeScrubber`, `PowerBar`, `HazardHeatStrip`, `ChartTooltip`, `Skeleton`, etc.), `Header`/`RailNav`.

---

## Task 1: `/situacao` → moldura de consola

**Files:** Modify `apps/web/src/pages/SituacaoPage.tsx`.

- [ ] **Step 1: Add import.** Junto aos imports do topo, adiciona:
```tsx
import { PageHead } from "../components/system/Panel";
```

- [ ] **Step 2: Substituir o invólucro + título.** Localiza (início do `return`):
```tsx
    <div className="min-h-screen">
      <div className="mx-auto max-w-6xl px-6 py-8 lg:px-8">
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Painel de situação</h1>
          <p className="mt-1 text-sm text-muted">Globo, tempo e eventos de fontes públicas — <span className="text-gold">tempo real + histórico</span>.</p>
        </div>
```
Substitui por:
```tsx
    <div className="work"><div className="work-pad">
      <PageHead crumb="Análise / Situação" title="Painel de situação"
        desc="Globo, tempo e eventos de fontes públicas — tempo real + histórico." />
```

- [ ] **Step 3: Fechar a moldura.** No fim do `return`, localiza os DOIS fechos de invólucro (o que fecha `mx-auto max-w-6xl` e o que fecha `min-h-screen`) imediatamente antes de `);`. Estrutura atual:
```tsx
        </div>
      </div>
    </div>
  );
```
O primeiro `</div>` (8 espaços) fecha o container da lista de eventos — MANTÉM. Substitui os dois fechos seguintes por `</div></div>`:
```tsx
        </div>
    </div></div>
  );
```
(Se a indentação real diferir, faz `Read` e ajusta — o objetivo é: manter o fecho do container interno e trocar os dois invólucros externos por `</div></div>`.)

- [ ] **Step 4: Typecheck + build.** `bunx tsc --noEmit` (só `TS2688`; nenhum erro em `SituacaoPage.tsx`) e `bun run build` (`✓ built`). (cwd `apps/web`)

- [ ] **Step 5: Commit (só este ficheiro).**
```bash
git add apps/web/src/pages/SituacaoPage.tsx
git commit -m "feat(fase4b): Situação na moldura de consola (.work/PageHead)"
```

## Context (Task 1)
`/situacao` = painel de eventos/catástrofes em tempo real (chips de tipo, tendências, risco por região, **EventGlobe** 3D, controlo de tempo, timeline+previsão, lista). Tudo isso fica como está — só muda o invólucro externo. O `EventGlobe` (WebGL, lazy) é preservado. A página não importava `Header` (não há duplo-cabeçalho); o problema era o `min-h-screen` a ser cortado no `.main`.

---

## Task 2: `/panorama` → moldura de consola

**Files:** Modify `apps/web/src/pages/PanoramaPage.tsx`.

- [ ] **Step 1: Add import.** No topo (a seguir a `import { useEffect, useState } from "react";` / `import { Link } ...`):
```tsx
import { PageHead } from "../components/system/Panel";
```

- [ ] **Step 2: Substituir o invólucro + título.** Localiza:
```tsx
    <div className="min-h-screen">

      <div className="mx-auto max-w-6xl px-6 py-8 lg:px-8 space-y-6">

        {/* Cabeçalho da página */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Estado da Nação
          </h1>
          <p className="mt-1 text-sm text-muted">
            Visão geral em tempo real —{" "}
            <span className="text-gold">poder, contratos, indícios e alertas</span>{" "}
            num único ecrã.
          </p>
        </div>
```
Substitui por:
```tsx
    <div className="work"><div className="work-pad">
      <div className="space-y-6">
        <PageHead crumb="Análise / Panorama" title="Estado da Nação"
          desc="Visão geral em tempo real — poder, contratos, indícios e alertas num único ecrã." />
```
(Mantém o `space-y-6` num `<div>` interno para preservar o espaçamento entre blocos.)

- [ ] **Step 3: Fechar a moldura.** No fim do `return`, a estrutura atual é:
```tsx
      </div>
    </div>
  );
```
O primeiro `</div>` (6 espaços) fecha o `mx-auto max-w-6xl ... space-y-6`; o segundo (4 espaços) fecha o `min-h-screen`. Como introduzimos um `<div className="space-y-6">` extra, agora precisamos de TRÊS fechos. Substitui por:
```tsx
      </div>
    </div></div>
  );
```
Ou seja: o `</div>` de 6 espaços passa a fechar o novo `space-y-6`; `</div></div>` fecha `.work-pad` + `.work`. (Confirma com `Read`: o nº de `<div>` abertos no invólucro = nº de fechos. Abrimos `work` + `work-pad` + `space-y-6` = 3; portanto o fim deve ter 3 fechos antes de `);`.)

- [ ] **Step 4: Typecheck + build.** `bunx tsc --noEmit` (só `TS2688`) e `bun run build`. (cwd `apps/web`)

- [ ] **Step 5: Commit (só este ficheiro).**
```bash
git add apps/web/src/pages/PanoramaPage.tsx
git commit -m "feat(fase4b): Panorama na moldura de consola (.work/PageHead)"
```

## Context (Task 2)
`/panorama` = "Estado da Nação" (PowerHeader + KpiStrip + 4 painéis: indícios/casos/hubs/eventos via `/overview`). Tem componentes locais `Panel`/`KpiCard`/`KpiStrip` — mantêm-se. Só muda o invólucro externo + título → `PageHead`. Atenção: contar os `<div>` de invólucro para fechar corretamente (3: work, work-pad, space-y-6).

---

## Task 3: `/historico` → moldura de consola

**Files:** Modify `apps/web/src/pages/HistoricoPage.tsx`.

- [ ] **Step 1: Add import.** No topo (a seguir aos imports existentes):
```tsx
import { PageHead } from "../components/system/Panel";
```

- [ ] **Step 2: Substituir o invólucro + título.** Localiza:
```tsx
    <div className="min-h-screen">

      <div className="mx-auto max-w-6xl px-6 py-8 lg:px-8">

        {/* Cabeçalho */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Máquina do Tempo
          </h1>
          <p className="mt-1 text-sm text-muted">
            Seleciona um ano e vê quem governava, as catástrofes e as notícias —{" "}
            <span className="text-gold">cruzados num só ecrã</span>. De 1755 a hoje.
          </p>
        </div>
```
Substitui por:
```tsx
    <div className="work"><div className="work-pad">
      <PageHead crumb="Análise / Histórico" title="Máquina do Tempo"
        desc="Seleciona um ano e vê quem governava, as catástrofes e as notícias — cruzados num só ecrã. De 1755 a hoje." />
```

- [ ] **Step 3: Fechar a moldura.** No fim do `return`:
```tsx
      </div>
    </div>
  );
```
O `</div>` de 6 espaços fecha o `mx-auto max-w-6xl`; o de 4 fecha o `min-h-screen`. Abrimos `work` + `work-pad` = 2 invólucros. Substitui por:
```tsx
    </div></div>
  );
```
(2 fechos.) Confirma com `Read` que não fica nem falta nenhum `</div>`.

- [ ] **Step 4: Typecheck + build.** `bunx tsc --noEmit` (só `TS2688`) e `bun run build`. (cwd `apps/web`)

- [ ] **Step 5: Commit (só este ficheiro).**
```bash
git add apps/web/src/pages/HistoricoPage.tsx
git commit -m "feat(fase4b): Histórico/Máquina do Tempo na moldura de consola (.work/PageHead)"
```

## Context (Task 3)
`/historico` = Máquina do Tempo (TimeScrubber + PowerBar + GovTimeline + PoliticalTimeline + HazardHeatStrip + NewsPanel via `/power/*`,`/hazards/*`,`/news/*`). Todos os sub-componentes mantêm-se. Só muda o invólucro + título.

---

## Task 4: `/indicadores` → moldura de consola

**Files:** Modify `apps/web/src/pages/IndicadoresPage.tsx`.

- [ ] **Step 1: Add import.** No topo (a seguir aos imports existentes):
```tsx
import { PageHead } from "../components/system/Panel";
```

- [ ] **Step 2: Substituir o invólucro + título.** Esta página usa `<>` + `<main>`. Localiza:
```tsx
    <>
      <main className="mx-auto w-full max-w-[1240px] px-6 py-6">
        <div className="mb-1 flex items-end justify-between gap-4">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-text">Indicadores & Cruzamento</h1>
          <span className="font-mono text-[11px] text-faint tnum">
            {allInds.length} indicadores · INE · Eurostat · BPstat
          </span>
        </div>
        <p className="mb-5 text-sm text-muted">
          Séries históricas (1947–2026) por concelho/região, cruzadas com a contratação pública. O backbone que liga corrupção a contexto socioeconómico.
        </p>
```
Substitui por:
```tsx
    <div className="work"><div className="work-pad">
      <PageHead crumb="Análise / Indicadores" title="Indicadores & Cruzamento"
        desc="Séries históricas (1947–2026) por concelho/região, cruzadas com a contratação pública — o backbone que liga corrupção a contexto socioeconómico."
        right={<span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{allInds.length} indicadores · INE · Eurostat · BPstat</span>} />
```

- [ ] **Step 3: Fechar a moldura.** No fim do `return`, a estrutura é:
```tsx
      </main>
    </>
  );
```
Substitui por:
```tsx
    </div></div>
  );
```

- [ ] **Step 4: Typecheck + build.** `bunx tsc --noEmit` (só `TS2688`) e `bun run build`. (cwd `apps/web`)

- [ ] **Step 5: Commit (só este ficheiro).**
```bash
git add apps/web/src/pages/IndicadoresPage.tsx
git commit -m "feat(fase4b): Indicadores na moldura de consola (.work/PageHead)"
```

## Context (Task 4)
`/indicadores` = explorador estatístico (catálogo + série recharts + cruzamento município) via `/indicators/*`,`/municipios/cross`. Usava `<main>` em vez de `min-h-screen`; o mesmo problema de enquadramento. Só muda o invólucro + título; o catálogo/série/cruzamento mantêm-se.

---

## Task 5: Verificação da Fase 4B

- [ ] **Step 1: Testes web.** `bun test` (cwd `apps/web`). Expected: tudo passa (sem novos testes; nada regride).
- [ ] **Step 2: Typecheck + build.** `bunx tsc --noEmit && bun run build` (cwd `apps/web`). Só `TS2688`; `✓ built`.
- [ ] **Step 3: Browser (servidores em :5173/:3001), `?noboot`.** Para cada rota confirma (screenshot): a página enche o `.main`, faz scroll dentro dele (sem corte), tem `PageHead` de consola no topo, e o conteúdo todo continua a funcionar:
  - `/situacao`: PageHead + chips + tendências + globo 3D + controlo de tempo + lista. Sem corte no fundo.
  - `/panorama`: PageHead "Estado da Nação" + PowerHeader + KPIs + 4 painéis.
  - `/historico`: PageHead "Máquina do Tempo" + TimeScrubber + PowerBar + faixa de governos + catástrofes + notícias.
  - `/indicadores`: PageHead + catálogo + série (recharts) + cruzamento município.
  - Consola sem erros.
- [ ] **Step 4: Relatório (PT-PT):** as 4 vistas de Análise enquadradas na consola (clipping resolvido); funcionalidades intactas; build/testes verdes. Próxima: Fase 5 (Dossiers + Estado + limpeza final). Nota: o polish fino dos cartões internos (→ `.panel`) é um micro-passo opcional posterior.

---

## Self-Review

**Cobertura do spec (Análise):** Situação → T1; Panorama → T2; Histórico → T3; Indicadores → T4. Todas migram para `.work`/`PageHead` (corrige o clipping do `min-h-screen` dentro do `.main`). Funcionalidades (EventGlobe/TimeScrubber/PowerBar/HazardHeatStrip/recharts) preservadas. Sociedade já foi feita na 4A.

**Placeholder scan:** sem TBD/TODO. As instruções de "confirma com Read os fechos `</div>`" são verificação de correção (contagem de invólucros), não placeholders — o nº de fechos é especificado explicitamente por tarefa (T1/T3/T4 = 2 invólucros; T2 = 3 por causa do `space-y-6`).

**Consistência:** `PageHead` (Panel.tsx, Fase 1) com props `crumb/title/desc/right`. Nenhuma alteração de tipos/dados. Edição dirigida (não reescrita) reduz risco em ficheiros grandes; cada tarefa fecha exatamente os invólucros que abre.

**Não-regressão:** rotas inalteradas; lógica/fetches/sub-componentes intactos; só muda o invólucro de página. Cartões internos mantêm estilo atual (legível) — polish para `.panel` deferido.
