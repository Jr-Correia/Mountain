# Fase 1 · Plano A — Fundação: arquivo cru (`source_files` + `archiveRaw`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar a infraestrutura transversal de arquivo de artefactos crus, para que todas as fontes da Fase 1 guardem o que descarregam e a plataforma fique independente de terceiros.

**Architecture:** Uma migração nova (`021_source_files.sql`) cria a tabela `source_files`. Um repositório novo (`repo/source-files.ts`) expõe uma função pura de cálculo de caminho (`sourceFilePath`), uma função de registo em DB (`recordSourceFile`) e um helper `archiveRaw` que escreve os bytes para disco (`data/raw/<source>/<YYYY-MM-DD>/<ficheiro>`), calcula o sha256 e regista a linha. Os conectores das fontes seguintes chamam `archiveRaw` antes de fazer parse.

**Tech Stack:** Bun + TypeScript, PostgreSQL (postgres.js via `src/db/client.ts`), `bun:test`, `node:crypto`, `node:fs/promises`.

---

### Task A1: Migração da tabela `source_files`

**Files:**
- Create: `apps/api/migrations/021_source_files.sql`

- [ ] **Step 1: Escrever a migração**

```sql
-- Arquivo dos artefactos crus descarregados de cada fonte (dump/CSV/JSON/HTML).
-- Garante independência de terceiros: podemos re-processar localmente sem voltar à fonte.
CREATE TABLE IF NOT EXISTS source_files (
  id          bigserial PRIMARY KEY,
  source      text NOT NULL,            -- "DRE" | "transparencia" | "fundos-eu" | ...
  kind        text NOT NULL,            -- "dump-sqlite" | "csv" | "html" | "json"
  url         text,                     -- origem (quando aplicável)
  fetched_at  timestamptz NOT NULL DEFAULT now(),
  path        text NOT NULL,            -- caminho relativo onde ficou gravado
  sha256      text,                     -- hash do conteúdo (dedupe/integridade)
  bytes       bigint,                   -- tamanho
  meta        jsonb                     -- contexto livre (ex. { datasetSlug, resourceId })
);
CREATE INDEX IF NOT EXISTS idx_source_files_source ON source_files (source, fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_source_files_sha    ON source_files (sha256);
```

- [ ] **Step 2: Aplicar a migração**

Run: `bun run db:migrate`
Expected: imprime `applied 021_source_files.sql` (e `skip` nas anteriores).

- [ ] **Step 3: Commit**

```bash
git add apps/api/migrations/021_source_files.sql
git commit -m "feat(db): tabela source_files para arquivo cru de fontes"
```

---

### Task A2: Função pura `sourceFilePath`

**Files:**
- Create: `apps/api/src/repo/source-files.ts`
- Test: `apps/api/tests/source-files.test.ts`

- [ ] **Step 1: Escrever o teste a falhar**

```ts
import { describe, expect, it } from "bun:test";
import { sourceFilePath } from "../src/repo/source-files";

describe("sourceFilePath", () => {
  const now = new Date("2026-06-04T10:00:00Z");

  it("usa data/raw/<source>/<YYYY-MM-DD>/<ficheiro>", () => {
    const p = sourceFilePath("DRE", "dump.sqlite", now);
    expect(p).toBe("data/raw/DRE/2026-06-04/dump.sqlite");
  });

  it("normaliza o source para slug seguro (minúsculas, sem espaços)", () => {
    const p = sourceFilePath("Fundos EU", "prr.csv", now);
    expect(p).toBe("data/raw/fundos-eu/2026-06-04/prr.csv");
  });

  it("sanitiza o nome do ficheiro removendo separadores de caminho", () => {
    const p = sourceFilePath("DRE", "../../etc/passwd", now);
    expect(p).toBe("data/raw/DRE/2026-06-04/etcpasswd");
  });
});
```

- [ ] **Step 2: Correr o teste e confirmar que falha**

Run: `bun test apps/api/tests/source-files.test.ts`
Expected: FAIL com "export 'sourceFilePath' not found" (ou módulo inexistente).

- [ ] **Step 3: Implementar `sourceFilePath`**

```ts
import { sql } from "../db/client";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const RAW_BASE = process.env.RAW_DIR ?? "data/raw";

/** slug seguro para nome de pasta: minúsculas, espaços→'-', só [a-z0-9-]. */
function slug(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
}

/** nome de ficheiro sem separadores de caminho nem '..'. */
function safeName(name: string): string {
  return name.replace(/[\/\\]/g, "").replace(/\.\.+/g, "");
}

/** Caminho relativo determinístico onde um artefacto cru é gravado. Puro. */
export function sourceFilePath(source: string, fileName: string, now: Date): string {
  const day = now.toISOString().slice(0, 10); // YYYY-MM-DD
  return [RAW_BASE, slug(source), day, safeName(fileName)].join("/");
}
```

> Nota: `safeName("../../etc/passwd")` → remove `/` e `\` e colapsa `..` → `etcpasswd`.

- [ ] **Step 4: Correr o teste e confirmar que passa**

Run: `bun test apps/api/tests/source-files.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/repo/source-files.ts apps/api/tests/source-files.test.ts
git commit -m "feat(repo): sourceFilePath puro para caminho de arquivo cru"
```

---

### Task A3: Registo em DB (`recordSourceFile` + `listSourceFiles`)

**Files:**
- Modify: `apps/api/src/repo/source-files.ts`
- Modify: `apps/api/tests/helpers/db.ts`
- Modify: `apps/api/tests/source-files.test.ts`

- [ ] **Step 1: Adicionar helper de reset aos testes**

Em `apps/api/tests/helpers/db.ts`, acrescentar:

```ts
export async function resetSourceFiles() {
  await sql`TRUNCATE source_files RESTART IDENTITY`;
}
```

- [ ] **Step 2: Escrever o teste a falhar**

Acrescentar a `apps/api/tests/source-files.test.ts`:

```ts
import { test, expect, beforeEach } from "bun:test";
import { recordSourceFile, listSourceFiles } from "../src/repo/source-files";
import { resetSourceFiles } from "./helpers/db";

beforeEach(async () => {
  await resetSourceFiles();
});

test("recordSourceFile insere e listSourceFiles devolve por fonte", async () => {
  await recordSourceFile({
    source: "DRE", kind: "dump-sqlite", url: "https://dre.tretas.org/dump.sqlite",
    path: "data/raw/dre/2026-06-04/dump.sqlite", sha256: "abc123", bytes: 1234,
    meta: { note: "teste" },
  });
  const rows = await listSourceFiles("DRE");
  expect(rows.length).toBe(1);
  expect(rows[0].path).toBe("data/raw/dre/2026-06-04/dump.sqlite");
  expect(rows[0].sha256).toBe("abc123");
  expect(Number(rows[0].bytes)).toBe(1234);
});
```

- [ ] **Step 3: Correr e confirmar que falha**

Run: `bun test apps/api/tests/source-files.test.ts`
Expected: FAIL com "recordSourceFile is not a function".

- [ ] **Step 4: Implementar `recordSourceFile` e `listSourceFiles`**

Acrescentar a `apps/api/src/repo/source-files.ts`:

```ts
export interface SourceFileRow {
  source: string;
  kind: string;
  url?: string | null;
  path: string;
  sha256?: string | null;
  bytes?: number | null;
  meta?: Record<string, unknown> | null;
}

/** Regista uma linha de arquivo cru. Devolve o id inserido. */
export async function recordSourceFile(r: SourceFileRow): Promise<number> {
  const [row] = await sql`
    INSERT INTO source_files ${sql({
      source: r.source, kind: r.kind, url: r.url ?? null, path: r.path,
      sha256: r.sha256 ?? null, bytes: r.bytes ?? null,
      meta: r.meta != null ? sql.json(r.meta as any) : null,
    })}
    RETURNING id`;
  return Number(row.id);
}

/** Artefactos arquivados de uma fonte, do mais recente para o mais antigo. */
export async function listSourceFiles(source: string) {
  return sql`
    SELECT id, source, kind, url, fetched_at, path, sha256, bytes, meta
    FROM source_files WHERE source = ${source} ORDER BY fetched_at DESC, id DESC`;
}
```

- [ ] **Step 5: Correr e confirmar que passa**

Run: `bun test apps/api/tests/source-files.test.ts`
Expected: PASS (4 testes no total).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/repo/source-files.ts apps/api/tests/source-files.test.ts apps/api/tests/helpers/db.ts
git commit -m "feat(repo): recordSourceFile + listSourceFiles"
```

---

### Task A4: Helper `archiveRaw` (escreve disco + regista)

**Files:**
- Modify: `apps/api/src/repo/source-files.ts`
- Modify: `apps/api/tests/source-files.test.ts`

- [ ] **Step 1: Escrever o teste a falhar**

Acrescentar a `apps/api/tests/source-files.test.ts`:

```ts
import { archiveRaw } from "../src/repo/source-files";
import { readFile, rm } from "node:fs/promises";

test("archiveRaw escreve o ficheiro, calcula sha256 e regista a linha", async () => {
  await resetSourceFiles();
  const bytes = Buffer.from("conteúdo cru de teste", "utf8");
  const now = new Date("2026-06-04T10:00:00Z");

  const { id, path, sha256 } = await archiveRaw(
    { source: "teste", kind: "txt", url: "https://exemplo.pt/x.txt", fileName: "x.txt" },
    bytes,
    now,
  );

  // ficheiro existe e tem o conteúdo
  expect(path).toBe("data/raw/teste/2026-06-04/x.txt");
  expect((await readFile(path)).toString("utf8")).toBe("conteúdo cru de teste");

  // linha registada
  const rows = await listSourceFiles("teste");
  expect(rows.length).toBe(1);
  expect(rows[0].id).toBe(id);
  expect(rows[0].sha256).toBe(sha256);
  expect(Number(rows[0].bytes)).toBe(bytes.length);

  await rm("data/raw/teste", { recursive: true, force: true });
});
```

- [ ] **Step 2: Correr e confirmar que falha**

Run: `bun test apps/api/tests/source-files.test.ts`
Expected: FAIL com "archiveRaw is not a function".

- [ ] **Step 3: Implementar `archiveRaw`**

Acrescentar a `apps/api/src/repo/source-files.ts`:

```ts
export interface ArchiveInput {
  source: string;
  kind: string;
  fileName: string;
  url?: string | null;
  meta?: Record<string, unknown> | null;
}

/**
 * Grava `bytes` em data/raw/<source>/<dia>/<fileName>, calcula sha256 e regista
 * a linha em source_files. Devolve { id, path, sha256 }.
 */
export async function archiveRaw(
  input: ArchiveInput,
  bytes: Buffer | Uint8Array,
  now: Date = new Date(),
): Promise<{ id: number; path: string; sha256: string }> {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const path = sourceFilePath(input.source, input.fileName, now);
  const sha256 = createHash("sha256").update(buf).digest("hex");

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, buf);

  const id = await recordSourceFile({
    source: input.source, kind: input.kind, url: input.url ?? null,
    path, sha256, bytes: buf.length, meta: input.meta ?? null,
  });
  return { id, path, sha256 };
}
```

- [ ] **Step 4: Correr e confirmar que passa**

Run: `bun test apps/api/tests/source-files.test.ts`
Expected: PASS (5 testes no total).

- [ ] **Step 5: Garantir que o disco cru não vai para o git**

Em `.gitignore` (raiz do repo), acrescentar a linha `data/raw/` se ainda não existir.

Run: `bun test apps/api` (suite completa — confirmar que nada partiu)
Expected: PASS (continua acima dos 449 testes existentes + os novos).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/repo/source-files.ts apps/api/tests/source-files.test.ts .gitignore
git commit -m "feat(repo): archiveRaw — grava artefacto cru em disco e regista em source_files"
```

---

### Task A5: Atualizar o catálogo de dados

**Files:**
- Modify: `docs/data-catalog.md`

- [ ] **Step 1: Promover `source_files` de "planeada" a tabela existente**

Em `docs/data-catalog.md`, mover `source_files` da secção 4 (Tabelas planeadas) para a secção 2 (Tabelas de ingestão / operacionais), com a linhagem real (helper `archiveRaw`), e acrescentar uma entrada no Changelog (secção 7) datada de hoje: "source_files implementada (migração 021) + archiveRaw".

- [ ] **Step 2: Commit**

```bash
git add docs/data-catalog.md
git commit -m "docs(catalog): source_files implementada"
```

---

## Self-Review

- **Cobertura do spec (secção 3 + 5.1):** `source_files` (migração A1) + `archiveRaw`/snapshot (A4) ✔; catálogo atualizado (A5) ✔.
- **Placeholders:** nenhum — todos os passos têm código/SQL/comando concreto.
- **Consistência de tipos:** `sourceFilePath(source, fileName, now)` usado igual em A2 e A4; `recordSourceFile(SourceFileRow)` e `listSourceFiles(source)` coerentes entre A3 e A4; `archiveRaw(ArchiveInput, bytes, now?)` devolve `{id, path, sha256}` usado no teste A4.
- **Padrões do codebase:** `sql({...})` para insert e `sql.json(...)` para jsonb seguem `repo/indicators.ts`; testes seguem `bun:test` + helper `tests/helpers/db.ts` (padrão de `repo.test.ts`).
