# Mountain OS — Fase A (Design System + Chrome) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Mountain the look and chrome of an intelligence "system" (Palantir-style) by adding a persistent left **rail**, a **⌘K command palette**, status **LEDs**, and a reusable set of dense "console" components — applied across the whole app without touching page bodies.

**Architecture:** A new `AppShell` wraps the router and renders a persistent `RailNav` + global `CommandPalette`; the old crowded 13-link `Header` is rewritten into a slim topbar (⌘K trigger + LEDs + per-page badge slot), so all existing `<Header right={…}/>` call sites keep working unchanged. New primitives live in `apps/web/src/components/system/`. Design tokens (`amber`, `ok`) are added to the existing Tailwind v4 `@theme`.

**Tech Stack:** React 18 + Vite + react-router-dom v6 + Tailwind v4 (`@theme` in `index.css`) + lucide-react (icons). Tests: `bun test` with happy-dom + @testing-library/react (run from `apps/web/`).

**Scope note:** This plan covers **Fase A only** (the foundation everyone builds on). Fase B (Command Center), Fase C (Workspace de Investigação) and Fase D (Estado/Cobertura) each get their own plan once these component APIs are settled — see `docs/superpowers/specs/2026-06-02-mountain-os-redesign-design.md`. `Timeline` and `DataTable` migration of existing tables are intentionally deferred to Fase C, where they are first consumed (DataTable is still built here as a primitive).

**Repo conventions:**
- Web tests live in `apps/web/tests/*.test.tsx`; run from `apps/web/` with `bun test`. happy-dom is auto-registered via `apps/web/bunfig.toml` → `happydom.ts`. Router-dependent components must be wrapped in `<MemoryRouter>`.
- Every `git commit` ends with the trailer (second `-m`): `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`.

---

## File Structure

**Create:**
- `apps/web/src/components/system/SignalPill.tsx` — severity tag (alto/medio/baixo).
- `apps/web/src/components/system/StatusLED.tsx` — status dot + label (ok/warn/error).
- `apps/web/src/components/system/MetricReadout.tsx` — big mono number + label.
- `apps/web/src/components/system/Module.tsx` — panel frame (uppercase header + corner ticks).
- `apps/web/src/components/system/DataTable.tsx` — generic dense table.
- `apps/web/src/components/system/command-actions.ts` — `CommandAction` type, `DEFAULT_ACTIONS`, `filterActions`.
- `apps/web/src/components/system/CommandPalette.tsx` — controlled ⌘K overlay.
- `apps/web/src/components/system/command-palette-context.tsx` — open/setOpen context + provider + hook.
- `apps/web/src/components/system/rail.ts` — `RAIL_GROUPS` nav data.
- `apps/web/src/components/system/RailNav.tsx` — persistent left rail.
- `apps/web/src/components/system/AppShell.tsx` — shell: rail + content slot + global ⌘K + palette.
- Tests under `apps/web/tests/`: one per component above (where behaviour exists).

**Modify:**
- `apps/web/src/index.css` — add `--color-amber`, `--color-ok`, `.grid-bg` utility.
- `apps/web/src/components/Header.tsx` — rewrite into slim topbar (keep `right` prop).
- `apps/web/src/App.tsx` — wrap `<Routes>` in `<AppShell>`.
- `apps/web/package.json` + lockfile — add `lucide-react`.

---

## Task 1: Design tokens + chrome CSS

**Files:**
- Modify: `apps/web/src/index.css`

This is a CSS/config change (no unit test); it is verified visually in Task 14.

- [ ] **Step 1: Add two semantic color tokens to `@theme`**

In `apps/web/src/index.css`, inside the `@theme { … }` block, add these two lines immediately after the existing `--color-blue: #6ea8fe;` line:

```css
  --color-amber: #e0a23a;   /* severidade MÉDIO + LED de aviso */
  --color-ok: #4a9d6b;      /* saudável / LED operacional */
```

- [ ] **Step 2: Add a faint grid utility**

In `apps/web/src/index.css`, inside the existing `@layer utilities { … }` block, add after the `.rise` keyframes/animation rule:

```css
  .grid-bg {
    background-image:
      linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px);
    background-size: 32px 32px;
  }
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/index.css
git commit -m "feat(web): add amber/ok tokens + grid-bg utility for system chrome" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 2: Add lucide-react (rail/topbar icons)

**Files:**
- Modify: `apps/web/package.json` (+ lockfile)

- [ ] **Step 1: Install the dependency**

Run (from `apps/web/`):

```bash
bun add lucide-react
```

Expected: `lucide-react` appears under `dependencies` in `apps/web/package.json`; lockfile updated.

- [ ] **Step 2: Sanity-check the import resolves**

Run (from `apps/web/`):

```bash
bun -e "import('lucide-react').then(m => console.log(typeof m.Activity))"
```

Expected: prints `function` (or `object`) — the module resolves.

- [ ] **Step 3: Commit**

```bash
# Stage ONLY the dependency manifest + lockfile. The working tree has unrelated WIP —
# never use `git add -A`. Check `git status --short` for the lockfile's exact path.
git add apps/web/package.json
git add bun.lockb        # adjust if git status shows it elsewhere (e.g. apps/web/bun.lockb)
git commit -m "build(web): add lucide-react for system iconography" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 3: SignalPill

**Files:**
- Create: `apps/web/src/components/system/SignalPill.tsx`
- Test: `apps/web/tests/SignalPill.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/tests/SignalPill.test.tsx
import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { SignalPill } from "../src/components/system/SignalPill";

test("mostra o rótulo e marca a severidade", () => {
  const { container } = render(<SignalPill severity="alto" label="Fracionamento" />);
  expect(screen.getByText("Fracionamento")).toBeDefined();
  expect(container.querySelector('[data-severity="alto"]')).not.toBeNull();
});

test("severidade média usa o atributo correto", () => {
  const { container } = render(<SignalPill severity="medio" label="Captura" />);
  expect(container.querySelector('[data-severity="medio"]')).not.toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `apps/web/`): `bun test tests/SignalPill.test.tsx`
Expected: FAIL — cannot resolve `../src/components/system/SignalPill`.

- [ ] **Step 3: Write minimal implementation**

```tsx
// apps/web/src/components/system/SignalPill.tsx
export type Severity = "alto" | "medio" | "baixo";

const STYLES: Record<Severity, string> = {
  alto: "border-flag/40 bg-flag-soft text-flag",
  medio: "border-amber/40 bg-amber/10 text-amber",
  baixo: "border-line bg-surface text-muted",
};

export function SignalPill({ severity, label }: { severity: Severity; label: string }) {
  return (
    <span
      data-severity={severity}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wide ${STYLES[severity]}`}
    >
      {label}
    </span>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run (from `apps/web/`): `bun test tests/SignalPill.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/SignalPill.tsx apps/web/tests/SignalPill.test.tsx
git commit -m "feat(web): add SignalPill severity tag" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 4: StatusLED

**Files:**
- Create: `apps/web/src/components/system/StatusLED.tsx`
- Test: `apps/web/tests/StatusLED.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/tests/StatusLED.test.tsx
import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { StatusLED } from "../src/components/system/StatusLED";

test("expõe estado via aria-label legível", () => {
  render(<StatusLED state="ok" label="API" />);
  expect(screen.getByLabelText("API: operacional")).toBeDefined();
});

test("estado de erro reflete-se no aria-label e data-state", () => {
  const { container } = render(<StatusLED state="error" label="Cache" />);
  expect(screen.getByLabelText("Cache: erro")).toBeDefined();
  expect(container.querySelector('[data-state="error"]')).not.toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `apps/web/`): `bun test tests/StatusLED.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```tsx
// apps/web/src/components/system/StatusLED.tsx
export type LedState = "ok" | "warn" | "error";

const DOT: Record<LedState, string> = { ok: "bg-ok", warn: "bg-amber", error: "bg-flag" };
const WORD: Record<LedState, string> = { ok: "operacional", warn: "atenção", error: "erro" };

export function StatusLED({ state, label }: { state: LedState; label: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted"
      aria-label={`${label}: ${WORD[state]}`}
      data-state={state}
    >
      <span className={`h-2 w-2 rounded-full ${DOT[state]}`} aria-hidden />
      {label}
    </span>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run (from `apps/web/`): `bun test tests/StatusLED.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/StatusLED.tsx apps/web/tests/StatusLED.test.tsx
git commit -m "feat(web): add StatusLED status indicator" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 5: MetricReadout

**Files:**
- Create: `apps/web/src/components/system/MetricReadout.tsx`
- Test: `apps/web/tests/MetricReadout.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/tests/MetricReadout.test.tsx
import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MetricReadout } from "../src/components/system/MetricReadout";

test("mostra label, valor e hint", () => {
  render(<MetricReadout label="Contratos" value="2.17M" hint="2008–2026" />);
  expect(screen.getByText("Contratos")).toBeDefined();
  expect(screen.getByText("2.17M")).toBeDefined();
  expect(screen.getByText("2008–2026")).toBeDefined();
});

test("hint é opcional", () => {
  render(<MetricReadout label="Entidades" value="207k" />);
  expect(screen.getByText("207k")).toBeDefined();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `apps/web/`): `bun test tests/MetricReadout.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```tsx
// apps/web/src/components/system/MetricReadout.tsx
import type { ReactNode } from "react";

export function MetricReadout({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[10px] uppercase tracking-widest text-faint">{label}</span>
      <span className="font-mono text-2xl font-semibold tabular-nums text-text">{value}</span>
      {hint && <span className="font-mono text-[11px] text-muted">{hint}</span>}
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run (from `apps/web/`): `bun test tests/MetricReadout.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/MetricReadout.tsx apps/web/tests/MetricReadout.test.tsx
git commit -m "feat(web): add MetricReadout KPI primitive" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 6: Module (panel frame)

**Files:**
- Create: `apps/web/src/components/system/Module.tsx`
- Test: `apps/web/tests/Module.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/tests/Module.test.tsx
import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Module } from "../src/components/system/Module";

test("rende o título, as ações e o conteúdo", () => {
  render(
    <Module title="Alertas" actions={<button>filtrar</button>}>
      <p>conteúdo do módulo</p>
    </Module>
  );
  expect(screen.getByText("Alertas")).toBeDefined();
  expect(screen.getByText("filtrar")).toBeDefined();
  expect(screen.getByText("conteúdo do módulo")).toBeDefined();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `apps/web/`): `bun test tests/Module.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```tsx
// apps/web/src/components/system/Module.tsx
import type { ReactNode } from "react";

function Ticks() {
  const base = "pointer-events-none absolute h-2 w-2 border-gold/30";
  return (
    <span aria-hidden>
      <span className={`${base} left-0 top-0 border-l border-t`} />
      <span className={`${base} right-0 top-0 border-r border-t`} />
      <span className={`${base} bottom-0 left-0 border-b border-l`} />
      <span className={`${base} bottom-0 right-0 border-b border-r`} />
    </span>
  );
}

export function Module({
  title,
  actions,
  children,
  className = "",
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`relative rounded-lg border border-line bg-surface/40 ${className}`}>
      <Ticks />
      <header className="flex items-center justify-between border-b border-line-soft px-4 py-2.5">
        <h2 className="font-mono text-[11px] uppercase tracking-widest text-muted">{title}</h2>
        {actions}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run (from `apps/web/`): `bun test tests/Module.test.tsx`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/Module.tsx apps/web/tests/Module.test.tsx
git commit -m "feat(web): add Module panel frame with corner ticks" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 7: DataTable (generic dense table)

**Files:**
- Create: `apps/web/src/components/system/DataTable.tsx`
- Test: `apps/web/tests/DataTable.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/tests/DataTable.test.tsx
import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { DataTable, type Column } from "../src/components/system/DataTable";

interface Row { name: string; val: number }

test("rende cabeçalhos, células e render() personalizado", () => {
  const columns: Column<Row>[] = [
    { key: "name", label: "Nome" },
    { key: "val", label: "Valor", align: "right", render: (r) => `${r.val}€` },
  ];
  const rows: Row[] = [{ name: "ACME", val: 50000 }];
  render(<DataTable columns={columns} rows={rows} keyField="name" />);
  expect(screen.getByText("Nome")).toBeDefined();
  expect(screen.getByText("Valor")).toBeDefined();
  expect(screen.getByText("ACME")).toBeDefined();
  expect(screen.getByText("50000€")).toBeDefined();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `apps/web/`): `bun test tests/DataTable.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```tsx
// apps/web/src/components/system/DataTable.tsx
import type { ReactNode } from "react";

export interface Column<T> {
  key: string;
  label: string;
  align?: "left" | "right";
  render?: (row: T) => ReactNode;
}

export function DataTable<T extends Record<string, any>>({
  columns,
  rows,
  keyField,
}: {
  columns: Column<T>[];
  rows: T[];
  keyField: keyof T;
}) {
  return (
    <div className="overflow-auto">
      <table className="w-full border-collapse font-mono text-xs">
        <thead>
          <tr className="border-b border-line text-faint">
            {columns.map((c) => (
              <th
                key={c.key}
                className={`px-3 py-2 font-medium uppercase tracking-wider ${
                  c.align === "right" ? "text-right" : "text-left"
                }`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={String(row[keyField])} className="border-b border-line-soft/60 hover:bg-surface/60">
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={`px-3 py-2 tabular-nums text-muted ${c.align === "right" ? "text-right" : "text-left"}`}
                >
                  {c.render ? c.render(row) : String(row[c.key] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run (from `apps/web/`): `bun test tests/DataTable.test.tsx`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/DataTable.tsx apps/web/tests/DataTable.test.tsx
git commit -m "feat(web): add generic dense DataTable" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 8: Command actions + filter (pure logic)

**Files:**
- Create: `apps/web/src/components/system/command-actions.ts`
- Test: `apps/web/tests/command-actions.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/tests/command-actions.test.ts
import { test, expect } from "bun:test";
import { filterActions, DEFAULT_ACTIONS } from "../src/components/system/command-actions";

test("query vazia devolve todas as ações", () => {
  expect(filterActions(DEFAULT_ACTIONS, "")).toHaveLength(DEFAULT_ACTIONS.length);
  expect(filterActions(DEFAULT_ACTIONS, "   ")).toHaveLength(DEFAULT_ACTIONS.length);
});

test("filtra por rótulo (case-insensitive)", () => {
  const r = filterActions(DEFAULT_ACTIONS, "REDE");
  expect(r.some((a) => a.to === "/rede")).toBe(true);
  expect(r.every((a) => a.label.toLowerCase().includes("rede") || (a.keywords ?? []).some((k) => k.includes("rede")))).toBe(true);
});

test("filtra por keyword (ex.: 'grafo' → Rede)", () => {
  const r = filterActions(DEFAULT_ACTIONS, "grafo");
  expect(r.some((a) => a.to === "/rede")).toBe(true);
});

test("query sem correspondência devolve vazio", () => {
  expect(filterActions(DEFAULT_ACTIONS, "zzzznada")).toHaveLength(0);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `apps/web/`): `bun test tests/command-actions.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```ts
// apps/web/src/components/system/command-actions.ts
export interface CommandAction {
  id: string;
  label: string;
  to: string;
  keywords?: string[];
}

export const DEFAULT_ACTIONS: CommandAction[] = [
  { id: "go-sinais", label: "Ir para Sinais", to: "/", keywords: ["centro", "alertas"] },
  { id: "go-entidades", label: "Ir para Entidades", to: "/entidades", keywords: ["empresas", "nif"] },
  { id: "go-rede", label: "Ir para Rede 3D", to: "/rede", keywords: ["grafo", "network", "ligações"] },
  { id: "go-explorar", label: "Ir para Explorar", to: "/explorar", keywords: ["pesquisa", "contratos"] },
  { id: "go-situacao", label: "Ir para Situação", to: "/situacao" },
  { id: "go-sociedade", label: "Ir para Sociedade", to: "/sociedade" },
  { id: "go-panorama", label: "Ir para Panorama", to: "/panorama" },
  { id: "go-historico", label: "Ir para Histórico", to: "/historico", keywords: ["máquina do tempo"] },
  { id: "go-casos", label: "Ir para Casos", to: "/casos" },
  { id: "go-integridade", label: "Ir para Integridade", to: "/integridade" },
  { id: "go-comparar", label: "Ir para Comparar", to: "/comparar" },
  { id: "go-estrategias", label: "Ir para Estratégias", to: "/estrategias", keywords: ["ingestão", "cobertura"] },
  { id: "go-fontes", label: "Ir para Fontes", to: "/fontes", keywords: ["saúde", "dados"] },
];

export function filterActions(actions: CommandAction[], query: string): CommandAction[] {
  const q = query.trim().toLowerCase();
  if (!q) return actions;
  return actions.filter((a) => {
    const hay = [a.label, ...(a.keywords ?? [])].join(" ").toLowerCase();
    return hay.includes(q);
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run (from `apps/web/`): `bun test tests/command-actions.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/command-actions.ts apps/web/tests/command-actions.test.ts
git commit -m "feat(web): add command palette actions + filter" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 9: CommandPalette (controlled overlay)

**Files:**
- Create: `apps/web/src/components/system/CommandPalette.tsx`
- Test: `apps/web/tests/CommandPalette.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/tests/CommandPalette.test.tsx
import { test, expect } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { CommandPalette } from "../src/components/system/CommandPalette";

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="path">{loc.pathname}</div>;
}

function setup() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <CommandPalette open onClose={() => {}} />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

test("filtra ações ao escrever", () => {
  setup();
  const input = screen.getByLabelText("Pesquisar ou saltar para");
  fireEvent.change(input, { target: { value: "rede" } });
  expect(screen.getByText("Ir para Rede 3D")).toBeDefined();
  expect(screen.queryByText("Ir para Entidades")).toBeNull();
});

test("clicar numa ação navega", () => {
  setup();
  fireEvent.click(screen.getByText("Ir para Rede 3D"));
  expect(screen.getByTestId("path").textContent).toBe("/rede");
});

test("não rende nada quando fechado", () => {
  render(
    <MemoryRouter>
      <CommandPalette open={false} onClose={() => {}} />
    </MemoryRouter>
  );
  expect(screen.queryByRole("dialog")).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `apps/web/`): `bun test tests/CommandPalette.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```tsx
// apps/web/src/components/system/CommandPalette.tsx
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DEFAULT_ACTIONS, filterActions, type CommandAction } from "./command-actions";

export function CommandPalette({
  open,
  onClose,
  actions = DEFAULT_ACTIONS,
}: {
  open: boolean;
  onClose: () => void;
  actions?: CommandAction[];
}) {
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const results = useMemo(() => filterActions(actions, q), [actions, q]);

  useEffect(() => {
    if (open) setQ("");
  }, [open]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    if (open) document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function pick(a: CommandAction) {
    onClose();
    navigate(a.to);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/70 pt-[12vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Paleta de comandos"
        className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) pick(results[0]);
          }}
          placeholder="Pesquisar ou saltar para…"
          aria-label="Pesquisar ou saltar para"
          className="w-full border-b border-line bg-transparent px-4 py-3 font-mono text-sm text-text outline-none placeholder:text-faint"
        />
        <ul className="max-h-80 overflow-auto py-1">
          {results.length === 0 && <li className="px-4 py-3 text-sm text-faint">Sem resultados</li>}
          {results.map((a) => (
            <li key={a.id}>
              <button
                onClick={() => pick(a)}
                className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-text"
              >
                {a.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run (from `apps/web/`): `bun test tests/CommandPalette.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/system/CommandPalette.tsx apps/web/tests/CommandPalette.test.tsx
git commit -m "feat(web): add controlled CommandPalette overlay" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 10: Rail data + RailNav

**Files:**
- Create: `apps/web/src/components/system/rail.ts`
- Create: `apps/web/src/components/system/RailNav.tsx`
- Test: `apps/web/tests/RailNav.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/tests/RailNav.test.tsx
import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RailNav } from "../src/components/system/RailNav";
import { RAIL_GROUPS } from "../src/components/system/rail";

test("rende todos os itens de navegação", () => {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <RailNav />
    </MemoryRouter>
  );
  const total = RAIL_GROUPS.reduce((n, g) => n + g.items.length, 0);
  expect(total).toBe(13);
  expect(screen.getByRole("link", { name: /Rede 3D/i })).toBeDefined();
  expect(screen.getByRole("link", { name: /Entidades/i })).toBeDefined();
});

test("marca a rota ativa com aria-current", () => {
  render(
    <MemoryRouter initialEntries={["/rede"]}>
      <RailNav />
    </MemoryRouter>
  );
  expect(screen.getByRole("link", { name: /Rede 3D/i }).getAttribute("aria-current")).toBe("page");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `apps/web/`): `bun test tests/RailNav.test.tsx`
Expected: FAIL — modules not found.

- [ ] **Step 3: Write the rail data**

```ts
// apps/web/src/components/system/rail.ts
import {
  Activity,
  Building2,
  Share2,
  Search,
  AlertTriangle,
  Users,
  LayoutDashboard,
  History,
  Gavel,
  ShieldCheck,
  GitCompare,
  ListChecks,
  Database,
  type LucideIcon,
} from "lucide-react";

export interface RailItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}
export interface RailGroup {
  group: string;
  items: RailItem[];
}

export const RAIL_GROUPS: RailGroup[] = [
  { group: "Centro", items: [{ to: "/", label: "Sinais", icon: Activity, end: true }] },
  {
    group: "Investigar",
    items: [
      { to: "/entidades", label: "Entidades", icon: Building2 },
      { to: "/rede", label: "Rede 3D", icon: Share2 },
      { to: "/explorar", label: "Explorar", icon: Search },
    ],
  },
  {
    group: "Análise",
    items: [
      { to: "/situacao", label: "Situação", icon: AlertTriangle },
      { to: "/sociedade", label: "Sociedade", icon: Users },
      { to: "/panorama", label: "Panorama", icon: LayoutDashboard },
      { to: "/historico", label: "Histórico", icon: History },
    ],
  },
  {
    group: "Dossiers",
    items: [
      { to: "/casos", label: "Casos", icon: Gavel },
      { to: "/integridade", label: "Integridade", icon: ShieldCheck },
      { to: "/comparar", label: "Comparar", icon: GitCompare },
    ],
  },
  {
    group: "Estado",
    items: [
      { to: "/estrategias", label: "Estratégias", icon: ListChecks },
      { to: "/fontes", label: "Fontes", icon: Database },
    ],
  },
];
```

- [ ] **Step 4: Write the RailNav component**

```tsx
// apps/web/src/components/system/RailNav.tsx
import { NavLink } from "react-router-dom";
import { RAIL_GROUPS } from "./rail";

export function RailNav() {
  return (
    <nav
      aria-label="Navegação principal"
      className="flex w-56 shrink-0 flex-col gap-5 overflow-y-auto border-r border-line bg-ink-2/60 px-3 py-5"
    >
      <div className="px-2">
        <span className="font-display text-xl font-semibold tracking-tight text-text">
          Mountain<span className="text-gold">.</span>
        </span>
        <p className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-faint">Sistema OSINT</p>
      </div>
      {RAIL_GROUPS.map((g) => (
        <div key={g.group} className="flex flex-col gap-0.5">
          <p className="px-2 pb-1 font-mono text-[10px] uppercase tracking-widest text-faint">{g.group}</p>
          {g.items.map((it) => {
            const Icon = it.icon;
            return (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                className={({ isActive }) =>
                  `group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition ${
                    isActive ? "bg-surface text-gold" : "text-muted hover:bg-surface/60 hover:text-text"
                  }`
                }
              >
                <Icon size={15} className="shrink-0" aria-hidden />
                <span className="truncate">{it.label}</span>
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run (from `apps/web/`): `bun test tests/RailNav.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/system/rail.ts apps/web/src/components/system/RailNav.tsx apps/web/tests/RailNav.test.tsx
git commit -m "feat(web): add RailNav persistent system navigation" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 11: Command palette context + AppShell

**Files:**
- Create: `apps/web/src/components/system/command-palette-context.tsx`
- Create: `apps/web/src/components/system/AppShell.tsx`
- Test: `apps/web/tests/AppShell.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/tests/AppShell.test.tsx
import { test, expect } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppShell } from "../src/components/system/AppShell";

function renderShell() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <AppShell>
        <div>conteúdo-x</div>
      </AppShell>
    </MemoryRouter>
  );
}

test("rende o rail e o conteúdo da rota", () => {
  renderShell();
  expect(screen.getByText("conteúdo-x")).toBeDefined();
  expect(screen.getByRole("navigation", { name: /Navegação principal/i })).toBeDefined();
});

test("a paleta está fechada por defeito", () => {
  renderShell();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("⌘K abre a paleta de comandos", () => {
  renderShell();
  fireEvent.keyDown(document.body, { key: "k", metaKey: true });
  expect(screen.getByRole("dialog", { name: /Paleta de comandos/i })).toBeDefined();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `apps/web/`): `bun test tests/AppShell.test.tsx`
Expected: FAIL — modules not found.

- [ ] **Step 3: Write the context**

```tsx
// apps/web/src/components/system/command-palette-context.tsx
import { createContext, useContext, useState, type ReactNode } from "react";

interface Ctx {
  open: boolean;
  setOpen: (b: boolean) => void;
}

// Default is a safe no-op so components (e.g. Header) render fine outside a provider.
const CommandPaletteContext = createContext<Ctx>({ open: false, setOpen: () => {} });

export function useCommandPalette() {
  return useContext(CommandPaletteContext);
}

export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <CommandPaletteContext.Provider value={{ open, setOpen }}>{children}</CommandPaletteContext.Provider>;
}
```

- [ ] **Step 4: Write the AppShell**

```tsx
// apps/web/src/components/system/AppShell.tsx
import { useEffect, type ReactNode } from "react";
import { RailNav } from "./RailNav";
import { CommandPalette } from "./CommandPalette";
import { CommandPaletteProvider, useCommandPalette } from "./command-palette-context";

function ShellInner({ children }: { children: ReactNode }) {
  const { open, setOpen } = useCommandPalette();
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setOpen]);

  return (
    <div className="flex min-h-dvh">
      <RailNav />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      <CommandPalette open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <CommandPaletteProvider>
      <ShellInner>{children}</ShellInner>
    </CommandPaletteProvider>
  );
}
```

- [ ] **Step 5: Run test to verify it passes**

Run (from `apps/web/`): `bun test tests/AppShell.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/system/command-palette-context.tsx apps/web/src/components/system/AppShell.tsx apps/web/tests/AppShell.test.tsx
git commit -m "feat(web): add AppShell with rail + global command palette" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 12: Rewrite Header into slim topbar

**Files:**
- Modify: `apps/web/src/components/Header.tsx`
- Test: `apps/web/tests/Header.test.tsx`

Note: the new Header drops the 13-link horizontal `<nav>` (the rail now owns navigation) and the inline `<SearchBar>` (the ⌘K palette replaces it). It keeps the `right` prop so every existing `<Header right={…}/>` call site keeps working.

- [ ] **Step 1: Write the failing test**

```tsx
// apps/web/tests/Header.test.tsx
import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Header } from "../src/components/Header";

test("mostra o gatilho ⌘K e o conteúdo do slot right", () => {
  render(
    <MemoryRouter>
      <Header right={<span>99 sinais</span>} />
    </MemoryRouter>
  );
  expect(screen.getByText(/Pesquisar ou saltar/i)).toBeDefined();
  expect(screen.getByText("99 sinais")).toBeDefined();
});

test("já não rende a navegação horizontal antiga", () => {
  render(
    <MemoryRouter>
      <Header />
    </MemoryRouter>
  );
  expect(screen.queryByRole("link", { name: "Estratégias" })).toBeNull();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (from `apps/web/`): `bun test tests/Header.test.tsx`
Expected: FAIL — old Header still renders the "Estratégias" nav link (2nd test fails) and has no "Pesquisar ou saltar" trigger (1st test fails).

- [ ] **Step 3: Replace Header implementation**

Replace the **entire** contents of `apps/web/src/components/Header.tsx` with:

```tsx
import type { ReactNode } from "react";
import { useCommandPalette } from "./system/command-palette-context";
import { StatusLED } from "./system/StatusLED";

export function Header({ right }: { right?: ReactNode }) {
  const { setOpen } = useCommandPalette();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-ink/80 backdrop-blur-md">
      <div className="flex items-center justify-between gap-4 px-6 py-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-md border border-line bg-surface/60 px-3 py-1.5 text-sm text-faint transition hover:border-gold/40 hover:text-muted"
        >
          <span>Pesquisar ou saltar…</span>
          <kbd className="rounded border border-line bg-ink px-1.5 py-0.5 font-mono text-[10px] text-muted">⌘K</kbd>
        </button>
        <div className="flex items-center gap-4">
          {right}
          <div className="hidden items-center gap-3 md:flex">
            <StatusLED state="ok" label="API" />
            <StatusLED state="ok" label="Cache" />
          </div>
        </div>
      </div>
      <div className="h-px w-full bg-gradient-to-r from-gold/60 via-gold/10 to-transparent" />
    </header>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run (from `apps/web/`): `bun test tests/Header.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Confirm the old SearchBar is no longer imported anywhere it breaks**

Run (from repo root): `grep -rn "SearchBar" apps/web/src` — expected: only `apps/web/src/components/SearchBar.tsx` itself (its old import in `Header.tsx` is now gone). If any **page** imports `SearchBar`, leave it; it still works standalone. No action needed unless a build error appears in Task 14.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/Header.tsx apps/web/tests/Header.test.tsx
git commit -m "feat(web): rewrite Header into slim topbar (rail owns nav, ⌘K replaces search)" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 13: Wire AppShell into the router

**Files:**
- Modify: `apps/web/src/App.tsx`

This is an integration wiring change; it is verified end-to-end in Task 14.

- [ ] **Step 1: Wrap `<Routes>` with `<AppShell>`**

Edit `apps/web/src/App.tsx`. Add the import near the other imports:

```tsx
import { AppShell } from "./components/system/AppShell";
```

Then change the `App` component's returned JSX so the shell wraps the Suspense+Routes (rail stays mounted during the lazy 3D load). Replace the existing `return ( … )` block in `App` with:

```tsx
  return (
    <BrowserRouter>
      <AppShell>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<InsightsPage />} />
            <Route path="/situacao" element={<SituacaoPage />} />
            <Route path="/sociedade" element={<SocietyPage />} />
            <Route path="/rede" element={<GraphPage />} />
            <Route path="/explorar" element={<SearchPage />} />
            <Route path="/entidades" element={<EntitiesPage />} />
            <Route path="/entidades/:id" element={<EntityDetailPage />} />
            <Route path="/estrategias" element={<EstrategiasPage />} />
            <Route path="/contratos/:id" element={<ContractDetail />} />
            <Route path="/panorama" element={<PanoramaPage />} />
            <Route path="/historico" element={<HistoricoPage />} />
            <Route path="/casos" element={<CasosPage />} />
            <Route path="/integridade" element={<IntegridadePage />} />
            <Route path="/comparar" element={<ComparadorPage />} />
            <Route path="/fontes" element={<FontesPage />} />
          </Routes>
        </Suspense>
      </AppShell>
    </BrowserRouter>
  );
```

- [ ] **Step 2: Type-check / build to catch wiring errors**

Run (from `apps/web/`): `bun run build`
Expected: build succeeds (no TS/import errors). If it fails on a missing `SearchBar` import in `Header.tsx`, confirm Task 12 Step 3 fully replaced the file.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/App.tsx
git commit -m "feat(web): mount AppShell around router (persistent rail + ⌘K)" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

---

## Task 14: Full verification

**Files:** none (verification only)

- [ ] **Step 1: Run the entire web test suite**

Run (from `apps/web/`): `bun test`
Expected: PASS — all new component tests + the pre-existing `ContractTable.test.tsx`.

- [ ] **Step 2: Production build**

Run (from `apps/web/`): `bun run build`
Expected: build completes with no errors.

- [ ] **Step 3: Start the app and verify chrome in the browser**

Ensure the API is running (port 3001) and start the web dev server (from `apps/web/`): `bun run dev`.
Then, using the preview tooling (preview_eval — screenshots of WebGL/3D pages are unreliable in this environment, so assert via the DOM):
- Load `/` and confirm the **left rail** renders with the 5 groups (Centro / Investigar / Análise / Dossiers / Estado) and the brand "Mountain.".
- Confirm the **topbar** shows the "Pesquisar ou saltar… ⌘K" trigger and two LEDs (API, Cache).
- Press **⌘K** (or Ctrl+K) → the command palette dialog opens; type "rede" → "Ir para Rede 3D" appears; press Enter → URL becomes `/rede`.
- Click a few rail items (Entidades, Situação, Fontes) → each route loads and its rail item shows the active gold state.
- Confirm the old 13-link horizontal nav is **gone** from the topbar.

- [ ] **Step 4: Final commit (if any verification fixes were needed)**

If Step 3 surfaced small fixes, stage ONLY the Fase A files you changed (the working tree has unrelated WIP — never use `git add -A`):

```bash
# stage only the apps/web files you touched for the fix, by explicit path, e.g.:
git add apps/web/src/components/system/<file> apps/web/src/components/Header.tsx
git commit -m "fix(web): polish Fase A chrome after verification" -m "Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>"
```

If nothing needed fixing, no commit is required — Fase A is complete.

---

## Notes for Fase B/C/D (out of scope here)

- **Fase B (Command Center):** new landing at `/` composing `MetricReadout` KPIs (from `/overview`), the lazy 3D graph, a `SignalPill` alert feed (from `/signals`), and the risk map (`/risk-map`). `InsightsPage` content becomes the alert feed module.
- **Fase C (Workspace de Investigação):** evolve `EntityDetailPage` into a dossier + ego-network + **`Timeline`** (build the Timeline primitive here) + evidence `DataTable`. Add `/investigar/:id` (alias of `/entidades/:id`).
- **Fase D (Estado/Cobertura):** new `GET /coverage` endpoint (`apps/api/src/analysis/coverage.ts` + `routes/coverage.ts`) + `/cobertura` page using `MetricReadout`, `StatusLED`, and a per-year coverage bar; add `/cobertura` to the rail's "Estado" group. Consolidates `FontesPage` + `EstrategiasPage`.
