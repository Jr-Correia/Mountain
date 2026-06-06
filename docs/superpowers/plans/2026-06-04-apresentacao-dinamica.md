# Catálogo Rico + Apresentação Dinâmica — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** (A) alimentar o gerador de SQL com a estrutura *rica* dos dados (descrições + valores reais de colunas categóricas via `pg_stats`); (B) a IA gera a apresentação (HTML/CSS/JS vanilla) do resultado, num iframe sandboxed sobre os dados reais injetados, com fallback determinístico.

**Architecture:** Estende o motor `consulta_livre`. Parte A enriquece `buildSchemaCatalog`. Parte B acrescenta, depois de executar a SQL: `profileRows` (perfil das colunas sobre TODAS as linhas) → `generatePresentation` (2ª chamada LLM → HTML) → `buildSrcdoc` (embrulha em iframe sandboxed com `window.DATA` escapado + CSP). `presentation?: {html}` é **irmão de `summary`** (o narrador nunca o vê). Tudo gated/timeout, com fallback determinístico.

**Tech Stack:** Bun + TS, PostgreSQL (postgres.js), Zod, `bun:test`; React (apps/web). LLM via `LlmClient`/`FakeLlm`.

**Pré-requisito:** Fases 1–4 do `consulta_livre` implementadas (branch `feat/motor-consulta-livre`). Sem migrações novas. Testes na BD isolada `mountain_test`.

---

## File Structure

- `apps/api/src/ask/sql/annotations.ts` — **Criar.** Mapa curado `tabela → {description, categorical[]}`.
- `apps/api/src/ask/sql/schema-catalog.ts` — **Modificar.** Enriquecer com descrições + valores categóricos (pg_stats), gated.
- `apps/api/src/ask/sql/constants.ts` — **Modificar.** `ASK_CATALOG_RICH`, `ASK_PRESENT`, `ASK_PRESENT_TIMEOUT_MS`.
- `apps/api/src/ask/sql/iframe.ts` — **Criar.** `buildSrcdoc(rows, aiHtml)` → string sandboxed.
- `apps/api/src/ask/sql/present.ts` — **Criar.** `profileRows(rows)` + `generatePresentation(...)`.
- `apps/api/src/ask/types.ts` + `apps/web/src/api.ts` — **Modificar.** `presentation?: {html: string}` (irmão de summary).
- `apps/api/src/ask/sql/free-query.ts` — **Modificar.** Ligar geração da apresentação (gated/timeout/fallback).
- `apps/api/src/ask/pipeline.ts` — **Modificar.** Passar `presentation` ao `AskResult`.
- `apps/web/src/components/AnswerPanel.tsx` — **Modificar.** iframe + "ver código".
- Testes: `apps/api/tests/ask/sql/{annotations,schema-catalog,iframe,present}.test.ts`, `free-query.test.ts` (+), `pipeline.test.ts` (+).

---

## FASE A — Catálogo rico

## Task A1: Anotações curadas

**Files:** Create `apps/api/src/ask/sql/annotations.ts`; Test `apps/api/tests/ask/sql/annotations.test.ts`

- [ ] **Step 1: Teste a falhar** — `apps/api/tests/ask/sql/annotations.test.ts`:
```ts
import { test, expect } from "bun:test";
import { annotationFor } from "../../../src/ask/sql/annotations";

test("annotationFor devolve descrição e colunas categóricas de contracts", () => {
  const a = annotationFor("contracts");
  expect(a?.description).toBeTruthy();
  expect(a?.categorical).toContain("procedure_type");
});

test("annotationFor devolve undefined para tabela desconhecida", () => {
  expect(annotationFor("nao_existe")).toBeUndefined();
});
```

- [ ] **Step 2: Correr → falha** — `bun test apps/api/tests/ask/sql/annotations.test.ts` → `Cannot find module`.

- [ ] **Step 3: Implementar** — `apps/api/src/ask/sql/annotations.ts`:
```ts
export interface TableAnnotation {
  description: string;
  /** Colunas categóricas de baixa cardinalidade — seguras para enumerar via pg_stats. */
  categorical?: string[];
}

/** Anotações curadas (semântica que o information_schema não dá). Manter em dia com docs/data-catalog.md. */
export const ANNOTATIONS: Record<string, TableAnnotation> = {
  contracts: { description: "Contratos públicos (BASE/IMPIC).", categorical: ["procedure_type", "contract_type", "source"] },
  entities: { description: "Entidades (adjudicantes + adjudicatários).", categorical: ["country_code"] },
  events: { description: "Eventos/catástrofes (IPMA/GDACS/Fogos + históricos).", categorical: ["type", "severity", "source", "district"] },
  audit_reports: { description: "Relatórios/auditorias do Tribunal de Contas.", categorical: ["category"] },
  governments: { description: "Governos constitucionais (quem governava o país e quando).", categorical: ["pm"] },
  parliament_initiatives: { description: "Iniciativas legislativas da Assembleia da República.", categorical: ["type", "author_party", "status"] },
  jurisprudence: { description: "Acórdãos de tribunais superiores (corrupção/peculato/…).", categorical: ["court"] },
  mandates: { description: "Mandatos autárquicos (quem presidia à câmara e quando).", categorical: ["party"] },
  cases: { description: "Casos catalogados (corrupção/política).", categorical: ["status"] },
};

export function annotationFor(table: string): TableAnnotation | undefined {
  return ANNOTATIONS[table];
}
```

- [ ] **Step 4: Correr → passa** — `bun test apps/api/tests/ask/sql/annotations.test.ts` → PASS (2).

- [ ] **Step 5: Commit**
```bash
git add apps/api/src/ask/sql/annotations.ts apps/api/tests/ask/sql/annotations.test.ts
git commit -m "feat(ask): anotacoes curadas de tabelas (descricao + colunas categoricas)"
```

---

## Task A2: Enriquecer o catálogo de schema

**Files:** Modify `apps/api/src/ask/sql/schema-catalog.ts`, `apps/api/src/ask/sql/constants.ts`; Test `apps/api/tests/ask/sql/schema-catalog.test.ts` (acrescentar)

- [ ] **Step 1: Constante** — acrescentar a `apps/api/src/ask/sql/constants.ts`:
```ts
export const ASK_CATALOG_RICH = (process.env.ASK_CATALOG_RICH ?? "1") !== "0";
```

- [ ] **Step 2: Teste a falhar** — acrescentar a `apps/api/tests/ask/sql/schema-catalog.test.ts`:
```ts
test("catálogo rico inclui descrição e valores categóricos (via pg_stats)", async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, raw, procedure_type) VALUES
    ('a','t','{}','Ajuste Direto'),('b','t','{}','Concurso público'),('c','t','{}','Ajuste Direto')`;
  await sql`ANALYZE contracts`;
  const text = await buildSchemaCatalog(sql);
  expect(text).toMatch(/Contratos públicos/);            // descrição anotada
  expect(text).toMatch(/Ajuste Direto|Concurso público/); // valor categórico real
});
```
(O ficheiro já importa `sql` e `buildSchemaCatalog`.)

- [ ] **Step 3: Correr → falha** — `bun test apps/api/tests/ask/sql/schema-catalog.test.ts` → o novo teste falha (sem descrições/valores).

- [ ] **Step 4: Implementar** — substituir `apps/api/src/ask/sql/schema-catalog.ts` por:
```ts
import type { Sql } from "postgres";
import { annotationFor } from "./annotations";
import { ASK_CATALOG_RICH } from "./constants";

const HIDDEN = new Set(["_migrations", "ask_jobs", "ask_gaps", "ingestion_runs"]);

/** Top valores de uma coluna categórica via pg_stats (sem varrer a tabela). */
async function topValues(client: Sql, table: string, col: string): Promise<string | null> {
  try {
    const [row] = (await client`
      SELECT most_common_vals::text AS vals
      FROM pg_stats WHERE schemaname = 'public' AND tablename = ${table} AND attname = ${col}
    `) as Array<{ vals: string | null }>;
    if (!row?.vals) return null;
    // most_common_vals chega como '{a,b,c}'
    const inner = row.vals.replace(/^\{|\}$/g, "").trim();
    return inner ? inner : null;
  } catch {
    return null;
  }
}

/**
 * Catálogo do schema para o prompt: uma linha por tabela com colunas/tipos.
 * Com ASK_CATALOG_RICH (default on), enriquece com descrição anotada e valores
 * reais de colunas categóricas (via pg_stats — sem scans).
 */
export async function buildSchemaCatalog(client: Sql): Promise<string> {
  const rows = (await client`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
    ORDER BY table_name, ordinal_position
  `) as Array<{ table_name: string; column_name: string; data_type: string }>;

  const byTable = new Map<string, string[]>();
  for (const r of rows) {
    if (HIDDEN.has(r.table_name)) continue;
    if (!byTable.has(r.table_name)) byTable.set(r.table_name, []);
    byTable.get(r.table_name)!.push(`${r.column_name} ${r.data_type}`);
  }

  const lines: string[] = [];
  for (const [table, cols] of byTable) {
    let line = `${table}(${cols.join(", ")})`;
    if (ASK_CATALOG_RICH) {
      const ann = annotationFor(table);
      if (ann?.description) line = `# ${ann.description}\n${line}`;
      for (const col of ann?.categorical ?? []) {
        const vals = await topValues(client, table, col);
        if (vals) line += `\n   ${col} ∈ {${vals}}`;
      }
    }
    lines.push(line);
  }
  return lines.join("\n");
}
```

- [ ] **Step 5: Correr → passa** — `bun test apps/api/tests/ask/sql/schema-catalog.test.ts` → PASS (ambos). Depois `bun test apps/api/tests/ask` → tudo verde.

- [ ] **Step 6: Commit**
```bash
git add apps/api/src/ask/sql/schema-catalog.ts apps/api/src/ask/sql/constants.ts apps/api/tests/ask/sql/schema-catalog.test.ts
git commit -m "feat(ask): catalogo de schema rico (descricoes + valores categoricos via pg_stats)"
```

---

## FASE B — Apresentação dinâmica

## Task B1: Tipos `presentation` + constantes

**Files:** Modify `apps/api/src/ask/types.ts`, `apps/web/src/api.ts`, `apps/api/src/ask/sql/constants.ts`

- [ ] **Step 1: Backend types** — em `apps/api/src/ask/types.ts`, adicionar `presentation?: { html: string }` ao `CapabilityResult` E ao `AskResult` (irmão de `summary`/`unanswerable`, NUNCA dentro de `summary`):
```ts
export interface CapabilityResult {
  summary: unknown;
  sources: Source[];
  viz: VizSpec;
  notes?: string[];
  presentation?: { html: string };
}
```
e no `AskResult` adicionar `presentation?: { html: string };`.

- [ ] **Step 2: Web type** — em `apps/web/src/api.ts`, no `AskResult`, adicionar `presentation?: { html: string };` (a seguir a `suggestions?`).

- [ ] **Step 3: Constantes** — acrescentar a `apps/api/src/ask/sql/constants.ts`:
```ts
export const ASK_PRESENT = (process.env.ASK_PRESENT ?? "1") !== "0";
export const ASK_PRESENT_TIMEOUT_MS = Number(process.env.ASK_PRESENT_TIMEOUT_MS ?? 15000);
```

- [ ] **Step 4: Verificar compilação** — `bun build apps/api/src/ask/types.ts --target=bun >/dev/null && echo OK` e `bun test apps/api/tests/ask/pipeline.test.ts` (consumidor) → PASS.

- [ ] **Step 5: Commit**
```bash
git add apps/api/src/ask/types.ts apps/web/src/api.ts apps/api/src/ask/sql/constants.ts
git commit -m "feat(ask): campo presentation (irmao de summary) + constantes ASK_PRESENT"
```

---

## Task B2: `buildSrcdoc` (iframe sandboxed)

**Files:** Create `apps/api/src/ask/sql/iframe.ts`; Test `apps/api/tests/ask/sql/iframe.test.ts`

- [ ] **Step 1: Teste a falhar** — `apps/api/tests/ask/sql/iframe.test.ts`:
```ts
import { test, expect } from "bun:test";
import { buildSrcdoc } from "../../../src/ask/sql/iframe";

test("injeta window.DATA com os rows", () => {
  const s = buildSrcdoc([{ n: 3 }], "<div>x</div>");
  expect(s).toContain("window.DATA=");
  expect(s).toContain('"n":3');
  expect(s).toContain("<div>x</div>");
});

test("escapa </script> nos valores (sem breakout)", () => {
  const s = buildSrcdoc([{ x: "</script><script>alert(1)</script>" }], "<div></div>");
  // não pode existir um </script> literal vindo dos dados antes do body
  expect(s.includes("</script><script>alert(1)")).toBe(false);
  expect(s).toContain("\\u003c/script");
});

test("inclui CSP restritiva", () => {
  const s = buildSrcdoc([{ n: 1 }], "<div></div>");
  expect(s).toContain("Content-Security-Policy");
  expect(s).toContain("default-src 'none'");
});
```

- [ ] **Step 2: Correr → falha** — `bun test apps/api/tests/ask/sql/iframe.test.ts` → `Cannot find module`.

- [ ] **Step 3: Implementar** — `apps/api/src/ask/sql/iframe.ts`:
```ts
/** Escapa o JSON para ser embebido com segurança num <script> (evita breakout e separadores de linha). */
function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/ /g, "\\u2028")
    .replace(/ /g, "\\u2029");
}

/**
 * Embrulha o HTML gerado pela IA num documento de iframe SELADO: injeta os dados
 * reais em window.DATA (escapados) + CSP restritiva + tokens de tema. A contenção
 * vem daqui (CSP) e do atributo sandbox do <iframe> no frontend.
 */
export function buildSrcdoc(rows: unknown[], aiHtml: string): string {
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:">
<style>
:root{--bg:#0b0f17;--ink:#c9d4e3;--muted:#7d8aa0;--accent:#3aa0ff;--good:#36d399;--bad:#ff5d6c}
html,body{margin:0;padding:8px;background:var(--bg);color:var(--ink);font:13px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #1b2333;padding:4px 8px;text-align:left}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style></head><body>
<script>window.DATA=${safeJson(rows)};</script>
${aiHtml}
</body></html>`;
}
```

- [ ] **Step 4: Correr → passa** — `bun test apps/api/tests/ask/sql/iframe.test.ts` → PASS (3).

- [ ] **Step 5: Commit**
```bash
git add apps/api/src/ask/sql/iframe.ts apps/api/tests/ask/sql/iframe.test.ts
git commit -m "feat(ask): buildSrcdoc — iframe selado com DATA escapado + CSP"
```

---

## Task B3: `profileRows` + `generatePresentation`

**Files:** Create `apps/api/src/ask/sql/present.ts`; Test `apps/api/tests/ask/sql/present.test.ts`

- [ ] **Step 1: Teste a falhar** — `apps/api/tests/ask/sql/present.test.ts`:
```ts
import { test, expect } from "bun:test";
import { profileRows, generatePresentation } from "../../../src/ask/sql/present";
import { FakeLlm } from "../../../src/ask/llm";

test("profileRows perfila colunas (numérico em string é detetado)", () => {
  const { columns, sampleRows } = profileRows([{ g: "PS", n: "10" }, { g: "PSD", n: "20" }, { g: "PS", n: "5" }]);
  const g = columns.find((c) => c.name === "g")!;
  const n = columns.find((c) => c.name === "n")!;
  expect(g.type).toBe("string");
  expect(g.nDistinct).toBe(2);
  expect(n.type).toBe("number");   // "10"/"20"/"5" → numérico
  expect(n.min).toBe(5);
  expect(n.max).toBe(20);
  expect(sampleRows.length).toBe(3);
});

test("generatePresentation devolve html do LLM (sanity ok)", async () => {
  const llm = new FakeLlm({ complete: { html: "<svg width='100' height='40'></svg>" } });
  const r = await generatePresentation({ question: "x", rows: [{ n: 1 }], llm });
  expect(r?.html).toContain("<svg");
});

test("rows vazias → null (não chama o LLM)", async () => {
  const llm = new FakeLlm({ complete: { html: "<div>x</div>" } });
  expect(await generatePresentation({ question: "x", rows: [], llm })).toBeNull();
});

test("html sem tag de bloco → null (sanity de qualidade)", async () => {
  const llm = new FakeLlm({ complete: { html: "só texto sem tags" } });
  expect(await generatePresentation({ question: "x", rows: [{ n: 1 }], llm })).toBeNull();
});
```

- [ ] **Step 2: Correr → falha** — `bun test apps/api/tests/ask/sql/present.test.ts` → `Cannot find module`.

- [ ] **Step 3: Implementar** — `apps/api/src/ask/sql/present.ts`:
```ts
import { z } from "zod";
import type { LlmClient } from "../llm";

export interface ColumnProfile {
  name: string; type: string; nDistinct: number; nNulls: number;
  min?: number | null; max?: number | null;
}

const NUMERIC = /^-?\d+(\.\d+)?$/;

/** Perfil das colunas sobre TODAS as linhas (não só amostra) + 3 linhas de forma. */
export function profileRows(rows: Record<string, unknown>[]): {
  columns: ColumnProfile[]; sampleRows: Record<string, unknown>[];
} {
  const names = rows.length ? Object.keys(rows[0]) : [];
  const columns = names.map((name) => {
    const vals = rows.map((r) => r[name]);
    const nonNull = vals.filter((v) => v !== null && v !== undefined);
    const numericLike = nonNull.length > 0 && nonNull.every((v) => NUMERIC.test(String(v)));
    const type = nonNull.length === 0 ? "null" : numericLike ? "number" : typeof nonNull[0];
    const distinct = new Set(nonNull.map((v) => String(v)));
    const prof: ColumnProfile = { name, type, nDistinct: distinct.size, nNulls: vals.length - nonNull.length };
    if (numericLike) {
      const nums = nonNull.map((v) => Number(v));
      prof.min = Math.min(...nums); prof.max = Math.max(...nums);
    }
    return prof;
  });
  return { columns, sampleRows: rows.slice(0, 3) };
}

const presentSchema = z.object({ html: z.string() });

const SYSTEM = `És um designer de visualização de dados. Recebes uma pergunta e o PERFIL de
um resultado (colunas, tipos, nº de distintos, min/max) + 2-3 linhas de amostra.
Geras UM documento de HTML/CSS/JS VANILLA (sem libs, sem rede) que desenha os dados.
REGRAS RÍGIDAS:
- Desenha SEMPRE a partir de window.DATA (um array com TODAS as linhas, não só as amostras).
- NUNCA escrevas números à mão nem recalcules totais/percentagens fora de window.DATA.
- Eixos numéricos começam em 0 (salvo justificação clara). Sem enganos de escala.
- Escolhe a viz adequada ao PERFIL (não à amostra): barras, linha, tabela, kpi, etc.
- Usa as variáveis de tema CSS já definidas (--bg,--ink,--accent,--good,--bad,--muted).
- Acessível: aria-label em SVG/canvas. Auto-contido. Responsivo.
Responde APENAS com JSON: {"html": "<…>"}.`;

/** Aceita só HTML com pelo menos uma tag de bloco; strippa fences markdown. SÓ qualidade. */
function sanityHtml(raw: string): string | null {
  let h = raw.trim().replace(/^```[a-z]*\n?/i, "").replace(/```$/i, "").trim();
  if (!/<(div|svg|canvas|table|main|section|article|body|ul|ol)\b/i.test(h)) return null;
  return h;
}

/** Gera a apresentação. Devolve null (→ fallback determinístico) em rows vazias, sanity falha, ou erro. */
export async function generatePresentation(opts: {
  question: string; rows: Record<string, unknown>[]; llm: LlmClient;
}): Promise<{ html: string } | null> {
  if (opts.rows.length === 0) return null;
  const { columns, sampleRows } = profileRows(opts.rows);
  const user = `Pergunta: ${opts.question}\nPerfil das colunas: ${JSON.stringify(columns)}\nAmostra (forma): ${JSON.stringify(sampleRows)}`;
  const raw = await opts.llm.complete({ system: SYSTEM, user, schema: presentSchema });
  const html = sanityHtml(raw.html);
  return html ? { html } : null;
}
```

- [ ] **Step 4: Correr → passa** — `bun test apps/api/tests/ask/sql/present.test.ts` → PASS (4).

- [ ] **Step 5: Commit**
```bash
git add apps/api/src/ask/sql/present.ts apps/api/tests/ask/sql/present.test.ts
git commit -m "feat(ask): profileRows + generatePresentation (perfil completo + sanity)"
```

---

## Task B4: Ligar a apresentação ao `answerFreeQuery`

**Files:** Modify `apps/api/src/ask/sql/free-query.ts`; Test `apps/api/tests/ask/sql/free-query.test.ts` (acrescentar)

- [ ] **Step 1: Testes a falhar** — acrescentar a `apps/api/tests/ask/sql/free-query.test.ts`:
```ts
import { buildSrcdoc } from "../../../src/ask/sql/iframe";

test("anexa presentation (irmão de summary) quando a IA gera", async () => {
  const llm = new FakeLlm({ complete: { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null, ok: true, problems: [], html: "<svg></svg>" } });
  const r = await answerFreeQuery({ question: "quantos?", llm, sql, catalogText: catalog });
  expect(r.presentation?.html).toContain("window.DATA=");   // veio embrulhado por buildSrcdoc
  expect(r.presentation?.html).toContain("<svg></svg>");
  expect((r.summary as any).presentation).toBeUndefined();   // NUNCA dentro de summary
});

test("sem presentation quando a geração falha (fallback)", async () => {
  // html inválido (sem tag de bloco) → generatePresentation devolve null
  const llm = new FakeLlm({ complete: { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null, ok: true, problems: [], html: "texto" } });
  const r = await answerFreeQuery({ question: "quantos?", llm, sql, catalogText: catalog });
  expect(r.presentation).toBeUndefined();
  expect(r.summary).toEqual({ rows: [{ n: 3 }] });           // resposta intacta
});
```

- [ ] **Step 2: Correr → falha** — `bun test apps/api/tests/ask/sql/free-query.test.ts` → os novos falham.

- [ ] **Step 3: Implementar** — em `apps/api/src/ask/sql/free-query.ts`:
Adicionar imports:
```ts
import { generatePresentation } from "./present";
import { buildSrcdoc } from "./iframe";
import { ASK_PRESENT, ASK_PRESENT_TIMEOUT_MS } from "./constants";
```
No fim de `answerFreeQuery`, ANTES do `return`, calcular a apresentação (best-effort, gated, com timeout, nunca rebenta a resposta):
```ts
  let presentation: { html: string } | undefined;
  if (ASK_PRESENT) {
    try {
      const timeout = new Promise<null>((res) => setTimeout(() => res(null), ASK_PRESENT_TIMEOUT_MS));
      const ai = await Promise.race([
        generatePresentation({ question: opts.question, rows, llm: opts.llm }),
        timeout,
      ]);
      if (ai) presentation = { html: buildSrcdoc(rows, ai.html) };
    } catch { /* fallback: sem presentation */ }
  }
```
E no objeto devolvido, acrescentar `presentation` (irmão de `summary`):
```ts
  return {
    summary: { rows },
    sources: [{ kind: "query", id: "sql", label: "Consulta executada", meta: { sql: chosenSql } }],
    viz: inferViz(rows),
    notes: [`Resposta calculada com esta consulta SQL: ${chosenSql}`, `Limitado às primeiras linhas.`],
    presentation,
  };
```
(`rows` é `Record<string, unknown>[]` — compatível com `generatePresentation`.)

- [ ] **Step 4: Correr → passa** — `bun test apps/api/tests/ask/sql/free-query.test.ts` → PASS (todos). Depois `bun test apps/api/tests/ask`.

- [ ] **Step 5: Commit**
```bash
git add apps/api/src/ask/sql/free-query.ts apps/api/tests/ask/sql/free-query.test.ts
git commit -m "feat(ask): gerar apresentacao no answerFreeQuery (gated, timeout, fallback)"
```

---

## Task B5: Passar `presentation` no pipeline + isolamento do narrador

**Files:** Modify `apps/api/src/ask/pipeline.ts`; Test `apps/api/tests/ask/pipeline.test.ts` (acrescentar)

- [ ] **Step 1: Teste a falhar** — acrescentar a `apps/api/tests/ask/pipeline.test.ts`:
```ts
test("mode=generic passa presentation e o narrador NÃO vê o html", async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, raw, value_eur) VALUES ('c1','t','{}',10),('c2','t','{}',20)`;
  let narratorSaw = "";
  const llm = {
    async complete(o: any) {
      // captura o que o narrador NÃO deve ver; complete serve planner+generate+verify+present
      return o.schema.parse({ capabilityId: null, mode: "generic", sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null, ok: true, problems: [], html: "<svg></svg>" });
    },
    async narrate(o: any) { narratorSaw = o.user; return ""; },
  };
  const reg = new CapabilityRegistry();
  const r = await answerQuestion("quantos contratos?", reg, llm as any);
  expect(r.presentation?.html).toContain("<svg></svg>");
  expect(narratorSaw).not.toContain("<svg");   // o html nunca entra no prompt do narrador
});
```

- [ ] **Step 2: Correr → falha** — `bun test apps/api/tests/ask/pipeline.test.ts` → o novo falha (`r.presentation` undefined).

- [ ] **Step 3: Implementar** — em `apps/api/src/ask/pipeline.ts`, no `return` do caminho `mode === "generic"`, acrescentar `presentation: result.presentation`:
```ts
      return { question, capabilityId: "consulta_livre", summary: result.summary, sources: result.sources, viz: result.viz, narrative, notes: result.notes ?? [], presentation: result.presentation };
```
(O `narrate({ question, summary: result.summary, llm })` já só recebe `summary` — o `presentation` é irmão, logo o narrador nunca o vê. O teste confirma-o.)

- [ ] **Step 4: Correr → passa** — `bun test apps/api/tests/ask/pipeline.test.ts` → PASS. Depois `bun test apps/api/tests/ask` → tudo verde.

- [ ] **Step 5: Commit**
```bash
git add apps/api/src/ask/pipeline.ts apps/api/tests/ask/pipeline.test.ts
git commit -m "feat(ask): pipeline passa presentation (narrador isolado do html)"
```

---

## Task B6: iframe + "ver código" no `AnswerPanel`

**Files:** Modify `apps/web/src/components/AnswerPanel.tsx`

- [ ] **Step 1: Implementar** — em `apps/web/src/components/AnswerPanel.tsx`, no ramo da resposta (não-unanswerable), adicionar o iframe (quando há `presentation`) ANTES do `VizRenderer`, e um "ver código" a seguir ao "ver SQL". Inserir, logo após `<p>…narrative…</p>`:
```tsx
      {result.presentation?.html ? (
        <iframe
          title="Apresentação gerada"
          sandbox="allow-scripts"
          srcDoc={result.presentation.html}
          style={{ width: "100%", height: 320, border: "1px solid var(--ink-7, #1b2333)", borderRadius: 6, marginTop: 12, background: "#0b0f17" }}
        />
      ) : null}
```
E a seguir ao bloco `<details>` do "VER SQL EXECUTADA", acrescentar o "ver código" (só quando há presentation):
```tsx
      {result.presentation?.html ? (
        <details style={{ marginTop: 8 }}>
          <summary className="mono" style={{ fontSize: 10.5, color: "var(--ink-3)", cursor: "pointer" }}>VER CÓDIGO DA APRESENTAÇÃO</summary>
          <pre className="mono" style={{ marginTop: 6, fontSize: 11, whiteSpace: "pre-wrap", color: "var(--ink-3)", background: "rgba(255,255,255,0.05)", padding: 10, borderRadius: 4, maxHeight: 240, overflow: "auto" }}>{result.presentation.html}</pre>
        </details>
      ) : null}
```
(Manter tudo o resto: `VizRenderer`, notas, "ver SQL", `SourceList` — a tabela/SQL determinísticos são a verdade-base e ficam SEMPRE.)

- [ ] **Step 2: Verificar compilação** — `bun build apps/web/src/components/AnswerPanel.tsx --target=browser >/dev/null && echo OK`.

- [ ] **Step 3: Commit**
```bash
git add apps/web/src/components/AnswerPanel.tsx
git commit -m "feat(web): iframe sandboxed da apresentacao + ver codigo"
```

---

## Task B7: Verificação E2E (browser, com Ollama real)

**Files:** nenhum (verificação).

- [ ] **Step 1:** API (`bun run api:dev`) + web (`bun run web:dev`).
- [ ] **Step 2:** Em `/perguntar`, perguntar algo com dados (ex.: "quantos contratos por tipo de procedimento?"). Confirmar: por baixo da narrativa aparece o **iframe** com um gráfico/tabela desenhado pela IA; a **tabela determinística + "ver SQL" + "ver código"** continuam presentes.
- [ ] **Step 3:** Confirmar que uma coluna categórica agora resolve melhor (ex.: uma pergunta que dependa dos valores reais de `events.type` ou `procedure_type`).
- [ ] **Step 4:** Inspecionar o `srcdoc` no DevTools: o iframe tem `sandbox="allow-scripts"` (sem `allow-same-origin`).

---

## Self-Review — cobertura vs spec

- **§3 A (catálogo rico: anotações + pg_stats, gated)** → A1, A2.
- **§3 B (profileRows perfil completo, generatePresentation, buildSrcdoc, gated/timeout/empty-guard, fallback)** → B2, B3, B4.
- **§3 B (presentation irmão de summary, pipeline passthrough)** → B1, B5.
- **§4 (anti-alucinação: narrador isolado)** → B5 (teste `narratorSaw not contains html`). **(segurança: sandbox+CSP+escape)** → B2 (CSP+escape) + B6 (sandbox sem allow-same-origin). **(sanity = qualidade)** → B3. **(a11y: tabela parent + aria)** → B6 (tabela mantida) + B3 (prompt aria).
- **§6 testes** → cobertos por A2, B2, B3, B4, B5.
- **§8 (gating ASK_PRESENT/ASK_CATALOG_RICH, timeout, fallback)** → B1, B4. **(degradado)** → coberto pelo try/catch em B4 (FakeLlm degradado → schema.parse falha → fallback).

**Consistência de tipos:** `annotationFor(table)→TableAnnotation|undefined` (A1,A2); `buildSchemaCatalog(client)→Promise<string>` (A2); `buildSrcdoc(rows, aiHtml)→string` (B2,B4); `profileRows(rows)→{columns,sampleRows}` + `generatePresentation({question,rows,llm})→{html}|null` (B3,B4); `presentation?:{html}` irmão de summary (B1,B4,B5).

**Defaults:** `ASK_PRESENT=1`, `ASK_PRESENT_TIMEOUT_MS=15000`, `ASK_CATALOG_RICH=1`; sanity = só qualidade; contenção = sandbox+CSP+escape.
