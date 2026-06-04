# Motor de Consulta Livre — Fases 2–4 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Completar o motor de consulta livre: F2 = verificação adversarial das queries geradas (com 1 auto-correção); F3 = beco honesto rico (sugestões do que sabe responder + registo de lacunas `ask_gaps`); F4 = UI (chips de sugestão clicáveis + painel "ver SQL").

**Architecture:** F2 acrescenta `verifySql` (2ª passagem do LLM, cética) chamada dentro de `answerFreeQuery` entre gerar e executar; se rejeitar e houver SQL corrigida, troca e re-verifica 1×; se continuar sem confiança lança `AskLowConfidenceError` → o pipeline devolve um "não-sei" honesto. F3 dá ao `AskResult` um campo `suggestions[]` (exemplos das capacidades curadas), preenchido em todos os becos, e regista cada lacuna de dados numa tabela `ask_gaps`. F4 mostra as `suggestions` como chips que re-perguntam, e a SQL executada num painel colapsável.

**Tech Stack:** Bun + TS, PostgreSQL (postgres.js), Zod, `bun:test`; React (apps/web). LLM via `LlmClient` (`FakeLlm`/novo `ScriptedLlm` nos testes).

**Pré-requisito:** a Fase 1 está implementada e testada (branch `feat/motor-consulta-livre`). Tabelas tocam a BD de teste isolada `mountain_test` (preload automático).

---

## File Structure

- `apps/api/tests/ask/_helpers.ts` — **Modificar.** Adicionar `ScriptedLlm` (devolve respostas `complete` em fila).
- `apps/api/src/ask/sql/verify.ts` — **Criar.** `verifySql(...)` → `{ok, problems, correctedSql?}`.
- `apps/api/src/ask/sql/free-query.ts` — **Modificar.** Inserir verificação + `AskLowConfidenceError`.
- `apps/api/migrations/024_ask_gaps.sql` — **Criar.** Tabela de lacunas.
- `apps/api/src/repo/ask-gaps.ts` — **Criar.** `recordGap(topic, question)`.
- `apps/api/src/ask/types.ts` — **Modificar.** `AskResult.suggestions?: string[]`.
- `apps/api/src/ask/pipeline.ts` — **Modificar.** Sugestões nos becos; registar lacuna; apanhar `AskLowConfidenceError`.
- `apps/web/src/api.ts` — **Modificar.** `AskResult.suggestions?: string[]`.
- `apps/web/src/components/AnswerPanel.tsx` — **Modificar.** Chips de sugestão (`onAsk`) + painel "ver SQL".
- `apps/web/src/pages/PerguntarPage.tsx` — **Modificar.** Passar `onAsk={ask}` ao `AnswerPanel`.
- Testes: `apps/api/tests/ask/sql/verify.test.ts`, `apps/api/tests/ask/sql/free-query.test.ts` (atualizar+acrescentar), `apps/api/tests/ask/ask-gaps.test.ts`, `apps/api/tests/ask/pipeline.test.ts` (acrescentar).

---

## FASE 2 — Verificação adversarial

## Task 1: Helper de teste `ScriptedLlm`

**Files:** Modify `apps/api/tests/ask/_helpers.ts`

- [ ] **Step 1: Escrever o helper** — acrescentar ao fim de `apps/api/tests/ask/_helpers.ts`:

```ts
import type { z } from "zod";
import type { LlmClient } from "../../src/ask/llm";

/** LLM de teste que devolve respostas `complete` por ordem (fila), validadas pelo schema.
 *  Útil para fluxos com várias chamadas (ex.: gerar → verificar → re-verificar).
 *  Assinatura idêntica à do FakeLlm para casar com a interface LlmClient. */
export class ScriptedLlm implements LlmClient {
  private i = 0;
  constructor(private readonly completes: unknown[], private readonly narrative = "") {}
  async complete<T>(opts: { system: string; user: string; schema: z.ZodType<T> }): Promise<T> {
    const v = this.completes[Math.min(this.i, this.completes.length - 1)];
    this.i++;
    return opts.schema.parse(v);
  }
  async narrate(): Promise<string> { return this.narrative; }
}
```

- [ ] **Step 2: Verificar que importa** — Run: `bun test apps/api/tests/ask/planner.test.ts` (qualquer teste que faça `import ... from "./_helpers"`).
Expected: PASS (o ficheiro continua a compilar; o novo export não quebra nada).

- [ ] **Step 3: Commit**
```bash
git add apps/api/tests/ask/_helpers.ts
git commit -m "test(ask): ScriptedLlm para fluxos LLM multi-chamada"
```

---

## Task 2: `verifySql` (verificação adversarial)

**Files:** Create `apps/api/src/ask/sql/verify.ts`; Test `apps/api/tests/ask/sql/verify.test.ts`

- [ ] **Step 1: Teste a falhar** — `apps/api/tests/ask/sql/verify.test.ts`:

```ts
import { test, expect } from "bun:test";
import { verifySql } from "../../../src/ask/sql/verify";
import { FakeLlm } from "../../../src/ask/llm";

const catalog = "contracts(id text, value_eur numeric)";
const args = { question: "qual o total?", catalogText: catalog, sql: "SELECT sum(value_eur) FROM contracts" };

test("ok=true quando o verificador aprova", async () => {
  const llm = new FakeLlm({ complete: { ok: true, problems: [], correctedSql: null } });
  const r = await verifySql({ ...args, llm });
  expect(r.ok).toBe(true);
  expect(r.problems).toEqual([]);
});

test("ok=false com problemas e correção", async () => {
  const llm = new FakeLlm({ complete: { ok: false, problems: ["falta filtro de ano"], correctedSql: "SELECT sum(value_eur) FROM contracts WHERE ..." } });
  const r = await verifySql({ ...args, llm });
  expect(r.ok).toBe(false);
  expect(r.problems).toEqual(["falta filtro de ano"]);
  expect(r.correctedSql).toContain("WHERE");
});
```

- [ ] **Step 2: Correr → falha** — Run: `bun test apps/api/tests/ask/sql/verify.test.ts`. Expected: FAIL — `Cannot find module .../verify`.

- [ ] **Step 3: Implementar** — `apps/api/src/ask/sql/verify.ts`:

```ts
import { z } from "zod";
import type { LlmClient } from "../llm";

const verifySchema = z.object({
  ok: z.boolean(),
  problems: z.array(z.string()).default([]),
  correctedSql: z.string().nullable().optional(),
});

export type VerifyResult = { ok: boolean; problems: string[]; correctedSql?: string | null };

const SYSTEM = `És um revisor CÉTICO de SQL PostgreSQL para dados públicos portugueses.
Recebes a pergunta do utilizador, o schema, e uma query SQL. Diz se a query responde
FIELMENTE à pergunta. Procura ERROS: join errado, dupla-contagem, filtro em falta,
semântica de datas trocada, unidades erradas, agregação sobre a coluna errada.
Por omissão sê cético: se tens dúvidas, ok=false.
Responde APENAS com JSON: {"ok": bool, "problems": [string], "correctedSql": "<SELECT…>"|null}.
Se ok=false e souberes corrigir, devolve correctedSql (um único SELECT/WITH); senão null.`;

/** 2ª passagem: a query gerada responde fielmente à pergunta? */
export async function verifySql(opts: {
  question: string; catalogText: string; sql: string; llm: LlmClient;
}): Promise<VerifyResult> {
  const user = `Schema:\n${opts.catalogText}\n\nPergunta: ${opts.question}\n\nSQL:\n${opts.sql}`;
  const raw = await opts.llm.complete({ system: SYSTEM, user, schema: verifySchema });
  return { ok: raw.ok, problems: raw.problems, correctedSql: raw.correctedSql ?? null };
}
```

- [ ] **Step 4: Correr → passa** — Run: `bun test apps/api/tests/ask/sql/verify.test.ts`. Expected: PASS (2 testes).

- [ ] **Step 5: Commit**
```bash
git add apps/api/src/ask/sql/verify.ts apps/api/tests/ask/sql/verify.test.ts
git commit -m "feat(ask): verifySql — verificacao adversarial da query gerada"
```

---

## Task 3: Ligar verificação ao `answerFreeQuery`

**Files:** Modify `apps/api/src/ask/sql/free-query.ts`; Modify `apps/api/tests/ask/sql/free-query.test.ts`

- [ ] **Step 1: Atualizar testes existentes + acrescentar novos** — em `apps/api/tests/ask/sql/free-query.test.ts`:

(a) No teste "gera, guarda, executa…" e no teste "SQL maliciosa…", o `FakeLlm` agora também serve a verificação; adiciona `ok: true, problems: []` ao objeto `complete` desses dois testes. Ex.:
```ts
  const llm = new FakeLlm({ complete: { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null, ok: true, problems: [] } });
```
e
```ts
  const llm = new FakeLlm({ complete: { sql: "DELETE FROM contracts", dataGap: null, ok: true, problems: [] } });
```
(O teste de lacuna de dados não precisa — falha antes da verificação.)

(b) Adicionar dois testes novos (usam `ScriptedLlm` de `../_helpers`):
```ts
import { ScriptedLlm } from "../_helpers";
import { AskLowConfidenceError } from "../../../src/ask/sql/free-query";

test("verificação rejeita, corrige e re-verifica com sucesso", async () => {
  // 1) gerar → sql; 2) verificar → !ok + correctedSql; 3) re-verificar → ok
  const llm = new ScriptedLlm([
    { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null },
    { ok: false, problems: ["x"], correctedSql: "SELECT count(*)::int AS n FROM contracts" },
    { ok: true, problems: [], correctedSql: null },
  ]);
  const r = await answerFreeQuery({ question: "quantos?", llm, sql, catalogText: catalog });
  expect(r.summary).toEqual({ rows: [{ n: 3 }] });
});

test("verificação sem confiança lança AskLowConfidenceError", async () => {
  const llm = new ScriptedLlm([
    { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null },
    { ok: false, problems: ["join errado"], correctedSql: null },
  ]);
  await expect(answerFreeQuery({ question: "quantos?", llm, sql, catalogText: catalog })).rejects.toBeInstanceOf(AskLowConfidenceError);
});
```

- [ ] **Step 2: Correr → o novo teste de re-verificação FALHA** — Run: `bun test apps/api/tests/ask/sql/free-query.test.ts`. Expected: os 2 novos falham (`AskLowConfidenceError` não existe; sem verificação).

- [ ] **Step 3: Implementar a verificação em `free-query.ts`** — adicionar o import e o erro, e inserir a verificação. Imports no topo:
```ts
import { verifySql } from "./verify";
```
Acrescentar a classe de erro (junto a `AskDataGapError`):
```ts
/** A verificação não ganhou confiança suficiente na query. */
export class AskLowConfidenceError extends Error {
  constructor(public problems: string[]) {
    super(`sem confiança: ${problems.join("; ")}`);
    this.name = "AskLowConfidenceError";
  }
}
```
Estender as opções e o corpo de `answerFreeQuery`. Substituir o corpo a partir do `const gen = ...` por:
```ts
export async function answerFreeQuery(opts: {
  question: string; llm: LlmClient; sql: Sql; catalogText: string; verify?: boolean;
}): Promise<CapabilityResult> {
  const gen = await generateSql(opts.question, opts.catalogText, opts.llm);
  if ("dataGap" in gen) throw new AskDataGapError(gen.dataGap);

  let chosenSql = gen.sql;
  if (opts.verify !== false) {
    let v = await verifySql({ question: opts.question, catalogText: opts.catalogText, sql: chosenSql, llm: opts.llm });
    if (!v.ok && v.correctedSql) {
      chosenSql = v.correctedSql;
      v = await verifySql({ question: opts.question, catalogText: opts.catalogText, sql: chosenSql, llm: opts.llm });
    }
    if (!v.ok) throw new AskLowConfidenceError(v.problems);
  }

  const guarded = guardSql(chosenSql);
  if (!guarded.ok) throw new Error(`SQL recusada: ${guarded.reason}`);

  const rows = await runReadOnly(opts.sql, guarded.sql);

  return {
    summary: { rows },
    sources: [{ kind: "query", id: "sql", label: "Consulta executada", meta: { sql: chosenSql } }],
    viz: inferViz(rows),
    notes: [`Resposta calculada com esta consulta SQL: ${chosenSql}`, `Limitado às primeiras linhas.`],
  };
}
```
(Nota: `meta.sql` e a nota passam a usar `chosenSql` — a query realmente executada, possivelmente corrigida.)

- [ ] **Step 4: Correr → passa** — Run: `bun test apps/api/tests/ask/sql/free-query.test.ts`. Expected: PASS (5 testes: 3 antigos atualizados + 2 novos).

- [ ] **Step 5: Pipeline apanha `AskLowConfidenceError`** — em `apps/api/src/ask/pipeline.ts`, no bloco `catch (err)` do caminho generic, ANTES do `if (err instanceof AskDataGapError)`, adicionar:
```ts
      if (err instanceof AskLowConfidenceError) {
        return unanswerable(question, null, "Percebi a pergunta mas não tenho confiança suficiente numa consulta correta — reformula (indica ano, entidade ou região).", "Verificação interna não validou a query gerada.");
      }
```
E atualizar o import:
```ts
import { answerFreeQuery, AskDataGapError, AskLowConfidenceError } from "./sql/free-query";
```

- [ ] **Step 6: Suite ask completa** — Run: `bun test apps/api/tests/ask`. Expected: todos PASS.

- [ ] **Step 7: Commit**
```bash
git add apps/api/src/ask/sql/free-query.ts apps/api/src/ask/pipeline.ts apps/api/tests/ask/sql/free-query.test.ts
git commit -m "feat(ask): verificacao adversarial + auto-correcao no caminho de consulta livre"
```

---

## FASE 3 — Beco honesto rico + ask_gaps

## Task 4: Tabela `ask_gaps` + repo

**Files:** Create `apps/api/migrations/024_ask_gaps.sql`; Create `apps/api/src/repo/ask-gaps.ts`; Test `apps/api/tests/ask/ask-gaps.test.ts`

- [ ] **Step 1: Migração** — `apps/api/migrations/024_ask_gaps.sql`:
```sql
-- Lacunas: perguntas que o motor não conseguiu responder por falta de dados.
-- Alimentam o roadmap de novas fontes.
CREATE TABLE IF NOT EXISTS ask_gaps (
  id         bigserial PRIMARY KEY,
  topic      text NOT NULL,
  question   text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ask_gaps_topic_idx ON ask_gaps (topic);
```

- [ ] **Step 2: Teste a falhar** — `apps/api/tests/ask/ask-gaps.test.ts`:
```ts
import { test, expect, beforeEach } from "bun:test";
import { sql } from "../../src/db/client";
import { recordGap } from "../../src/repo/ask-gaps";

beforeEach(async () => { await sql`TRUNCATE ask_gaps RESTART IDENTITY`; });

test("recordGap insere uma lacuna", async () => {
  await recordGap("greves", "quantas greves houve?");
  const [row] = await sql`SELECT topic, question FROM ask_gaps`;
  expect(row).toEqual({ topic: "greves", question: "quantas greves houve?" });
});
```

- [ ] **Step 3: Correr → falha** — Run: `bun test apps/api/tests/ask/ask-gaps.test.ts`. Expected: FAIL (módulo em falta, ou tabela inexistente). Se a tabela faltar, o preload aplica a migração 024 ao correr o teste; se ainda falhar por módulo, é o esperado nesta fase.

- [ ] **Step 4: Implementar** — `apps/api/src/repo/ask-gaps.ts`:
```ts
import { sql } from "../db/client";

/** Regista uma pergunta que não pôde ser respondida por falta de dados. */
export async function recordGap(topic: string, question: string): Promise<void> {
  await sql`INSERT INTO ask_gaps (topic, question) VALUES (${topic}, ${question})`;
}
```

- [ ] **Step 5: Correr → passa** — Run: `bun test apps/api/tests/ask/ask-gaps.test.ts`. Expected: PASS.

- [ ] **Step 6: Commit**
```bash
git add apps/api/migrations/024_ask_gaps.sql apps/api/src/repo/ask-gaps.ts apps/api/tests/ask/ask-gaps.test.ts
git commit -m "feat(ask): tabela ask_gaps + recordGap (lacunas de dados)"
```

---

## Task 5: Sugestões nos becos + registar lacuna

**Files:** Modify `apps/api/src/ask/types.ts`, `apps/api/src/ask/pipeline.ts`, `apps/web/src/api.ts`; Test `apps/api/tests/ask/pipeline.test.ts`

- [ ] **Step 1: Tipos** — em `apps/api/src/ask/types.ts`, no `AskResult`, adicionar `suggestions?: string[]`:
```ts
export interface AskResult extends CapabilityResult {
  question: string;
  narrative: string;
  capabilityId: string | null;
  unanswerable?: { reason: string };
  suggestions?: string[];
}
```
E em `apps/web/src/api.ts`, no `AskResult`, adicionar `suggestions?: string[];` (a seguir a `unanswerable?`).

- [ ] **Step 2: Teste a falhar** — acrescentar a `apps/api/tests/ask/pipeline.test.ts`:
```ts
import { recordGap } from "../../src/repo/ask-gaps"; // (se já não importado)

test("beco de lacuna de dados traz sugestões e regista a lacuna", async () => {
  await sql`TRUNCATE ask_gaps RESTART IDENTITY`;
  const reg = new CapabilityRegistry();
  reg.register(fakeCap); // tem examples: ["o que houve em 2017?"]
  // planner→generic; generate→dataGap "greves"
  const llm = new FakeLlm({ complete: { capabilityId: null, mode: "generic", sql: null, dataGap: "greves" } });
  const r = await answerQuestion("quantas greves?", reg, llm);
  expect(r.unanswerable?.reason).toContain("greves");
  expect(r.suggestions).toContain("o que houve em 2017?");
  const [gap] = await sql`SELECT topic FROM ask_gaps`;
  expect(gap.topic).toBe("greves");
});
```
(Garante o import de `fakeCap` from `./_helpers` no ficheiro.)

- [ ] **Step 3: Correr → falha** — Run: `bun test apps/api/tests/ask/pipeline.test.ts`. Expected: o novo teste falha (sem suggestions, sem recordGap).

- [ ] **Step 4: Implementar no `pipeline.ts`** —
(a) Imports:
```ts
import { recordGap } from "../repo/ask-gaps";
```
(b) Helper de sugestões (após os imports, antes de `unanswerable`):
```ts
function suggestionsFrom(registry: CapabilityRegistry): string[] {
  return registry.list().flatMap((c) => c.examples ?? []).slice(0, 6);
}
```
(c) Estender a assinatura de `unanswerable` para aceitar sugestões:
```ts
function unanswerable(
  question: string,
  capabilityId: string | null,
  reason: string,
  note: string,
  suggestions: string[] = [],
): AskResult {
  return {
    question, capabilityId, narrative: "",
    summary: null, sources: [], viz: { kind: "kpi", data: null },
    unanswerable: { reason }, notes: [note], suggestions,
  };
}
```
(d) No `catch` do caminho generic, no ramo `AskDataGapError`, registar a lacuna e passar sugestões:
```ts
      if (err instanceof AskDataGapError) {
        await recordGap(err.topic, question);
        return unanswerable(question, null, `Não temos dados sobre ${err.topic}.`, "Sem fonte para este tópico — candidato a nova fonte de dados.", suggestionsFrom(registry));
      }
```
(e) Passar `suggestionsFrom(registry)` também nos outros `unanswerable` (o `AskLowConfidenceError`, o `!plan.capabilityId`, e o ramo ZodError) — acrescentar o 5º argumento `suggestionsFrom(registry)` em cada chamada.

- [ ] **Step 5: Correr → passa** — Run: `bun test apps/api/tests/ask/pipeline.test.ts`. Expected: PASS.

- [ ] **Step 6: Suite ask completa** — Run: `bun test apps/api/tests/ask`. Expected: todos PASS.

- [ ] **Step 7: Commit**
```bash
git add apps/api/src/ask/types.ts apps/api/src/ask/pipeline.ts apps/web/src/api.ts apps/api/tests/ask/pipeline.test.ts
git commit -m "feat(ask): sugestoes nos becos + registo de lacunas ask_gaps"
```

---

## FASE 4 — UI

## Task 6: Chips de sugestão + painel "ver SQL" no `AnswerPanel`

**Files:** Modify `apps/web/src/components/AnswerPanel.tsx`, `apps/web/src/pages/PerguntarPage.tsx`

- [ ] **Step 1: `AnswerPanel` aceita `onAsk` e mostra chips + SQL** — substituir `apps/web/src/components/AnswerPanel.tsx` por:
```tsx
import type { AskResult } from "../api";
import { Panel } from "./system/Panel";
import { VizRenderer } from "./VizRenderer";
import { SourceList } from "./SourceList";

export function AnswerPanel({ result, onAsk }: { result: AskResult; onAsk?: (q: string) => void }) {
  const sqlSource = result.sources?.find((s) => s.kind === "query");
  const suggestions = result.suggestions ?? [];

  if (result.unanswerable) {
    return (
      <Panel title="Sem resposta" dot={false} bodyStyle={{ padding: 14 }}>
        <p style={{ fontSize: 13, fontWeight: 600, color: "var(--watch)" }}>Ainda não consigo responder a isto.</p>
        <p style={{ marginTop: 4, fontSize: 12, color: "var(--ink-3)" }}>{result.unanswerable.reason}</p>
        {suggestions.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <p className="mono" style={{ fontSize: 10.5, color: "var(--ink-3)", marginBottom: 6 }}>EXPERIMENTA ANTES:</p>
            <div className="sugg">
              {suggestions.map((s) => <button key={s} onClick={() => onAsk?.(s)}>{s}</button>)}
            </div>
          </div>
        )}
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
      {sqlSource?.meta?.sql ? (
        <details style={{ marginTop: 12 }}>
          <summary className="mono" style={{ fontSize: 10.5, color: "var(--ink-3)", cursor: "pointer" }}>VER SQL EXECUTADA</summary>
          <pre className="mono" style={{ marginTop: 6, fontSize: 11, whiteSpace: "pre-wrap", color: "var(--ink-3)", background: "rgba(255,255,255,0.05)", padding: 10, borderRadius: 4 }}>{String(sqlSource.meta.sql)}</pre>
        </details>
      ) : null}
      <div style={{ marginTop: 12 }}><SourceList sources={result.sources} /></div>
    </Panel>
  );
}
```

- [ ] **Step 2: `PerguntarPage` passa `onAsk`** — em `apps/web/src/pages/PerguntarPage.tsx`, na linha que renderiza o resultado:
```tsx
      {state === "done" && result && <div style={{ marginTop: 12 }}><AnswerPanel result={result} onAsk={ask} /></div>}
```

- [ ] **Step 3: Build do web compila** — Run: `bun build apps/web/src/components/AnswerPanel.tsx --target=browser >/dev/null && echo OK` (ou `bun run --cwd apps/web build` se preferes o build completo). Expected: sem erros / `OK`.

- [ ] **Step 4: Commit**
```bash
git add apps/web/src/components/AnswerPanel.tsx apps/web/src/pages/PerguntarPage.tsx
git commit -m "feat(web): chips de sugestao + painel ver SQL na resposta"
```

---

## Task 7: Verificação E2E (browser + API real)

**Files:** nenhum (verificação).

- [ ] **Step 1:** Garantir API (`bun run api:dev`, com `OLLAMA_*`) e web (`bun run web:dev`) a correr.
- [ ] **Step 2:** Em `/perguntar`, perguntar algo de cauda longa com dados (ex.: "quantos contratos por tipo de procedimento?"). Confirmar: resposta `consulta_livre`, e o `<details>` "VER SQL EXECUTADA" mostra a query.
- [ ] **Step 3:** Perguntar algo sem dados claros (ex.: "qual a cotação do bitcoin?"). Confirmar: painel "Sem resposta" com **chips de sugestão** clicáveis; clicar num chip re-executa a pergunta.
- [ ] **Step 4:** Confirmar registo de lacuna: `bun run -e "import('./apps/api/src/db/client.ts').then(async m=>{const r=await m.sql\`SELECT topic, question FROM ask_gaps ORDER BY created_at DESC LIMIT 5\`;console.log(r);await m.sql.end()})"`. Esperar ver a(s) lacuna(s) registadas.

---

## Self-Review — cobertura vs spec

- **§4 verificação adversarial (passo 5) + auto-correção (1×)** → Tasks 2, 3. `ScriptedLlm` (Task 1) testa o ciclo.
- **§6 beco honesto: distingue lacuna; regista `ask_gaps`; sugestões** → Tasks 4, 5.
- **§7 transparência (ver SQL na resposta)** → Task 6 (`<details>` com `sqlSource.meta.sql`).
- **§10 F2/F3/F4** → F2 (Tasks 1–3), F3 (Tasks 4–5), F4 (Task 6), verificação (Task 7).
- **Anti-alucinação** preservada: narrador continua a ver só `summary` (inalterado no pipeline).

**Consistência de tipos:** `verifySql({question,catalogText,sql,llm})→{ok,problems,correctedSql?}` (Tasks 2,3); `AskLowConfidenceError(problems)` (Task 3, apanhado no pipeline); `answerFreeQuery(..., verify?)` (Task 3); `recordGap(topic,question)` (Tasks 4,5); `AskResult.suggestions?` (backend+web, Tasks 5,6); `AnswerPanel({result,onAsk})` (Task 6).

**Defaults:** verificação ligada por omissão (`verify !== false`); 1 tentativa de auto-correção; sugestões = até 6 exemplos das capacidades curadas.
