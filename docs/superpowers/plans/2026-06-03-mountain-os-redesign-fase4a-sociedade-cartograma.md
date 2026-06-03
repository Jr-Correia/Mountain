# Mountain OS Redesign — Fase 4A: Sociedade + Cartograma (toggle deck.gl / mosaicos)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrar `/sociedade` para a moldura de consola e dar-lhe o **mapa de risco por distrito**: o `RiskMap` (deck.gl, já construído) montado por defeito, MAIS um **`Cartogram` novo** (mosaicos 5×7 por distrito) como alternativa via `SegControl` — exatamente a decisão "manter o deck.gl + adicionar o cartograma".

**Architecture:** Componente novo `Cartogram` (SVG/divs, classes `.cartogram`/`.dtile` já em `console.css`) que consome o mesmo `DistrictRisk[]` que o `RiskMap` (saída de `aggregateByDistrict(society, DISTRICT_CENTROIDS)`), com uma grelha geográfica estática dos 20 distritos PT. A `SocietyPage` é re-estilizada (`.work`/`PageHead`/`Panel`) com dois `SegControl`s: métrica (tensão/gasto/sinais) e vista (Mapa/Cartograma), + painel de detalhe do distrito selecionado, + a previsão e os municípios em painéis.

**Tech Stack:** React 18 + Vite + Tailwind v4 + TS; deck.gl/maplibre (`RiskMap`, preservado); `bun:test`. Componentes da Fase 1 (`Panel`/`PageHead`/`SegControl`) e helpers `eur`/`num`.

**Spec:** `docs/superpowers/specs/2026-06-03-mountain-os-redesign-consola.md` (§4 coexistência mapa/cartograma).

**Branch:** `feat/expansao-osint`. WIP não relacionado — **commitar só os ficheiros listados por tarefa** (`SocietyPage.tsx` é tracked limpo; **`App.tsx` é WIP, NÃO tocar**).

**Decisões:** `RiskMap` (deck.gl) é o default da vista; `Cartogram` é a alternativa. Dados reais via `/society` (`getSociety`) → `aggregateByDistrict`. Sem endpoints novos. Se `/society` estiver esparso, o mapa/cartograma mostram poucos distritos (cobertura honesta).

---

## File Structure

**Novos:**
- `apps/web/src/components/viz/pt-district-grid.ts` — `DISTRICT_GRID` (distrito → `{col,row,code}`) + `GRID_COLS`/`GRID_ROWS`.
- `apps/web/src/components/viz/Cartogram.tsx` — `Cartogram` + helper puro `cartoScore`.
- Testes: `apps/web/tests/pt-district-grid.test.ts`, `apps/web/tests/cartogram-score.test.ts`.

**Modificados (reescrita):**
- `apps/web/src/pages/SocietyPage.tsx`.

**Não tocar:** `App.tsx`, `RiskMap.tsx`/`geo-aggregate.ts`/`pt-districts.ts`/`colors.ts` (reutilizados), `Header.tsx`/`RailNav.tsx`.

---

## Task 1: Grelha de distritos (`pt-district-grid.ts`) — TDD

**Files:**
- Create: `apps/web/src/components/viz/pt-district-grid.ts`
- Test: `apps/web/tests/pt-district-grid.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

Create `apps/web/tests/pt-district-grid.test.ts`:

```ts
import { test, expect } from "bun:test";
import { DISTRICT_GRID, GRID_COLS, GRID_ROWS } from "../src/components/viz/pt-district-grid";
import { DISTRICT_CENTROIDS } from "../src/components/viz/pt-districts";

test("cobre exatamente os 20 distritos/regiões dos centróides", () => {
  const grid = Object.keys(DISTRICT_GRID).sort();
  const cent = Object.keys(DISTRICT_CENTROIDS).sort();
  expect(grid).toEqual(cent);
});

test("todas as células são únicas e dentro de GRID_COLS×GRID_ROWS", () => {
  const seen = new Set<string>();
  for (const [name, p] of Object.entries(DISTRICT_GRID)) {
    expect(p.col, name).toBeGreaterThanOrEqual(0);
    expect(p.col, name).toBeLessThan(GRID_COLS);
    expect(p.row, name).toBeGreaterThanOrEqual(0);
    expect(p.row, name).toBeLessThan(GRID_ROWS);
    const key = `${p.col},${p.row}`;
    expect(seen.has(key), `célula duplicada ${key} (${name})`).toBe(false);
    seen.add(key);
  }
});

test("códigos curtos são únicos", () => {
  const codes = Object.values(DISTRICT_GRID).map((p) => p.code);
  expect(new Set(codes).size).toBe(codes.length);
});
```

- [ ] **Step 2: Correr e confirmar que falha** — `bun test tests/pt-district-grid.test.ts` (cwd `apps/web`). Módulo não encontrado.

- [ ] **Step 3: Implementar**

Create `apps/web/src/components/viz/pt-district-grid.ts`:

```ts
/** Layout geográfico aproximado (5 colunas O→E, 7 linhas N→S) dos distritos PT
 *  + regiões autónomas, para o cartograma de mosaicos. `code` = rótulo curto. */
export const GRID_COLS = 5;
export const GRID_ROWS = 7;

export const DISTRICT_GRID: Record<string, { col: number; row: number; code: string }> = {
  "Viana do Castelo": { col: 1, row: 0, code: "VCT" },
  "Braga": { col: 2, row: 0, code: "BRG" },
  "Bragança": { col: 4, row: 0, code: "BGC" },
  "Porto": { col: 1, row: 1, code: "PRT" },
  "Vila Real": { col: 3, row: 1, code: "VRL" },
  "Aveiro": { col: 1, row: 2, code: "AVE" },
  "Viseu": { col: 2, row: 2, code: "VIS" },
  "Guarda": { col: 3, row: 2, code: "GUA" },
  "Coimbra": { col: 1, row: 3, code: "COI" },
  "Castelo Branco": { col: 3, row: 3, code: "CBR" },
  "Leiria": { col: 1, row: 4, code: "LEI" },
  "Santarém": { col: 2, row: 4, code: "SAN" },
  "Portalegre": { col: 3, row: 4, code: "PTL" },
  "Lisboa": { col: 1, row: 5, code: "LIS" },
  "Setúbal": { col: 2, row: 5, code: "SET" },
  "Évora": { col: 3, row: 5, code: "EVO" },
  "Faro": { col: 1, row: 6, code: "FAR" },
  "Beja": { col: 2, row: 6, code: "BEJ" },
  "Açores": { col: 0, row: 5, code: "AÇO" },
  "Madeira": { col: 0, row: 6, code: "MAD" },
};
```

- [ ] **Step 4: Correr e confirmar que passa** — `bun test tests/pt-district-grid.test.ts` (cwd `apps/web`). 3 pass.

- [ ] **Step 5: Commit (só estes 2 ficheiros)**

```bash
git add apps/web/src/components/viz/pt-district-grid.ts apps/web/tests/pt-district-grid.test.ts
git commit -m "feat(fase4a): grelha geográfica dos distritos PT p/ cartograma (TDD)"
```

---

## Task 2: Componente `Cartogram` + helper `cartoScore` (TDD do helper)

**Files:**
- Create: `apps/web/src/components/viz/Cartogram.tsx`
- Test: `apps/web/tests/cartogram-score.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

Create `apps/web/tests/cartogram-score.test.ts`:

```ts
import { test, expect } from "bun:test";
import { cartoScore } from "../src/components/viz/Cartogram";
import type { DistrictRisk } from "../src/components/viz/geo-aggregate";

const d = (over: Partial<DistrictRisk>): DistrictRisk => ({ district: "X", lng: 0, lat: 0, spending: 0, signals: 0, count: 0, tension: 0, ...over });

test("tensão: passthroughclamp 0..100", () => {
  expect(cartoScore(d({ tension: 73 }), "tension", 999)).toBe(73);
  expect(cartoScore(d({ tension: 140 }), "tension", 999)).toBe(100);
});

test("gasto/sinais: normaliza pelo máximo para 0..100", () => {
  expect(cartoScore(d({ spending: 50 }), "spending", 200)).toBe(25);
  expect(cartoScore(d({ signals: 4 }), "signals", 8)).toBe(50);
});

test("máximo 0 → 0 (sem divisão por zero)", () => {
  expect(cartoScore(d({ spending: 10 }), "spending", 0)).toBe(0);
});
```

- [ ] **Step 2: Correr e confirmar que falha** — `bun test tests/cartogram-score.test.ts` (cwd `apps/web`). Módulo não encontrado.

- [ ] **Step 3: Implementar**

Create `apps/web/src/components/viz/Cartogram.tsx`:

```tsx
import { DISTRICT_GRID, GRID_COLS, GRID_ROWS } from "./pt-district-grid";
import { riskColor } from "./colors";
import type { DistrictRisk } from "./geo-aggregate";

export type CartogramMetric = "tension" | "spending" | "signals";

/** Score 0..100 de um distrito para a métrica escolhida. `max` é o máximo da métrica
 *  no conjunto (para normalizar gasto/sinais). Tensão já vem em 0..100. */
export function cartoScore(d: DistrictRisk, metric: CartogramMetric, max: number): number {
  if (metric === "tension") return Math.max(0, Math.min(100, d.tension));
  const v = metric === "spending" ? d.spending : d.signals;
  return max > 0 ? (v / max) * 100 : 0;
}

const rgba = (s: number) => { const [r, g, b, a] = riskColor(s); return `rgba(${r},${g},${b},${a / 255})`; };

/** Cartograma de mosaicos 5×7 por distrito (alternativa ao mapa deck.gl). */
export function Cartogram({ data, metric = "tension", selected, onPick, compact }: {
  data: DistrictRisk[]; metric?: CartogramMetric; selected?: string | null; onPick?: (d: DistrictRisk) => void; compact?: boolean;
}) {
  const byDistrict = new Map(data.map((d) => [d.district, d]));
  const max = Math.max(1, ...data.map((d) => (metric === "spending" ? d.spending : metric === "signals" ? d.signals : 0)));
  // distrito que ocupa cada célula (col,row)
  const districtAt = (col: number, row: number) =>
    Object.keys(DISTRICT_GRID).find((k) => DISTRICT_GRID[k].col === col && DISTRICT_GRID[k].row === row);

  const cells = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const name = districtAt(col, row);
      const d = name ? byDistrict.get(name) : undefined;
      cells.push(
        <div key={`${col},${row}`}>
          {name && d ? (
            <div className={`dtile${selected === d.district ? " sel" : ""}`}
              style={{ background: rgba(cartoScore(d, metric, max)) }}
              onClick={() => onPick?.(d)}
              title={`${d.district} · tensão ${Math.round(d.tension)} · sinais ${d.signals}`}>
              <span className="code">{DISTRICT_GRID[name].code}</span>
              {!compact && <span className="rv">{Math.round(cartoScore(d, metric, max))}</span>}
            </div>
          ) : name ? (
            <div className="dtile" style={{ background: "var(--panel)", opacity: 0.5 }} title={`${name} · sem dados`}>
              <span className="code" style={{ color: "var(--ink-4)" }}>{DISTRICT_GRID[name].code}</span>
            </div>
          ) : <div />}
        </div>,
      );
    }
  }
  return <div className="cartogram" style={{ gridTemplateColumns: `repeat(${GRID_COLS}, 1fr)` }}>{cells}</div>;
}
```

- [ ] **Step 4: Correr e confirmar que passa** — `bun test tests/cartogram-score.test.ts` (cwd `apps/web`). 3 pass.

- [ ] **Step 5: Typecheck + build** — `bunx tsc --noEmit` (só `TS2688`) e `bun run build` (`✓ built`). (cwd `apps/web`)

- [ ] **Step 6: Commit (só estes 2 ficheiros)**

```bash
git add apps/web/src/components/viz/Cartogram.tsx apps/web/tests/cartogram-score.test.ts
git commit -m "feat(fase4a): Cartogram (mosaicos por distrito) + cartoScore (TDD)"
```

---

## Task 3: `/sociedade` — consola + RiskMap + toggle Cartograma

**Files:**
- Modify (rewrite): `apps/web/src/pages/SocietyPage.tsx`

- [ ] **Step 1: Substituir o conteúdo inteiro por:**

```tsx
import { useEffect, useMemo, useState } from "react";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { SegControl } from "../components/system/charts";
import { RiskMap } from "../components/viz/RiskMap";
import { Cartogram, type CartogramMetric } from "../components/viz/Cartogram";
import { aggregateByDistrict, type DistrictRisk } from "../components/viz/geo-aggregate";
import { DISTRICT_CENTROIDS } from "../components/viz/pt-districts";
import { getSociety } from "../api";
import { eur, num } from "../format";
import type { MunicipalityImpact } from "../types";

const METRICS: [CartogramMetric, string][] = [["tension", "TENSÃO"], ["spending", "GASTO"], ["signals", "SINAIS"]];
const VIEWS: [string, string][] = [["mapa", "Mapa"], ["cartograma", "Cartograma"]];
const tensionColor = (t: number) => (t >= 66 ? "var(--hostile)" : t >= 33 ? "var(--watch)" : "var(--good)");

export function SocietyPage() {
  const [munis, setMunis] = useState<MunicipalityImpact[]>([]);
  const [loading, setLoading] = useState(true);
  const [metric, setMetric] = useState<CartogramMetric>("tension");
  const [view, setView] = useState("mapa");
  const [sel, setSel] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getSociety().then((m) => { if (alive) { setMunis(m); setLoading(false); } }).catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const districts = useMemo(() => aggregateByDistrict(munis, DISTRICT_CENTROIDS), [munis]);
  const selDistrict = districts.find((d) => d.district === sel) ?? null;
  const selMunis = useMemo(
    () => (sel ? munis.filter((m) => m.region === sel).sort((a, b) => b.tensionIndex - a.tensionIndex) : []),
    [munis, sel],
  );
  const totalSpending = munis.reduce((a, m) => a + (m.totalSpending || 0), 0);
  const worst = districts.slice().sort((a, b) => b.tension - a.tension)[0];

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Análise / Sociedade" title="Impacto territorializado"
        desc="O risco projetado sobre o território — distrito a distrito."
        right={<SegControl value={metric} options={METRICS} onChange={(m) => setMetric(m as CartogramMetric)} />} />

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Municípios" v={loading ? "…" : num(munis.length)} />
        <Kpi k="Distritos com dados" v={loading ? "…" : num(districts.length)} />
        <Kpi k="Gasto total" v={loading ? "…" : eur(totalSpending)} />
        <Kpi k="Distrito de maior tensão" v={worst ? worst.district : "—"} sub={worst ? `tensão ${Math.round(worst.tension)}` : undefined} />
      </div>

      <div className="grid col-32">
        <Panel title="Risco por distrito" className="min-h-[320px]"
          right={<SegControl value={view} options={VIEWS} onChange={setView} />} bodyStyle={{ padding: view === "cartograma" ? 16 : 0 }}>
          <div style={{ height: "58vh", overflow: "hidden" }}>
            {loading ? <div style={{ display: "grid", placeItems: "center", height: "100%", fontSize: 13, color: "var(--ink-3)" }}>a cruzar dados…</div>
              : districts.length === 0 ? <div style={{ display: "grid", placeItems: "center", height: "100%", fontSize: 12, color: "var(--ink-4)" }}>Sem dados de sociedade para o território.</div>
                : view === "cartograma"
                  ? <div style={{ maxWidth: 520, margin: "0 auto" }}>
                      <Cartogram data={districts} metric={metric} selected={sel} onPick={(d) => setSel(d.district)} />
                      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16, justifyContent: "center" }}>
                        <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>BAIXO</span>
                        <div style={{ width: 200, height: 8, background: "linear-gradient(90deg, var(--good), var(--watch), var(--hostile))" }} />
                        <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>ALTO</span>
                      </div>
                    </div>
                  : <RiskMap society={munis} onDistrictClick={(d) => setSel(d.district)} />}
          </div>
        </Panel>

        <Panel title={selDistrict ? selDistrict.district : "Selecione um distrito"} bodyStyle={{ padding: selDistrict ? 0 : 16 }}>
          {selDistrict ? (
            <div>
              <div style={{ padding: 14, borderBottom: "1px solid var(--line)" }}>
                <div className="kv"><span className="k">TENSÃO MÁX.</span><span className="v" style={{ color: tensionColor(selDistrict.tension) }}>{Math.round(selDistrict.tension)}</span></div>
                <div className="kv"><span className="k">GASTO</span><span className="v">{eur(selDistrict.spending)}</span></div>
                <div className="kv"><span className="k">SINAIS</span><span className="v">{num(selDistrict.signals)}</span></div>
                <div className="kv"><span className="k">CONTRATOS</span><span className="v">{num(selDistrict.count)}</span></div>
              </div>
              <div className="mono" style={{ fontSize: 9.5, letterSpacing: "0.12em", color: "var(--ink-3)", padding: "10px 14px 4px" }}>MUNICÍPIOS DE MAIOR TENSÃO</div>
              {selMunis.slice(0, 8).map((m) => (
                <div key={m.name} className="row-card" style={{ cursor: "default" }}>
                  <span className="tdot" style={{ background: tensionColor(m.tensionIndex), width: 8, height: 8 }} />
                  <span style={{ flex: 1, fontSize: 12 }}>{m.name}</span>
                  <span className="mono" style={{ fontSize: 10, color: "var(--ink-3)" }}>{m.tensionIndex} · {eur(m.perCapita)}/hab</span>
                </div>
              ))}
              {selMunis.length === 0 && <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>Sem municípios registados neste distrito.</div>}
            </div>
          ) : <div style={{ fontSize: 12, color: "var(--ink-3)", lineHeight: 1.6 }}>Clica num distrito no mapa ou cartograma para ver o detalhe: tensão, gasto, sinais e os municípios mais expostos.</div>}
        </Panel>
      </div>
    </div></div>
  );
}
```

> Nota: removeu-se o `ForecastChart`/`getForecast` desta vista (mudou o foco para o mapa territorial). A previsão de gasto reaparece na Fase 4B (Panorama) se fizer sentido; não é regressão de dados (continua disponível via `/society/forecast`).

- [ ] **Step 2: Typecheck + build** — `bunx tsc --noEmit` (só `TS2688`; remove imports não usados se assinalados) e `bun run build` (`✓ built`). (cwd `apps/web`)

- [ ] **Step 3: Commit (só este ficheiro)**

```bash
git add apps/web/src/pages/SocietyPage.tsx
git commit -m "feat(fase4a): Sociedade na consola — RiskMap (deck.gl) + toggle Cartograma + métrica"
```

---

## Task 4: Verificação da Fase 4A

- [ ] **Step 1: Testes web** — `bun test` (cwd `apps/web`). Expected: tudo passa (inclui `pt-district-grid`, `cartogram-score`).
- [ ] **Step 2: Typecheck + build** — `bunx tsc --noEmit && bun run build` (cwd `apps/web`). Só `TS2688`; `✓ built`.
- [ ] **Step 3: Browser (servidores em :5173/:3001), `?noboot`.** Abre `/sociedade`. Confirma (screenshot):
  - PageHead "Impacto territorializado" + `SegControl` de métrica (TENSÃO/GASTO/SINAIS); KPIs; sem cabeçalho duplicado.
  - Painel "Risco por distrito" com `SegControl` **Mapa/Cartograma**: por defeito o **deck.gl `RiskMap`** (colunas 3D sobre PT); alternar para **Cartograma** mostra os mosaicos 5×7 coloridos por métrica + legenda baixo→alto.
  - Clicar num distrito (mapa OU cartograma) preenche o painel de detalhe (tensão/gasto/sinais/contratos + municípios). Mudar a métrica recolore o cartograma.
  - Consola sem erros. (deck.gl/WebGL: dar ~8s antes do screenshot; se `/society` estiver esparso, poucos distritos — cobertura honesta.)
- [ ] **Step 4: Relatório (PT-PT):** Sociedade na consola com mapa deck.gl (default) + cartograma (toggle) + métrica; Cartogram/grelha novos com testes; build/testes verdes. A seguir: Fase 4B (Situação/Panorama/Histórico/Indicadores).

---

## Self-Review

**Cobertura do spec (4A):** Cartograma (mosaicos) novo → Tasks 1–2 ✓; Sociedade com deck.gl default + toggle cartograma + métrica → Task 3 ✓ (decisão "manter deck.gl + adicionar cartograma"). `.work`/`PageHead` (a página não tinha Header, mas agora entra na moldura correta). Dados reais via `/society`→`aggregateByDistrict`.

**Placeholder scan:** sem TBD/TODO. Nota explícita sobre remover o ForecastChart desta vista (decisão de foco, não regressão).

**Consistência de tipos:** `DistrictRisk` (geo-aggregate) consumido por `RiskMap` (existente) e `Cartogram` (novo); `CartogramMetric` partilhado; `cartoScore` testado; `DISTRICT_GRID` cobre exatamente `DISTRICT_CENTROIDS` (testado); `SegControl<string>` para vista, `SegControl` de métrica com cast `as CartogramMetric`; `riskColor` (colors.ts) reutilizado; `eur`/`num` de format. `RiskMap.onDistrictClick`/`Cartogram.onPick` ambos dão `DistrictRisk` → `setSel(d.district)`.

**Não-regressão:** rotas inalteradas; `RiskMap`/`geo-aggregate`/`pt-districts`/`colors` reutilizados sem alteração; WebGL não testado (browser-verify).
