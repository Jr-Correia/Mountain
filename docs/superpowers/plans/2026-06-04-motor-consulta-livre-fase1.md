# Motor de Consulta Livre — Fase 1 (pipeline seguro read-only) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao motor de Pergunta-IA um segundo nível que gera e corre **SQL só-de-leitura** ancorado no schema real, de forma segura (transação read-only, guarda estática, EXPLAIN-gate, caps), devolvendo resposta com a query auditável como fonte.

**Architecture:** Quando nenhuma capacidade curada serve, o planner devolve `mode="generic"`; o pipeline chama um orquestrador `answerFreeQuery` que: gera SQL (LLM) → guarda estática → EXPLAIN-gate → executa em transação read-only com `statement_timeout` e cap de linhas → molda `{summary, sources, viz}`. O narrador continua a ver só o `summary`.

**Tech Stack:** Bun + TypeScript, Hono, `postgres` (postgres.js), Zod, `bun test`. LLM via `LlmClient` (Ollama-cloud em prod, `FakeLlm` nos testes).

**Âmbito desta Fase 1:** pipeline seguro + encaminhamento mínimo. **Fora** desta fase (planos próprios): verificação adversarial (F2), beco honesto + `ask_gaps` + sugestões (F3), UI/painel "ver SQL" (F4).

**Pré-requisito de ambiente:** as tarefas que tocam a BD correm contra a BD de teste isolada já usada pelos ~449 testes. Aplicar a nova migração à BD de teste antes de correr esses testes: `bun run db:migrate` (com o `DATABASE_URL` da BD de teste).

---

## File Structure

- `apps/api/migrations/023_mountain_ro_role.sql` — **Criar.** Role `mountain_ro` (NOLOGIN) com `SELECT` em todas as tabelas + default privileges. Template de privilégios para defesa-em-profundidade.
- `apps/api/src/db/client.ts` — **Modificar.** Adicionar cliente `sqlRo` (usa `DATABASE_URL_RO`, cai para `DATABASE_URL`).
- `apps/api/src/ask/types.ts` — **Modificar.** Adicionar `"query"` ao union `Source.kind`; adicionar `mode` ao `Plan`.
- `apps/api/src/ask/sql/constants.ts` — **Criar.** Caps: timeout, row cap, custo máximo de EXPLAIN.
- `apps/api/src/ask/sql/guard.ts` — **Criar.** Guarda estática pura: valida tipo de statement, bloqueia palavras proibidas, envolve com `LIMIT`.
- `apps/api/src/ask/sql/execute.ts` — **Criar.** Execução read-only: `BEGIN`/`SET TRANSACTION READ ONLY`/`SET LOCAL statement_timeout`, EXPLAIN-gate, devolve linhas.
- `apps/api/src/ask/sql/schema-catalog.ts` — **Criar.** Introspeção de `information_schema` → texto compacto do schema (para o prompt).
- `apps/api/src/ask/sql/generate.ts` — **Criar.** `generateSql(question, catalog, llm)` → `{ sql }` ou `{ dataGap }`.
- `apps/api/src/ask/sql/free-query.ts` — **Criar.** Orquestrador `answerFreeQuery({question, llm, sql, catalogText})` → `CapabilityResult`.
- `apps/api/src/ask/planner.ts` — **Modificar.** Schema do plano com `mode`; prompt com fallback genérico.
- `apps/api/src/ask/pipeline.ts` — **Modificar.** Encaminhar `mode==="generic"` para `answerFreeQuery`.
- `apps/api/src/ask/runtime.ts` — **Modificar.** Expor `getSqlRo()` e passar o catálogo de schema.
- `.env.example` — **Modificar.** Documentar `DATABASE_URL_RO`.
- Testes: `apps/api/tests/ask/sql/{guard,execute,schema-catalog,generate,free-query}.test.ts`, e alterações em `apps/api/tests/ask/planner.test.ts` / `pipeline.test.ts`.

---

## Task 1: Migração do role read-only `mountain_ro`

**Files:**
- Create: `apps/api/migrations/023_mountain_ro_role.sql`

- [ ] **Step 1: Escrever a migração**

```sql
-- Role read-only: template de privilégios (defesa em profundidade).
-- NOLOGIN: não autentica diretamente; um utilizador de login recebe-o via GRANT
-- (configurado na infra, fora do repo). A execução também usa transações READ ONLY,
-- por isso a segurança não depende só deste role.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mountain_ro') THEN
    CREATE ROLE mountain_ro NOLOGIN;
  END IF;
END$$;

GRANT USAGE ON SCHEMA public TO mountain_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO mountain_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO mountain_ro;
```

- [ ] **Step 2: Aplicar a migração na BD de teste**

Run: `bun run db:migrate`
Expected: termina com `applied 023_mountain_ro_role.sql` (ou `skip` se já aplicada).

- [ ] **Step 3: Verificar que o role existe**

Run: `bun run -e "import('./apps/api/src/db/client.ts').then(async m=>{const r=await m.sql\`SELECT 1 FROM pg_roles WHERE rolname='mountain_ro'\`;console.log(r.length===1?'OK':'FALTA');await m.sql.end()})"`
Expected: imprime `OK`.

- [ ] **Step 4: Commit**

```bash
git add apps/api/migrations/023_mountain_ro_role.sql
git commit -m "feat(ask): migracao role read-only mountain_ro"
```

---

## Task 2: Cliente Postgres read-only `sqlRo`

**Files:**
- Modify: `apps/api/src/db/client.ts`
- Modify: `.env.example`

- [ ] **Step 1: Adicionar `sqlRo` ao cliente**

Ficheiro completo `apps/api/src/db/client.ts`:

```ts
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL não definido");

export const sql = postgres(url, { onnotice: () => {} });

// Cliente só-leitura para a consulta livre. Usa DATABASE_URL_RO se definido
// (login que herda o role mountain_ro); senão cai para o url principal — a
// execução envolve sempre a query numa transação READ ONLY, por isso continua segura.
const roUrl = process.env.DATABASE_URL_RO ?? url;
export const sqlRo = postgres(roUrl, { onnotice: () => {}, max: 4 });
```

- [ ] **Step 2: Documentar a env var**

Acrescentar ao `.env.example` (a seguir à linha do `DATABASE_URL`):

```
# Ligação só-leitura para a consulta livre do motor de IA. Mesmo host/BD que
# DATABASE_URL, mas a autenticar como um login que herda o role mountain_ro.
# Se não definido, usa DATABASE_URL (a execução é sempre READ ONLY de qualquer forma).
DATABASE_URL_RO=
```

- [ ] **Step 3: Verificar que importa sem erro**

Run: `bun run -e "import('./apps/api/src/db/client.ts').then(m=>{console.log(typeof m.sqlRo==='function'?'OK':'NOK')})"`
Expected: imprime `OK`.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/db/client.ts .env.example
git commit -m "feat(ask): cliente postgres read-only sqlRo"
```

---

## Task 3: Tipos — `Source.kind="query"` e `Plan.mode`

**Files:**
- Modify: `apps/api/src/ask/types.ts`

- [ ] **Step 1: Estender os tipos**

Em `apps/api/src/ask/types.ts`, alterar o union de `Source.kind` e o `Plan`:

```ts
export interface Source {
  kind: "contract" | "entity" | "government" | "initiative" | "signal" | "query";
  id: string;
  label: string;
  href?: string;
  meta?: Record<string, unknown>;
}
```

```ts
export interface Plan {
  capabilityId: string | null;     // null ⇒ unanswerable
  mode?: "specific" | "generic";   // "generic" ⇒ consulta livre (SQL read-only)
  params: unknown;
  unanswerableReason?: string;
  confidence?: number;
}
```

- [ ] **Step 2: Verificar que compila**

Run: `bunx tsc --noEmit -p apps/api/tsconfig.json` (se existir; senão `bun build apps/api/src/ask/types.ts --target=bun > /dev/null && echo OK`)
Expected: sem erros / `OK`.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/ask/types.ts
git commit -m "feat(ask): tipo Source query + Plan.mode generic"
```

---

## Task 4: Guarda estática de SQL (função pura)

**Files:**
- Create: `apps/api/src/ask/sql/constants.ts`
- Create: `apps/api/src/ask/sql/guard.ts`
- Test: `apps/api/tests/ask/sql/guard.test.ts`

- [ ] **Step 1: Escrever as constantes**

`apps/api/src/ask/sql/constants.ts`:

```ts
export const ROW_CAP = Number(process.env.ASK_SQL_ROW_CAP ?? 200);
export const STATEMENT_TIMEOUT_MS = Number(process.env.ASK_SQL_TIMEOUT_MS ?? 5000);
export const MAX_PLAN_COST = Number(process.env.ASK_SQL_MAX_COST ?? 5_000_000);
```

- [ ] **Step 2: Escrever o teste que falha**

`apps/api/tests/ask/sql/guard.test.ts`:

```ts
import { test, expect } from "bun:test";
import { guardSql } from "../../../src/ask/sql/guard";
import { ROW_CAP } from "../../../src/ask/sql/constants";

test("aceita SELECT e envolve com LIMIT", () => {
  const r = guardSql("SELECT count(*) FROM contracts");
  expect(r.ok).toBe(true);
  if (r.ok) expect(r.sql).toBe(`SELECT * FROM (SELECT count(*) FROM contracts) _mq LIMIT ${ROW_CAP}`);
});

test("aceita WITH (CTE)", () => {
  expect(guardSql("WITH x AS (SELECT 1 AS n) SELECT n FROM x").ok).toBe(true);
});

test("rejeita statement que não começa por SELECT/WITH", () => {
  const r = guardSql("TABLE contracts");
  expect(r.ok).toBe(false);
});

test("rejeita múltiplos statements", () => {
  const r = guardSql("SELECT 1; DROP TABLE contracts");
  expect(r.ok).toBe(false);
});

test("rejeita palavras proibidas (DML/DDL)", () => {
  for (const bad of ["DELETE FROM contracts", "SELECT pg_sleep(10)", "SELECT 1 FROM x; INSERT INTO y VALUES(1)"]) {
    expect(guardSql(bad).ok).toBe(false);
  }
});

test("tira ; final e mantém SELECT válido", () => {
  expect(guardSql("SELECT 1 ;").ok).toBe(true);
});
```

- [ ] **Step 3: Correr o teste para confirmar que falha**

Run: `bun test apps/api/tests/ask/sql/guard.test.ts`
Expected: FAIL — `Cannot find module .../guard`.

- [ ] **Step 4: Implementar a guarda**

`apps/api/src/ask/sql/guard.ts`:

```ts
import { ROW_CAP } from "./constants";

const FORBIDDEN =
  /\b(insert|update|delete|drop|alter|create|grant|revoke|truncate|copy|vacuum|analyze|reindex|cluster|pg_sleep|dblink|pg_read_file|pg_ls_dir|lo_import|lo_export)\b/i;

/** Valida e prepara SQL do LLM para execução read-only. Pura — não toca na BD. */
export function guardSql(raw: string): { ok: true; sql: string } | { ok: false; reason: string } {
  const trimmed = raw.trim().replace(/;+\s*$/, "");
  if (!trimmed) return { ok: false, reason: "vazio" };
  if (trimmed.includes(";")) return { ok: false, reason: "múltiplos statements não permitidos" };
  if (!/^(select|with)\b/i.test(trimmed)) return { ok: false, reason: "só SELECT/WITH" };
  if (FORBIDDEN.test(trimmed)) return { ok: false, reason: "palavra-chave proibida" };
  return { ok: true, sql: `SELECT * FROM (${trimmed}) _mq LIMIT ${ROW_CAP}` };
}
```

- [ ] **Step 5: Correr o teste para confirmar que passa**

Run: `bun test apps/api/tests/ask/sql/guard.test.ts`
Expected: PASS (6 testes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/ask/sql/constants.ts apps/api/src/ask/sql/guard.ts apps/api/tests/ask/sql/guard.test.ts
git commit -m "feat(ask): guarda estatica de SQL read-only"
```

---

## Task 5: Execução read-only com EXPLAIN-gate

**Files:**
- Create: `apps/api/src/ask/sql/execute.ts`
- Test: `apps/api/tests/ask/sql/execute.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/ask/sql/execute.test.ts`:

```ts
import { test, expect, beforeAll } from "bun:test";
import { sql } from "../../../src/db/client";
import { runReadOnly } from "../../../src/ask/sql/execute";

beforeAll(async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, value_eur) VALUES ('c1','t',10), ('c2','t',20)`;
});

test("corre SELECT e devolve linhas", async () => {
  const rows = await runReadOnly(sql, "SELECT count(*)::int AS n FROM contracts");
  expect(rows).toEqual([{ n: 2 }]);
});

test("rejeita escrita (transação READ ONLY)", async () => {
  await expect(runReadOnly(sql, "INSERT INTO contracts (id, source) VALUES ('x','t')")).rejects.toThrow();
});

test("rejeita tabela inexistente (EXPLAIN falha)", async () => {
  await expect(runReadOnly(sql, "SELECT * FROM tabela_que_nao_existe")).rejects.toThrow();
});
```

> Nota: `runReadOnly` recebe a SQL **já envolvida pela guarda** (com LIMIT). Os testes passam SQL crua para simplicidade; o LIMIT é irrelevante para a correção destes casos.

- [ ] **Step 2: Correr o teste para confirmar que falha**

Run: `bun test apps/api/tests/ask/sql/execute.test.ts`
Expected: FAIL — `Cannot find module .../execute`.

- [ ] **Step 3: Implementar a execução read-only**

`apps/api/src/ask/sql/execute.ts`:

```ts
import type { Sql } from "postgres";
import { STATEMENT_TIMEOUT_MS, MAX_PLAN_COST } from "./constants";

/**
 * Corre SQL numa transação READ ONLY com statement_timeout e EXPLAIN-gate.
 * Lança se: a query escreve, referencia objetos inexistentes, excede o custo, ou expira.
 */
export async function runReadOnly(client: Sql, query: string): Promise<Record<string, unknown>[]> {
  return client.begin(async (tx) => {
    await tx.unsafe("SET TRANSACTION READ ONLY");
    await tx.unsafe(`SET LOCAL statement_timeout = ${STATEMENT_TIMEOUT_MS}`);

    // EXPLAIN-gate: valida objetos reais + plano dentro do teto de custo.
    const plan = (await tx.unsafe(`EXPLAIN (FORMAT JSON) ${query}`)) as Array<{ "QUERY PLAN": any }>;
    const cost = plan?.[0]?.["QUERY PLAN"]?.[0]?.["Plan"]?.["Total Cost"];
    if (typeof cost === "number" && cost > MAX_PLAN_COST) {
      throw new Error(`consulta demasiado pesada (custo estimado ${Math.round(cost)})`);
    }

    return (await tx.unsafe(query)) as Record<string, unknown>[];
  });
}
```

- [ ] **Step 4: Correr o teste para confirmar que passa**

Run: `bun test apps/api/tests/ask/sql/execute.test.ts`
Expected: PASS (3 testes). A escrita falha porque a transação é `READ ONLY`; a tabela inexistente falha no `EXPLAIN`.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/sql/execute.ts apps/api/tests/ask/sql/execute.test.ts
git commit -m "feat(ask): execucao read-only com EXPLAIN-gate e timeout"
```

---

## Task 6: Catálogo de schema por introspeção

**Files:**
- Create: `apps/api/src/ask/sql/schema-catalog.ts`
- Test: `apps/api/tests/ask/sql/schema-catalog.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/ask/sql/schema-catalog.test.ts`:

```ts
import { test, expect } from "bun:test";
import { sql } from "../../../src/db/client";
import { buildSchemaCatalog } from "../../../src/ask/sql/schema-catalog";

test("lista tabelas conhecidas e respetivas colunas", async () => {
  const text = await buildSchemaCatalog(sql);
  expect(text).toContain("contracts(");
  expect(text).toContain("value_eur");
  expect(text).toContain("governments(");
  // não deve incluir tabelas operacionais internas
  expect(text).not.toContain("_migrations(");
});
```

- [ ] **Step 2: Correr o teste para confirmar que falha**

Run: `bun test apps/api/tests/ask/sql/schema-catalog.test.ts`
Expected: FAIL — `Cannot find module .../schema-catalog`.

- [ ] **Step 3: Implementar a introspeção**

`apps/api/src/ask/sql/schema-catalog.ts`:

```ts
import type { Sql } from "postgres";

// Tabelas operacionais que não são dados de domínio (não interessam ao LLM).
const HIDDEN = new Set(["_migrations", "ask_jobs", "ingestion_runs"]);

/**
 * Catálogo compacto do schema para o prompt: uma linha por tabela com as colunas
 * e tipos. Gerado por introspeção de information_schema (auto-sincroniza com a BD).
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

  return [...byTable.entries()]
    .map(([t, cols]) => `${t}(${cols.join(", ")})`)
    .join("\n");
}
```

- [ ] **Step 4: Correr o teste para confirmar que passa**

Run: `bun test apps/api/tests/ask/sql/schema-catalog.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/sql/schema-catalog.ts apps/api/tests/ask/sql/schema-catalog.test.ts
git commit -m "feat(ask): catalogo de schema por introspecao"
```

---

## Task 7: Geração de SQL pelo LLM

**Files:**
- Create: `apps/api/src/ask/sql/generate.ts`
- Test: `apps/api/tests/ask/sql/generate.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/ask/sql/generate.test.ts`:

```ts
import { test, expect } from "bun:test";
import { generateSql } from "../../../src/ask/sql/generate";
import { FakeLlm } from "../../../src/ask/llm";

const catalog = "contracts(id text, value_eur numeric)";

test("devolve SQL quando o LLM responde com sql", async () => {
  const llm = new FakeLlm({ complete: { sql: "SELECT count(*) FROM contracts", dataGap: null } });
  const r = await generateSql("quantos contratos há?", catalog, llm);
  expect(r).toEqual({ sql: "SELECT count(*) FROM contracts" });
});

test("devolve dataGap quando o LLM diz que não há dados", async () => {
  const llm = new FakeLlm({ complete: { sql: null, dataGap: "greves" } });
  const r = await generateSql("quantas greves houve?", catalog, llm);
  expect(r).toEqual({ dataGap: "greves" });
});
```

- [ ] **Step 2: Correr o teste para confirmar que falha**

Run: `bun test apps/api/tests/ask/sql/generate.test.ts`
Expected: FAIL — `Cannot find module .../generate`.

- [ ] **Step 3: Implementar o gerador**

`apps/api/src/ask/sql/generate.ts`:

```ts
import { z } from "zod";
import type { LlmClient } from "../llm";

const genSchema = z.object({
  sql: z.string().nullable(),
  dataGap: z.string().nullable(),
});

const SYSTEM = `És um analista de dados públicos portugueses que escreve UMA query SQL
PostgreSQL de leitura para responder à pergunta, usando SÓ as tabelas/colunas do schema dado.
REGRAS:
- Devolve APENAS JSON: {"sql": "<SELECT…>" | null, "dataGap": "<tópico>" | null}.
- A query tem de ser um único SELECT (ou WITH … SELECT). NUNCA INSERT/UPDATE/DELETE/DDL.
- Usa só nomes de tabelas/colunas que existem no schema. Não inventes.
- Se o schema NÃO tiver dados para a pergunta, devolve sql=null e dataGap com o tópico em falta.
- Prefere agregação e filtros; evita devolver milhões de linhas.`;

export type GenResult = { sql: string } | { dataGap: string };

/** Pergunta + catálogo de schema → SQL de leitura, ou sinal de lacuna de dados. */
export async function generateSql(question: string, catalogText: string, llm: LlmClient): Promise<GenResult> {
  const user = `Schema (tabela(coluna tipo, …)):\n${catalogText}\n\nPergunta: ${question}`;
  const raw = await llm.complete({ system: SYSTEM, user, schema: genSchema });
  if (raw.sql && raw.sql.trim()) return { sql: raw.sql.trim() };
  return { dataGap: raw.dataGap?.trim() || "desconhecido" };
}
```

- [ ] **Step 4: Correr o teste para confirmar que passa**

Run: `bun test apps/api/tests/ask/sql/generate.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/sql/generate.ts apps/api/tests/ask/sql/generate.test.ts
git commit -m "feat(ask): geracao de SQL de leitura pelo LLM"
```

---

## Task 8: Orquestrador `answerFreeQuery`

**Files:**
- Create: `apps/api/src/ask/sql/free-query.ts`
- Test: `apps/api/tests/ask/sql/free-query.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/ask/sql/free-query.test.ts`:

```ts
import { test, expect, beforeAll } from "bun:test";
import { sql } from "../../../src/db/client";
import { FakeLlm } from "../../../src/ask/llm";
import { answerFreeQuery } from "../../../src/ask/sql/free-query";

beforeAll(async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, value_eur) VALUES ('c1','t',10),('c2','t',20),('c3','t',30)`;
});

const catalog = "contracts(id text, source text, value_eur numeric)";

test("gera, guarda, executa e molda resultado com a SQL como fonte", async () => {
  const llm = new FakeLlm({ complete: { sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null } });
  const r = await answerFreeQuery({ question: "quantos contratos?", llm, sql, catalogText: catalog });
  expect(r.summary).toEqual({ rows: [{ n: 3 }] });
  expect(r.sources.some((s) => s.kind === "query")).toBe(true);
  expect(r.viz.kind).toBe("kpi"); // 1 linha, 1 coluna → kpi
});

test("SQL maliciosa é bloqueada pela guarda (lança)", async () => {
  const llm = new FakeLlm({ complete: { sql: "DELETE FROM contracts", dataGap: null } });
  await expect(answerFreeQuery({ question: "apaga tudo", llm, sql, catalogText: catalog })).rejects.toThrow();
});

test("lacuna de dados lança AskDataGapError com o tópico", async () => {
  const llm = new FakeLlm({ complete: { sql: null, dataGap: "greves" } });
  await expect(answerFreeQuery({ question: "quantas greves?", llm, sql, catalogText: catalog })).rejects.toMatchObject({ topic: "greves" });
});
```

- [ ] **Step 2: Correr o teste para confirmar que falha**

Run: `bun test apps/api/tests/ask/sql/free-query.test.ts`
Expected: FAIL — `Cannot find module .../free-query`.

- [ ] **Step 3: Implementar o orquestrador**

`apps/api/src/ask/sql/free-query.ts`:

```ts
import type { Sql } from "postgres";
import type { LlmClient } from "../llm";
import type { CapabilityResult, VizSpec } from "../types";
import { generateSql } from "./generate";
import { guardSql } from "./guard";
import { runReadOnly } from "./execute";

/** Sinaliza que não há dados para o tópico (o pipeline transforma em "não sei" honesto). */
export class AskDataGapError extends Error {
  constructor(public topic: string) {
    super(`sem dados: ${topic}`);
    this.name = "AskDataGapError";
  }
}

/** Infere a visualização a partir da forma das linhas. */
function inferViz(rows: Record<string, unknown>[]): VizSpec {
  if (rows.length === 0) return { kind: "table", data: [] };
  const cols = Object.keys(rows[0]);
  if (rows.length === 1 && cols.length === 1) return { kind: "kpi", data: rows[0][cols[0]] };
  if (cols.length === 2) return { kind: "bar", data: rows };
  return { kind: "table", data: rows };
}

export async function answerFreeQuery(opts: {
  question: string; llm: LlmClient; sql: Sql; catalogText: string;
}): Promise<CapabilityResult> {
  const gen = await generateSql(opts.question, opts.catalogText, opts.llm);
  if ("dataGap" in gen) throw new AskDataGapError(gen.dataGap);

  const guarded = guardSql(gen.sql);
  if (!guarded.ok) throw new Error(`SQL recusada: ${guarded.reason}`);

  const rows = await runReadOnly(opts.sql, guarded.sql);

  return {
    summary: { rows },
    sources: [{ kind: "query", id: "sql", label: "Consulta executada", meta: { sql: gen.sql } }],
    viz: inferViz(rows),
    notes: [`Resposta calculada com esta consulta SQL: ${gen.sql}`, `Limitado às primeiras linhas.`],
  };
}
```

- [ ] **Step 4: Correr o teste para confirmar que passa**

Run: `bun test apps/api/tests/ask/sql/free-query.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/sql/free-query.ts apps/api/tests/ask/sql/free-query.test.ts
git commit -m "feat(ask): orquestrador answerFreeQuery (gera->guarda->executa->molda)"
```

---

## Task 9: Encaminhamento — planner `mode="generic"` + pipeline

**Files:**
- Modify: `apps/api/src/ask/planner.ts`
- Modify: `apps/api/src/ask/pipeline.ts`
- Modify: `apps/api/src/ask/runtime.ts`
- Test: `apps/api/tests/ask/planner.test.ts` (acrescentar), `apps/api/tests/ask/pipeline.test.ts` (acrescentar)

- [ ] **Step 1: Escrever o teste do planner que falha**

Acrescentar a `apps/api/tests/ask/planner.test.ts`:

```ts
import { test, expect } from "bun:test";
import { planQuestion } from "../../src/ask/planner";
import { CapabilityRegistry } from "../../src/ask/registry";
import { FakeLlm } from "../../src/ask/llm";
import { fakeCap } from "./_helpers";

test("mode=generic quando o LLM não escolhe capacidade mas há dados", async () => {
  const reg = new CapabilityRegistry();
  reg.register(fakeCap);
  const llm = new FakeLlm({ complete: { capabilityId: null, mode: "generic", params: {} } });
  const plan = await planQuestion("pergunta da cauda longa", reg, llm);
  expect(plan.mode).toBe("generic");
  expect(plan.capabilityId).toBeNull();
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/planner.test.ts`
Expected: FAIL — `plan.mode` é `undefined`.

- [ ] **Step 3: Atualizar o planner**

Em `apps/api/src/ask/planner.ts`, alterar `planSchema`, `SYSTEM` e o retorno:

```ts
const planSchema = z.object({
  capabilityId: z.string().nullable(),
  mode: z.enum(["specific", "generic"]).optional(),
  params: z.any().optional(),
  unanswerableReason: z.string().optional(),
  confidence: z.number().optional(),
});

const SYSTEM = `És o encaminhador de um motor de análise de dados públicos portugueses.
Recebes uma pergunta e um catálogo de capacidades. Escolhe UMA capacidade que responda
à pergunta e extrai os parâmetros (mode="specific"). Se NENHUMA capacidade serve mas os
dados públicos poderão responder, devolve capabilityId=null e mode="generic" (uma consulta
genérica será gerada depois). Só se nem isso for possível, mode omitido/null com
unanswerableReason. Responde APENAS com JSON: {capabilityId, mode, params, unanswerableReason?}.
Nunca inventes capacidades fora do catálogo.`;
```

E no corpo de `planQuestion`, incluir `mode` no objeto `plan` e preservá-lo na guarda de capacidade desconhecida:

```ts
  const plan: Plan = {
    capabilityId: raw.capabilityId,
    mode: raw.mode,
    params: raw.params ?? {},
    unanswerableReason: raw.unanswerableReason,
    confidence: raw.confidence,
  };
  if (plan.capabilityId && !registry.get(plan.capabilityId)) {
    return { capabilityId: null, params: {}, unanswerableReason: `Capacidade desconhecida: ${plan.capabilityId}` };
  }
  return plan;
```

- [ ] **Step 4: Correr o teste do planner para confirmar que passa**

Run: `bun test apps/api/tests/ask/planner.test.ts`
Expected: PASS.

- [ ] **Step 5: Escrever o teste do pipeline que falha**

Acrescentar a `apps/api/tests/ask/pipeline.test.ts`:

```ts
import { test, expect, beforeAll } from "bun:test";
import { sql } from "../../src/db/client";
import { answerQuestion } from "../../src/ask/pipeline";
import { CapabilityRegistry } from "../../src/ask/registry";
import { FakeLlm } from "../../src/ask/llm";

beforeAll(async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, value_eur) VALUES ('c1','t',10),('c2','t',20)`;
});

test("mode=generic corre a consulta livre e devolve resultado com fonte query", async () => {
  // O planner devolve generic; o gerador (mesmo FakeLlm) devolve a SQL; o narrador devolve texto vazio→template.
  const llm = new FakeLlm({ complete: { capabilityId: null, mode: "generic", sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null } });
  const reg = new CapabilityRegistry();
  const r = await answerQuestion("quantos contratos?", reg, llm);
  expect(r.capabilityId).toBe("consulta_livre");
  expect(r.sources.some((s) => s.kind === "query")).toBe(true);
});
```

> Nota: o `FakeLlm` devolve o mesmo objeto canned para todas as chamadas `complete`; por isso o objeto contém os campos do planner **e** do gerador. Em produção são duas chamadas distintas; isto é só para o teste de integração.

- [ ] **Step 6: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/pipeline.test.ts`
Expected: FAIL — `r.capabilityId` não é `consulta_livre` (pipeline ainda não trata generic).

- [ ] **Step 7: Atualizar o pipeline e o runtime**

Em `apps/api/src/ask/runtime.ts`, acrescentar o acesso ao cliente RO (no topo, junto aos imports):

```ts
import { sqlRo } from "../db/client";
export function getSqlRo() { return sqlRo; }
```

Em `apps/api/src/ask/pipeline.ts`, importar e tratar o caminho generic. Acrescentar imports:

```ts
import { answerFreeQuery, AskDataGapError } from "./sql/free-query";
import { buildSchemaCatalog } from "./sql/schema-catalog";
import { getSqlRo } from "./runtime";
```

E em `answerQuestion`, logo após obter o `plan`, antes do bloco `if (!plan.capabilityId)` existente:

```ts
  if (plan.mode === "generic" && !plan.capabilityId) {
    const roSql = getSqlRo();
    const catalogText = await buildSchemaCatalog(roSql);
    try {
      const result = await answerFreeQuery({ question, llm, sql: roSql, catalogText });
      const { narrative } = await narrate({ question, summary: result.summary, llm });
      return { question, capabilityId: "consulta_livre", summary: result.summary, sources: result.sources, viz: result.viz, narrative, notes: result.notes ?? [] };
    } catch (err) {
      if (err instanceof AskDataGapError) {
        return unanswerable(question, null, `Não temos dados sobre ${err.topic}.`, "Sem fonte para este tópico — candidato a nova fonte de dados.");
      }
      throw err;
    }
  }
```

> `narrate` e `unanswerable` já estão importados/definidos no `pipeline.ts`. Confirmar que `narrate` está nos imports (está, no topo do ficheiro).

- [ ] **Step 8: Correr o teste do pipeline para confirmar que passa**

Run: `bun test apps/api/tests/ask/pipeline.test.ts`
Expected: PASS.

- [ ] **Step 9: Correr toda a suite ask para garantir que nada partiu**

Run: `bun test apps/api/tests/ask`
Expected: todos PASS (incluindo os pré-existentes).

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/ask/planner.ts apps/api/src/ask/pipeline.ts apps/api/src/ask/runtime.ts apps/api/tests/ask/planner.test.ts apps/api/tests/ask/pipeline.test.ts
git commit -m "feat(ask): encaminhar mode=generic para a consulta livre read-only"
```

---

## Task 10: Verificação manual ponta-a-ponta (com Ollama real)

**Files:** nenhum (verificação).

- [ ] **Step 1: Arrancar a API**

Run: `bun run api:dev` (noutro terminal; precisa de `OLLAMA_*` no `.env`).

- [ ] **Step 2: Perguntar algo da cauda longa (sem capacidade curada)**

Run: `curl -s -X POST http://localhost:3001/ask -H "content-type: application/json" -d '{"question":"quantas iniciativas legislativas tem cada partido?"}'` → guardar o `jobId`; depois `curl -s http://localhost:3001/ask/<jobId>` até `status=done`.
Expected: `result.capabilityId === "consulta_livre"`, `result.sources` contém uma fonte `kind:"query"` com a SQL, e `result.narrative` descreve os dados (ou cai para o template conservador). Confirmar nos logs que não houve escrita.

- [ ] **Step 3: Perguntar algo sem dados**

Run: igual com `{"question":"quantas greves gerais houve desde 2000?"}`.
Expected: `result.unanswerable.reason` começa por "Não temos dados sobre".

- [ ] **Step 4: (Opcional) registar nota de conclusão da Fase 1**

Sem commit de código; serve de checkpoint antes de planear a F2.

---

## Self-Review — cobertura vs spec

- **§3 catálogo de schema** → Task 6. **§3 dois níveis (fallback generic)** → Task 9.
- **§4 pipeline (gerar→guarda→EXPLAIN→executar→moldar→narrar)** → Tasks 7,4,5,8,9. (Verificação adversarial §4 passo 5 = **F2**, fora desta fase.)
- **§5 segurança** → Tasks 1 (role), 2 (sqlRo), 4 (guarda), 5 (READ ONLY + timeout + EXPLAIN-gate + caps).
- **§6 beco honesto (lacuna de dados)** → Task 8 (`AskDataGapError`) + Task 9 (mensagem honesta). Sugestões/`ask_gaps` completos = **F3**.
- **§7 transparência (SQL na resposta)** → Task 8 (fonte `kind:"query"` + nota).
- **§8 anti-alucinação** → Task 9 (narrador vê só `summary`); inalterado.
- **§9 testes** → Tasks 4–9 (guarda, EXPLAIN-gate, execução read-only com teste de escrita real, planner, pipeline). Verificação adversarial com FakeLlm = **F2**.

**Diferido para planos próprios (conforme spec §10):** F2 verificação adversarial + auto-correção; F3 planner híbrido rico + `suggestions` + `ask_gaps`; F4 viz inferida avançada + chips + painel "ver SQL".

**Consistência de tipos:** `guardSql`→`{ok,sql|reason}` (Tasks 4,8); `runReadOnly(client,query)` (Tasks 5,8); `generateSql(question,catalogText,llm)`→`{sql}|{dataGap}` (Tasks 7,8); `answerFreeQuery({question,llm,sql,catalogText})` (Tasks 8,9); `buildSchemaCatalog(client)` (Tasks 6,9); `Plan.mode` (Tasks 3,9); `Source.kind:"query"` (Tasks 3,8).
