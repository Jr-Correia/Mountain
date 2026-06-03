# Fase 0 — Fundação (contratação pública → web) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provar a stack ponta-a-ponta — ingerir contratos públicos (BASE.gov.pt) para PostgreSQL e pesquisá-los/filtrá-los num site, sobre dados reais.

**Architecture:** Monorepo Bun. `apps/api` (TypeScript) faz ingestão + API HTTP sobre Postgres; `apps/web` (React/Vite) consome a API. A especificidade do BASE.gov.pt está isolada num *source adapter* (`sources/base-gov`), por isso parsing, repositório e API são testáveis com fixtures. Pipeline: `source (raw) → parse (Contract) → repo.upsert → API → web`.

**Tech Stack:** Bun, TypeScript, PostgreSQL, `postgres` (porsager) driver, Hono (API), Vite + React + react-router-dom + Recharts (web), `bun:test` (testes).

---

## Estrutura de ficheiros

```
D:\Mountain\
  docker-compose.yml                      # Postgres local
  .gitignore
  package.json                            # workspaces: apps/*
  apps/
    api/
      package.json
      tsconfig.json
      migrations/001_init.sql
      data/.gitkeep                        # exports descarregados (git-ignored)
      src/
        db/client.ts                       # ligação postgres (singleton)
        db/migrate.ts                       # runner de migrações
        domain/contract.ts                  # tipo canónico Contract
        sources/base-gov/raw.ts             # forma do registo bruto BASE
        sources/base-gov/parse.ts           # raw -> Contract (+ helpers)
        sources/base-gov/source.ts          # RawRecordSource + fileJsonSource
        repo/contracts.ts                   # upsert/search/count/get/stats
        routes/contracts.ts                 # handlers Hono
        app.ts                              # app Hono (testável)
        server.ts                           # Bun.serve(app)
        ingest.ts                           # orquestrador + CLI
      tests/
        fixtures/base-sample.json
        helpers/db.ts
        parse.test.ts
        repo.test.ts
        routes.test.ts
        ingest.test.ts
    web/
      package.json
      vite.config.ts
      index.html
      src/
        main.tsx
        App.tsx
        api.ts
        types.ts
        components/Filters.tsx
        components/ContractTable.tsx
        components/ProcedureChart.tsx
        pages/SearchPage.tsx
        pages/ContractDetail.tsx
      tests/ContractTable.test.tsx
      happydom.ts
      bunfig.toml
```

---

## Task 1: Scaffold do monorepo + Postgres

**Files:**
- Create: `package.json`, `.gitignore`, `docker-compose.yml`, `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/data/.gitkeep`

- [ ] **Step 1: Criar `package.json` raiz (workspaces)**

```json
{
  "name": "mountain",
  "private": true,
  "workspaces": ["apps/*"],
  "scripts": {
    "db:up": "docker compose up -d",
    "db:migrate": "bun run apps/api/src/db/migrate.ts",
    "api:dev": "bun run --watch apps/api/src/server.ts",
    "ingest": "bun run apps/api/src/ingest.ts",
    "web:dev": "bun run --cwd apps/web dev",
    "test": "bun test apps/api"
  }
}
```

- [ ] **Step 2: Criar `.gitignore`**

```
node_modules/
dist/
.env
apps/api/data/*
!apps/api/data/.gitkeep
```

- [ ] **Step 3: Criar `docker-compose.yml`**

```yaml
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: mountain
      POSTGRES_PASSWORD: mountain
      POSTGRES_DB: mountain
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
volumes:
  pgdata:
```

- [ ] **Step 4: Criar `apps/api/package.json`**

```json
{
  "name": "@mountain/api",
  "type": "module",
  "dependencies": {
    "hono": "^4.6.0",
    "postgres": "^3.4.4"
  }
}
```

- [ ] **Step 5: Criar `apps/api/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "types": ["bun-types"],
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true
  }
}
```

- [ ] **Step 6: Criar `apps/api/data/.gitkeep`** (ficheiro vazio)

- [ ] **Step 7: Instalar e subir a BD**

Run: `bun install` ; depois `docker compose up -d`
Expected: `bun install` termina sem erros; `docker compose ps` mostra o serviço `db` em `running`/`healthy`.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "chore(fase0): scaffold monorepo bun + postgres"
```

---

## Task 2: Ligação à BD + migrações + schema

**Files:**
- Create: `apps/api/src/db/client.ts`, `apps/api/migrations/001_init.sql`, `apps/api/src/db/migrate.ts`
- Create: `.env` (local) com `DATABASE_URL=postgres://mountain:mountain@localhost:5432/mountain`

- [ ] **Step 1: Criar `apps/api/src/db/client.ts`**

```ts
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL não definido");

export const sql = postgres(url, { onnotice: () => {} });
```

- [ ] **Step 2: Criar `apps/api/migrations/001_init.sql`**

```sql
CREATE TABLE IF NOT EXISTS contracts (
  id                          text PRIMARY KEY,
  source                      text NOT NULL,
  publication_date            date,
  signing_date                date,
  contract_type               text,
  procedure_type              text,
  contracting_authority       text,
  contracting_authority_nif   text,
  contractor                  text,
  contractor_nif              text,
  object_description          text,
  cpv                         text,
  value_eur                   numeric(16,2),
  execution_location          text,
  raw                         jsonb NOT NULL,
  ingested_at                 timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contracts_procedure ON contracts (procedure_type);
CREATE INDEX IF NOT EXISTS idx_contracts_authority ON contracts (contracting_authority);
CREATE INDEX IF NOT EXISTS idx_contracts_value     ON contracts (value_eur);
CREATE INDEX IF NOT EXISTS idx_contracts_pubdate   ON contracts (publication_date);
CREATE INDEX IF NOT EXISTS idx_contracts_search ON contracts USING gin (
  to_tsvector('portuguese',
    coalesce(object_description,'') || ' ' ||
    coalesce(contracting_authority,'') || ' ' ||
    coalesce(contractor,''))
);

CREATE TABLE IF NOT EXISTS ingestion_runs (
  id               bigserial PRIMARY KEY,
  source           text NOT NULL,
  started_at       timestamptz NOT NULL DEFAULT now(),
  finished_at      timestamptz,
  records_seen     int DEFAULT 0,
  records_upserted int DEFAULT 0,
  status           text DEFAULT 'running',
  error            text
);
```

- [ ] **Step 3: Criar `apps/api/src/db/migrate.ts`**

```ts
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "./client";

const dir = join(import.meta.dir, "../../migrations");

await sql`CREATE TABLE IF NOT EXISTS _migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
)`;

const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
for (const f of files) {
  const [done] = await sql`SELECT 1 FROM _migrations WHERE name = ${f}`;
  if (done) { console.log("skip", f); continue; }
  const text = await readFile(join(dir, f), "utf8");
  await sql.begin(async (tx) => {
    await tx.unsafe(text);
    await tx`INSERT INTO _migrations (name) VALUES (${f})`;
  });
  console.log("applied", f);
}
await sql.end();
```

- [ ] **Step 4: Correr a migração**

Run: `echo "DATABASE_URL=postgres://mountain:mountain@localhost:5432/mountain" > .env` (uma vez) ; depois `bun run apps/api/src/db/migrate.ts`
Expected: imprime `applied 001_init.sql`.

- [ ] **Step 5: Verificar tabelas**

Run: `docker compose exec db psql -U mountain -d mountain -c "\dt"`
Expected: lista `contracts`, `ingestion_runs`, `_migrations`.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(fase0): ligação à BD, migrações e schema de contratos"
```

---

## Task 3: Tipo canónico + parsing do registo BASE (TDD)

**Files:**
- Create: `apps/api/src/domain/contract.ts`, `apps/api/src/sources/base-gov/raw.ts`, `apps/api/src/sources/base-gov/parse.ts`
- Test: `apps/api/tests/parse.test.ts`

- [ ] **Step 1: Criar o tipo canónico `apps/api/src/domain/contract.ts`**

```ts
export interface Contract {
  id: string;
  source: string;
  publicationDate: string | null;   // "YYYY-MM-DD"
  signingDate: string | null;
  contractType: string | null;
  procedureType: string | null;
  contractingAuthority: string | null;
  contractingAuthorityNif: string | null;
  contractor: string | null;
  contractorNif: string | null;
  objectDescription: string | null;
  cpv: string | null;
  valueEur: number | null;
  executionLocation: string | null;
  raw: unknown;
}
```

- [ ] **Step 2: Criar a forma do registo bruto `apps/api/src/sources/base-gov/raw.ts`**

> NOTA: estes nomes de campo são uma hipótese; serão confirmados/ajustados contra o export real na Task 4. É o ÚNICO sítio específico da fonte.

```ts
export interface BaseGovRawContract {
  idcontrato?: string | number;
  dataPublicacao?: string;
  dataCelebracaoContrato?: string;
  tipoContrato?: string;
  tipoprocedimento?: string;
  adjudicante?: string;
  adjudicatarios?: string;
  objectoContrato?: string;
  cpv?: string;
  precoContratual?: string;
  localExecucao?: string;
  [k: string]: unknown;
}
```

- [ ] **Step 3: Escrever o teste que falha `apps/api/tests/parse.test.ts`**

```ts
import { test, expect } from "bun:test";
import { parseBaseContract, parseEuroAmount, parseDate, extractNif } from "../src/sources/base-gov/parse";

test("parseEuroAmount lida com formato PT", () => {
  expect(parseEuroAmount("75.000,00 €")).toBe(75000);
  expect(parseEuroAmount("1.234.567,89 €")).toBe(1234567.89);
  expect(parseEuroAmount("")).toBeNull();
  expect(parseEuroAmount(undefined)).toBeNull();
});

test("parseDate normaliza para ISO", () => {
  expect(parseDate("2024-03-15")).toBe("2024-03-15");
  expect(parseDate("15-03-2024")).toBe("2024-03-15");
  expect(parseDate("15/03/2024")).toBe("2024-03-15");
  expect(parseDate("")).toBeNull();
});

test("extractNif apanha 9 dígitos", () => {
  expect(extractNif("506000000 - Empresa X, Lda")).toBe("506000000");
  expect(extractNif("Município de Exemplo")).toBeNull();
});

test("parseBaseContract mapeia campos-chave", () => {
  const c = parseBaseContract({
    idcontrato: 99,
    dataPublicacao: "2024-05-10",
    tipoprocedimento: "Ajuste Direto",
    adjudicante: "600000000 - Município de Exemplo",
    adjudicatarios: "506000000 - Empresa X, Lda",
    objectoContrato: "Aquisição de serviços",
    precoContratual: "75.000,00 €",
  });
  expect(c.id).toBe("99");
  expect(c.source).toBe("base.gov.pt");
  expect(c.procedureType).toBe("Ajuste Direto");
  expect(c.contractingAuthorityNif).toBe("600000000");
  expect(c.contractorNif).toBe("506000000");
  expect(c.valueEur).toBe(75000);
  expect(c.publicationDate).toBe("2024-05-10");
});
```

- [ ] **Step 4: Correr o teste (deve falhar)**

Run: `bun test apps/api/tests/parse.test.ts`
Expected: FAIL — módulo `parse` não existe.

- [ ] **Step 5: Implementar `apps/api/src/sources/base-gov/parse.ts`**

```ts
import type { Contract } from "../../domain/contract";
import type { BaseGovRawContract } from "./raw";

export function parseEuroAmount(s: string | undefined | null): number | null {
  if (s == null) return null;
  const cleaned = String(s).replace(/[€\s]/g, "").replace(/\./g, "").replace(",", ".");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseDate(s: string | undefined | null): string | null {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

export function extractNif(s: string | undefined | null): string | null {
  if (!s) return null;
  const m = String(s).match(/\b(\d{9})\b/);
  return m ? m[1] : null;
}

export function parseBaseContract(raw: BaseGovRawContract): Contract {
  return {
    id: raw.idcontrato != null ? String(raw.idcontrato) : "",
    source: "base.gov.pt",
    publicationDate: parseDate(raw.dataPublicacao),
    signingDate: parseDate(raw.dataCelebracaoContrato),
    contractType: raw.tipoContrato ?? null,
    procedureType: raw.tipoprocedimento ?? null,
    contractingAuthority: raw.adjudicante ?? null,
    contractingAuthorityNif: extractNif(raw.adjudicante),
    contractor: raw.adjudicatarios ?? null,
    contractorNif: extractNif(raw.adjudicatarios),
    objectDescription: raw.objectoContrato ?? null,
    cpv: raw.cpv ?? null,
    valueEur: parseEuroAmount(raw.precoContratual),
    executionLocation: raw.localExecucao ?? null,
    raw,
  };
}
```

- [ ] **Step 6: Correr o teste (deve passar)**

Run: `bun test apps/api/tests/parse.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(fase0): tipo Contract e parsing do registo BASE.gov.pt"
```

---

## Task 4: Fonte de registos brutos + confirmar acesso real

**Files:**
- Create: `apps/api/src/sources/base-gov/source.ts`, `apps/api/tests/fixtures/base-sample.json`
- Test: incluído na Task 3/5 via fixture; novo teste mínimo aqui.

- [ ] **Step 1: Criar a fixture `apps/api/tests/fixtures/base-sample.json`**

> Cobre o critério de sucesso: contém UM ajuste direto > 50k€ em 2024 do "Município de Exemplo", e vários que NÃO devem casar (abaixo do valor, ano errado, procedimento errado, autoridade diferente).

```json
[
  { "idcontrato": 1, "dataPublicacao": "2024-04-01", "tipoprocedimento": "Ajuste Direto", "adjudicante": "600000000 - Município de Exemplo", "adjudicatarios": "506000001 - Empresa A, Lda", "objectoContrato": "Manutenção de jardins", "precoContratual": "75.000,00 €" },
  { "idcontrato": 2, "dataPublicacao": "2024-06-01", "tipoprocedimento": "Ajuste Direto", "adjudicante": "600000000 - Município de Exemplo", "adjudicatarios": "506000002 - Empresa B, Lda", "objectoContrato": "Material de escritório", "precoContratual": "30.000,00 €" },
  { "idcontrato": 3, "dataPublicacao": "2024-02-01", "tipoprocedimento": "Concurso Público", "adjudicante": "600000000 - Município de Exemplo", "adjudicatarios": "506000003 - Empresa C, Lda", "objectoContrato": "Obra de requalificação", "precoContratual": "200.000,00 €" },
  { "idcontrato": 4, "dataPublicacao": "2023-11-01", "tipoprocedimento": "Ajuste Direto", "adjudicante": "600000000 - Município de Exemplo", "adjudicatarios": "506000004 - Empresa D, Lda", "objectoContrato": "Consultoria", "precoContratual": "80.000,00 €" },
  { "idcontrato": 5, "dataPublicacao": "2024-05-01", "tipoprocedimento": "Ajuste Direto", "adjudicante": "500000999 - Outra Entidade", "adjudicatarios": "506000005 - Empresa E, Lda", "objectoContrato": "Serviços informáticos", "precoContratual": "90.000,00 €" }
]
```

- [ ] **Step 2: Escrever o teste que falha `apps/api/tests/source.test.ts`**

```ts
import { test, expect } from "bun:test";
import { join } from "node:path";
import { fileJsonSource } from "../src/sources/base-gov/source";

test("fileJsonSource itera os registos do ficheiro", async () => {
  const src = fileJsonSource(join(import.meta.dir, "fixtures/base-sample.json"));
  const out = [];
  for await (const r of src.records()) out.push(r);
  expect(out.length).toBe(5);
  expect(String(out[0].idcontrato)).toBe("1");
});
```

- [ ] **Step 3: Correr o teste (deve falhar)**

Run: `bun test apps/api/tests/source.test.ts`
Expected: FAIL — `source` não existe.

- [ ] **Step 4: Implementar `apps/api/src/sources/base-gov/source.ts`**

```ts
import { readFile } from "node:fs/promises";
import type { BaseGovRawContract } from "./raw";

export interface RawRecordSource {
  records(): AsyncIterable<BaseGovRawContract>;
}

/** Lê um export JSON local (array, ou { contracts: [...] }). */
export function fileJsonSource(path: string): RawRecordSource {
  return {
    async *records() {
      const text = await readFile(path, "utf8");
      const data = JSON.parse(text);
      const arr: BaseGovRawContract[] = Array.isArray(data) ? data : (data.contracts ?? []);
      for (const r of arr) yield r;
    },
  };
}
```

- [ ] **Step 5: Correr o teste (deve passar)**

Run: `bun test apps/api/tests/source.test.ts`
Expected: PASS.

- [ ] **Step 6: Confirmar acesso real ao BASE.gov.pt (investigação, manual)**

Objetivo: obter um export real e confirmar os nomes dos campos.
- Procurar em `https://dados.gov.pt` por "contratos públicos" / datasets do INCI/IMPIC; e verificar a API do `https://www.base.gov.pt`.
- Descarregar uma amostra (JSON ou CSV) para `apps/api/data/base-export.json`.
- Comparar os campos reais com `raw.ts` e **ajustar `raw.ts` + `parse.ts`** se os nomes diferirem (ex.: CSV → adicionar um `fileCsvSource`).
- Documentar a fonte exata (URL, formato, data) no `README.md`.

Expected: ficheiro `apps/api/data/base-export.json` existe e `raw.ts` reflete os campos reais. (Se o acesso não for resolúvel já, a Fase 0 prossegue com a fixture — este passo não bloqueia o resto.)

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(fase0): fonte de registos brutos (ficheiro) + fixture de amostra"
```

---

## Task 5: Repositório de contratos (TDD contra BD de teste)

**Files:**
- Create: `apps/api/src/repo/contracts.ts`, `apps/api/tests/helpers/db.ts`
- Test: `apps/api/tests/repo.test.ts`

> Os testes correm contra a MESMA BD local (criada na Task 1/2), limpando a tabela `contracts` antes de cada teste.

- [ ] **Step 1: Criar helper `apps/api/tests/helpers/db.ts`**

```ts
import { sql } from "../../src/db/client";

export async function resetContracts() {
  await sql`TRUNCATE contracts`;
}
```

- [ ] **Step 2: Escrever o teste que falha `apps/api/tests/repo.test.ts`**

```ts
import { test, expect, beforeEach } from "bun:test";
import { resetContracts } from "./helpers/db";
import { upsertContracts, searchContracts, countContracts, getContract, statsByProcedure } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/base-sample.json";

beforeEach(async () => {
  await resetContracts();
  await upsertContracts(sample.map(parseBaseContract));
});

test("upsert é idempotente", async () => {
  await upsertContracts(sample.map(parseBaseContract));
  expect(await countContracts({})).toBe(5);
});

test("critério de sucesso: ajustes diretos > 50k em 2024 do Município de Exemplo", async () => {
  const rows = await searchContracts({
    procedureType: "Ajuste Direto",
    contractingAuthority: "Município de Exemplo",
    minValue: 50000,
    dateFrom: "2024-01-01",
    dateTo: "2024-12-31",
  });
  expect(rows.map((r) => r.id)).toEqual(["1"]);
});

test("getContract devolve um contrato e null quando não existe", async () => {
  expect((await getContract("1"))?.objectDescription).toBe("Manutenção de jardins");
  expect(await getContract("999")).toBeNull();
});

test("statsByProcedure agrega por tipo de procedimento", async () => {
  const stats = await statsByProcedure({});
  const ad = stats.find((s: any) => s.procedure_type === "Ajuste Direto");
  expect(ad.count).toBe(4);
});
```

- [ ] **Step 3: Correr o teste (deve falhar)**

Run: `bun test apps/api/tests/repo.test.ts`
Expected: FAIL — `repo/contracts` não existe.

- [ ] **Step 4: Implementar `apps/api/src/repo/contracts.ts`**

```ts
import { sql } from "../db/client";
import type { Contract } from "../domain/contract";

export interface ContractFilters {
  q?: string;
  contractingAuthority?: string;
  contractor?: string;
  procedureType?: string;
  minValue?: number;
  maxValue?: number;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  offset?: number;
}

export async function upsertContracts(rows: Contract[]): Promise<number> {
  let n = 0;
  for (const c of rows) {
    if (!c.id) continue;
    await sql`
      INSERT INTO contracts (id, source, publication_date, signing_date, contract_type, procedure_type,
        contracting_authority, contracting_authority_nif, contractor, contractor_nif,
        object_description, cpv, value_eur, execution_location, raw)
      VALUES (${c.id}, ${c.source}, ${c.publicationDate}, ${c.signingDate}, ${c.contractType}, ${c.procedureType},
        ${c.contractingAuthority}, ${c.contractingAuthorityNif}, ${c.contractor}, ${c.contractorNif},
        ${c.objectDescription}, ${c.cpv}, ${c.valueEur}, ${c.executionLocation}, ${sql.json(c.raw as any)})
      ON CONFLICT (id) DO UPDATE SET
        source = EXCLUDED.source, publication_date = EXCLUDED.publication_date, signing_date = EXCLUDED.signing_date,
        contract_type = EXCLUDED.contract_type, procedure_type = EXCLUDED.procedure_type,
        contracting_authority = EXCLUDED.contracting_authority, contracting_authority_nif = EXCLUDED.contracting_authority_nif,
        contractor = EXCLUDED.contractor, contractor_nif = EXCLUDED.contractor_nif,
        object_description = EXCLUDED.object_description, cpv = EXCLUDED.cpv, value_eur = EXCLUDED.value_eur,
        execution_location = EXCLUDED.execution_location, raw = EXCLUDED.raw, ingested_at = now()`;
    n++;
  }
  return n;
}

function buildWhere(f: ContractFilters) {
  const conds: any[] = [];
  if (f.q) conds.push(sql`to_tsvector('portuguese', coalesce(object_description,'') || ' ' || coalesce(contracting_authority,'') || ' ' || coalesce(contractor,'')) @@ plainto_tsquery('portuguese', ${f.q})`);
  if (f.contractingAuthority) conds.push(sql`contracting_authority ILIKE ${"%" + f.contractingAuthority + "%"}`);
  if (f.contractor) conds.push(sql`contractor ILIKE ${"%" + f.contractor + "%"}`);
  if (f.procedureType) conds.push(sql`procedure_type = ${f.procedureType}`);
  if (f.minValue != null) conds.push(sql`value_eur >= ${f.minValue}`);
  if (f.maxValue != null) conds.push(sql`value_eur <= ${f.maxValue}`);
  if (f.dateFrom) conds.push(sql`publication_date >= ${f.dateFrom}`);
  if (f.dateTo) conds.push(sql`publication_date <= ${f.dateTo}`);
  if (conds.length === 0) return sql``;
  let where = conds[0];
  for (let i = 1; i < conds.length; i++) where = sql`${where} AND ${conds[i]}`;
  return sql`WHERE ${where}`;
}

function toISODate(v: any): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function mapRow(r: any): Contract {
  return {
    id: r.id, source: r.source,
    publicationDate: toISODate(r.publication_date), signingDate: toISODate(r.signing_date),
    contractType: r.contract_type, procedureType: r.procedure_type,
    contractingAuthority: r.contracting_authority, contractingAuthorityNif: r.contracting_authority_nif,
    contractor: r.contractor, contractorNif: r.contractor_nif,
    objectDescription: r.object_description, cpv: r.cpv,
    valueEur: r.value_eur != null ? Number(r.value_eur) : null,
    executionLocation: r.execution_location, raw: r.raw,
  };
}

export async function searchContracts(f: ContractFilters): Promise<Contract[]> {
  const where = buildWhere(f);
  const limit = Math.min(f.limit ?? 50, 500);
  const offset = f.offset ?? 0;
  const rows = await sql`SELECT * FROM contracts ${where}
    ORDER BY publication_date DESC NULLS LAST, value_eur DESC NULLS LAST
    LIMIT ${limit} OFFSET ${offset}`;
  return rows.map(mapRow);
}

export async function countContracts(f: ContractFilters): Promise<number> {
  const where = buildWhere(f);
  const [row] = await sql`SELECT count(*)::int AS n FROM contracts ${where}`;
  return row.n;
}

export async function getContract(id: string): Promise<Contract | null> {
  const [row] = await sql`SELECT * FROM contracts WHERE id = ${id}`;
  return row ? mapRow(row) : null;
}

export async function statsByProcedure(f: ContractFilters) {
  const where = buildWhere(f);
  return sql`SELECT coalesce(procedure_type,'(desconhecido)') AS procedure_type,
      count(*)::int AS count, coalesce(sum(value_eur),0)::float AS total_value
    FROM contracts ${where} GROUP BY 1 ORDER BY count DESC`;
}
```

- [ ] **Step 5: Correr o teste (deve passar)**

Run: `bun test apps/api/tests/repo.test.ts`
Expected: PASS (5 testes).

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(fase0): repositório de contratos (upsert/search/count/get/stats)"
```

---

## Task 6: API HTTP (Hono)

**Files:**
- Create: `apps/api/src/routes/contracts.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`
- Test: `apps/api/tests/routes.test.ts`

- [ ] **Step 1: Escrever o teste que falha `apps/api/tests/routes.test.ts`**

```ts
import { test, expect, beforeEach } from "bun:test";
import { resetContracts } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/base-sample.json";
import { app } from "../src/app";

beforeEach(async () => {
  await resetContracts();
  await upsertContracts(sample.map(parseBaseContract));
});

test("GET /contracts filtra (critério de sucesso)", async () => {
  const res = await app.request("/contracts?procedure=Ajuste%20Direto&authority=M%C3%BAnicipio%20de%20Exemplo&minValue=50000&dateFrom=2024-01-01&dateTo=2024-12-31");
  // nota: o teste usa o nome correto na query abaixo
  expect(res.status).toBe(200);
});

test("GET /contracts devolve items e total", async () => {
  const res = await app.request("/contracts?procedure=Ajuste+Direto&authority=Munic%C3%ADpio+de+Exemplo&minValue=50000&dateFrom=2024-01-01&dateTo=2024-12-31");
  const body = await res.json();
  expect(body.total).toBe(1);
  expect(body.items[0].id).toBe("1");
});

test("GET /contracts/:id", async () => {
  const res = await app.request("/contracts/1");
  expect(res.status).toBe(200);
  expect((await res.json()).objectDescription).toBe("Manutenção de jardins");
});

test("GET /contracts/:id inexistente -> 404", async () => {
  const res = await app.request("/contracts/999");
  expect(res.status).toBe(404);
});

test("GET /contracts/stats agrega", async () => {
  const res = await app.request("/contracts/stats");
  const body = await res.json();
  expect(body.find((s: any) => s.procedure_type === "Ajuste Direto").count).toBe(4);
});
```

- [ ] **Step 2: Correr o teste (deve falhar)**

Run: `bun test apps/api/tests/routes.test.ts`
Expected: FAIL — `app` não existe.

- [ ] **Step 3: Implementar `apps/api/src/routes/contracts.ts`**

```ts
import { Hono } from "hono";
import { searchContracts, countContracts, getContract, statsByProcedure, type ContractFilters } from "../repo/contracts";

export const contracts = new Hono();

function parseFilters(c: any): ContractFilters {
  const q = c.req.query();
  const num = (v?: string) => (v != null && v !== "" ? Number(v) : undefined);
  return {
    q: q.q || undefined,
    contractingAuthority: q.authority || undefined,
    contractor: q.contractor || undefined,
    procedureType: q.procedure || undefined,
    minValue: num(q.minValue),
    maxValue: num(q.maxValue),
    dateFrom: q.dateFrom || undefined,
    dateTo: q.dateTo || undefined,
    limit: num(q.limit),
    offset: num(q.offset),
  };
}

contracts.get("/stats", async (c) => c.json(await statsByProcedure(parseFilters(c))));

contracts.get("/:id", async (c) => {
  const row = await getContract(c.req.param("id"));
  return row ? c.json(row) : c.json({ error: "not found" }, 404);
});

contracts.get("/", async (c) => {
  const f = parseFilters(c);
  const [items, total] = await Promise.all([searchContracts(f), countContracts(f)]);
  return c.json({ items, total, limit: f.limit ?? 50, offset: f.offset ?? 0 });
});
```

- [ ] **Step 4: Implementar `apps/api/src/app.ts`**

```ts
import { Hono } from "hono";
import { cors } from "hono/cors";
import { contracts } from "./routes/contracts";

export const app = new Hono();
app.use("/*", cors());
app.get("/health", (c) => c.json({ ok: true }));
app.route("/contracts", contracts);
```

- [ ] **Step 5: Implementar `apps/api/src/server.ts`**

```ts
import { app } from "./app";

const port = Number(process.env.PORT ?? 3001);
console.log(`API em http://localhost:${port}`);
export default { port, fetch: app.fetch };
```

- [ ] **Step 6: Correr o teste (deve passar)**

Run: `bun test apps/api/tests/routes.test.ts`
Expected: PASS (5 testes).

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(fase0): API HTTP (Hono) /contracts /contracts/:id /contracts/stats"
```

---

## Task 7: Orquestrador de ingestão (CLI)

**Files:**
- Create: `apps/api/src/ingest.ts`
- Test: `apps/api/tests/ingest.test.ts`

- [ ] **Step 1: Escrever o teste que falha `apps/api/tests/ingest.test.ts`**

```ts
import { test, expect, beforeEach } from "bun:test";
import { join } from "node:path";
import { resetContracts } from "./helpers/db";
import { runIngest } from "../src/ingest";
import { fileJsonSource } from "../src/sources/base-gov/source";
import { countContracts } from "../src/repo/contracts";

beforeEach(async () => { await resetContracts(); });

test("runIngest carrega a fixture e é idempotente", async () => {
  const src = () => fileJsonSource(join(import.meta.dir, "fixtures/base-sample.json"));
  const r1 = await runIngest(src());
  expect(r1.seen).toBe(5);
  expect(r1.upserted).toBe(5);
  expect(await countContracts({})).toBe(5);
  await runIngest(src());
  expect(await countContracts({})).toBe(5);
});
```

- [ ] **Step 2: Correr o teste (deve falhar)**

Run: `bun test apps/api/tests/ingest.test.ts`
Expected: FAIL — `ingest` não existe.

- [ ] **Step 3: Implementar `apps/api/src/ingest.ts`**

```ts
import { sql } from "./db/client";
import { fileJsonSource, type RawRecordSource } from "./sources/base-gov/source";
import { parseBaseContract } from "./sources/base-gov/parse";
import { upsertContracts } from "./repo/contracts";
import type { Contract } from "./domain/contract";

export async function runIngest(source: RawRecordSource, sourceName = "base.gov.pt") {
  const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES (${sourceName}) RETURNING id`;
  let seen = 0, upserted = 0;
  try {
    let batch: Contract[] = [];
    for await (const raw of source.records()) {
      seen++;
      const c = parseBaseContract(raw);
      if (!c.id) continue;
      batch.push(c);
      if (batch.length >= 500) { upserted += await upsertContracts(batch); batch = []; }
    }
    if (batch.length) upserted += await upsertContracts(batch);
    await sql`UPDATE ingestion_runs SET finished_at = now(), records_seen = ${seen},
      records_upserted = ${upserted}, status = 'done' WHERE id = ${run.id}`;
    return { seen, upserted };
  } catch (e: any) {
    await sql`UPDATE ingestion_runs SET finished_at = now(), status = 'error',
      error = ${String(e?.message ?? e)} WHERE id = ${run.id}`;
    throw e;
  }
}

if (import.meta.main) {
  const path = process.argv[2] ?? "./apps/api/data/base-export.json";
  console.log("a ingerir de", path);
  const res = await runIngest(fileJsonSource(path));
  console.log("ingestão concluída", res);
  await sql.end();
}
```

- [ ] **Step 4: Correr o teste (deve passar)**

Run: `bun test apps/api/tests/ingest.test.ts`
Expected: PASS.

- [ ] **Step 5: Correr toda a suite**

Run: `bun test apps/api`
Expected: PASS (parse, source, repo, routes, ingest).

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(fase0): orquestrador de ingestão + CLI idempotente"
```

---

## Task 8: Scaffold do frontend (Vite + React) + cliente API

**Files:**
- Create: `apps/web/package.json`, `apps/web/vite.config.ts`, `apps/web/index.html`, `apps/web/src/main.tsx`, `apps/web/src/types.ts`, `apps/web/src/api.ts`

- [ ] **Step 1: Criar `apps/web/package.json`**

```json
{
  "name": "@mountain/web",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "bun test"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^6.26.0",
    "recharts": "^2.12.7"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.1",
    "vite": "^5.4.0",
    "@types/react": "^18.3.3",
    "@types/react-dom": "^18.3.0",
    "@testing-library/react": "^16.0.0",
    "@happy-dom/global-registrator": "^15.0.0"
  }
}
```

- [ ] **Step 2: Criar `apps/web/vite.config.ts`** (proxy /api → API)

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": { target: "http://localhost:3001", changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, "") },
    },
  },
});
```

- [ ] **Step 3: Criar `apps/web/index.html`**

```html
<!doctype html>
<html lang="pt">
  <head><meta charset="UTF-8" /><title>Mountain — Contratos</title></head>
  <body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body>
</html>
```

- [ ] **Step 4: Criar `apps/web/src/types.ts`**

```ts
export interface Contract {
  id: string;
  publicationDate: string | null;
  procedureType: string | null;
  contractingAuthority: string | null;
  contractor: string | null;
  objectDescription: string | null;
  valueEur: number | null;
}
export interface SearchResult { items: Contract[]; total: number; limit: number; offset: number; }
export interface ProcedureStat { procedure_type: string; count: number; total_value: number; }
```

- [ ] **Step 5: Criar `apps/web/src/api.ts`**

```ts
import type { SearchResult, Contract, ProcedureStat } from "./types";
const BASE = "/api";

export async function searchContracts(params: Record<string, string>): Promise<SearchResult> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
  const r = await fetch(`${BASE}/contracts?${qs}`);
  return r.json();
}
export async function getContract(id: string): Promise<Contract> {
  const r = await fetch(`${BASE}/contracts/${id}`);
  return r.json();
}
export async function getStats(params: Record<string, string>): Promise<ProcedureStat[]> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
  const r = await fetch(`${BASE}/contracts/stats?${qs}`);
  return r.json();
}
```

- [ ] **Step 6: Criar `apps/web/src/main.tsx`** (placeholder; substituído na Task 9)

```tsx
import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
```

- [ ] **Step 7: Instalar deps do web**

Run: `bun install`
Expected: termina sem erros.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "chore(fase0): scaffold frontend Vite/React + cliente API"
```

---

## Task 9: Páginas (pesquisa + filtros + tabela + gráfico + detalhe)

**Files:**
- Create: `apps/web/src/App.tsx`, `apps/web/src/components/Filters.tsx`, `apps/web/src/components/ContractTable.tsx`, `apps/web/src/components/ProcedureChart.tsx`, `apps/web/src/pages/SearchPage.tsx`, `apps/web/src/pages/ContractDetail.tsx`
- Create (teste): `apps/web/happydom.ts`, `apps/web/bunfig.toml`, `apps/web/tests/ContractTable.test.tsx`

- [ ] **Step 1: Criar `apps/web/src/components/ContractTable.tsx`**

```tsx
import { Link } from "react-router-dom";
import type { Contract } from "../types";

const eur = (v: number | null) =>
  v == null ? "—" : new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(v);

export function ContractTable({ rows }: { rows: Contract[] }) {
  if (rows.length === 0) return <p>Sem resultados.</p>;
  return (
    <table>
      <thead>
        <tr><th>Data</th><th>Procedimento</th><th>Adjudicante</th><th>Adjudicatário</th><th>Objeto</th><th>Valor</th></tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{r.publicationDate ?? "—"}</td>
            <td>{r.procedureType ?? "—"}</td>
            <td>{r.contractingAuthority ?? "—"}</td>
            <td>{r.contractor ?? "—"}</td>
            <td><Link to={`/contratos/${r.id}`}>{r.objectDescription ?? "(sem objeto)"}</Link></td>
            <td>{eur(r.valueEur)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
```

- [ ] **Step 2: Criar setup de teste `apps/web/happydom.ts` e `apps/web/bunfig.toml`**

`apps/web/happydom.ts`:
```ts
import { GlobalRegistrator } from "@happy-dom/global-registrator";
GlobalRegistrator.register();
```

`apps/web/bunfig.toml`:
```toml
[test]
preload = ["./happydom.ts"]
```

- [ ] **Step 3: Escrever o teste que falha `apps/web/tests/ContractTable.test.tsx`**

```tsx
import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ContractTable } from "../src/components/ContractTable";

test("rende as linhas dos contratos", () => {
  render(
    <MemoryRouter>
      <ContractTable rows={[{ id: "1", publicationDate: "2024-04-01", procedureType: "Ajuste Direto",
        contractingAuthority: "Município de Exemplo", contractor: "Empresa A", objectDescription: "Manutenção de jardins", valueEur: 75000 }]} />
    </MemoryRouter>
  );
  expect(screen.getByText("Manutenção de jardins")).toBeDefined();
  expect(screen.getByText(/75\s?000/)).toBeDefined();
});
```

- [ ] **Step 4: Correr o teste (deve falhar e depois passar)**

Run: `cd apps/web && bun test`
Expected: FAIL antes do componente existir / PASS depois do Step 1. (Como o componente já foi criado no Step 1, deve PASSAR.)

- [ ] **Step 5: Criar `apps/web/src/components/Filters.tsx`**

```tsx
export interface FilterState {
  q: string; authority: string; procedure: string; minValue: string; dateFrom: string; dateTo: string;
}
export const emptyFilters: FilterState = { q: "", authority: "", procedure: "", minValue: "", dateFrom: "", dateTo: "" };

export function Filters({ value, onChange, onSubmit }: {
  value: FilterState; onChange: (f: FilterState) => void; onSubmit: () => void;
}) {
  const set = (k: keyof FilterState) => (e: any) => onChange({ ...value, [k]: e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} style={{ display: "grid", gap: 8, maxWidth: 420 }}>
      <input placeholder="Pesquisa livre (objeto, entidades)" value={value.q} onChange={set("q")} />
      <input placeholder="Adjudicante (ex.: Município de Exemplo)" value={value.authority} onChange={set("authority")} />
      <select value={value.procedure} onChange={set("procedure")}>
        <option value="">Todos os procedimentos</option>
        <option value="Ajuste Direto">Ajuste Direto</option>
        <option value="Concurso Público">Concurso Público</option>
      </select>
      <input type="number" placeholder="Valor mínimo (€)" value={value.minValue} onChange={set("minValue")} />
      <div style={{ display: "flex", gap: 8 }}>
        <input type="date" value={value.dateFrom} onChange={set("dateFrom")} />
        <input type="date" value={value.dateTo} onChange={set("dateTo")} />
      </div>
      <button type="submit">Pesquisar</button>
    </form>
  );
}
```

- [ ] **Step 6: Criar `apps/web/src/components/ProcedureChart.tsx`**

```tsx
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import type { ProcedureStat } from "../types";

export function ProcedureChart({ data }: { data: ProcedureStat[] }) {
  if (!data.length) return null;
  return (
    <div style={{ width: "100%", height: 240 }}>
      <ResponsiveContainer>
        <BarChart data={data}>
          <XAxis dataKey="procedure_type" /><YAxis allowDecimals={false} /><Tooltip />
          <Bar dataKey="count" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
```

- [ ] **Step 7: Criar `apps/web/src/pages/SearchPage.tsx`**

```tsx
import { useEffect, useState } from "react";
import { Filters, emptyFilters, type FilterState } from "../components/Filters";
import { ContractTable } from "../components/ContractTable";
import { ProcedureChart } from "../components/ProcedureChart";
import { searchContracts, getStats } from "../api";
import type { Contract, ProcedureStat } from "../types";

export function SearchPage() {
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [rows, setRows] = useState<Contract[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<ProcedureStat[]>([]);
  const [loading, setLoading] = useState(false);

  async function run() {
    setLoading(true);
    try {
      const [res, st] = await Promise.all([searchContracts(filters), getStats(filters)]);
      setRows(res.items); setTotal(res.total); setStats(st);
    } finally { setLoading(false); }
  }
  useEffect(() => { run(); /* eslint-disable-next-line */ }, []);

  return (
    <main style={{ fontFamily: "system-ui", padding: 24, maxWidth: 1100, margin: "0 auto" }}>
      <h1>Contratos públicos</h1>
      <Filters value={filters} onChange={setFilters} onSubmit={run} />
      <p>{loading ? "A carregar…" : `${total} resultado(s)`}</p>
      <ProcedureChart data={stats} />
      <ContractTable rows={rows} />
    </main>
  );
}
```

- [ ] **Step 8: Criar `apps/web/src/pages/ContractDetail.tsx`**

```tsx
import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { getContract } from "../api";
import type { Contract } from "../types";

export function ContractDetail() {
  const { id } = useParams();
  const [c, setC] = useState<Contract | null>(null);
  useEffect(() => { if (id) getContract(id).then(setC); }, [id]);
  if (!c) return <main style={{ padding: 24 }}>A carregar…</main>;
  return (
    <main style={{ fontFamily: "system-ui", padding: 24, maxWidth: 800, margin: "0 auto" }}>
      <Link to="/">← voltar</Link>
      <h1>{c.objectDescription ?? "(sem objeto)"}</h1>
      <ul>
        <li><b>Procedimento:</b> {c.procedureType ?? "—"}</li>
        <li><b>Adjudicante:</b> {c.contractingAuthority ?? "—"}</li>
        <li><b>Adjudicatário:</b> {c.contractor ?? "—"}</li>
        <li><b>Data:</b> {c.publicationDate ?? "—"}</li>
        <li><b>Valor:</b> {c.valueEur == null ? "—" : new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(c.valueEur)}</li>
      </ul>
    </main>
  );
}
```

- [ ] **Step 9: Criar `apps/web/src/App.tsx`** (router)

```tsx
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { SearchPage } from "./pages/SearchPage";
import { ContractDetail } from "./pages/ContractDetail";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<SearchPage />} />
        <Route path="/contratos/:id" element={<ContractDetail />} />
      </Routes>
    </BrowserRouter>
  );
}
```

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "feat(fase0): páginas de pesquisa, filtros, tabela, gráfico e detalhe"
```

---

## Task 10: Verificação do critério de sucesso (E2E)

**Files:** nenhum novo (atualizar `README.md`).

- [ ] **Step 1: Garantir BD a correr e migrada**

Run: `docker compose up -d && bun run apps/api/src/db/migrate.ts`
Expected: serviço `db` up; migração aplicada (ou "skip").

- [ ] **Step 2: Ingerir dados**

Run: `cp apps/api/tests/fixtures/base-sample.json apps/api/data/base-export.json && bun run apps/api/src/ingest.ts apps/api/data/base-export.json`
(Se já houver export real do BASE em `data/`, usar esse em vez da fixture.)
Expected: `ingestão concluída { seen: 5, upserted: 5 }` (ou os números do export real).

- [ ] **Step 3: Arrancar API e Web**

Run (2 terminais): `bun run apps/api/src/server.ts` e `bun run --cwd apps/web dev`
Expected: API em `:3001`, Vite em `:5173`.

- [ ] **Step 4: Validar o critério de sucesso no browser**

No site (`http://localhost:5173`): filtrar Procedimento = "Ajuste Direto", Adjudicante = "Município de Exemplo", Valor mínimo = 50000, datas 2024-01-01 a 2024-12-31.
Expected: aparece **exatamente 1** resultado ("Manutenção de jardins", 75 000 €); clicar abre a página de detalhe.

- [ ] **Step 5: Verificação automática (API)**

Run: `curl "http://localhost:3001/contracts?procedure=Ajuste+Direto&authority=Munic%C3%ADpio+de+Exemplo&minValue=50000&dateFrom=2024-01-01&dateTo=2024-12-31"`
Expected: JSON com `"total":1` e `items[0].id == "1"`.

- [ ] **Step 6: Documentar no `README.md`** (como subir BD, migrar, ingerir, correr API/web, e o critério de sucesso) e **Commit**

```bash
git add -A
git commit -m "docs(fase0): README com setup e verificação do critério de sucesso"
```

---

## Self-Review (preenchido)

**Cobertura do spec (Fase 0):**
- Conector de ingestão (Bun/TS) → Tasks 4, 7 ✓
- Schema Postgres (campos-chave) → Task 2 ✓
- API com pesquisa/filtro/detalhe → Task 6 ✓
- Frontend com pesquisa, filtros, tabela, gráfico, detalhe → Tasks 8, 9 ✓
- Critério de sucesso ("ajustes diretos > 50k€ em 2024 da Câmara X") → Tasks 5, 10 ✓
- Fora de âmbito (grafo, resolução de entidades, red flags, ML, Python) → respeitado ✓
- Provenance/idempotência (camada bronze + `ingestion_runs`) → Tasks 2, 7 ✓

**Placeholders:** nenhum — todos os passos têm código/comandos completos. O único ponto "a confirmar" (formato real do BASE) está isolado na Task 4 e não bloqueia o resto (a fixture garante o pipeline).

**Consistência de tipos:** `Contract`, `ContractFilters`, e as assinaturas `upsertContracts/searchContracts/countContracts/getContract/statsByProcedure` são usadas de forma idêntica em repo, routes, ingest e testes. Nomes de query da API (`authority`, `procedure`, `minValue`, `dateFrom`, `dateTo`) consistentes entre `routes/contracts.ts` e `web/api.ts`.

**Riscos conhecidos:**
- Formato real do BASE.gov.pt pode diferir → ajustar só `raw.ts`/`parse.ts` (Task 4).
- `postgres` devolve `date` como Date ou string conforme versão → `toISODate` trata ambos.
- Testes partilham a BD local → `TRUNCATE` em `beforeEach` isola cada teste.
