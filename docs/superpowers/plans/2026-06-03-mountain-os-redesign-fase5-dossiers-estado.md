# Mountain OS Redesign — Fase 5: Dossiers + Estado + Limpeza (FINAL)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar o redesign "Consola": enquadrar as 6 vistas restantes (Dossiers: Casos/Integridade/Comparar; Estado: Cobertura/Estratégias/Fontes) na moldura de consola, e remover os componentes legados que ficaram órfãos.

**Architecture:** Casos/Integridade/Comparar/Estratégias/Fontes usam `min-h-screen` + coluna centrada `mx-auto max-w-*` com um `space-y-*` interno → migração de invólucro para `<div className="work"><div className="work-pad"><div className="space-y-*"> … PageHead … </div></div></div>` (3 invólucros, 3 fechos), preservando lógica e sub-componentes. Cobertura usa os componentes legados `Module`/`MetricReadout`/`DataTable` → reescrita para `Panel`/`Kpi`/`.dt` + `PageHead` (mantém `StatusLED`/`Timeline`/`RiskMap`). A limpeza é **grep-driven**: só apaga ficheiros com ZERO importadores e confirma com `bun run build`.

**Tech Stack:** React 18 + Vite + Tailwind v4 + TS. `PageHead`/`Panel`/`Kpi` (Fase 1), `StatusLED`/`Timeline`/`RiskMap` reutilizados. recharts (Comparar) preservado.

**Spec:** `docs/superpowers/specs/2026-06-03-mountain-os-redesign-consola.md` (§5 Dossiers + Estado).

**Branch:** `feat/expansao-osint`. WIP não relacionado — **commitar só o ficheiro de cada tarefa** (`App.tsx` é WIP, NÃO tocar). `IndicadoresPage` já foi committada na 4B.

**Regra de edição (T1–T3, T5–T6):** o subagente faz `Read` + `Edit`s exatos. Só muda: import `PageHead`; invólucro externo; bloco de título `.rise` → `PageHead`; fecho. Mantém TUDO o resto (lógica, disclaimers, sub-componentes, internos). NÃO restyla cartões internos.

---

## File Structure

**Modificados:**
- `apps/web/src/pages/CasosPage.tsx` (T1, edição dirigida)
- `apps/web/src/pages/IntegridadePage.tsx` (T2, edição dirigida)
- `apps/web/src/pages/ComparadorPage.tsx` (T3, edição dirigida)
- `apps/web/src/pages/CoberturaPage.tsx` (T4, reescrita)
- `apps/web/src/pages/EstrategiasPage.tsx` (T5, edição dirigida)
- `apps/web/src/pages/FontesPage.tsx` (T6, edição dirigida)

**Removidos (T7, só se órfãos confirmados):** candidatos — `components/Header.tsx`, `components/system/RailNav.tsx`, `components/system/Module.tsx`, `components/system/MetricReadout.tsx`, `components/system/DataTable.tsx`, `components/system/SignalPill.tsx`, `components/SignalCard.tsx`, `components/KpiCards.tsx`, `components/ChartCard.tsx`, `components/ProcedureChart.tsx`, `components/ValueChart.tsx`. **NÃO remover** `Timeline`/`StatusLED`/`ContractTable`/`Filters`/`Skeleton`/`ChartTooltip` (ainda usados).

**Não tocar:** `App.tsx`, `pages/ContractDetail.tsx` (rota `/contratos/:id`, fora dos grupos de nav — fica para um passo futuro; se ainda importar legados, esses NÃO são removidos na T7).

---

## Task 1: `/casos` → moldura de consola

**Files:** Modify `apps/web/src/pages/CasosPage.tsx`. **Read** primeiro; edições exatas.

- [ ] **Step 1: Import.** Adicionar no topo: `import { PageHead } from "../components/system/Panel";`
- [ ] **Step 2: Invólucro + título.** Substituir exatamente:
```tsx
    <div className="min-h-screen">

      <div className="mx-auto max-w-4xl px-6 py-8 lg:px-8 space-y-6">

        {/* Cabeçalho */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Casos
          </h1>
          <p className="mt-1 text-sm text-muted">
            Catálogo de alegados casos de corrupção e má gestão pública em Portugal —{" "}
            <span className="text-gold">cruzados com o contexto político</span>.
          </p>
        </div>
```
por:
```tsx
    <div className="work"><div className="work-pad">
      <div className="space-y-6">
        <PageHead crumb="Dossiers / Casos" title="Casos"
          desc="Catálogo de alegados casos de corrupção e má gestão pública — cruzados com o contexto político." />
```
- [ ] **Step 3: Fecho.** No fim do `return`, a estrutura é `      </div>\n    </div>\n  );`. Abrimos 3 invólucros (work, work-pad, space-y-6) → 3 fechos. Substituir por:
```tsx
      </div>
    </div></div>
  );
```
(`Read` para confirmar a contagem de `</div>`.)
- [ ] **Step 4: tsc + build** (cwd `apps/web`): só `TS2688`; `✓ built`.
- [ ] **Step 5: Commit.** `git add apps/web/src/pages/CasosPage.tsx` → `feat(fase5): Casos na moldura de consola (.work/PageHead)`

---

## Task 2: `/integridade` → moldura de consola

**Files:** Modify `apps/web/src/pages/IntegridadePage.tsx`. **Read** primeiro.

- [ ] **Step 1: Import.** `import { PageHead } from "../components/system/Panel";`
- [ ] **Step 2: Invólucro + título.** Substituir exatamente:
```tsx
    <div className="min-h-screen">

      <div className="mx-auto max-w-4xl px-6 py-8 lg:px-8 space-y-6">

        {/* Cabeçalho */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Integridade
          </h1>
          <p className="mt-1 text-sm text-muted">
            Cruzamentos finos de risco —{" "}
            <span className="text-gold">hubs de poder, porta giratória, offshore e picos eleitorais</span>.
          </p>
        </div>
```
por:
```tsx
    <div className="work"><div className="work-pad">
      <div className="space-y-6">
        <PageHead crumb="Dossiers / Integridade" title="Integridade"
          desc="Cruzamentos finos de risco — hubs de poder, porta giratória, offshore e picos eleitorais." />
```
- [ ] **Step 3: Fecho.** `      </div>\n    </div>\n  );` → (3 fechos):
```tsx
      </div>
    </div></div>
  );
```
- [ ] **Step 4: tsc + build** (cwd `apps/web`): só `TS2688`; `✓ built`.
- [ ] **Step 5: Commit.** `git add apps/web/src/pages/IntegridadePage.tsx` → `feat(fase5): Integridade na moldura de consola (.work/PageHead)`

---

## Task 3: `/comparar` → moldura de consola

**Files:** Modify `apps/web/src/pages/ComparadorPage.tsx`. **Read** primeiro.

- [ ] **Step 1: Import.** `import { PageHead } from "../components/system/Panel";`
- [ ] **Step 2: Invólucro + título.** Substituir exatamente:
```tsx
    <div className="min-h-screen">

      <div className="mx-auto max-w-5xl px-6 py-8 lg:px-8 space-y-6">

        {/* Cabeçalho */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Comparador de Governos
          </h1>
          <p className="mt-1 text-sm text-muted">
            Escolhe dois mandatos e compara métricas de despesa pública, contratos e sinais de alerta —{" "}
            <span className="text-gold">lado a lado</span>.
          </p>
        </div>
```
por:
```tsx
    <div className="work"><div className="work-pad">
      <div className="space-y-6">
        <PageHead crumb="Dossiers / Comparar" title="Comparador de Governos"
          desc="Escolhe dois mandatos e compara despesa pública, contratos e sinais de alerta — lado a lado." />
```
- [ ] **Step 3: Fecho.** `      </div>\n    </div>\n  );` → (3 fechos):
```tsx
      </div>
    </div></div>
  );
```
- [ ] **Step 4: tsc + build** (cwd `apps/web`): só `TS2688`; `✓ built`.
- [ ] **Step 5: Commit.** `git add apps/web/src/pages/ComparadorPage.tsx` → `feat(fase5): Comparar na moldura de consola (.work/PageHead)`

---

## Task 4: `/cobertura` → re-chrome para Panel/Kpi/.dt

**Files:** Modify (rewrite) `apps/web/src/pages/CoberturaPage.tsx`.

- [ ] **Step 1: Substituir o conteúdo inteiro por:**

```tsx
import { useEffect, useState } from "react";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { StatusLED } from "../components/system/StatusLED";
import { Timeline } from "../components/system/Timeline";
import { RiskMap } from "../components/viz/RiskMap";
import { coverageYearBuckets } from "../components/viz/coverage-buckets";
import { getCoverage, getCoverageMap, type CoverageData } from "../api";
import type { MunicipalityImpact } from "../types";
import { num, dateLabel } from "../format";

const runState = (s: string | null | undefined): "ok" | "warn" | "error" =>
  s === "ok" ? "ok" : s === "error" ? "error" : "warn";

/** Estado / Cobertura: cobertura por ano, saúde do sistema e das fontes, ingestões,
 *  e o mapa de risco por distrito (deck.gl). */
export function CoberturaPage() {
  const [cov, setCov] = useState<CoverageData | null>(null);
  const [mapRows, setMapRows] = useState<MunicipalityImpact[]>([]);

  useEffect(() => {
    getCoverage().then(setCov).catch(() => {});
    getCoverageMap()
      .then(({ byDistrict }) =>
        setMapRows(byDistrict.map((d) => ({
          name: d.district, region: d.district,
          population: 0, unemployment: 0, purchasingPower: 0,
          totalSpending: d.spending, perCapita: 0,
          contractCount: d.count, ajusteShare: d.ajusteShare,
          signalCount: 0, tensionIndex: Math.round(d.ajusteShare * 100),
        }))),
      )
      .catch(() => {});
  }, []);

  const buckets = cov ? coverageYearBuckets(cov.byYear) : [];
  const activeSources = cov ? cov.sources.filter((s) => s.recordCount > 0).length : 0;

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Estado / Cobertura" title="Cobertura & Saúde do Sistema"
        desc="Antes de confiar numa conclusão: quão fresca e completa é a base que a sustenta." />

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Contratos" v={cov ? num(cov.totals.contracts) : "…"} />
        <Kpi k="Entidades" v={cov ? num(cov.totals.entities) : "…"} />
        <Kpi k="Fontes ativas" v={cov ? num(activeSources) : "…"} />
        <Kpi k="Sem data" v={cov ? num(cov.totals.withoutDate) : "…"} sub="cobertura honesta" />
      </div>

      <div className="grid col-32" style={{ marginBottom: 12 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Panel title="Estado do sistema" bodyStyle={{ padding: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span style={{ fontSize: 12, color: "var(--ink-2)" }}>API</span><StatusLED state={cov?.status.api ?? "warn"} label={cov?.status.api ?? "…"} /></div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span style={{ fontSize: 12, color: "var(--ink-2)" }}>Cache</span><StatusLED state={cov?.status.cache ?? "warn"} label={cov ? cov.cacheBackend : "…"} /></div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span style={{ fontSize: 12, color: "var(--ink-2)" }}>Dados</span><StatusLED state={cov?.status.data ?? "warn"} label={cov?.freshness.hours != null ? `${Math.round(cov.freshness.hours)}h` : "…"} /></div>
            </div>
          </Panel>
          <Panel title="Cobertura por ano (valor)" bodyStyle={{ padding: 12 }}>
            <div style={{ height: 180 }}><Timeline buckets={buckets} /></div>
          </Panel>
        </div>

        <Panel title="Mapa de risco por distrito" className="min-h-[320px]" bodyStyle={{ padding: 0 }}>
          <div style={{ height: "58vh", overflow: "hidden" }}>
            {mapRows.length === 0
              ? <div style={{ display: "grid", placeItems: "center", height: "100%", fontSize: 12, color: "var(--ink-4)" }}>A carregar cobertura geográfica…</div>
              : <RiskMap society={mapRows} />}
          </div>
          <p className="mono" style={{ padding: "6px 10px", fontSize: 10, color: "var(--ink-4)" }}>Altura = despesa do distrito · cor = quota de ajuste direto (verde→âmbar→vermelho).</p>
        </Panel>
      </div>

      <Panel title="Fontes" bodyStyle={{ padding: 0 }}>
        <table className="dt">
          <thead><tr><th>FONTE</th><th style={{ textAlign: "right" }}>REGISTOS</th><th>ESTADO</th><th>ÚLTIMA CORRIDA</th></tr></thead>
          <tbody>
            {(cov?.sources ?? []).map((s) => (
              <tr key={s.source}>
                <td>{s.source}</td>
                <td className="m" style={{ textAlign: "right" }}>{num(s.recordCount)}</td>
                <td><StatusLED state={runState(s.lastRun?.status)} label={s.lastRun?.status ?? "sem dados"} /></td>
                <td className="muted">{dateLabel(s.lastRun?.finishedAt ?? s.lastRun?.startedAt ?? null)}</td>
              </tr>
            ))}
            {!cov && <tr><td colSpan={4} style={{ padding: 14, color: "var(--ink-3)" }}>a carregar…</td></tr>}
          </tbody>
        </table>
      </Panel>

      <Panel title="Ingestões recentes" bodyStyle={{ padding: 0 }} style={{ marginTop: 12 }}>
        <table className="dt">
          <thead><tr><th>FONTE</th><th>ESTADO</th><th style={{ textAlign: "right" }}>GRAVADOS</th><th>FIM</th></tr></thead>
          <tbody>
            {(cov?.runs ?? []).map((r) => (
              <tr key={r.id}>
                <td>{r.source}</td>
                <td><StatusLED state={runState(r.status)} label={r.status ?? "—"} /></td>
                <td className="m" style={{ textAlign: "right" }}>{num(r.records_upserted ?? 0)}</td>
                <td className="muted">{dateLabel(r.finished_at ?? r.started_at ?? null)}</td>
              </tr>
            ))}
            {!cov && <tr><td colSpan={4} style={{ padding: 14, color: "var(--ink-3)" }}>a carregar…</td></tr>}
          </tbody>
        </table>
      </Panel>
    </div></div>
  );
}
```

- [ ] **Step 2: tsc + build** (cwd `apps/web`): só `TS2688` (nenhum em `CoberturaPage.tsx`); `✓ built`. (Removidos os imports de `Module`/`MetricReadout`/`DataTable` — confirma que já não aparecem no ficheiro.)
- [ ] **Step 3: Commit.** `git add apps/web/src/pages/CoberturaPage.tsx` → `feat(fase5): Cobertura na consola (Panel/Kpi/.dt; larga Module/MetricReadout/DataTable)`

---

## Task 5: `/estrategias` → moldura de consola

**Files:** Modify `apps/web/src/pages/EstrategiasPage.tsx`. **Read** primeiro.

- [ ] **Step 1: Import.** `import { PageHead } from "../components/system/Panel";`
- [ ] **Step 2: Invólucro + título.** Substituir exatamente:
```tsx
    <div className="min-h-screen">
      <div className="mx-auto max-w-[1400px] space-y-10 px-6 py-8 lg:px-8">
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Estratégias & Cobertura</h1>
          <p className="mt-1 text-sm text-muted">
            Como o Mountain procura pistas de risco, e que dados já estão carregados. As estratégias geram <strong>pistas</strong>, não veredictos.
          </p>
        </div>
```
por:
```tsx
    <div className="work"><div className="work-pad">
      <div className="space-y-10">
        <PageHead crumb="Estado / Estratégias" title="Estratégias & Cobertura"
          desc="Como o Mountain procura pistas de risco, e que dados já estão carregados. As estratégias geram pistas, não veredictos." />
```
- [ ] **Step 3: Fecho.** `      </div>\n    </div>\n  );` → (3 fechos):
```tsx
      </div>
    </div></div>
  );
```
- [ ] **Step 4: tsc + build** (cwd `apps/web`): só `TS2688`; `✓ built`.
- [ ] **Step 5: Commit.** `git add apps/web/src/pages/EstrategiasPage.tsx` → `feat(fase5): Estratégias na moldura de consola (.work/PageHead)`

---

## Task 6: `/fontes` → moldura de consola

**Files:** Modify `apps/web/src/pages/FontesPage.tsx`. **Read** primeiro.

- [ ] **Step 1: Import.** `import { PageHead } from "../components/system/Panel";`
- [ ] **Step 2: Invólucro + título.** Substituir exatamente:
```tsx
    <div className="min-h-screen">

      <div className="mx-auto max-w-4xl px-6 py-8 lg:px-8 space-y-8">

        {/* ─── Cabeçalho ─────────────────────────────────────────────────── */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Fontes &amp; Saúde
          </h1>
          <p className="mt-1 text-sm text-muted">
            Toda a informação vem de{" "}
            <span className="text-gold">fontes públicas abertas</span>. Aqui vês
            o estado de cada uma — quantos registos existem e quando foram
            atualizados pela última vez.
          </p>
        </div>
```
por:
```tsx
    <div className="work"><div className="work-pad">
      <div className="space-y-8">
        <PageHead crumb="Estado / Fontes" title="Fontes & Saúde"
          desc="Toda a informação vem de fontes públicas abertas — estado de cada uma: quantos registos existem e quando foram atualizados." />
```
- [ ] **Step 3: Fecho.** `      </div>\n    </div>\n  );` → (3 fechos):
```tsx
      </div>
    </div></div>
  );
```
- [ ] **Step 4: tsc + build** (cwd `apps/web`): só `TS2688`; `✓ built`.
- [ ] **Step 5: Commit.** `git add apps/web/src/pages/FontesPage.tsx` → `feat(fase5): Fontes na moldura de consola (.work/PageHead)`

---

## Task 7: Limpeza — remover componentes legados órfãos (grep-driven)

**Files:** potencialmente remover ficheiros legados (só os confirmados sem importadores).

- [ ] **Step 1: Identificar órfãos.** Para CADA candidato abaixo, faz uma pesquisa por importadores em `apps/web/src` (ex.: `Grep` por `from "../components/Header"` / `Header` import, ou `rg "components/Header"`). Candidatos:
  `Header`, `RailNav`, `Module`, `MetricReadout`, `DataTable`, `SignalPill`, `SignalCard`, `KpiCards`, `ChartCard`, `ProcedureChart`, `ValueChart`.
  Para cada um, lista os ficheiros que ainda o importam. **NÃO incluir** o próprio ficheiro nem testes triviais.

- [ ] **Step 2: Apagar SÓ os de zero importadores.** Apaga (via `Remove-Item`/`rm`) APENAS os ficheiros cujo `Grep` não devolveu nenhum importador (fora o próprio). Exemplos esperados de órfãos: `components/system/RailNav.tsx` (substituído por `GroupedNav`), e os que ficaram sem uso após as Fases 2–5. **Mantém** qualquer um que ainda seja importado (ex.: se `pages/ContractDetail.tsx` ainda importar `Header`/`ChartCard`/etc., NÃO os apagues — `ContractDetail` está fora do âmbito de nav e fica para depois). **Nunca** apagues `Timeline`, `StatusLED`, `ContractTable`, `Filters`, `Skeleton`, `ChartTooltip` (em uso).
  - Também: se `RailNav.tsx` for apagado, confirma que nada o importa (o `AppShell` usa `GroupedNav`; o ficheiro `rail.ts` — que exporta `RAIL_GROUPS` — é usado por `GroupedNav` e **mantém-se**).

- [ ] **Step 3: tsc + build.** `bunx tsc --noEmit` (só `TS2688`) e `bun run build` (`✓ built`). Se algo falhar por import em falta, RESTAURA o ficheiro apagado (estava afinal em uso) e atualiza a lista.

- [ ] **Step 4: Commit.** Commitar as remoções (lista exata dos ficheiros apagados):
```bash
git add -A apps/web/src/components
git commit -m "chore(fase5): remover componentes legados órfãos pós-redesign"
```
(Exceção à regra "nunca `git add -A`": aqui é restrito a `apps/web/src/components` e só após confirmar via `git status` que apenas remoções de ficheiros legados estão staged — NENHUM ficheiro WIP do utilizador. Se `git status` mostrar algo inesperado, usa `git add` com caminhos explícitos das remoções.)

- [ ] **Step 5: Relatório (PT-PT).** Lista o que foi apagado e o que foi mantido (e porquê — ex.: `ContractDetail` ainda usa X).

---

## Task 8: Verificação final da Fase 5

- [ ] **Step 1: Testes web.** `bun test` (cwd `apps/web`). Tudo passa.
- [ ] **Step 2: tsc + build.** `bunx tsc --noEmit && bun run build` (cwd `apps/web`). Só `TS2688`; `✓ built`.
- [ ] **Step 3: Browser (servidores em :5173/:3001), `?noboot`.** Confirma (screenshot) que cada rota enche o `.main`, faz scroll, tem `PageHead`, e funciona:
  `/casos`, `/integridade`, `/comparar`, `/cobertura`, `/estrategias`, `/fontes`. Cobertura: KPIs + estado do sistema (LEDs) + cobertura por ano (Timeline) + mapa deck.gl + tabelas `.dt`. Consola sem erros.
- [ ] **Step 4: Relatório (PT-PT).** Redesign "Consola" COMPLETO: as 19 vistas no novo estilo; componentes legados órfãos removidos; build/testes verdes. Notar o que ficou de fora (ContractDetail; polish de cartões internos das vistas Dossiers/Análise como micro-passe opcional).

---

## Self-Review

**Cobertura do spec (Dossiers + Estado):** Casos/Integridade/Comparar → T1–T3 (invólucro); Cobertura → T4 (re-chrome Panel/Kpi/.dt); Estratégias/Fontes → T5–T6 (invólucro). Limpeza → T7 (grep-driven, segura). Verificação → T8.

**Placeholder scan:** sem TBD/TODO. T7 é deliberadamente grep-driven (a lista de órfãos depende do estado real dos imports — especificado como "apagar só zero-importadores, build-verify, restaurar se partir"); não é placeholder, é procedimento de segurança.

**Consistência:** `PageHead`/`Panel`/`Kpi` (Fase 1); `StatusLED`/`Timeline`/`RiskMap`/`coverageYearBuckets`/`getCoverage`/`getCoverageMap` reutilizados na Cobertura; `runState` mapeia status→LED. Invólucros: T1–T3,T5,T6 abrem 3 (work/work-pad/space-y-*) e fecham 3; T4 abre 2 (work/work-pad). `RAIL_GROUPS` (`rail.ts`) mantém-se (usado por `GroupedNav`).

**Não-regressão:** rotas inalteradas; lógica/sub-componentes/disclaimers preservados nas T1–T3,T5–T6; Cobertura mantém Timeline/RiskMap/StatusLED; T7 só remove órfãos confirmados + build-verifica.
