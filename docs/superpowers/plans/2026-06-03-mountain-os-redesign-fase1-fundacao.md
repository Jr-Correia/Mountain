# Mountain OS Redesign — Fase 1: Fundação (Consola de Inteligência)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Estabelecer o sistema de design "consola de inteligência" (port do estilo de referência TugaTir) + a moldura completa da app (classbar, topbar, nav agrupada, statusbar, boot, tweaks) + a biblioteca de componentes base partilhada — sem ainda reconstruir as páginas de conteúdo.

**Architecture:** Porta-se o `styles.css` da maqueta de referência (`C:\Users\jrafa\Downloads\TugaTir\mountain`) como uma folha de estilos dedicada (`console.css`, importada depois do `index.css`), recriam-se os componentes do `ui.jsx` como TSX tipado, e substitui-se o `AppShell` (flex simples) por uma grelha `.app.mtn` de consola. Mantém-se o react-router, o Command Palette (⌘K) e a API real. As páginas continuam a renderizar dentro da nova `<main>` sem alteração de rotas (são restyladas nas fases seguintes).

**Tech Stack:** React 18 + Vite + Tailwind v4 + TypeScript + react-router-dom 6; `bun:test` + `@testing-library/react` + happy-dom. Fontes IBM Plex Sans/Mono já carregadas no `index.html`.

**Referência (read-only, NÃO commitar):** `C:\Users\jrafa\Downloads\TugaTir\mountain\{styles.css,ui.jsx,app.jsx,views*.jsx,net.jsx}`.

**Spec:** `docs/superpowers/specs/2026-06-03-mountain-os-redesign-consola.md`.

**Branch:** trabalhar no branch atual `feat/expansao-osint`. Há WIP não relacionado no working tree — **commitar apenas os ficheiros listados em cada tarefa**.

---

## File Structure

**Novos:**
- `apps/web/src/console.css` — port do sistema de design (tokens oklch, densidade, classes estruturais).
- `apps/web/src/components/system/console-format.ts` — helpers puros: `riscoColor`, `sevColor`, `daysAgo`, `hoursAgo`, `zulu`, `dstr`.
- `apps/web/src/components/system/tweaks.tsx` — `TweaksProvider`, `useTweaks`, `parseTweaks` (puro), `applyTweaks` (efeitos).
- `apps/web/src/components/system/charts.tsx` — `Spark`, `MiniBars`, `HBar`, `Meter`, `Gauge`, `LineChart`, `SegControl` (+ helpers puros `sparkPath`, `gaugeArc`).
- `apps/web/src/components/system/Panel.tsx` — `Panel`, `PageHead`, `Kpi`.
- `apps/web/src/components/system/rows.tsx` — `EntAvatar`, `KindTag`, `RiscoChip`, `SevChip`, `SignalRow`, `EntityRow` (+ tipos `SignalRowVM`, `EntityRowVM`).
- `apps/web/src/components/system/Classbar.tsx`, `Statusbar.tsx`, `Boot.tsx`, `Topbar.tsx`, `GroupedNav.tsx`.
- Testes: `apps/web/tests/console-format.test.ts`, `tweaks.test.ts`, `charts-helpers.test.ts`.

**Modificados:**
- `apps/web/src/main.tsx` — importar `console.css`.
- `apps/web/src/components/system/AppShell.tsx` — grelha `.app.mtn` + providers.

**Preservados sem toque nesta fase:** todas as `pages/*.tsx`, `RailNav.tsx` (substituído por `GroupedNav` mas mantido em disco até à limpeza final), `Header.tsx` (idem), `RiskMap.tsx`, `GraphPage.tsx`.

---

## Task 1: Camada de design (`console.css`)

**Files:**
- Create: `apps/web/src/console.css`
- Modify: `apps/web/src/main.tsx`

- [ ] **Step 1: Criar `console.css` a partir da referência**

Copia o conteúdo **integral** de `C:\Users\jrafa\Downloads\TugaTir\mountain\styles.css` para `apps/web/src/console.css`. Depois aplica estas edições exatas:

1. No seletor `body`, **remove** `overflow: hidden;` (a app real faz scroll por painel; o `#root` é que fixa a altura). Mantém o resto do `body`.
2. **Remove** o bloco `#root { height: 100vh; }` (o `#root` já é estilizado pelo Tailwind/index.css; em vez disso confiamos no `.app` para a altura).
3. **Remove** a regra `.rail { ... }` e `.rbtn ...` inteiras (o rail de ícones não é usado — usamos `.nav`). Mantém `.nav`, `.nav-*`.
4. No fim do ficheiro, acrescenta o bloco abaixo (scanlines como classe utilitária, em vez de inline):

```css
/* scanlines overlay (ligado/desligado pelo painel de Tweaks) */
.scanlines::after {
  content: ""; position: fixed; inset: 0; z-index: 100; pointer-events: none;
  background: repeating-linear-gradient(0deg, rgba(0,0,0,0.15) 0, rgba(0,0,0,0) 2px, rgba(0,0,0,0) 3px);
  opacity: 0.45;
}
```

- [ ] **Step 2: Importar `console.css` em `main.tsx`**

Em `apps/web/src/main.tsx`, **depois** da linha que importa `./index.css`, adiciona:

```ts
import "./console.css";
```

(Ordem importa: `console.css` depois de `index.css` para que as regras de `body`/tokens vençam.)

- [ ] **Step 3: Verificar o build**

Run: `cd apps/web && bun run build`
Expected: `✓ built` sem erros.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/console.css apps/web/src/main.tsx
git commit -m "feat(redesign): camada de design consola (console.css)"
```

---

## Task 2: Helpers puros (`console-format.ts`) — TDD

**Files:**
- Create: `apps/web/src/components/system/console-format.ts`
- Test: `apps/web/tests/console-format.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

Create `apps/web/tests/console-format.test.ts`:

```ts
import { test, expect } from "bun:test";
import { riscoColor, sevColor, daysAgo, hoursAgo, zulu, dstr } from "../src/components/system/console-format";

test("riscoColor: limiares alto/médio/baixo", () => {
  expect(riscoColor(0.9)).toBe("var(--hostile)");
  expect(riscoColor(0.5)).toBe("var(--watch)");
  expect(riscoColor(0.1)).toBe("var(--good)");
});

test("sevColor: alto/medio/baixo", () => {
  expect(sevColor("alto")).toBe("var(--hostile)");
  expect(sevColor("medio")).toBe("var(--watch)");
  expect(sevColor("baixo")).toBe("var(--neutral)");
});

test("daysAgo / hoursAgo formatam relativo", () => {
  const now = new Date("2026-06-03T12:00:00Z").getTime();
  expect(daysAgo(new Date("2026-06-01T12:00:00Z").getTime(), now)).toBe("há 2d");
  expect(daysAgo(now, now)).toBe("hoje");
  expect(hoursAgo(5)).toBe("há 5h");
  expect(hoursAgo(null)).toBe("—");
});

test("zulu / dstr formatam UTC", () => {
  const d = new Date("2026-06-03T09:07:05Z");
  expect(zulu(d)).toBe("09:07:05");
  expect(dstr(d)).toBe("2026-06-03");
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `cd apps/web && bun test tests/console-format.test.ts`
Expected: FAIL — `Cannot find module '../src/components/system/console-format'`.

- [ ] **Step 3: Implementação mínima**

Create `apps/web/src/components/system/console-format.ts`:

```ts
/** Cor (CSS var) por risco composto 0..1. */
export function riscoColor(v: number): string {
  return v > 0.66 ? "var(--hostile)" : v > 0.4 ? "var(--watch)" : "var(--good)";
}

/** Cor (CSS var) por severidade textual. */
export function sevColor(sev: string): string {
  return sev === "alto" ? "var(--hostile)" : sev === "medio" ? "var(--watch)" : "var(--neutral)";
}

const DAY = 86_400_000;

/** "hoje" / "há Nd" a partir de um timestamp (ms). `now` injetável para testes. */
export function daysAgo(ts: number, now: number = Date.now()): string {
  const d = Math.floor((now - ts) / DAY);
  return d <= 0 ? "hoje" : `há ${d}d`;
}

/** "há Nh" a partir de um número de horas (ou "—" se null). */
export function hoursAgo(h: number | null): string {
  return h == null ? "—" : `há ${Math.round(h)}h`;
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** Relógio Zulu HH:MM:SS em UTC. */
export function zulu(d: Date): string {
  return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
}

/** Data YYYY-MM-DD em UTC. */
export function dstr(d: Date): string {
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `cd apps/web && bun test tests/console-format.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/console-format.ts apps/web/tests/console-format.test.ts
git commit -m "feat(redesign): helpers puros da consola (cores, relativo, relógio)"
```

---

## Task 3: Painel de Tweaks (`tweaks.tsx`) — TDD do parser

**Files:**
- Create: `apps/web/src/components/system/tweaks.tsx`
- Test: `apps/web/tests/tweaks.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

Create `apps/web/tests/tweaks.test.ts`:

```ts
import { test, expect } from "bun:test";
import { parseTweaks, DEFAULT_TWEAKS } from "../src/components/system/tweaks";

test("parseTweaks: null devolve defaults", () => {
  expect(parseTweaks(null)).toEqual(DEFAULT_TWEAKS);
});

test("parseTweaks: JSON inválido devolve defaults", () => {
  expect(parseTweaks("{nope")).toEqual(DEFAULT_TWEAKS);
});

test("parseTweaks: faz merge de chaves conhecidas e ignora desconhecidas", () => {
  const r = parseTweaks(JSON.stringify({ accent: "#e0a23a", lixo: 1 }));
  expect(r.accent).toBe("#e0a23a");
  expect(r.density).toBe(DEFAULT_TWEAKS.density);
  expect((r as Record<string, unknown>).lixo).toBeUndefined();
});

test("parseTweaks: valida density contra a lista permitida", () => {
  expect(parseTweaks(JSON.stringify({ density: "comfy" })).density).toBe("comfy");
  expect(parseTweaks(JSON.stringify({ density: "xpto" })).density).toBe(DEFAULT_TWEAKS.density);
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `cd apps/web && bun test tests/tweaks.test.ts`
Expected: FAIL — módulo não encontrado.

- [ ] **Step 3: Implementação**

Create `apps/web/src/components/system/tweaks.tsx`:

```tsx
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Density = "compact" | "regular" | "comfy";
export interface Tweaks {
  accent: string;
  density: Density;
  scanlines: boolean;
}

export const DEFAULT_TWEAKS: Tweaks = { accent: "#5cc7e0", density: "regular", scanlines: true };
export const ACCENTS = ["#5cc7e0", "#e0a23a", "#5fcf8e", "#9b8cff", "#e8704f"];
const DENSITIES: Density[] = ["compact", "regular", "comfy"];
const STORAGE_KEY = "mtn.tweaks";

/** Faz merge seguro do JSON guardado com os defaults; ignora chaves/valores inválidos. */
export function parseTweaks(raw: string | null): Tweaks {
  if (!raw) return { ...DEFAULT_TWEAKS };
  let obj: Record<string, unknown>;
  try { obj = JSON.parse(raw) as Record<string, unknown>; } catch { return { ...DEFAULT_TWEAKS }; }
  const out: Tweaks = { ...DEFAULT_TWEAKS };
  if (typeof obj.accent === "string") out.accent = obj.accent;
  if (typeof obj.density === "string" && DENSITIES.includes(obj.density as Density)) out.density = obj.density as Density;
  if (typeof obj.scanlines === "boolean") out.scanlines = obj.scanlines;
  return out;
}

/** Aplica os tweaks ao <html> (efeito). */
export function applyTweaks(t: Tweaks): void {
  const el = document.documentElement;
  el.style.setProperty("--accent", t.accent);
  el.setAttribute("data-density", t.density);
}

interface Ctx { tweaks: Tweaks; setTweak: <K extends keyof Tweaks>(k: K, v: Tweaks[K]) => void; }
const TweaksContext = createContext<Ctx>({ tweaks: DEFAULT_TWEAKS, setTweak: () => {} });
export const useTweaks = () => useContext(TweaksContext);

export function TweaksProvider({ children }: { children: ReactNode }) {
  const [tweaks, setTweaks] = useState<Tweaks>(() =>
    parseTweaks(typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null),
  );
  useEffect(() => {
    applyTweaks(tweaks);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tweaks)); } catch { /* ignora */ }
  }, [tweaks]);
  const setTweak: Ctx["setTweak"] = (k, v) => setTweaks((s) => ({ ...s, [k]: v }));
  return <TweaksContext.Provider value={{ tweaks, setTweak }}>{children}</TweaksContext.Provider>;
}

/** Painel flutuante de Tweaks (canto inferior-direito). */
export function TweaksPanel() {
  const { tweaks, setTweak } = useTweaks();
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: "fixed", right: 14, bottom: 34, zIndex: 120 }}>
      {open && (
        <div className="panel" style={{ width: 210, marginBottom: 8 }}>
          <div className="panel-h"><span className="dot" />APARÊNCIA</div>
          <div className="panel-b" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)", letterSpacing: "0.12em", marginBottom: 6 }}>ACENTO</div>
              <div style={{ display: "flex", gap: 6 }}>
                {ACCENTS.map((c) => (
                  <button key={c} onClick={() => setTweak("accent", c)} title={c}
                    style={{ width: 22, height: 22, background: c, border: tweaks.accent === c ? "2px solid var(--ink)" : "1px solid var(--line)", cursor: "pointer" }} />
                ))}
              </div>
            </div>
            <div>
              <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)", letterSpacing: "0.12em", marginBottom: 6 }}>DENSIDADE</div>
              <div className="seg-ctrl">
                {DENSITIES.map((d) => (
                  <button key={d} className={tweaks.density === d ? "on" : ""} onClick={() => setTweak("density", d)}>{d}</button>
                ))}
              </div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--ink-2)", cursor: "pointer" }}>
              <input type="checkbox" checked={tweaks.scanlines} onChange={(e) => setTweak("scanlines", e.target.checked)} />
              Linhas de varredura
            </label>
          </div>
        </div>
      )}
      <button className="kbtn" onClick={() => setOpen((o) => !o)} style={{ float: "right" }}>⚙ TWEAKS</button>
    </div>
  );
}
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `cd apps/web && bun test tests/tweaks.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/tweaks.tsx apps/web/tests/tweaks.test.ts
git commit -m "feat(redesign): contexto + painel de Tweaks (acento/densidade/scanlines)"
```

---

## Task 4: Gráficos primitivos (`charts.tsx`) — TDD dos helpers

**Files:**
- Create: `apps/web/src/components/system/charts.tsx`
- Test: `apps/web/tests/charts-helpers.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

Create `apps/web/tests/charts-helpers.test.ts`:

```ts
import { test, expect } from "bun:test";
import { sparkPath, gaugeArc, clampPct } from "../src/components/system/charts";

test("sparkPath: gera um path 'M…L…' com o nº certo de pontos", () => {
  const d = sparkPath([0, 10, 5], 100, 36);
  expect(d.startsWith("M")).toBe(true);
  expect((d.match(/[ML]/g) || []).length).toBe(3);
});

test("sparkPath: série vazia devolve string vazia", () => {
  expect(sparkPath([], 100, 36)).toBe("");
});

test("clampPct: limita a 0..100", () => {
  expect(clampPct(1.5)).toBe(100);
  expect(clampPct(-0.2)).toBe(0);
  expect(clampPct(0.5)).toBe(50);
});

test("gaugeArc: v=0 fica à esquerda, v=1 à direita (cx±r)", () => {
  const a0 = gaugeArc(0, 70, 64, 52);
  const a1 = gaugeArc(1, 70, 64, 52);
  expect(Math.round(a0.x)).toBe(18);  // 70 - 52
  expect(Math.round(a1.x)).toBe(122); // 70 + 52
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `cd apps/web && bun test tests/charts-helpers.test.ts`
Expected: FAIL — módulo não encontrado.

- [ ] **Step 3: Implementação**

Create `apps/web/src/components/system/charts.tsx`:

```tsx
import { riscoColor } from "./console-format";

// ── helpers puros (testados) ───────────────────────────────────────────────
export function clampPct(v: number): number { return Math.max(0, Math.min(100, v * 100)); }

export function sparkPath(data: number[], w: number, h: number, min?: number, max?: number): string {
  if (!data.length) return "";
  const lo = min ?? Math.min(...data), hi = max ?? Math.max(...data), span = hi - lo || 1;
  return data
    .map((v, i) => {
      const x = (i / (data.length - 1 || 1)) * w;
      const y = h - 3 - ((v - lo) / span) * (h - 6);
      return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

export function gaugeArc(v: number, cx: number, cy: number, r: number): { x: number; y: number } {
  const ang = Math.PI * (1 - Math.max(0, Math.min(1, v)));
  return { x: cx + r * Math.cos(ang), y: cy - r * Math.sin(ang) };
}

// ── componentes ────────────────────────────────────────────────────────────
export function Spark({ data, color = "var(--accent)", h = 36, fill = true }: { data: number[]; color?: string; h?: number; fill?: boolean }) {
  if (!data.length) return <svg height={h} />;
  const W = 100, d = sparkPath(data, W, h);
  const last = data[data.length - 1], lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1;
  const lx = W, ly = h - 3 - ((last - lo) / span) * (h - 6);
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" style={{ width: "100%", height: h, display: "block" }}>
      {fill && <path d={`${d} L ${W} ${h} L 0 ${h} Z`} fill={color} opacity="0.12" />}
      <path d={d} fill="none" stroke={color} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r="1.8" fill={color} />
    </svg>
  );
}

export function MiniBars({ data, color = "var(--accent)", h = 40, labels }: { data: number[]; color?: string; h?: number; labels?: (string | number)[] }) {
  const hi = Math.max(...data) || 1;
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: h }}>
      {data.map((v, i) => (
        <div key={i} title={labels ? `${labels[i]}: ${v}` : String(v)}
          style={{ flex: 1, height: `${Math.max(2, (v / hi) * h)}px`, background: color, opacity: 0.4 + 0.6 * (v / hi) }} />
      ))}
    </div>
  );
}

export function HBar({ lab, val, pct, color = "var(--accent)", fmt }: { lab: string; val: number; pct: number; color?: string; fmt?: (v: number) => string }) {
  return (
    <div className="hbar">
      <span className="lab" title={lab}>{lab}</span>
      <span className="track"><i style={{ width: `${Math.max(2, pct * 100)}%`, background: color }} /></span>
      <span className="val">{fmt ? fmt(val) : val}</span>
    </div>
  );
}

export function Meter({ v, color }: { v: number; color?: string }) {
  return <span className="meter"><i style={{ width: `${clampPct(v)}%`, background: color ?? riscoColor(v) }} /></span>;
}

export function Gauge({ v }: { v: number }) {
  const r = 52, cx = 70, cy = 64, { x, y } = gaugeArc(v, cx, cy, r);
  return (
    <svg viewBox="0 0 140 78" style={{ width: 160 }}>
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="var(--panel-hi)" strokeWidth="9" />
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${x} ${y}`} fill="none" stroke={riscoColor(v)} strokeWidth="9" />
      <text x={cx} y={cy - 6} textAnchor="middle" fontFamily="var(--mono)" fontSize="22" fill="var(--ink)">{(v * 100).toFixed(0)}</text>
      <text x={cx} y={cy + 10} textAnchor="middle" fontFamily="var(--mono)" fontSize="8" fill="var(--ink-3)" letterSpacing="2">ÍNDICE</text>
    </svg>
  );
}

export function LineChart({ data, color = "var(--accent)", h = 120 }: { data: number[]; color?: string; h?: number }) {
  if (!data.length) return <svg height={h} />;
  const W = 320, lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1 || 1)) * W, h - 14 - ((v - lo) / span) * (h - 28)] as const);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" style={{ width: "100%", height: h, display: "block" }}>
      {[0, 0.5, 1].map((g, i) => <line key={i} x1="0" x2={W} y1={14 + g * (h - 28)} y2={14 + g * (h - 28)} stroke="var(--line-soft)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
      <path d={`${d} L ${W} ${h} L 0 ${h} Z`} fill={color} opacity="0.10" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.4" fill={color} />
    </svg>
  );
}

export function SegControl<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg-ctrl">
      {options.map(([v, label]) => (
        <button key={v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `cd apps/web && bun test tests/charts-helpers.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/charts.tsx apps/web/tests/charts-helpers.test.ts
git commit -m "feat(redesign): gráficos primitivos (Spark/Meter/Gauge/LineChart/SegControl)"
```

---

## Task 5: Chrome de painel (`Panel.tsx`)

**Files:**
- Create: `apps/web/src/components/system/Panel.tsx`

- [ ] **Step 1: Implementação**

Create `apps/web/src/components/system/Panel.tsx`:

```tsx
import type { CSSProperties, ReactNode } from "react";

export function Panel({ title, right, children, dot = true, style, bodyStyle, pad }: {
  title: ReactNode; right?: ReactNode; children: ReactNode; dot?: boolean;
  style?: CSSProperties; bodyStyle?: CSSProperties; pad?: boolean;
}) {
  return (
    <div className="panel" style={style}>
      <div className="panel-h">{dot && <span className="dot" />}{title}{right && <div className="right">{right}</div>}</div>
      <div className="panel-b" style={{ ...(pad ? { padding: 12 } : null), ...bodyStyle }}>{children}</div>
    </div>
  );
}

export function PageHead({ crumb, title, desc, right }: { crumb?: ReactNode; title: ReactNode; desc?: ReactNode; right?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {crumb && <div className="crumbs">{crumb}</div>}
        <h1>{title}</h1>
        {desc && <div className="desc">{desc}</div>}
      </div>
      {right && <div className="head-right">{right}</div>}
    </div>
  );
}

export function Kpi({ k, v, sub, delta, accent }: { k: ReactNode; v: ReactNode; sub?: ReactNode; delta?: number; accent?: boolean }) {
  return (
    <div className="kpi">
      {accent && <span className="accentbar" />}
      {delta !== undefined && <span className={`delta ${delta >= 0 ? "up" : "dn"}`}>{delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}%</span>}
      <span className="k">{k}</span>
      <span className="v">{v}</span>
      {sub && <span className="sub">{sub}</span>}
    </div>
  );
}
```

- [ ] **Step 2: Verificar typecheck**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: sem erros novos referentes a `Panel.tsx`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/system/Panel.tsx
git commit -m "feat(redesign): Panel/PageHead/Kpi"
```

---

## Task 6: Linhas de domínio (`rows.tsx`)

**Files:**
- Create: `apps/web/src/components/system/rows.tsx`

- [ ] **Step 1: Implementação**

Create `apps/web/src/components/system/rows.tsx` (componentes recebem **view-models** explícitos; as páginas mapearão a API→VM nas fases seguintes):

```tsx
import { riscoColor, sevColor, daysAgo } from "./console-format";
import { Meter } from "./charts";
import { eur } from "../../format";

export type EntKind = "empresa" | "organismo" | "pessoa";

export function EntAvatar({ kind, nome }: { kind: EntKind; nome: string }) {
  const init = kind === "pessoa" ? nome.replace(/[^A-ZÁÉ]/g, "").slice(0, 2) : nome.slice(0, 2).toUpperCase();
  return <span className={`avatar ${kind}`}>{init}</span>;
}

export function KindTag({ kind }: { kind: EntKind }) {
  const m: Record<EntKind, string> = { empresa: "EMPRESA", organismo: "ORGANISMO", pessoa: "PESSOA" };
  return <span className="tag">{m[kind]}</span>;
}

export function RiscoChip({ r }: { r: number }) {
  const lvl = r > 0.66 ? "ALTO" : r > 0.4 ? "MÉDIO" : "BAIXO";
  const c = riscoColor(r);
  return <span className="chip" style={{ color: c, borderColor: `color-mix(in oklch, ${c}, transparent 55%)` }}>RISCO {lvl}</span>;
}

export function SevChip({ sev }: { sev: "alto" | "medio" | "baixo" }) {
  const m = { alto: "ALTO", medio: "MÉDIO", baixo: "BAIXO" } as const;
  const c = sevColor(sev);
  return <span className="chip" style={{ color: c, borderColor: `color-mix(in oklch, ${c}, transparent 50%)` }}>{m[sev]}</span>;
}

export interface SignalRowVM {
  id: string; sev: "alto" | "medio" | "baixo"; tipo: string; txt: string;
  entidade?: string; entidadeNome?: string; contrato?: string; valor?: number; confianca?: number; data?: number;
}

export function SignalRow({ s, onEntity, compact }: { s: SignalRowVM; onEntity?: (id: string) => void; compact?: boolean }) {
  return (
    <div className="row-card" onClick={() => s.entidade && onEntity?.(s.entidade)}>
      <span className="tdot" style={{ background: sevColor(s.sev), width: 9, height: 9 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
          <span className="mono" style={{ fontSize: 9.5, color: sevColor(s.sev), letterSpacing: "0.08em" }}>{s.tipo}</span>
          <span style={{ fontSize: 12.5, fontWeight: 500 }}>{s.txt}</span>
          {s.data != null && <span className="mono" style={{ marginLeft: "auto", fontSize: 10, color: "var(--ink-3)" }}>{daysAgo(s.data)}</span>}
        </div>
        {!compact && (s.entidadeNome || s.contrato) && (
          <div className="mono" style={{ fontSize: 10, color: "var(--ink-3)", marginTop: 2 }}>
            {[s.entidadeNome, s.contrato, s.valor != null ? eur(s.valor) : null, s.confianca != null ? `conf ${(s.confianca * 100).toFixed(0)}%` : null].filter(Boolean).join(" · ")}
          </div>
        )}
      </div>
    </div>
  );
}

export interface EntityRowVM {
  id: string; nome: string; kind: EntKind; risco: number;
  distritoNome?: string; setorNome?: string; sinaisN?: number;
}

export function EntityRow({ e, onPick, selected }: { e: EntityRowVM; onPick?: (id: string) => void; selected?: string }) {
  return (
    <div className={`row-card${selected === e.id ? " sel" : ""}`} onClick={() => onPick?.(e.id)}>
      <EntAvatar kind={e.kind} nome={e.nome} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
          <span style={{ fontSize: 13, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.nome}</span>
          {!!e.sinaisN && <span className="mono" style={{ fontSize: 9, color: "var(--hostile)" }}>⚑{e.sinaisN}</span>}
        </div>
        <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>{[e.id, e.distritoNome, e.setorNome].filter(Boolean).join(" · ")}</div>
      </div>
      <div style={{ width: 64, flex: "none" }}>
        <Meter v={e.risco} />
        <div className="mono" style={{ fontSize: 9, color: "var(--ink-3)", textAlign: "right", marginTop: 2 }}>{(e.risco * 100).toFixed(0)}%</div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verificar typecheck**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: sem erros novos.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/system/rows.tsx
git commit -m "feat(redesign): linhas de domínio (avatar/chips/SignalRow/EntityRow)"
```

---

## Task 7: Classbar + Statusbar + Boot

**Files:**
- Create: `apps/web/src/components/system/Classbar.tsx`
- Create: `apps/web/src/components/system/Statusbar.tsx`
- Create: `apps/web/src/components/system/Boot.tsx`

- [ ] **Step 1: Classbar**

Create `apps/web/src/components/system/Classbar.tsx`:

```tsx
export function Classbar() {
  return (
    <div className="classbar" style={{ background: "oklch(0.7 0.13 235)", color: "oklch(0.16 0.04 235)" }}>
      <span>DADOS PÚBLICOS · FONTES OFICIAIS</span><span className="dotsep">//</span>
      <span>PROTÓTIPO — DADOS REAIS</span><span className="dotsep">//</span>
      <span>MOUNTAIN OS · CÉLULA DE INTEGRIDADE</span>
    </div>
  );
}
```

- [ ] **Step 2: Statusbar**

Create `apps/web/src/components/system/Statusbar.tsx` (lê o módulo atual da rota e o estado de `/coverage`):

```tsx
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { getCoverage, type CoverageData } from "../../api";
import { hoursAgo } from "./console-format";
import { num } from "../../format";

const MODULE_LABEL: Record<string, string> = {
  "/": "Comando", "/sinais": "Sinais", "/perguntar": "Perguntar", "/entidades": "Entidades",
  "/rede": "Rede", "/explorar": "Explorar", "/situacao": "Situação", "/sociedade": "Sociedade",
  "/panorama": "Panorama", "/historico": "Histórico", "/indicadores": "Indicadores", "/casos": "Casos",
  "/integridade": "Integridade", "/comparar": "Comparar", "/cobertura": "Cobertura",
  "/estrategias": "Estratégias", "/fontes": "Fontes",
};

export function Statusbar() {
  const { pathname } = useLocation();
  const [cov, setCov] = useState<CoverageData | null>(null);
  useEffect(() => { getCoverage().then(setCov).catch(() => {}); }, []);
  const modulo = MODULE_LABEL[pathname] ?? (pathname.startsWith("/entidades/") || pathname.startsWith("/investigar/") ? "Dossier" : "—");
  return (
    <footer className="statusbar">
      <div className="seg"><span className="led" style={{ width: 6, height: 6 }} /><span>SISTEMA NOMINAL</span></div>
      <div className="seg"><span className="k">INGESTÃO</span><span className="tick">{hoursAgo(cov?.freshness.hours ?? null)}</span></div>
      <div className="seg"><span className="k">SEM DATA</span><span>{cov ? `${num(cov.totals.withoutDate)} registos` : "—"}</span></div>
      <div className="grow" />
      <div className="seg"><span className="k">MÓDULO</span><span>{modulo}</span></div>
      <div className="seg"><span className="k">CACHE</span><span className="tnum">{cov?.cacheBackend ?? "—"}</span></div>
    </footer>
  );
}
```

- [ ] **Step 3: Boot**

Create `apps/web/src/components/system/Boot.tsx`:

```tsx
import { useEffect, useState } from "react";

const SEQ = [
  "MOUNTAIN OS — núcleo de inteligência",
  "Conectando Postgres · Redis · fila de trabalho … [OK]",
  "Montando conectores: BASE.gov · dados.gov · DGSI · T. Contas … [OK]",
  "Resolvendo ontologia: entidades → contratos → decisores → território",
  "Varrendo red flags na contratação …",
  "Verificando credenciais do analista … [OK]",
  "Consola pronta.",
];

export function Boot({ onDone }: { onDone: () => void }) {
  const [lines, setLines] = useState<string[]>([]);
  const [w, setW] = useState(0);
  useEffect(() => {
    let i = 0;
    const id = setInterval(() => {
      setLines((l) => [...l, SEQ[i]]);
      setW(((i + 1) / SEQ.length) * 100);
      i++;
      if (i >= SEQ.length) { clearInterval(id); setTimeout(onDone, 480); }
    }, 220);
    return () => clearInterval(id);
  }, [onDone]);
  return (
    <div className="boot" onClick={onDone}>
      <div className="bmark" />
      <div className="bname">MOUNTAIN<span style={{ color: "var(--accent)" }}> OS</span></div>
      <div className="mono" style={{ fontSize: 10, letterSpacing: "0.26em", color: "var(--ink-3)", marginTop: -6 }}>INTELIGÊNCIA PARA A INTEGRIDADE DO ESTADO</div>
      <div className="bbar"><i style={{ width: `${w}%`, transition: "width 0.2s" }} /></div>
      <div className="blog mono">{lines.map((l, i) => <div key={i} className={l.includes("[OK]") || l.includes("pronta") ? "ok" : ""}>{`> ${l}`}</div>)}</div>
    </div>
  );
}
```

- [ ] **Step 4: Verificar typecheck**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: sem erros novos.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/Classbar.tsx apps/web/src/components/system/Statusbar.tsx apps/web/src/components/system/Boot.tsx
git commit -m "feat(redesign): classbar, statusbar e ecrã de arranque (boot)"
```

---

## Task 8: Topbar

**Files:**
- Create: `apps/web/src/components/system/Topbar.tsx`

- [ ] **Step 1: Implementação**

Create `apps/web/src/components/system/Topbar.tsx` (marca + relógio Zulu + KPIs vivos + LEDs `API/CACHE/DADOS` de `/coverage` + operador; abre o Command Palette ao clicar na marca não — a marca navega para Comando):

```tsx
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getCoverage, type CoverageData, type Led } from "../../api";
import { zulu, dstr } from "./console-format";
import { num } from "../../format";

const ledColor = (s: Led | undefined) => s === "ok" ? "var(--good)" : s === "error" ? "var(--hostile)" : "var(--watch)";

export function Topbar() {
  const [clock, setClock] = useState(new Date());
  const [cov, setCov] = useState<CoverageData | null>(null);
  useEffect(() => { const id = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => {
    let alive = true;
    const tick = () => getCoverage().then((c) => { if (alive) setCov(c); }).catch(() => {});
    tick();
    const id = setInterval(tick, 60_000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  const sources = cov?.sources.length ?? 0;
  const activeSources = cov?.sources.filter((s) => s.recordCount > 0).length ?? 0;
  return (
    <header className="topbar">
      <Link to="/" className="brand" style={{ minWidth: 200, textDecoration: "none", color: "inherit" }}>
        <div className="mark" />
        <div>
          <div className="name" style={{ letterSpacing: "0.22em", fontSize: 15 }}>MOUNTAIN<span style={{ color: "var(--accent)" }}> OS</span></div>
          <div className="sub">Integridade do Estado</div>
        </div>
      </Link>
      <div className="top-sep" />
      <div className="gclock">
        <span className="big tnum">{zulu(clock)}<span style={{ fontSize: 10, color: "var(--ink-3)" }}>Z</span></span>
        <span className="lbl">{dstr(clock)} · UTC</span>
      </div>
      <div className="top-sep" />
      <div className="top-stats">
        <div className="tstat"><span className="v">{cov ? num(cov.totals.contracts) : "…"}</span><span className="k">Contratos</span></div>
        <div className="tstat"><span className="v">{cov ? num(cov.totals.entities) : "…"}</span><span className="k">Entidades</span></div>
        <div className="tstat"><span className="v" style={{ color: "var(--good)" }}>{cov ? `${activeSources}/${sources}` : "…"}</span><span className="k">Fontes</span></div>
      </div>
      <div className="top-right">
        <div className="conn"><span className="led" style={{ background: ledColor(cov?.status.api), boxShadow: `0 0 6px ${ledColor(cov?.status.api)}` }} />API</div>
        <div className="conn"><span className="led" style={{ background: ledColor(cov?.status.cache), boxShadow: `0 0 6px ${ledColor(cov?.status.cache)}` }} />CACHE</div>
        <div className="conn"><span className="led" style={{ background: ledColor(cov?.status.data), boxShadow: `0 0 6px ${ledColor(cov?.status.data)}` }} />DADOS</div>
        <div className="top-sep" />
        <div className="operator"><div className="av">AN</div><div className="meta"><b>ANALISTA</b><span>CLR-3 · SESSÃO ATIVA</span></div></div>
      </div>
    </header>
  );
}
```

- [ ] **Step 2: Verificar typecheck**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: sem erros novos. (`Led` é exportado de `api.ts`.)

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/system/Topbar.tsx
git commit -m "feat(redesign): topbar (relógio Zulu + KPIs vivos + LEDs + operador)"
```

---

## Task 9: Nav agrupada (`GroupedNav.tsx`)

**Files:**
- Create: `apps/web/src/components/system/GroupedNav.tsx`

Mantém os grupos/rotas de `rail.ts` e os ícones lucide já lá definidos; acrescenta pesquisa "ir para…" e um badge de sinais·alto no item "Sinais".

- [ ] **Step 1: Implementação**

Create `apps/web/src/components/system/GroupedNav.tsx`:

```tsx
import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { RAIL_GROUPS } from "./rail";
import { getSignals } from "../../api";

export function GroupedNav() {
  const [q, setQ] = useState("");
  const [altos, setAltos] = useState<number | null>(null);
  useEffect(() => {
    getSignals().then((s) => setAltos(s.filter((x) => x.severity === "alto").length)).catch(() => {});
  }, []);

  const groups = RAIL_GROUPS
    .map((g) => ({ ...g, items: g.items.filter((i) => !q || i.label.toLowerCase().includes(q.toLowerCase())) }))
    .filter((g) => g.items.length);

  return (
    <nav className="nav" aria-label="Navegação principal">
      <div className="nav-search">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ir para…" />
      </div>
      {groups.map((g) => (
        <div className="nav-grp" key={g.group}>
          <div className="glabel">{g.group}</div>
          {g.items.map((it) => {
            const Icon = it.icon;
            const badge = it.to === "/sinais" && altos ? altos : null;
            return (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
              >
                <Icon size={16} className="shrink-0" aria-hidden />
                <span className="lab">{it.label}</span>
                {badge != null && <span className="badge hot">{badge}</span>}
              </NavLink>
            );
          })}
        </div>
      ))}
      <div className="nav-foot">BUN · HONO · POSTGRES · REDIS<br />~450 testes · conectores isolados</div>
    </nav>
  );
}
```

- [ ] **Step 2: Verificar typecheck + build**

Run: `cd apps/web && bunx tsc --noEmit && bun run build`
Expected: sem erros; `✓ built`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/system/GroupedNav.tsx
git commit -m "feat(redesign): nav agrupada com pesquisa e badge de sinais"
```

---

## Task 10: Novo `AppShell` (grelha de consola)

**Files:**
- Modify: `apps/web/src/components/system/AppShell.tsx`

- [ ] **Step 1: Reescrever o `AppShell`**

Substitui o conteúdo de `apps/web/src/components/system/AppShell.tsx` por:

```tsx
import { useEffect, useState, type ReactNode } from "react";
import { GroupedNav } from "./GroupedNav";
import { Topbar } from "./Topbar";
import { Classbar } from "./Classbar";
import { Statusbar } from "./Statusbar";
import { Boot } from "./Boot";
import { TweaksProvider, TweaksPanel, useTweaks } from "./tweaks";
import { CommandPalette } from "./CommandPalette";
import { CommandPaletteProvider, useCommandPalette } from "./command-palette-context";

function ShellInner({ children }: { children: ReactNode }) {
  const { open, setOpen } = useCommandPalette();
  const { tweaks } = useTweaks();
  const [booting, setBooting] = useState(() => !/[?&]noboot/.test(location.search) && !sessionStorage.getItem("mtn.booted"));

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setOpen]);

  return (
    <div className={`app mtn${tweaks.scanlines ? " scanlines" : ""}`}>
      {booting && <Boot onDone={() => { sessionStorage.setItem("mtn.booted", "1"); setBooting(false); }} />}
      <Classbar />
      <Topbar />
      <GroupedNav />
      <div className="main">{children}</div>
      <Statusbar />
      <CommandPalette open={open} onClose={() => setOpen(false)} />
      <TweaksPanel />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <TweaksProvider>
      <CommandPaletteProvider>
        <ShellInner>{children}</ShellInner>
      </CommandPaletteProvider>
    </TweaksProvider>
  );
}
```

> Nota: as `pages/*.tsx` renderizam dentro de `.main` (que é `position: relative; overflow: hidden`). Cada página já usa `<div className="flex h-dvh flex-col">` + um `<Header>` próprio — isso continua a funcionar visualmente nesta fase (o `Header` legado coexiste); as páginas são migradas para `.work`/`PageHead` nas fases seguintes. **Não** alteramos páginas aqui.

- [ ] **Step 2: Build**

Run: `cd apps/web && bun run build`
Expected: `✓ built`.

- [ ] **Step 3: Verificação no browser (BD + dev servers a correr: `docker compose up -d`, API e `bun --cwd apps/web run dev`)**

Abre `http://localhost:5173/`. Via screenshot (Chrome MCP), confirma:
- **Boot** aparece e desaparece (~2s); recarregar não volta a mostrar (sessionStorage).
- **Classbar** ciano no topo com os 3 segmentos.
- **Topbar:** marca MOUNTAIN OS, relógio Zulu a contar, KPIs (Contratos/Entidades/Fontes) com números reais, 3 LEDs (API/CACHE/DADOS) coloridos.
- **Nav agrupada** à esquerda (Centro/Investigar/Análise/Dossiers/Estado) com pesquisa "ir para…"; escrever filtra; o item ativo fica destacado a ciano; badge no "Sinais" se houver sinais alto.
- **Statusbar** em baixo (ingestão/sem-data/módulo/cache).
- **Painel de Tweaks** (canto inf-dir): mudar acento muda a cor de destaque em toda a app; mudar densidade aperta/alarga; toggle scanlines liga/desliga o overlay. Recarregar mantém as escolhas (localStorage).
- Consola sem erros no `console`.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/system/AppShell.tsx
git commit -m "feat(redesign): AppShell em grelha de consola (classbar/topbar/nav/statusbar/boot/tweaks)"
```

---

## Task 11: Verificação final da Fundação

- [ ] **Step 1: Testes web completos**

Run: `cd apps/web && bun test`
Expected: tudo passa (inclui `console-format`, `tweaks`, `charts-helpers`).

- [ ] **Step 2: Typecheck + build**

Run: `cd apps/web && bunx tsc --noEmit && bun run build`
Expected: sem erros; `✓ built`.

- [ ] **Step 3: Relatório ao utilizador (PT-PT)**

Resumir: a moldura nova está montada e visível em todas as rotas; tokens/densidade/acento configuráveis e persistentes; biblioteca base (Panel/Kpi/charts/rows) pronta para as páginas; LEDs/KPIs/statusbar ligados à API real; Rede 3D e deck.gl intactos; `RailNav.tsx`/`Header.tsx` legados ainda em disco (removidos na limpeza final da última fase) e o WIP não relacionado permanece por commitar. Próxima fase: **Centro** (Comando/Sinais/Perguntar).

---

## Self-Review

**Cobertura do spec (Fase 1):**
- Camada de design (tokens oklch + densidade + classes) → Task 1 ✓
- Painel de Tweaks (acento/densidade/scanlines, persistência) → Task 3 ✓
- Moldura: classbar/topbar/nav agrupada/statusbar/boot → Tasks 7–10 ✓
- Biblioteca de componentes base (Panel/PageHead/Kpi/Spark/MiniBars/HBar/Meter/Gauge/LineChart/SegControl/chips/rows) → Tasks 4–6 ✓
- LEDs/KPIs ligados a `/coverage`; badge de sinais via `/signals` → Tasks 8–9 ✓
- Não-regressão (rotas, Rede 3D, deck.gl, ⌘K) → Task 10 (CommandPalette + páginas intactas) ✓
- Diferido para fases seguintes (correto): Cartogram, Net2D, restyle das 19 páginas, toggles 3D/2D e mapa/cartograma.

**Placeholder scan:** sem TBD/TODO; o único "copiar de ficheiro" (Task 1) refere um artefacto concreto e disponível com edições exatas — não é placeholder.

**Consistência de tipos:** `Tweaks`/`Density` (tweaks.tsx) usados em AppShell/TweaksPanel; `Led`/`CoverageData` importados de `api.ts` em Topbar/Statusbar; `riscoColor/sevColor/daysAgo/hoursAgo/zulu/dstr` (console-format) usados em charts/rows/Topbar/Statusbar com as mesmas assinaturas; `sparkPath/gaugeArc/clampPct` exportados de charts.tsx e testados. `RAIL_GROUPS` (rail.ts) reutilizado tal como existe.
