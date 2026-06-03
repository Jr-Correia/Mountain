# Mountain OS Redesign — Fase 3: Investigar (Entidades · Dossier · Rede · Explorar)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrar o grupo **Investigar** para a moldura de consola — `/entidades` (lista), `/entidades/:id` + `/investigar/:id` (Dossier/cockpit), `/rede` (grafo) e `/explorar` (contratos) — largando a `Header` legada (resolve o cabeçalho duplicado), e **adicionar uma rede 2D em canvas (`Net2D`)** como alternativa por toggle ao grafo existente `NetworkGraph` (AntV G6), que **se mantém como default**.

**Architecture:** Páginas com scroll (`Entidades`, `Explorar`) usam o padrão `.work`/`.work-pad` + `PageHead`. O `Dossier` é um cockpit em grelha (`Panel`s) dentro do `.main`. A `/rede` é full-bleed (canvas a preencher o `.main`) com overlays e um `SegControl` "Detalhada (G6) ⇄ Teia (Canvas)". O `Net2D` é um componente novo (port do `net.jsx` da referência) que consome o mesmo `{nodes, links}` que o `NetworkGraph` (estruturalmente: `ExploreNode`/`GraphNode` têm `id,label,type,value,flagged`), pelo que o toggle só troca o renderer. Sem endpoints novos.

**Tech Stack:** React 18 + Vite + Tailwind v4 + TS + react-router-dom 6; canvas 2D (Net2D); AntV G6 (NetworkGraph, preservado). Componentes da Fase 1 (`Panel`/`PageHead`/`Kpi`/`SegControl`/`SevChip`/`charts`) e o helper `entityLabel`/`eur`/`num`/`dateLabel` de `format.ts`.

**Spec:** `docs/superpowers/specs/2026-06-03-mountain-os-redesign-consola.md` (§4 coexistência, §5 Investigar).

**Branch:** `feat/expansao-osint`. WIP não relacionado no working tree — **commitar apenas os ficheiros listados por tarefa** (as 4 páginas e o `NetworkGraph` são tracked limpos; **`App.tsx` é WIP — NÃO tocar**).

**Decisões:** `NetworkGraph` (G6) é o default da `/rede` e do ego no Dossier; `Net2D` é alternativa só na `/rede`. O Dossier mantém o ego em G6 (já funciona). Dados reais, estados vazios honestos.

---

## File Structure

**Novos:**
- `apps/web/src/components/viz/Net2D.tsx` — rede force-directed em canvas (port do `net.jsx`), consome `{nodes,links}`.

**Modificados (reescrita do corpo):**
- `apps/web/src/pages/GraphPage.tsx` (Rede: console chrome + toggle G6/Canvas)
- `apps/web/src/pages/EntitiesPage.tsx`
- `apps/web/src/pages/SearchPage.tsx` (Explorar)
- `apps/web/src/pages/EntityDetailPage.tsx` (Dossier)

**Não tocar:** `App.tsx` (WIP), `NetworkGraph.tsx` (preservado), `components/Header.tsx`/`RailNav.tsx` (limpeza fica para a fase final), `Filters.tsx`/`ContractTable.tsx`/`Timeline.tsx`/`ego.ts` (reutilizados).

---

## Task 1: Componente `Net2D` (rede em canvas)

**Files:**
- Create: `apps/web/src/components/viz/Net2D.tsx`

Não há lógica pura isolável testável (simulação de forças em canvas) — a verificação é visual (Task 6). O componente recebe o MESMO shape que o `NetworkGraph` consome.

- [ ] **Step 1: Implementar**

Create `apps/web/src/components/viz/Net2D.tsx`:

```tsx
import { useEffect, useRef } from "react";

export interface Net2DNode { id: string; label: string; type: "empresa" | "entidade"; value: number; flagged?: boolean; }
export interface Net2DLink { source: string; target: string; }
export interface Net2DProps {
  nodes: Net2DNode[];
  links: Net2DLink[];
  focusId?: string | null;
  onPick?: (id: string | null) => void;
  className?: string;
}

const KIND_VAR: Record<string, string> = { empresa: "--accent", entidade: "--friendly" };

/** Rede force-directed em canvas (port do estilo de referência): glifo por tipo
 *  (losango = empresa, quadrado = entidade), realce de vizinhança no foco. */
export function Net2D({ nodes, links, focusId, onPick, className = "" }: Net2DProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canRef = useRef<HTMLCanvasElement>(null);
  const focusRef = useRef<string | null>(focusId ?? null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  useEffect(() => { focusRef.current = focusId ?? null; }, [focusId]);

  useEffect(() => {
    const canvas = canRef.current, wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0, W = 0, H = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssvar = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

    type N = Net2DNode & { x: number; y: number; vx: number; vy: number; grau: number; _init?: boolean };
    const byId = new Map<string, N>();
    const sim: N[] = nodes.map((n) => {
      const o: N = { ...n, x: Math.random() * 600, y: Math.random() * 400, vx: 0, vy: 0, grau: 0 };
      byId.set(n.id, o); return o;
    });
    const edges = links.filter((l) => byId.has(l.source) && byId.has(l.target));
    edges.forEach((l) => { byId.get(l.source)!.grau++; byId.get(l.target)!.grau++; });

    function resize() {
      const r = wrap.getBoundingClientRect(); W = r.width; H = r.height;
      canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sim.forEach((n) => { if (!n._init) { n.x = W * 0.5 + (Math.random() - 0.5) * W * 0.7; n.y = H * 0.5 + (Math.random() - 0.5) * H * 0.7; n._init = true; } });
    }
    const ro = new ResizeObserver(resize); ro.observe(wrap); resize();

    function step() {
      for (let i = 0; i < sim.length; i++) {
        const a = sim[i]; a.vx *= 0.82; a.vy *= 0.82;
        for (let j = i + 1; j < sim.length; j++) {
          const b = sim[j];
          let dx = a.x - b.x, dy = a.y - b.y; const d2 = dx * dx + dy * dy || 1;
          const f = 3000 / d2, d = Math.sqrt(d2), ux = dx / d, uy = dy / d;
          a.vx += ux * f; a.vy += uy * f; b.vx -= ux * f; b.vy -= uy * f;
        }
      }
      edges.forEach((l) => {
        const a = byId.get(l.source)!, b = byId.get(l.target)!;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        const f = (d - 130) * 0.008, ux = dx / d, uy = dy / d;
        a.vx += ux * f; a.vy += uy * f; b.vx -= ux * f; b.vy -= uy * f;
      });
      sim.forEach((n) => {
        n.vx += (W / 2 - n.x) * 0.0015; n.vy += (H / 2 - n.y) * 0.0015;
        n.x += n.vx * 0.5; n.y += n.vy * 0.5;
        n.x = Math.max(34, Math.min(W - 34, n.x)); n.y = Math.max(30, Math.min(H - 24, n.y));
      });
    }
    const nodeR = (n: N) => 5 + Math.min(8, n.grau * 0.8);
    function glyph(n: N, x: number, y: number, r: number) {
      ctx.beginPath();
      if (n.type === "empresa") { ctx.moveTo(x, y - r * 1.3); ctx.lineTo(x + r * 1.3, y); ctx.lineTo(x, y + r * 1.3); ctx.lineTo(x - r * 1.3, y); ctx.closePath(); }
      else ctx.rect(x - r, y - r, r * 2, r * 2);
    }
    function render() {
      ctx.clearRect(0, 0, W, H);
      const accent = cssvar("--accent");
      const focus = focusRef.current;
      const adj = new Set<string>();
      if (focus) edges.forEach((l) => { if (l.source === focus) adj.add(l.target); if (l.target === focus) adj.add(l.source); });
      edges.forEach((l) => {
        const a = byId.get(l.source)!, b = byId.get(l.target)!;
        const hot = focus && (l.source === focus || l.target === focus);
        ctx.strokeStyle = hot ? "rgba(150,205,232,0.6)" : "rgba(130,160,190,0.12)";
        ctx.lineWidth = hot ? 1.5 : 1;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      });
      sim.forEach((n) => {
        const c = cssvar(KIND_VAR[n.type] || "--neutral"); const r = nodeR(n);
        const dim = focus && n.id !== focus && !adj.has(n.id);
        ctx.globalAlpha = dim ? 0.26 : 1;
        ctx.lineWidth = n.id === focus ? 2.4 : 1.5; ctx.strokeStyle = c;
        ctx.fillStyle = "rgba(20,30,40,0.92)"; glyph(n, n.x, n.y, r); ctx.fill(); ctx.stroke();
        if (n.flagged) { ctx.fillStyle = "rgba(230,90,95,0.30)"; glyph(n, n.x, n.y, r); ctx.fill(); }
        if (n.id === focus) { ctx.strokeStyle = accent; ctx.beginPath(); ctx.arc(n.x, n.y, r + 6, 0, Math.PI * 2); ctx.stroke(); }
        if (!dim && (r > 9 || n.id === focus)) {
          ctx.globalAlpha = 1; ctx.fillStyle = "rgba(215,230,242,0.92)";
          ctx.font = "9.5px 'IBM Plex Sans', sans-serif";
          const lab = n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label;
          ctx.fillText(lab, n.x + r + 5, n.y + 3);
        }
        ctx.globalAlpha = 1;
      });
    }
    function loop() { step(); render(); raf = requestAnimationFrame(loop); }
    function pick(mx: number, my: number): N | null {
      let best: N | null = null, bd = 22 * 22;
      sim.forEach((n) => { const d = (n.x - mx) ** 2 + (n.y - my) ** 2; if (d < bd) { bd = d; best = n; } });
      return best;
    }
    function onClick(e: MouseEvent) {
      const r = canvas.getBoundingClientRect(); const n = pick(e.clientX - r.left, e.clientY - r.top);
      focusRef.current = n ? n.id : null; onPickRef.current?.(n ? n.id : null);
    }
    function onMove(e: MouseEvent) {
      const r = canvas.getBoundingClientRect(); canvas.style.cursor = pick(e.clientX - r.left, e.clientY - r.top) ? "pointer" : "default";
    }
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("mousemove", onMove);
    for (let i = 0; i < 120; i++) step();
    render();
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      canvas.removeEventListener("click", onClick); canvas.removeEventListener("mousemove", onMove);
    };
  }, [nodes, links]);

  return (
    <div ref={wrapRef} className={`relative h-full w-full ${className}`} style={{ background: "var(--bg-deep)" }}>
      <canvas ref={canRef} style={{ display: "block" }} />
    </div>
  );
}
```

- [ ] **Step 2: Typecheck + build.** `bunx tsc --noEmit` (só `TS2688 bun-types`) e `bun run build` (`✓ built`). (cwd `apps/web`)

- [ ] **Step 3: Commit (só este ficheiro)**

```bash
git add apps/web/src/components/viz/Net2D.tsx
git commit -m "feat(fase3): Net2D — rede force-directed em canvas (alternativa ao G6)"
```

---

## Task 2: `/rede` — console chrome + toggle G6/Canvas

**Files:**
- Modify (rewrite): `apps/web/src/pages/GraphPage.tsx`

Mantém TODA a lógica de drill-down/ego/filtros/inspetor existente; só (a) larga a `Header`, (b) torna o container full-bleed dentro do `.main`, (c) adiciona `const [mode]` + um `SegControl` e troca o renderer entre `NetworkGraph` (default) e `Net2D`.

- [ ] **Step 1: Substituir o conteúdo inteiro de `apps/web/src/pages/GraphPage.tsx` por:**

```tsx
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { NetworkGraph } from "../components/viz/NetworkGraph";
import { Net2D } from "../components/viz/Net2D";
import { SegControl } from "../components/system/charts";
import { getExploreGraph, getNetworkEgo, getEntityContracts } from "../api";
import type { ExploreGraph, ExploreNode } from "../api";
import { eur, entityLabel } from "../format";
import type { Entity, Contract } from "../types";

const SECTOR_COLOR: Record<string, string> = {
  "Saúde": "#4ec5b8", "Obras": "#d8a64a", "TI": "#7c9cff", "Energia": "#f0a35e",
  "Transportes": "#b07cff", "Educação": "#6ec5e9", "Cultura": "#e09bd0", "Alimentar": "#9ccc65",
  "Ambiente": "#66bb8a", "Serviços": "#c0a8e0", "Manutenção": "#c9a87c", "Defesa": "#8a9bb0", "Outros": "#6a7180",
};
const colorOfSector = (s: string) => SECTOR_COLOR[s] ?? "#6a7180";
const nifOf = (s: string) => s.match(/\b(\d{9})\b/)?.[1] ?? null;
const GRAPH_MODES: [string, string][] = [["g6", "Detalhada"], ["canvas", "Teia"]];

type View = { nodes: ExploreNode[]; links: { source: string; target: string }[]; label: string };

export function GraphPage() {
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState("g6");
  const [base, setBase] = useState<ExploreGraph>({ nodes: [], links: [], sectors: [] });
  const [stack, setStack] = useState<View[]>([]);
  const [sectorFilter, setSectorFilter] = useState<string | null>(null);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<ExploreNode | null>(null);
  const [entity, setEntity] = useState<Entity | null>(null);
  const [linked, setLinked] = useState<Contract[]>([]);
  const [entLoading, setEntLoading] = useState(false);

  useEffect(() => { getExploreGraph().then((g) => { setBase(g); setLoading(false); }); }, []);

  const adjacency = useMemo(() => {
    const m = new Map<string, Set<string>>();
    const add = (a: string, b: string) => { (m.get(a) ?? m.set(a, new Set()).get(a)!).add(b); };
    for (const l of base.links) { add(l.source, l.target); add(l.target, l.source); }
    return m;
  }, [base]);
  const nodeById = useMemo(() => new Map(base.nodes.map((n) => [n.id, n])), [base]);

  function drillInto(node: ExploreNode) {
    const neigh = adjacency.get(node.id) ?? new Set<string>();
    const ids = new Set<string>([node.id, ...neigh]);
    const nodes = [...ids].map((id) => nodeById.get(id)).filter(Boolean) as ExploreNode[];
    if (nodes.length <= 1) { void egoInto(node.label); return; }
    const links = base.links.filter((l) => ids.has(l.source) && ids.has(l.target));
    setStack((s) => [...s, { nodes, links, label: node.label }]);
  }
  async function egoInto(term: string) {
    setBusy(true);
    try {
      const g = await getNetworkEgo(term, 1);
      const nodes = g.nodes.map((n) => ({ ...n, sector: nodeById.get(n.id)?.sector ?? "Outros" } as ExploreNode));
      setStack((s) => [...s, { nodes, links: g.links, label: term }]);
    } finally { setBusy(false); }
  }
  function back() { setStack((s) => s.slice(0, -1)); setSel(null); }
  function reset() { setStack([]); setSel(null); }
  function search(term: string) {
    const t = term.trim(); if (!t) return;
    const hit = base.nodes.find((n) => n.label.toLowerCase().includes(t.toLowerCase()));
    if (hit) drillInto(hit); else void egoInto(t);
  }

  const current = stack[stack.length - 1] ?? null;
  const data = useMemo(() => {
    if (current) return { nodes: current.nodes.map((n) => ({ ...n })), links: current.links.map((l) => ({ ...l })) };
    let nodes = base.nodes;
    if (flaggedOnly) nodes = nodes.filter((n) => n.flagged);
    if (sectorFilter) nodes = nodes.filter((n) => n.sector === sectorFilter);
    const ids = new Set(nodes.map((n) => n.id));
    const links = base.links.filter((l) => ids.has(l.source) && ids.has(l.target));
    return { nodes: nodes.map((n) => ({ ...n })), links: links.map((l) => ({ ...l })) };
  }, [base, current, flaggedOnly, sectorFilter]);

  useEffect(() => {
    setEntity(null); setLinked([]);
    if (!sel) return;
    const nif = nifOf(sel.id); if (!nif) return;
    let alive = true; setEntLoading(true);
    getEntityContracts(nif)
      .then((r) => { if (alive) { setEntity(r.entity ?? null); setLinked(r.contracts ?? []); } })
      .catch(() => { if (alive) { setEntity(null); setLinked([]); } })
      .finally(() => { if (alive) setEntLoading(false); });
    return () => { alive = false; };
  }, [sel]);

  const sectorsPresent = useMemo(() => [...new Set(base.nodes.map((n) => n.sector))].sort((a, b) => a.localeCompare(b)), [base]);

  return (
    <div className="relative h-full w-full">
      {/* Controlo: pesquisa + toggle + navegação */}
      <div className="pointer-events-auto absolute left-3 top-3 z-20 flex items-center gap-1.5">
        <form onSubmit={(e) => { e.preventDefault(); search(query); }} className="flex items-center gap-1 border border-line bg-ink/80 px-2 py-1 backdrop-blur">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Procurar entidade…"
            className="w-40 bg-transparent px-1.5 py-0.5 text-xs text-text placeholder:text-faint focus:outline-none sm:w-52" />
          <button type="submit" className="font-mono text-[11px] text-gold">{busy ? "…" : "focar"}</button>
        </form>
        <SegControl value={mode} options={GRAPH_MODES} onChange={setMode} />
        {current && (
          <>
            <button onClick={back} className="kbtn" title="voltar um nível">← VOLTAR</button>
            <button onClick={reset} className="kbtn" title="rede completa">✕ REDE</button>
          </>
        )}
      </div>

      {!loading && !current && (
        <div className="pointer-events-auto absolute right-3 top-3 z-20">
          <button onClick={() => setFlaggedOnly((v) => !v)} className={`kbtn ${flaggedOnly ? "on" : ""}`}>⚠ SOB ATENÇÃO</button>
        </div>
      )}

      {loading ? (
        <div className="flex h-full items-center justify-center text-sm text-muted">A montar a rede…</div>
      ) : mode === "canvas" ? (
        <Net2D
          nodes={data.nodes.map((n) => ({ id: n.id, label: n.label, type: n.type, value: n.value, flagged: n.flagged }))}
          links={data.links}
          focusId={sel?.id ?? null}
          onPick={(id) => { const n = id ? data.nodes.find((x) => x.id === id) : null; setSel(n ?? null); if (n) drillInto(n); }}
        />
      ) : (
        <NetworkGraph
          data={{ nodes: data.nodes, links: data.links, sectors: base.sectors }}
          onNodeClick={(id) => { const n = data.nodes.find((x) => x.id === id); if (n) { setSel(n); drillInto(n); } }}
        />
      )}

      {/* Legenda de setores (só G6 + vista base) */}
      {!loading && mode === "g6" && (
        <div className="pointer-events-auto absolute bottom-4 left-4 z-20 max-w-[220px] border border-line bg-ink/75 p-3 text-xs backdrop-blur">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-wider text-faint">Setor (cor)</span>
            {sectorFilter && <button onClick={() => setSectorFilter(null)} className="text-[10px] text-gold hover:underline">limpar</button>}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {sectorsPresent.map((s) => (
              <button key={s} disabled={!!current} onClick={() => setSectorFilter(sectorFilter === s ? null : s)}
                className={`flex items-center gap-1.5 text-left transition ${current ? "opacity-50" : "hover:text-text"} ${sectorFilter && sectorFilter !== s ? "opacity-40" : ""}`}>
                <span className="inline-block h-2.5 w-2.5" style={{ background: colorOfSector(s) }} />
                <span className={sectorFilter === s ? "text-text" : "text-muted"}>{s}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Inspetor */}
      {sel && (
        <div className="absolute right-4 top-16 z-20 max-h-[calc(100%-90px)] w-80 overflow-y-auto border border-line bg-surface/95 p-4 backdrop-blur fade">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="chip">{sel.type === "empresa" ? "EMPRESA" : "ENTIDADE"}{sel.flagged ? " · ⚠" : ""}</span>
            <button onClick={() => setSel(null)} className="text-faint transition hover:text-text">✕</button>
          </div>
          <h3 className="font-display text-base font-semibold leading-tight text-text">{entityLabel(sel.label)}</h3>
          <div className="mt-1 font-mono text-[11px] text-faint">{eur(sel.value)} · {sel.count} contrato(s)</div>
          {entity && (
            <div className="mt-3 border border-line bg-ink-2/60 p-3">
              <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-faint">Registo IMPIC</div>
              <div className="space-y-1 text-sm">
                {entity.nif && <Row k="NIF" v={entity.nif} />}
                <Row k="Total contratos" v={String(entity.numContracts)} />
                {entity.asContractorValue > 0 && <Row k="Como adjudicatário" v={`${eur(entity.asContractorValue)} (${entity.asContractorCount})`} />}
                {entity.asAuthorityValue > 0 && <Row k="Como adjudicante" v={`${eur(entity.asAuthorityValue)} (${entity.asAuthorityCount})`} />}
              </div>
            </div>
          )}
          <div className="mt-3">
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-faint">Contratos ligados {linked.length > 0 && `(${linked.length})`}</div>
            {entLoading ? <p className="text-xs text-muted">a ligar…</p>
              : linked.length === 0 ? <p className="text-xs text-faint">Sem contratos no dataset{nifOf(sel.id) ? "" : " (sem NIF)"}.</p>
                : (<ul className="space-y-1.5">
                  {linked.slice(0, 6).map((c) => (
                    <li key={c.id} className="text-xs">
                      <Link to={`/contratos/${c.id}`} className="text-text underline-offset-2 transition hover:text-gold hover:underline">{(c.objectDescription ?? "(sem objeto)").slice(0, 60)}</Link>
                      <span className="ml-1 font-mono text-faint tnum">{eur(c.valueEur)}</span>
                    </li>
                  ))}
                </ul>)}
          </div>
          <Link to={`/explorar?${sel.type === "empresa" ? "contractor" : "authority"}=${encodeURIComponent(entityLabel(sel.label))}`}
            className="mt-3 inline-block text-xs text-muted underline-offset-2 transition hover:text-gold hover:underline">ver todos no explorador →</Link>
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 text-faint">{k}</span>
      <span className="truncate text-right font-mono text-text tnum">{v}</span>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck + build.** `bunx tsc --noEmit` (só `TS2688`) e `bun run build` (`✓ built`). (cwd `apps/web`)

- [ ] **Step 3: Commit (só este ficheiro)**

```bash
git add apps/web/src/pages/GraphPage.tsx
git commit -m "feat(fase3): /rede na moldura de consola + toggle Detalhada(G6)/Teia(Canvas)"
```

---

## Task 3: `/entidades` — restyle de consola

**Files:**
- Modify (rewrite): `apps/web/src/pages/EntitiesPage.tsx`

- [ ] **Step 1: Substituir o conteúdo inteiro por:**

```tsx
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Panel, PageHead } from "../components/system/Panel";
import { searchEntities } from "../api";
import { eur, num, entityLabel } from "../format";
import type { Entity } from "../types";

type Sort = "contracts" | "contractorValue" | "authorityValue";
type Role = "" | "contractor" | "authority";

export function EntitiesPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [role, setRole] = useState<Role>("");
  const [sort, setSort] = useState<Sort>("contractorValue");
  const [rows, setRows] = useState<Entity[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  async function run() {
    setLoading(true);
    try { const res = await searchEntities({ q, role, sort, limit: "100" }); setRows(res.items); setTotal(res.total); }
    finally { setLoading(false); }
  }
  useEffect(() => { run(); /* eslint-disable-next-line */ }, [role, sort]);

  const selStyle = { background: "var(--panel)", color: "var(--ink)", border: "1px solid var(--line)", font: "12px var(--sans)", padding: "6px 8px" };

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Investigar / Entidades" title="Entidades"
        desc="Cada entidade é um nó com vizinhança, contratos e exposição — adjudicantes e adjudicatários (BASE/IMPIC)."
        right={<span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{loading ? "…" : `${num(total)} entidades`}</span>} />

      <Panel title={`Entidades · ${num(total)}`} bodyStyle={{ padding: 0 }}
        right={<form onSubmit={(e) => { e.preventDefault(); run(); }} style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)} style={selStyle}>
            <option value="">Todos os papéis</option><option value="contractor">Adjudicatários</option><option value="authority">Adjudicantes</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} style={selStyle}>
            <option value="contractorValue">Valor (adjudicatário)</option><option value="authorityValue">Valor (adjudicante)</option><option value="contracts">Nº de contratos</option>
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="nome ou NIF…"
            style={{ background: "var(--bg)", border: "1px solid var(--line)", color: "var(--ink)", font: "11px var(--mono)", padding: "5px 8px", width: 150 }} />
        </form>}>
        <table className="dt">
          <thead><tr><th>ENTIDADE</th><th>NIF</th><th>PAÍS</th><th style={{ textAlign: "right" }}>CONTRATOS</th><th style={{ textAlign: "right" }}>€ ADJ.ATÁRIO</th><th style={{ textAlign: "right" }}>€ ADJ.ANTE</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} onClick={() => navigate(`/entidades/${encodeURIComponent(e.id)}`)}>
                <td style={{ maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis" }}>{entityLabel(e.name) || "—"}</td>
                <td className="m muted">{e.nif ?? "—"}</td>
                <td className="muted">{e.countryCode ?? "—"}</td>
                <td className="m" style={{ textAlign: "right" }}>{num(e.numContracts)}</td>
                <td className="m" style={{ textAlign: "right" }}>{e.asContractorValue ? eur(e.asContractorValue) : "—"}</td>
                <td className="m" style={{ textAlign: "right" }}>{e.asAuthorityValue ? eur(e.asAuthorityValue) : "—"}</td>
              </tr>
            ))}
            {loading && rows.length === 0 && <tr><td colSpan={6} style={{ padding: 24, textAlign: "center", color: "var(--ink-3)" }}>a carregar…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={6} style={{ padding: 24, textAlign: "center", color: "var(--ink-3)" }}>Sem resultados.</td></tr>}
          </tbody>
        </table>
      </Panel>
    </div></div>
  );
}
```

- [ ] **Step 2: Typecheck + build.** `bunx tsc --noEmit` (só `TS2688`) e `bun run build`. (cwd `apps/web`)

- [ ] **Step 3: Commit (só este ficheiro)**

```bash
git add apps/web/src/pages/EntitiesPage.tsx
git commit -m "feat(fase3): Entidades na moldura de consola (.work/PageHead/.dt)"
```

---

## Task 4: `/explorar` — restyle de consola

**Files:**
- Modify (rewrite): `apps/web/src/pages/SearchPage.tsx`

Mantém `Filters`/`ContractTable` (reutilizados) e troca o cabeçalho/KPIs/charts para o estilo de consola, dentro do `.work`.

- [ ] **Step 1: Substituir o conteúdo inteiro por:**

```tsx
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Filters, emptyFilters, type FilterState } from "../components/Filters";
import { ContractTable } from "../components/ContractTable";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { HBar } from "../components/system/charts";
import { searchContracts, getStats } from "../api";
import { eur, num } from "../format";
import type { Contract, ProcedureStat } from "../types";

const SIZE = 50;

export function SearchPage() {
  const [sp] = useSearchParams();
  const initial: FilterState = {
    ...emptyFilters,
    q: sp.get("q") ?? "", authority: sp.get("authority") ?? "", contractor: sp.get("contractor") ?? "", procedure: sp.get("procedure") ?? "",
  };
  const [filters, setFilters] = useState<FilterState>(initial);
  const [rows, setRows] = useState<Contract[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<ProcedureStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);

  async function run(f: FilterState = filters, p = page) {
    setLoading(true);
    try {
      const params = { ...f, limit: String(SIZE), offset: String(p * SIZE) };
      const [res, st] = await Promise.all([searchContracts(params), getStats(f)]);
      setRows(res.items); setTotal(res.total); setStats(st);
    } finally { setLoading(false); }
  }
  useEffect(() => { run(initial, 0); /* eslint-disable-next-line */ }, []);

  function apply(next: FilterState) { setFilters(next); setPage(0); run(next, 0); }
  function clear() { apply(emptyFilters); }
  function goto(p: number) { setPage(p); run(filters, p); }

  const from = total === 0 ? 0 : page * SIZE + 1;
  const to = Math.min((page + 1) * SIZE, total);
  const maxCount = Math.max(1, ...stats.map((s) => s.count));
  const totalValue = stats.reduce((a, s) => a + (s.total_value || 0), 0);

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Investigar / Explorar" title="Explorar contratos"
        desc="Filtra, cruza e investiga os contratos públicos."
        right={<span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{loading ? "…" : `${num(total)} contratos`}</span>} />

      <div className="grid" style={{ gridTemplateColumns: "300px 1fr", gap: 12, alignItems: "start" }}>
        <Panel title="Filtros" bodyStyle={{ padding: 12 }}>
          <Filters value={filters} onChange={setFilters} onSubmit={() => apply(filters)} onClear={clear} onApply={apply} />
        </Panel>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="kpis">
            <Kpi accent k="Contratos" v={loading ? "…" : num(total)} />
            <Kpi k="Valor (filtro)" v={loading ? "…" : eur(totalValue)} />
            <Kpi k="Procedimentos" v={loading ? "…" : num(stats.length)} />
          </div>
          <Panel title="Por procedimento" bodyStyle={{ padding: 12 }}>
            {stats.length === 0 ? <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{loading ? "a analisar…" : "Sem dados."}</div>
              : stats.map((s) => <HBar key={s.procedure_type} lab={s.procedure_type} val={s.count} pct={s.count / maxCount} fmt={num} color={s.procedure_type.toLowerCase().includes("ajuste") ? "var(--watch)" : "var(--accent)"} />)}
          </Panel>
          <Panel title={`Resultados · ${total === 0 ? 0 : `${num(from)}–${num(to)} de ${num(total)}`}`} bodyStyle={{ padding: 0 }}
            right={total > SIZE ? <span style={{ display: "flex", gap: 6 }}>
              <button className="kbtn" disabled={page === 0 || loading} onClick={() => goto(page - 1)}>← ANT.</button>
              <button className="kbtn" disabled={to >= total || loading} onClick={() => goto(page + 1)}>SEG. →</button>
            </span> : undefined}>
            <div style={{ padding: 8 }}><ContractTable rows={rows} /></div>
          </Panel>
        </div>
      </div>
    </div></div>
  );
}
```

> Nota: o `ContractTable` mantém o seu estilo próprio (tabela tracked, reutilizada). Se ficar visualmente dissonante, é polido numa fase posterior — não o reescrever aqui.

- [ ] **Step 2: Typecheck + build.** `bunx tsc --noEmit` (só `TS2688`) e `bun run build`. (cwd `apps/web`)

- [ ] **Step 3: Commit (só este ficheiro)**

```bash
git add apps/web/src/pages/SearchPage.tsx
git commit -m "feat(fase3): Explorar na moldura de consola (PageHead/KPIs/HBar/Filtros)"
```

---

## Task 5: `/entidades/:id` (Dossier) — restyle de consola

**Files:**
- Modify (rewrite): `apps/web/src/pages/EntityDetailPage.tsx`

Mantém TODA a lógica de fetch (`getEntityContracts`/`getEntitySignals`/`getNetworkEgo`, normalização snake_case, `egoToExploreGraph`/`bucketByYear`, `signalGroups`, `yearFilter`). Troca a moldura: larga a `Header`; substitui `Module`→`Panel`, `MetricReadout`→`Kpi`, `SignalPill`→`SevChip`, `DataTable`→`.dt`; mantém `NetworkGraph` (ego) e `Timeline`.

- [ ] **Step 1: Substituir o conteúdo inteiro por:**

```tsx
import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { SevChip } from "../components/system/rows";
import { Timeline } from "../components/system/Timeline";
import { NetworkGraph } from "../components/viz/NetworkGraph";
import { egoToExploreGraph, bucketByYear, type EgoExploreGraph } from "../components/viz/ego";
import { getEntityContracts, getEntitySignals, getNetworkEgo } from "../api";
import { eur, num, dateLabel, entityLabel, signalTypeLabel } from "../format";
import type { Entity, Contract, Signal } from "../types";

const nifOf = (s: string) => String(s).match(/\b(\d{9})\b/)?.[1] ?? null;
const sevOf = (s: string): "alto" | "medio" | "baixo" => (s === "alto" || s === "medio" ? s : s === "baixo" ? "baixo" : "baixo");

export function EntityDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [entity, setEntity] = useState<Entity | null>(null);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [ego, setEgo] = useState<EgoExploreGraph | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [yearFilter, setYearFilter] = useState<number | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true); setNotFound(false); setEgo(null); setYearFilter(null);
    getEntityContracts(id)
      .then((r) => {
        if (!r || (r as any).error || !r.entity) { setNotFound(true); return; }
        setEntity(r.entity);
        setContracts((r.contracts ?? []).map((c: any) => {
          const v = c.valueEur ?? c.value_eur;
          return { ...c, publicationDate: c.publicationDate ?? c.publication_date ?? null, objectDescription: c.objectDescription ?? c.object_description ?? null, valueEur: v == null ? null : Number(v) };
        }));
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
    getEntitySignals(id).then(setSignals).catch(() => {});
  }, [id]);

  useEffect(() => {
    if (!entity) return;
    let alive = true;
    getNetworkEgo(entity.name, 1)
      .then((g) => {
        if (!alive || !g?.nodes?.length) return;
        const centerId = (entity.nif && g.nodes.find((n) => String(n.id).includes(entity.nif!))?.id) || g.nodes[0]?.id || "";
        setEgo(egoToExploreGraph({ center: centerId, nodes: g.nodes as any, links: g.links as any }, centerId));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [entity]);

  const signalGroups = useMemo(() => {
    const m = new Map<string, { type: string; count: number; maxScore: number; severity: string; sample: string }>();
    for (const s of signals) {
      const g = m.get(s.type) ?? { type: s.type, count: 0, maxScore: 0, severity: s.severity, sample: s.description };
      g.count++;
      if (s.score > g.maxScore) { g.maxScore = s.score; g.severity = s.severity; g.sample = s.description; }
      m.set(s.type, g);
    }
    return [...m.values()].sort((a, b) => b.maxScore - a.maxScore);
  }, [signals]);

  const buckets = useMemo(() => bucketByYear(contracts), [contracts]);
  const shownContracts = useMemo(
    () => (yearFilter == null ? contracts : contracts.filter((c) => c.publicationDate && new Date(c.publicationDate).getFullYear() === yearFilter)),
    [contracts, yearFilter],
  );

  if (notFound) {
    return (
      <div className="work"><div className="work-pad">
        <PageHead crumb={<Link to="/entidades" style={{ cursor: "pointer" }}>Investigar / Entidades ›</Link>} title="Entidade não encontrada" />
        <Panel title="Sem dados" dot={false} bodyStyle={{ padding: 24 }}>
          <p style={{ fontSize: 13, color: "var(--ink-3)" }}>Não foi possível abrir esta entidade. <Link to="/entidades" className="text-gold">← voltar às entidades</Link></p>
        </Panel>
      </div></div>
    );
  }

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb={<Link to="/entidades" style={{ cursor: "pointer" }}>Investigar / Entidades ›</Link>}
        title={entity ? entityLabel(entity.name) : "…"}
        desc={entity ? `${entity.nif ? `NIF ${entity.nif} · ` : ""}${entity.asAuthorityValue > entity.asContractorValue ? "Adjudicante" : "Adjudicatário"}` : undefined}
        right={entity ? <span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{num(entity.numContracts)} contratos · {num(signals.length)} sinais</span> : undefined} />

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Contratos" v={entity ? num(entity.numContracts) : "…"} />
        <Kpi k="Contrapartes" v={ego ? num(Math.max(0, ego.nodes.length - 1)) : "…"} sub="vizinhança" />
        <Kpi k="€ adjudicatário" v={entity?.asContractorValue ? eur(entity.asContractorValue) : "—"} />
        <Kpi k="€ adjudicante" v={entity?.asAuthorityValue ? eur(entity.asAuthorityValue) : "—"} />
      </div>

      <div className="grid col-23" style={{ marginBottom: 12 }}>
        <Panel title={`Sinais de risco · ${signals.length}`} bodyStyle={{ padding: 12 }}>
          {signalGroups.length === 0 ? <p style={{ fontSize: 12, color: "var(--ink-3)" }}>Sem sinais nesta entidade.</p>
            : (<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {signalGroups.map((g) => (
                <div key={g.type} style={{ border: "1px solid var(--line-soft)", padding: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}><SevChip sev={sevOf(g.severity)} /><span style={{ fontSize: 12 }}>{signalTypeLabel[g.type] ?? g.type}</span></span>
                    <span className="mono" style={{ fontSize: 10, color: "var(--ink-3)" }}>{g.count}×</span>
                  </div>
                  <p style={{ marginTop: 4, fontSize: 11, lineHeight: 1.4, color: "var(--ink-3)" }}>{g.sample}</p>
                </div>
              ))}
              <p className="mono" style={{ fontSize: 9.5, color: "var(--ink-4)" }}>Pistas geradas por regras — não são veredictos.</p>
            </div>)}
        </Panel>
        <Panel title="Rede de ligações" style={{ minHeight: 340 }} bodyStyle={{ padding: 0 }}>
          <div style={{ position: "relative", height: "58vh" }}>
            {loading ? <div style={{ display: "grid", placeItems: "center", height: "100%", fontSize: 13, color: "var(--ink-3)" }}>a carregar…</div>
              : ego && ego.nodes.length > 1
                ? <NetworkGraph data={ego as any} colorBy="type" onNodeClick={(nid) => { const nif = nifOf(nid); if (nif && nif !== entity?.nif) navigate(`/entidades/${nif}`); }} />
                : <div style={{ display: "grid", placeItems: "center", height: "100%", padding: 16, textAlign: "center", fontSize: 12, color: "var(--ink-4)" }}>Sem vizinhança suficiente no dataset para desenhar a rede.</div>}
          </div>
        </Panel>
      </div>

      <div className="grid col-32">
        <Panel title={`Contratos${yearFilter ? ` · ${yearFilter}` : ""} · ${shownContracts.length}`} bodyStyle={{ padding: 0 }}
          right={yearFilter ? <span className="kbtn" onClick={() => setYearFilter(null)}>LIMPAR</span> : undefined}>
          {shownContracts.length === 0 ? <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>Sem contratos.</div>
            : (<table className="dt">
              <thead><tr><th>OBJETO</th><th>DATA</th><th style={{ textAlign: "right" }}>VALOR</th></tr></thead>
              <tbody>
                {shownContracts.slice(0, 100).map((c) => (
                  <tr key={c.id} onClick={() => navigate(`/contratos/${c.id}`)}>
                    <td style={{ maxWidth: 420, overflow: "hidden", textOverflow: "ellipsis" }}>{(c.objectDescription ?? "(sem objeto)").slice(0, 80)}</td>
                    <td className="muted">{dateLabel(c.publicationDate)}</td>
                    <td className="m" style={{ textAlign: "right" }}>{eur(c.valueEur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>)}
        </Panel>
        <Panel title={`Cronologia${yearFilter ? ` · ${yearFilter}` : ""}`} bodyStyle={{ padding: 12 }}>
          <div style={{ height: 180 }}>
            <Timeline buckets={buckets} onSelectYear={(y) => setYearFilter((cur) => (cur === y ? null : y))} />
          </div>
        </Panel>
      </div>
    </div></div>
  );
}
```

- [ ] **Step 2: Verificar a assinatura do `Timeline`.** Lê `apps/web/src/components/system/Timeline.tsx` e confirma que aceita `buckets` e `onSelectYear`. Se os nomes diferirem, ajusta a chamada (NÃO modificar `Timeline.tsx`). Confirma também `egoToExploreGraph`/`bucketByYear`/`EgoExploreGraph` em `apps/web/src/components/viz/ego.ts`.

- [ ] **Step 3: Typecheck + build.** `bunx tsc --noEmit` (só `TS2688`; remove imports não usados se assinalados) e `bun run build`. (cwd `apps/web`)

- [ ] **Step 4: Commit (só este ficheiro)**

```bash
git add apps/web/src/pages/EntityDetailPage.tsx
git commit -m "feat(fase3): Dossier na moldura de consola (Panel/Kpi/SevChip/.dt/ego/cronologia)"
```

---

## Task 6: Verificação da Fase 3

- [ ] **Step 1: Testes web.** `bun test` (cwd `apps/web`). Expected: tudo passa (sem novos testes nesta fase; nada deve regredir).
- [ ] **Step 2: Typecheck + build.** `bunx tsc --noEmit && bun run build` (cwd `apps/web`). Expected: só `TS2688`; `✓ built`.
- [ ] **Step 3: Browser (servidores em :5173/:3001), `?noboot`.** Confirma (screenshot):
  - `/entidades`: PageHead + tabela `.dt` com filtros (papel/ordenação/pesquisa); clicar numa linha abre o Dossier. Sem Header antiga.
  - `/entidades/:id` (clica numa entidade): Dossier com KPIs, "Sinais de risco" (SevChip), "Rede de ligações" (G6 ego a desenhar), "Contratos" (.dt) + "Cronologia" (Timeline clicável por ano). Sem Header antiga.
  - `/rede`: grafo G6 por defeito; **alternar `SegControl` para "Teia"** mostra o `Net2D` (canvas, glifos losango/quadrado); pesquisa/drill/inspetor funcionam; legenda só em G6. Sem Header antiga.
  - `/explorar`: PageHead + filtros (`Filters`) + KPIs + "Por procedimento" (HBar) + resultados (`ContractTable`) com paginação. Sem Header antiga.
  - Consola sem erros.
- [ ] **Step 4: Relatório (PT-PT):** Investigar migrado; **Net2D adicionado como toggle, G6 preservado como default**; double-header resolvido nas 4 páginas; testes/build verdes. Próxima fase: **Análise** (Situação/Sociedade c/ cartograma+toggle deck.gl/Panorama/Histórico/Indicadores).

---

## Self-Review

**Cobertura do spec (Investigar):** Net2D (rede 2D canvas) → Task 1 ✓; `/rede` toggle G6⇄Canvas (G6 default, Net2D adicionado — decisão do utilizador) → Task 2 ✓; Entidades → Task 3 ✓; Explorar → Task 4 ✓; Dossier → Task 5 ✓. `.work`/`PageHead` (resolve double-header) em todas as páginas com scroll; `/rede` full-bleed sem Header. `NetworkGraph` (G6) preservado e reutilizado (rede + ego). Dados reais.

**Placeholder scan:** sem TBD/TODO. A Task 5 inclui um passo de verificação da assinatura do `Timeline`/`ego` (são ficheiros existentes reutilizados) — instrução de seguir-o-existente, não placeholder.

**Consistência de tipos:** `Net2DNode` é um subconjunto estrutural de `ExploreNode` (`id,label,type,value,flagged`) — a `/rede` mapeia explicitamente ao passar para `Net2D`; `SegControl<string>` com `value: mode`. `SevChip` (rows.tsx) recebe `"alto"|"medio"|"baixo"` via `sevOf`. `Kpi`/`Panel`/`PageHead` (Panel.tsx), `HBar` (charts.tsx) reutilizados. `Timeline`/`egoToExploreGraph`/`bucketByYear` reutilizados inalterados. `Filters`/`ContractTable` reutilizados. Imports de `format`: `eur`/`num`/`dateLabel`/`entityLabel`/`signalTypeLabel`.

**Não-regressão:** rotas inalteradas (`App.tsx` intocado); `NetworkGraph`/`Timeline`/`ego`/`Filters`/`ContractTable` reutilizados sem alteração; `Header`/`RailNav` ainda em disco (limpeza na fase final).
