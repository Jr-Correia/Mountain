# Mountain OS Redesign — Fase 2: Centro (Comando · Sinais · Perguntar)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrar as 3 páginas do grupo **Centro** (`/` Comando, `/sinais` Sinais, `/perguntar` Perguntar) para a moldura de consola da Fase 1 — largando a `Header` legada (resolve o cabeçalho duplicado), usando o padrão `.work`/`PageHead` + os componentes `Panel`/`Kpi`/`SignalRow`/`HBar`/`SegControl`, consumindo **exatamente os mesmos dados que já consomem** (sem endpoints novos, sem métricas fabricadas).

**Architecture:** Cada página passa a renderizar dentro de `<div className="work"><div className="work-pad">…</div></div>` (o `.work` é `position:absolute; inset:0; overflow:auto` — preenche o `.main` da grelha e faz o seu próprio scroll), começando por um `<PageHead>` (em vez da `<Header>` legada). Um pequeno helper puro (`signalToRow`, `signalsByType`) mapeia `Signal`→view-model das `rows`/`HBar`. A `AnswerPanel` do Perguntar é re-estilizada para `Panel`/classes de consola. Não se alteram rotas (`App.tsx` intocado) nem a API.

**Tech Stack:** React 18 + Vite + Tailwind v4 + TS + react-router-dom 6; `bun:test`. Componentes da Fase 1 já disponíveis em `apps/web/src/components/system/` (`Panel`, `PageHead`, `Kpi`, `charts` → `HBar`/`SegControl`/`Spark`, `rows` → `SignalRow`/`SignalRowVM`, `console-format` → `sevColor`).

**Spec:** `docs/superpowers/specs/2026-06-03-mountain-os-redesign-consola.md` (§5 Centro).

**Branch:** `feat/expansao-osint`. Há WIP não relacionado no working tree — **commitar apenas os ficheiros listados em cada tarefa** (as 3 páginas e o helper SÃO ficheiros tracked limpos, não fazem parte do WIP).

**Decisões de dados (honestas):** as páginas usam só dados reais já disponíveis. Não se adiciona "risco composto por entidade", "setor" nem "distrito" ao Comando (a API não os expõe); usa-se KPIs de cobertura/sinais, distribuição por tipo de sinal, a rede existente e as ingestões. Estados vazios honestos onde não houver dados.

---

## File Structure

**Novos:**
- `apps/web/src/pages/centro/signal-vm.ts` — helpers puros `signalToRow(s)` e `signalsByType(signals)`.
- `apps/web/tests/signal-vm.test.ts` — testes do helper.

**Modificados (reescrita do corpo):**
- `apps/web/src/pages/CommandCenterPage.tsx`
- `apps/web/src/pages/InsightsPage.tsx`
- `apps/web/src/pages/PerguntarPage.tsx`
- `apps/web/src/components/AnswerPanel.tsx` (re-estilo para `Panel`/consola)

**Não tocar:** `App.tsx` (WIP), `components/Header.tsx` / `RailNav.tsx` (limpeza fica para a fase final), `VizRenderer.tsx` (mantém-se), `NetworkGraph.tsx` (preservado).

---

## Task 1: Helper `signal-vm.ts` (TDD)

**Files:**
- Create: `apps/web/src/pages/centro/signal-vm.ts`
- Test: `apps/web/tests/signal-vm.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

Create `apps/web/tests/signal-vm.test.ts`:

```ts
import { test, expect } from "bun:test";
import { signalToRow, signalsByType } from "../src/pages/centro/signal-vm";
import type { Signal } from "../src/types";

const base: Signal = {
  id: "s1", type: "fracionamento", severity: "alto", score: 0.9,
  title: "Possível fracionamento", description: "…",
  authority: "500000000 - Câmara X", contractor: "500111222 - ACME Lda",
  contractCount: 4, totalValue: 12000, contractIds: ["c1"],
};

test("signalToRow: mapeia campos e usa o contractor para a query de /explorar", () => {
  const r = signalToRow(base);
  expect(r.id).toBe("s1");
  expect(r.sev).toBe("alto");
  expect(r.tipo).toBe("Fracionamento");      // label legível
  expect(r.txt).toBe("Possível fracionamento");
  expect(r.valor).toBe(12000);
  expect(r.entidadeNome).toBe("ACME Lda");    // sem prefixo de NIF
  expect(r.entidade).toBe("contractor=ACME%20Lda");
});

test("signalToRow: sem contractor cai para authority", () => {
  const r = signalToRow({ ...base, contractor: null });
  expect(r.entidadeNome).toBe("Câmara X");
  expect(r.entidade).toBe("authority=C%C3%A2mara%20X");
});

test("signalToRow: sem contractor nem authority deixa entidade indefinida", () => {
  const r = signalToRow({ ...base, contractor: null, authority: null });
  expect(r.entidade).toBeUndefined();
  expect(r.entidadeNome).toBeUndefined();
});

test("signalsByType: conta por tipo, ordena desc, com label", () => {
  const out = signalsByType([
    base,
    { ...base, id: "s2", type: "concentracao" },
    { ...base, id: "s3", type: "concentracao" },
  ]);
  expect(out[0]).toEqual({ type: "concentracao", label: "Concentração", count: 2 });
  expect(out[1]).toEqual({ type: "fracionamento", label: "Fracionamento", count: 1 });
});
```

- [ ] **Step 2: Correr e confirmar que falha**

Run: `bun test tests/signal-vm.test.ts` (cwd `apps/web`). Expected: módulo não encontrado.

- [ ] **Step 3: Implementar**

Create `apps/web/src/pages/centro/signal-vm.ts`:

```ts
import type { Signal } from "../../types";
import type { SignalRowVM } from "../../components/system/rows";
import { signalTypeLabel, entityLabel } from "../../format";

/** Mapeia um Signal da API para o view-model da SignalRow.
 *  `entidade` carrega a query de navegação para /explorar (contractor|authority). */
export function signalToRow(s: Signal): SignalRowVM {
  const nome = entityLabel(s.contractor ?? s.authority ?? "") || undefined;
  const entidade = s.contractor
    ? `contractor=${encodeURIComponent(entityLabel(s.contractor))}`
    : s.authority
      ? `authority=${encodeURIComponent(entityLabel(s.authority))}`
      : undefined;
  return {
    id: s.id,
    sev: s.severity,
    tipo: signalTypeLabel[s.type] ?? s.type,
    txt: s.title,
    entidadeNome: nome,
    valor: s.totalValue,
    entidade,
  };
}

/** Contagem de sinais por tipo, ordenada desc, com label legível. */
export function signalsByType(signals: Signal[]): { type: string; label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const s of signals) m.set(s.type, (m.get(s.type) ?? 0) + 1);
  return [...m.entries()]
    .map(([type, count]) => ({ type, label: signalTypeLabel[type] ?? type, count }))
    .sort((a, b) => b.count - a.count);
}
```

- [ ] **Step 4: Correr e confirmar que passa**

Run: `bun test tests/signal-vm.test.ts` (cwd `apps/web`). Expected: 4 pass.

- [ ] **Step 5: Commit (só estes 2 ficheiros)**

```bash
git add apps/web/src/pages/centro/signal-vm.ts apps/web/tests/signal-vm.test.ts
git commit -m "feat(fase2): helper signalToRow/signalsByType (Signal→VM) com testes"
```

---

## Task 2: Migrar Comando (`CommandCenterPage.tsx`)

**Files:**
- Modify (rewrite): `apps/web/src/pages/CommandCenterPage.tsx`

- [ ] **Step 1: Substituir o conteúdo inteiro por:**

```tsx
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { HBar } from "../components/system/charts";
import { SignalRow } from "../components/system/rows";
import { NetworkGraph } from "../components/viz/NetworkGraph";
import { buildKpis, topSignals } from "../components/viz/kpis";
import { signalToRow, signalsByType } from "./centro/signal-vm";
import { getIngestStatus, getSignals, getSignalSummary, getExploreGraph } from "../api";
import type { ExploreGraph } from "../api";
import type { IngestStatus, Signal } from "../types";
import { num } from "../format";

const nifOf = (s: string) => s.match(/\b(\d{9})\b/)?.[1] ?? null;
const runColor = (s: string) => (s === "ok" ? "var(--good)" : s === "error" ? "var(--hostile)" : "var(--watch)");

export function CommandCenterPage() {
  const navigate = useNavigate();
  const [ingest, setIngest] = useState<IngestStatus | null>(null);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [summary, setSummary] = useState<{ type: string; count: number; totalValue: number }[]>([]);
  const [graph, setGraph] = useState<ExploreGraph>({ nodes: [], links: [], sectors: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    Promise.all([getIngestStatus(), getSignals(), getSignalSummary(), getExploreGraph()])
      .then(([i, s, sm, g]) => { if (!alive) return; setIngest(i); setSignals(s); setSummary(sm); setGraph(g); setLoading(false); })
      .catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const kpis = ingest ? buildKpis(ingest, signals, summary) : [];
  const altos = topSignals(signals.filter((s) => s.severity === "alto"), 7);
  const byType = signalsByType(signals);
  const maxType = byType[0]?.count ?? 1;
  const goExplore = (qs?: string) => navigate(qs ? `/explorar?${qs}` : "/explorar");

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Centro / Comando" title="Centro de Comando"
        desc="Estado da plataforma de relance — sinais ativos, rede e cobertura."
        right={<><span className="led" style={{ width: 7, height: 7 }} /><span className="mono" style={{ fontSize: 10, color: "var(--ink-2)", letterSpacing: "0.1em" }}>FUSÃO ATIVA</span></>} />

      <div className="kpis" style={{ marginBottom: 12 }}>
        {kpis.map((k, i) => <Kpi key={k.label} accent={i === 0} k={k.label} v={k.value} sub={k.hint} />)}
      </div>

      <div className="grid col-32" style={{ marginBottom: 12 }}>
        <Panel title="Sinais de severidade alta" right={<span className="kbtn" onClick={() => navigate("/sinais")}>VER TODOS</span>} bodyStyle={{ padding: 0 }}>
          {altos.map((s) => <SignalRow key={s.id} s={signalToRow(s)} onEntity={goExplore} />)}
          {!loading && altos.length === 0 && <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>Sem sinais de severidade alta.</div>}
          {loading && <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>a analisar…</div>}
        </Panel>
        <Panel title="Distribuição por tipo de sinal" bodyStyle={{ padding: 12 }}>
          {byType.length === 0
            ? <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{loading ? "a analisar…" : "Sem sinais."}</div>
            : byType.map((t) => <HBar key={t.type} lab={t.label} val={t.count} pct={t.count / maxType} fmt={num} />)}
        </Panel>
      </div>

      <div className="grid col-23">
        <Panel title="Rede de contratação" style={{ minHeight: 360 }} bodyStyle={{ padding: 0 }}>
          <div style={{ position: "relative", height: "58vh" }}>
            {loading
              ? <div style={{ display: "grid", placeItems: "center", height: "100%", fontSize: 13, color: "var(--ink-3)" }}>a montar a rede…</div>
              : <NetworkGraph data={graph} onNodeClick={(id) => { const nif = nifOf(id); navigate(nif ? `/entidades/${nif}` : "/explorar"); }} />}
          </div>
        </Panel>
        <Panel title="Ingestões recentes" bodyStyle={{ padding: 0 }}>
          {(ingest?.runs ?? []).slice(0, 8).map((r) => (
            <div key={r.id} className="row-card" style={{ cursor: "default" }}>
              <span className="tdot" style={{ background: runColor(r.status), width: 7, height: 7 }} />
              <span style={{ flex: 1, fontSize: 11, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.source}</span>
              <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>{num(r.records_upserted)}</span>
            </div>
          ))}
          {!loading && !(ingest?.runs?.length) && <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>Sem ingestões registadas.</div>}
        </Panel>
      </div>
    </div></div>
  );
}
```

- [ ] **Step 2: Typecheck + build**

Run: `bunx tsc --noEmit` (só o erro pré-existente `TS2688 bun-types`; nenhum referente a `CommandCenterPage.tsx`) e `bun run build` (`✓ built`). (cwd `apps/web`)

- [ ] **Step 3: Commit (só este ficheiro)**

```bash
git add apps/web/src/pages/CommandCenterPage.tsx
git commit -m "feat(fase2): Comando na moldura de consola (PageHead/Kpi/SignalRow/HBar/rede)"
```

---

## Task 3: Migrar Sinais (`InsightsPage.tsx`)

**Files:**
- Modify (rewrite): `apps/web/src/pages/InsightsPage.tsx`

- [ ] **Step 1: Substituir o conteúdo inteiro por:**

```tsx
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { HBar, SegControl } from "../components/system/charts";
import { sevColor } from "../components/system/console-format";
import { signalsByType } from "./centro/signal-vm";
import { getSignals, getCoalitions } from "../api";
import { eur, num, entityLabel } from "../format";
import type { Signal, Coalition } from "../types";

const PAGE = 40;
const SEV_OPTS: [string, string][] = [["", "TODOS"], ["alto", "ALTO"], ["medio", "MÉDIO"], ["baixo", "BAIXO"]];

export function InsightsPage() {
  const navigate = useNavigate();
  const [signals, setSignals] = useState<Signal[]>([]);
  const [coalitions, setCoalitions] = useState<Coalition[]>([]);
  const [loading, setLoading] = useState(true);
  const [sevF, setSevF] = useState("");
  const [typeF, setTypeF] = useState("");
  const [page, setPage] = useState(PAGE);

  useEffect(() => {
    let alive = true;
    Promise.all([getSignals(), getCoalitions()])
      .then(([s, c]) => { if (!alive) return; setSignals(s); setCoalitions(c); setLoading(false); })
      .catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  useEffect(() => { setPage(PAGE); }, [sevF, typeF]);

  const alto = signals.filter((s) => s.severity === "alto").length;
  const sob = signals.reduce((a, s) => a + (s.totalValue || 0), 0);
  const byType = useMemo(() => signalsByType(signals), [signals]);
  const maxType = byType[0]?.count ?? 1;
  const filtered = useMemo(
    () => signals.filter((s) => (sevF === "" || s.severity === sevF) && (typeF === "" || s.type === typeF)),
    [signals, sevF, typeF],
  );
  const goSignal = (s: Signal) => {
    const qs = s.contractor ? `contractor=${encodeURIComponent(entityLabel(s.contractor))}`
      : s.authority ? `authority=${encodeURIComponent(entityLabel(s.authority))}` : "";
    navigate(qs ? `/explorar?${qs}` : "/explorar");
  };

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Centro / Sinais" title="Sinais & Red Flags"
        desc="Anomalias detetadas automaticamente na contratação — pistas, não veredictos." />

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Total de sinais" v={loading ? "…" : num(signals.length)} sub="janela corrente" />
        <Kpi k="Severidade alta" v={loading ? "…" : num(alto)} sub="ação prioritária" />
        <Kpi k="Valor sob atenção" v={loading ? "…" : eur(sob)} />
        <Kpi k="Coligações" v={loading ? "…" : num(coalitions.length)} />
      </div>

      <div className="grid col-2" style={{ marginBottom: 12 }}>
        <Panel title="Por tipo de sinal — clica para filtrar"
          right={typeF ? <span className="kbtn" onClick={() => setTypeF("")}>LIMPAR</span> : undefined}
          bodyStyle={{ padding: 12 }}>
          {byType.length === 0 ? <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{loading ? "a analisar…" : "Sem sinais."}</div>
            : byType.map((t) => (
              <div key={t.type} onClick={() => setTypeF(typeF === t.type ? "" : t.type)} style={{ cursor: "pointer", opacity: typeF && typeF !== t.type ? 0.5 : 1 }}>
                <HBar lab={t.label} val={t.count} pct={t.count / maxType} fmt={num} />
              </div>
            ))}
        </Panel>
        <Panel title={`Coligações detetadas · ${coalitions.length}`} bodyStyle={{ padding: 0 }}>
          {coalitions.length === 0 ? <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>{loading ? "a analisar…" : "Sem coligações."}</div>
            : coalitions.slice(0, 8).map((c) => (
              <div key={c.id} className="row-card" style={{ cursor: "default", alignItems: "flex-start" }}>
                <span className="chip hostile" style={{ marginTop: 2 }}>ANEL</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12 }}>{c.contractors.slice(0, 3).join(", ")}{c.contractors.length > 3 ? ` +${c.contractors.length - 3}` : ""}</div>
                  <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>{c.contractorCount} empresas × {c.authorityCount} entidades · {eur(c.totalValue)}</div>
                </div>
              </div>
            ))}
        </Panel>
      </div>

      <Panel title={`Registo de sinais · ${num(filtered.length)}`}
        right={<SegControl value={sevF} options={SEV_OPTS} onChange={setSevF} />}
        bodyStyle={{ padding: 0 }}>
        {loading ? <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>a analisar os dados…</div>
          : filtered.length === 0 ? <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "var(--ink-3)" }}>Nenhum sinal com estes filtros.</div>
            : (<>
              <table className="dt">
                <thead><tr><th>SEV</th><th>TIPO</th><th>DESCRIÇÃO</th><th>ENTIDADE</th><th>VALOR</th><th>CONTRATOS</th></tr></thead>
                <tbody>
                  {filtered.slice(0, page).map((s) => (
                    <tr key={s.id} onClick={() => goSignal(s)}>
                      <td><span className="tdot" style={{ background: sevColor(s.severity) }} /></td>
                      <td className="m" style={{ color: sevColor(s.severity) }}>{(byType.find((t) => t.type === s.type)?.label) ?? s.type}</td>
                      <td style={{ maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis" }}>{s.title}</td>
                      <td className="muted" style={{ maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis" }}>{entityLabel(s.contractor ?? s.authority ?? "") || "—"}</td>
                      <td className="m">{eur(s.totalValue)}</td>
                      <td className="m muted">{num(s.contractCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {page < filtered.length && (
                <button className="kbtn" style={{ width: "calc(100% - 20px)", margin: 10 }} onClick={() => setPage((p) => p + PAGE)}>
                  MOSTRAR MAIS ({num(filtered.length - page)} RESTANTES)
                </button>
              )}
            </>)}
      </Panel>
    </div></div>
  );
}
```

> Nota: `sevF` é `string` e o `SegControl` é genérico sobre `string`; compara-se diretamente contra `s.severity` (sem precisar do tipo `Severity`).

- [ ] **Step 2: Typecheck + build**

Run: `bunx tsc --noEmit` (só `TS2688 bun-types`; nenhum erro referente a `InsightsPage.tsx`) e `bun run build` (`✓ built`). (cwd `apps/web`)

- [ ] **Step 3: Commit (só este ficheiro)**

```bash
git add apps/web/src/pages/InsightsPage.tsx
git commit -m "feat(fase2): Sinais na moldura de consola (KPIs/HBar-filtro/coligações/.dt)"
```

---

## Task 4: Re-estilo Perguntar (`PerguntarPage.tsx` + `AnswerPanel.tsx`)

**Files:**
- Modify (rewrite): `apps/web/src/pages/PerguntarPage.tsx`
- Modify (rewrite): `apps/web/src/components/AnswerPanel.tsx`

- [ ] **Step 1: Re-estilo da `AnswerPanel`** — substituir o conteúdo inteiro de `apps/web/src/components/AnswerPanel.tsx` por:

```tsx
import type { AskResult } from "../api";
import { Panel } from "./system/Panel";
import { VizRenderer } from "./VizRenderer";
import { SourceList } from "./SourceList";

export function AnswerPanel({ result }: { result: AskResult }) {
  if (result.unanswerable) {
    return (
      <Panel title="Sem resposta" dot={false} bodyStyle={{ padding: 14 }}>
        <p style={{ fontSize: 13, fontWeight: 600, color: "var(--watch)" }}>Ainda não consigo responder a isto.</p>
        <p style={{ marginTop: 4, fontSize: 12, color: "var(--ink-3)" }}>{result.unanswerable.reason}</p>
      </Panel>
    );
  }
  return (
    <Panel title="Resposta" right={result.capabilityId ? <span className="mono" style={{ fontSize: 9.5 }}>{result.capabilityId}</span> : undefined} bodyStyle={{ padding: 14 }}>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: "var(--ink)" }}>{result.narrative}</p>
      <div style={{ marginTop: 14 }}><VizRenderer viz={result.viz} /></div>
      {result.notes?.length ? (
        <ul style={{ marginTop: 12, paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 2 }}>
          {result.notes.map((n, i) => <li key={i} className="mono" style={{ fontSize: 10.5, color: "var(--ink-3)" }}>⚠ {n}</li>)}
        </ul>
      ) : null}
      <div style={{ marginTop: 12 }}><SourceList sources={result.sources} /></div>
    </Panel>
  );
}
```

- [ ] **Step 2: Re-estilo da `PerguntarPage`** — substituir o conteúdo inteiro de `apps/web/src/pages/PerguntarPage.tsx` por:

```tsx
import { useEffect, useState } from "react";
import { askQuestion, getAsk, getAskCapabilities, type AskResult, type AskCapability } from "../api";
import { PageHead } from "../components/system/Panel";
import { AnswerPanel } from "../components/AnswerPanel";

const STEPS = ["Interpretar a pergunta", "Escolher capacidades", "Cruzar a ontologia", "Compor o painel"];

export function PerguntarPage() {
  const [q, setQ] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [result, setResult] = useState<AskResult | null>(null);
  const [errMsg, setErrMsg] = useState("");
  const [examples, setExamples] = useState<string[]>([]);
  const [step, setStep] = useState(0);

  useEffect(() => {
    getAskCapabilities().then((caps: AskCapability[]) => setExamples(caps.flatMap((c) => c.examples).slice(0, 6))).catch(() => {});
  }, []);

  // animação decorativa do "plano de execução" enquanto o job corre
  useEffect(() => {
    if (state !== "loading") { setStep(0); return; }
    const id = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 700);
    return () => clearInterval(id);
  }, [state]);

  async function ask(question: string) {
    setState("loading"); setResult(null); setErrMsg("");
    try {
      const job = await askQuestion(question);
      if (job.status === "done" && job.result) { setResult(job.result); setState("done"); return; }
      let tries = 0;
      const poll = async () => {
        const j = await getAsk(job.jobId);
        if (j.status === "done" && j.result) { setResult(j.result); setState("done"); }
        else if (j.status === "failed") { setErrMsg(j.error ?? "falhou"); setState("error"); }
        else if (++tries < 60) setTimeout(poll, 1000);
        else { setErrMsg("demorou demasiado"); setState("error"); }
      };
      setTimeout(poll, 1000);
    } catch (e) { setErrMsg(String(e)); setState("error"); }
  }

  return (
    <div className="work"><div className="work-pad" style={{ maxWidth: 1000, margin: "0 auto" }}>
      <PageHead crumb="Centro / Perguntar" title="Perguntar"
        desc="Pergunta em linguagem natural. A resposta vem com fontes verificáveis." />

      <div style={{ position: "relative" }}>
        <input className="ask-input" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && q.trim()) ask(q.trim()); }}
          placeholder="ex.: que empresas ganham sobretudo por ajuste direto?" />
        <button className="kbtn on" style={{ position: "absolute", right: 8, top: 8, padding: "7px 14px" }}
          disabled={state === "loading"} onClick={() => q.trim() && ask(q.trim())}>
          {state === "loading" ? "A PENSAR…" : "EXECUTAR ▸"}
        </button>
      </div>

      {state === "idle" && examples.length > 0 && (
        <div className="sugg">
          {examples.map((ex) => <button key={ex} onClick={() => { setQ(ex); ask(ex); }}>{ex}</button>)}
        </div>
      )}

      {state === "loading" && (
        <div style={{ marginTop: 16 }}>
          <div className="panel">
            <div className="panel-h"><span className="dot" />PLANO DE EXECUÇÃO<div className="right"><span className="mono" style={{ fontSize: 9.5 }}>JOB · FILA ASSÍNCRONA</span></div></div>
            <div className="panel-b" style={{ padding: "4px 12px" }}>
              {STEPS.map((label, i) => (
                <div className="plan-step" key={label}>
                  {i === step ? <span className="spinner" /> : <span className="tdot" style={{ background: i < step ? "var(--good)" : "var(--ink-4)", width: 8, height: 8 }} />}
                  <span className="cap">{label}</span>
                  <span className="st" style={{ color: i < step ? "var(--good)" : i === step ? "var(--accent)" : "var(--ink-4)" }}>
                    {i < step ? "CONCLUÍDO" : i === step ? "A EXECUTAR" : "EM FILA"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {state === "error" && (
        <div style={{ marginTop: 16 }} className="panel"><div className="panel-b" style={{ padding: 14, fontSize: 13, color: "var(--hostile)" }}>Erro: {errMsg}</div></div>
      )}

      {state === "done" && result && <div style={{ marginTop: 12 }}><AnswerPanel result={result} /></div>}
    </div></div>
  );
}
```

- [ ] **Step 3: Typecheck + build**

Run: `bunx tsc --noEmit` (só `TS2688 bun-types`) e `bun run build` (`✓ built`). (cwd `apps/web`)

- [ ] **Step 4: Commit (os 2 ficheiros)**

```bash
git add apps/web/src/pages/PerguntarPage.tsx apps/web/src/components/AnswerPanel.tsx
git commit -m "feat(fase2): Perguntar na moldura de consola (ask-input/plano/AnswerPanel)"
```

---

## Task 5: Verificação da Fase 2

- [ ] **Step 1: Testes web completos**

Run: `bun test` (cwd `apps/web`). Expected: tudo passa (inclui `signal-vm`).

- [ ] **Step 2: Typecheck + build**

Run: `bunx tsc --noEmit && bun run build` (cwd `apps/web`). Expected: só `TS2688 bun-types`; `✓ built`.

- [ ] **Step 3: Verificação no browser (servidores já a correr em :5173 / :3001)**

Via Chrome MCP, com `?noboot`, abre e confirma (screenshot):
- `/` Comando: **uma só** cabeçalho (a topbar da moldura; SEM a Header antiga), KPIs no novo estilo, painel "Sinais de severidade alta" com `SignalRow`, "Distribuição por tipo" com `HBar`, "Rede de contratação" a renderizar a rede, "Ingestões recentes" com linhas. Clicar num sinal vai para `/explorar?...`.
- `/sinais`: KPIs, "Por tipo" clicável (filtra), "Coligações", tabela `.dt` com filtro `SegControl` de severidade e "MOSTRAR MAIS". Sem Header antiga.
- `/perguntar`: input `.ask-input` + chips de sugestão; ao executar mostra o "PLANO DE EXECUÇÃO" animado; a resposta aparece num `Panel`. Sem Header antiga.
- Consola do browser sem erros.

- [ ] **Step 4: Relatório ao utilizador (PT-PT)**

Resumir: as 3 páginas do Centro estão na nova moldura, cabeçalho duplicado resolvido nelas, dados reais, testes/build verdes. Próxima fase: **Investigar** (Entidades, Dossier, Rede c/ toggle 3D/2D, Explorar).

---

## Self-Review

**Cobertura do spec (Centro):** Comando → Task 2 ✓; Sinais → Task 3 ✓; Perguntar → Task 4 ✓. Padrão `.work`/`PageHead` (resolve duplo-header) em todas. Componentes da Fase 1 reutilizados (Panel/Kpi/HBar/SegControl/SignalRow). Dados reais, sem fabricação.

**Placeholder scan:** sem TBD/TODO. Atenção explícita marcada na Task 3 (Step 2) para o `width` duplicado no botão — corrigido com o bloco exato.

**Consistência de tipos:** `SignalRowVM` (rows.tsx, Fase 1) é o retorno de `signalToRow`; `signalsByType` devolve `{type,label,count}` usado em Comando/Sinais; `SegControl<string>` com `value: string`/`options: [string,string][]`; `sevColor` (console-format) usado na `.dt`; `buildKpis`/`topSignals` (kpis.ts) reutilizados; `NetworkGraph`/`ExploreGraph` inalterados; `AskResult`/`AskCapability` (api.ts) no Perguntar. Imports de `../format`: `eur`/`num`/`entityLabel` existem.

**Não-regressão:** rotas inalteradas (`App.tsx` intocado); `Header.tsx`/`RailNav.tsx` ainda em disco (limpeza na fase final); `VizRenderer`/`SourceList`/`NetworkGraph` reutilizados.
