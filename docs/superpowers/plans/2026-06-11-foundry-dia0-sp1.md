# Mountain Foundry — DIA-0 + SP1 (tracer bullet) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Nota de execução:** este plano é executado inline pelo mesmo agente que o escreveu, na mesma sessão, imediatamente a seguir — por isso documenta por extenso os contratos, SQL e algoritmos delicados (keyset, gerações de cache, validação de boot), e por estrutura os passos repetitivos (páginas web), evitando duplicar ~2k linhas que vivem nos commits.

**Goal:** Fase DIA-0 (índices + `runReadOnly` com bind params + cache geracional) e SP1 do Foundry: ontologia declarativa (Entidade/Contrato/Município), API genérica (`/ontology`, `/objects/*`) e explorer mínimo — *done* demonstrável: navegar Município→contratos→entidade no browser em <1s por página.

**Architecture:** ontologia em código (`apps/api/src/ontology/`) com resolvers SQL parametrizados sobre as tabelas existentes; validação de boot (schema+índices+volumetria); counts nunca live (precomputed/MV); keyset pagination; rotas Hono `cached()` com namespace `obj` geracional; web genérica `/objetos/:type` + `/objeto/:type/:id`.

**Tech Stack:** Bun + TS, postgres.js (PG16), Hono, React, `bun:test` (DB `mountain_test` automática).

**Spec pai:** [2026-06-11-mountain-foundry-arquitetura.md](../specs/2026-06-11-mountain-foundry-arquitetura.md) (§4 dia-0, §5 ontologia, §6 API, §9 ordem).

---

## File Structure

| Ficheiro | Responsabilidade |
|---|---|
| `apps/api/migrations/060_foundry_indexes.sql` (criar) | Índices dia-0 (NIFs, cpv, tipo, contractor, geocod+data DESC NULLS LAST, pubdate DESC NULLS LAST) |
| `apps/api/src/ask/sql/execute.ts` (modificar) | `runReadOnly(client, query, params?, opts?)` — bind params + EXPLAIN-gate (GENERIC_PLAN quando há params) + maxCost opcional |
| `apps/api/src/cache.ts` (modificar) | `SET..EX` atómico; `cachedNs()` geracional (invalidação O(1) sem KEYS*); cap LRU no fallback memória |
| `apps/api/src/ontology/types.ts` (criar) | `PropDef`, `ObjectTypeDef`, `LinkTypeDef`, `Filter`, `CountStrategy` |
| `apps/api/src/ontology/registry.ts` (criar) | Registo tipos+links; `getOntology()` singleton; `ontologyVersion` (hash) |
| `apps/api/src/ontology/objects/{entidade,contrato,municipio}.ts` (criar) | Declarações dos 3 tipos |
| `apps/api/src/ontology/links.ts` (criar) | 3 links 1:N (adjudicou, forneceu, localizado-em) |
| `apps/api/src/ontology/validate.ts` (criar) | Boot: information_schema + pg_indexes + reltuples + pg_matviews → problems[] + estados |
| `apps/api/src/ontology/db.ts` (criar) | Pool dedicado `sqlObjects` (max 4) |
| `apps/api/src/ontology/resolve.ts` (criar) | `listObjects`, `getObject`, `listLinked` (keyset, filtros allowlist, counts) |
| `apps/api/src/routes/{ontology,objects}.ts` (criar) + `app.ts`/`server.ts` (modificar) | Rotas + mount + validação no arranque |
| `apps/api/tests/{sql-execute-params,cache-ns,ontology-registry,ontology-validate,ontology-resolve,objects-routes}.test.ts` (criar) | TDD |
| `apps/web/src/{types,api}.ts` (modificar) · `pages/{ObjetosPage,ObjetoPage}.tsx` (criar) · `App.tsx`, `rail.ts`, `command-actions.ts` (modificar) | Explorer mínimo + ⌘K |
| `docs/data-catalog.md` (modificar) | Secção ontologia + correção 181,7M + nota performance |

---

## Contratos centrais (fonte de verdade para todas as tasks)

```ts
// ontology/types.ts
export type FilterOp = "eq" | "in" | "gte" | "lte" | "like";
export interface PropDef {
  name: string; col: string; type: "text" | "number" | "date" | "json";
  label: string; unit?: string;
  filter?: FilterOp[];            // allowlist de operadores (like só com trgm/FTS por trás)
  sortable?: boolean;             // ORDER BY permitido
}
export interface SearchClause { where: string; params: unknown[] }  // where usa '?' (renumerado pelo builder)
export interface ObjectTypeDef {
  id: string; label: string; labelPlural: string; icon?: string;
  table: string; pk: string;
  titleProp: string; subtitleProp?: string;
  props: PropDef[];               // explícitas — nunca SELECT *
  search?: (term: string) => SearchClause;
  defaultSort: { prop: string; dir: "asc" | "desc" };
  requiredIndexes?: string[];     // verificados em pg_indexes no boot
}
export type CountStrategy =
  | { kind: "precomputed"; col: string }                     // coluna no lado one (ex. entities.as_authority_count)
  | { kind: "mv"; sql: string }                              // SQL com $1 = chave do one (ex. SUM sobre mv_series_contracts_muni)
  | { kind: "none" };                                        // sem contagem (não renderiza número)
export interface LinkTypeDef {
  id: string; kind: "exato" | "derivado" | "provavel";
  oneType: string; oneKeyProp: string;                        // lado "um"   (entidade.nif | municipio.geocod)
  manyType: string; manyCol: string;                          // lado "muitos" (contracts.<col>)
  labelFromOne: string; labelFromMany: string;                // "Contratos adjudicados" | "Adjudicante"
  count: CountStrategy;                                       // contar many a partir de one
  buckets?: { sql: string };                                  // $1 = chave do one → [{year, n}] (só municipio v1)
  coverage?: string;                                          // nota honesta c/ denominador
  manyExtraWhere?: string;                                    // ex. "geocod <> ''"
  state?: "ativo" | "experimental" | "bloqueado";             // recalculado no boot por volumetria
}
export interface Filter { prop: string; op: FilterOp; value: string }
```

**Gramática de filtros (querystring):** `f.<prop>=v` (eq) · `f.<prop>.in=a,b,c` (cap 200) · `f.<prop>.gte=` / `.lte=` (só `number`/`date`) · `f.<prop>.like=` (só props com `like` no allowlist; servidor escapa `%_` e embrulha `%…%`). Filtro/op fora da allowlist → **400 com a lista de válidos**.

**Keyset (cursor = base64url de `[sortVal, pk]`), NULLS LAST nos dois sentidos; tie-break `pk ASC`:**
```
desc, sortVal≠null:  (col < ? OR (col = ? AND pk > ?) OR col IS NULL)
asc,  sortVal≠null:  (col > ? OR (col = ? AND pk > ?) OR col IS NULL)
ambos, sortVal=null: (col IS NULL AND pk > ?)
ORDER BY col {dir} NULLS LAST, pk ASC LIMIT {limit+1}   → nextCursor se vier limit+1
```

**Resposta `GET /objects/:type/:id`:**
```json
{ "object": { "type", "id", "title", "subtitle", "props": [{ "name","label","value","unit","type" }] },
  "links": [{ "id","kind","state","label","direction":"one→many|many→one","coverage",
              "count": 123|null, "buckets":[{"year","n"}]|null, "preview":[{"type","id","title"}]|null }] }
```
(toOne → `preview` com 1 ref; toMany → `count` e lista lazy via `/links/:linkId`.)

**Cache:** rotas usam `cachedNs("obj", key, 600, fn)`; `key` inclui `ontologyVersion` + hash canónico dos parâmetros (`Bun.hash(stableStringify(...))`). Invalidação: `nsInvalidate("obj")` (INCR geração) chamada em `cacheInvalidateAll()` — pós-ingestão tudo roda.

**Custos:** `runReadOnly(client, query, params, { maxCost })`; objetos usam `OBJ_MAX_PLAN_COST` (env, default 1.500.000) — plano acima → erro honesto 422 "consulta demasiado pesada (pede um filtro/ordenação indexados)".

---

### Task 1: Migração 060 — índices dia-0

**Files:** Create `apps/api/migrations/060_foundry_indexes.sql`

- [ ] **Step 1: escrever a migração** (completa):
```sql
-- DIA-0 Mountain Foundry: índices para a API genérica de objetos.
-- Counts/listas por NIF eram seq scans de 8,6-11,9s (medido, EXPLAIN ANALYZE na DB viva).
CREATE INDEX IF NOT EXISTS idx_contracts_contractor_nif
  ON contracts (contractor_nif) WHERE contractor_nif IS NOT NULL AND contractor_nif <> '';
CREATE INDEX IF NOT EXISTS idx_contracts_authority_nif
  ON contracts (contracting_authority_nif) WHERE contracting_authority_nif IS NOT NULL AND contracting_authority_nif <> '';
CREATE INDEX IF NOT EXISTS idx_contracts_cpv  ON contracts (cpv);
CREATE INDEX IF NOT EXISTS idx_contracts_type ON contracts (contract_type);
CREATE INDEX IF NOT EXISTS idx_contracts_contractor_name ON contracts (contractor);
-- Listas por município ordenadas por data (keyset): DESC NULLS LAST explícito —
-- lição idx_mvpair_total: btree ASC lido ao contrário dá NULLS FIRST e não casa.
CREATE INDEX IF NOT EXISTS idx_contracts_geocod_pubdate
  ON contracts (geocod, publication_date DESC NULLS LAST)
  WHERE geocod IS NOT NULL AND geocod <> '';
-- Lista global de contratos por data (default sort do tipo Contrato).
CREATE INDEX IF NOT EXISTS idx_contracts_pubdate_desc
  ON contracts (publication_date DESC NULLS LAST);
```
- [ ] **Step 2:** `bun run db:migrate` → `applied 060_foundry_indexes.sql` (demora: ~6 btrees sobre 2,17M — minutos, dentro de transação, aceitável local).
- [ ] **Step 3:** sanity: `EXPLAIN` de `SELECT count(*) FROM contracts WHERE contracting_authority_nif='…'` usa o índice.
- [ ] **Step 4:** commit `feat(foundry): indices dia-0 para a API de objetos (060)`.

### Task 2: `runReadOnly` com bind params (TDD)

**Files:** Modify `apps/api/src/ask/sql/execute.ts` · Create `apps/api/tests/sql-execute-params.test.ts`

- [ ] **Step 1: testes primeiro** — params devolvem valor (`SELECT $1::int`), string maliciosa fica literal (não interpolada), escrita rejeitada (READ ONLY), `maxCost` baixo rejeita query cara, retrocompat sem params.
- [ ] **Step 2: implementação** — assinatura `runReadOnly(client, query, params: unknown[] = [], opts: { maxCost?: number } = {})`; gate: sem params → `EXPLAIN (FORMAT JSON)`; com params → `EXPLAIN (FORMAT JSON, GENERIC_PLAN)` (PG16; evita bind no EXPLAIN); execução `tx.unsafe(query, params)`. `free-query.ts` continua a compilar sem alterações.
- [ ] **Step 3:** `bun test apps/api/tests/sql-execute-params.test.ts` verde → commit.

### Task 3: cache geracional + SET..EX + cap LRU (TDD)

**Files:** Modify `apps/api/src/cache.ts` · Create `apps/api/tests/cache-ns.test.ts`

- [ ] **Step 1: testes primeiro** (caminho memória — testes não têm REDIS_URL): `cachedNs` computa 1×; `nsInvalidate(ns)` força recompute só desse ns; `cacheInvalidateAll` também invalida ns; cap LRU (inserir >CAP entradas → primeiras despejadas).
- [ ] **Step 2: implementação**:
  - `cacheSet`: Redis `SET k v EX ttl` num só comando (`bunRedis.send("SET",[k,json,"EX",ttl])`).
  - Gerações: chave `mountain:cache:gen:<ns>` (INCR na invalidação; GET no acesso, default 0; espelho em memória p/ fallback). `cachedNs(ns,key,ttl,fn)` = `cached(\`${ns}:g${gen}:${key}\`,ttl,fn)`. Entradas velhas morrem por TTL — zero KEYS*.
  - `cacheInvalidateAll`: continua a apagar `PREFIX*` (apaga também `gen:*` → gerações resetam — semântica correta) e limpa espelhos.
  - Fallback memória: `MEM_CAP = 1000` entradas; ao exceder, apaga a mais antiga (ordem de inserção do Map).
- [ ] **Step 3:** suite cache verde → commit.

### Task 4: tipos + registry da ontologia (TDD)

**Files:** Create `ontology/types.ts`, `ontology/registry.ts` · Test `tests/ontology-registry.test.ts`

- [ ] Registry: `registerType/registerLink` (id duplicado → throw; link a referenciar tipo inexistente → throw; `oneKeyProp`/props de sort/filter têm de existir nas defs), `getType/listTypes/linksOf(typeId)`, `ontologyVersion()` = `Bun.hash(JSON.stringify(defs))` estável. TDD com defs fictícias mínimas.

### Task 5: declarações — 3 tipos + 3 links

**Files:** Create `ontology/objects/{entidade,contrato,municipio}.ts`, `ontology/links.ts`, `ontology/index.ts` (builda e regista; `getOntology()` singleton)

- [ ] **entidade** (table `entities`, pk `id`): props nif, name(título), country, numContracts, asAuthorityCount/Value, asContractorCount/Value, source, raw(json), ingestedAt; filtros: nif eq/in, name like, numContracts gte/lte; sort: numContracts(default desc), asAuthorityValue, asContractorValue; search = ILIKE name (trgm) + prefixo NIF se numérico; requiredIndexes: `idx_entities_nif`, `idx_entities_search`.
- [ ] **contrato** (table `contracts`, pk `id`): props publicationDate(default sort desc), signingDate, contractType, procedureType, contractingAuthority(+nif), contractor(+nif), objectDescription(título), cpv, valueEur(unit €), finalValueEur, executionLocation, geocod, raw, ingestedAt; filtros: procedureType eq/in, contractType eq/in, cpv eq/like? (eq+like), geocod eq/in, valueEur gte/lte, publicationDate gte/lte, contractorNif/authorityNif eq/in; search = FTS expressão exata da 001 (`to_tsvector('portuguese', coalesce(object_description,'')||' '||coalesce(contracting_authority,'')||' '||coalesce(contractor,'')) @@ plainto_tsquery('portuguese', ?)`); requiredIndexes: os da 060 + `idx_contracts_search`.
- [ ] **municipio** (table `muni_crosswalk`, pk `geocod`): props geocod, municipio(título), distrito(subtítulo), nuts2, nuts3; filtros distrito eq/in, municipio like; sort municipio asc default; search ILIKE municipio.
- [ ] **links**: `adjudicou` (one=entidade.nif → many=contrato.contracting_authority_nif, exato, count precomputed `as_authority_count`, coverage "NIF presente na maioria; entidades sem NIF devolvem 0"); `forneceu` (idem contractor_nif, count `as_contractor_count`); `localizado-em` (one=municipio.geocod → many=contrato.geocod, exato, `manyExtraWhere: "geocod <> ''"`, count mv `SELECT COALESCE(SUM(n_contracts),0)::int FROM mv_series_contracts_muni WHERE geocod=$1`, buckets `SELECT period_year AS year, n_contracts::int AS n FROM mv_series_contracts_muni WHERE geocod=$1 ORDER BY 1`, coverage "88% dos contratos têm geocod (sentinela '' = irrecuperável)").
- [ ] Teste: registry constrói sem erros; 3 tipos, 3 links; linksOf cobre os dois lados.

### Task 6: validação de boot (TDD)

**Files:** Create `ontology/validate.ts` · Test `tests/ontology-validate.test.ts`

- [ ] `validateOntology(sql)` → `{ ok, problems: string[], states: Record<linkId, state>, counts: Record<typeId, number> }`:
  - colunas/pk de cada tipo em `information_schema.columns` (table_schema='public');
  - `requiredIndexes` em `pg_indexes`;
  - MVs referenciadas (`mv_series_contracts_muni`) em `pg_matviews` + `ispopulated` (WITH NO DATA → problem);
  - volumetria `pg_class.reltuples` (≤0 → 0); tipo com 0 linhas → links que o envolvem ficam `experimental` (não é problem — é estado);
  - qualquer problem → `ok=false` (server **loga e continua**; rotas devolvem o estado).
- [ ] Teste (DB de teste tem schema completo via migrações): `ok=true`; estados calculados (test DB vazia → tudo `experimental`); tipo fictício com coluna inexistente → problem.

### Task 7: `resolve.listObjects` (TDD)

**Files:** Create `ontology/db.ts` (pool `max:4`), `ontology/resolve.ts` (builder `?`→`$n`, filtros, search, keyset, limites) · Test `tests/ontology-resolve.test.ts`

- [ ] Seeds (helpers existentes + inserts diretos muni_crosswalk/entities/contracts com NIFs/geocods cruzados; refresh `mv_series_contracts_muni`).
- [ ] Casos: lista default ordenada; filtro eq/in/gte/like (escapado); filtro inválido → erro com lista de válidos; keyset 3 páginas estáveis incl. sort col NULL; limit cap 100; search por termo.
- [ ] Implementação per contratos acima; tudo via `runReadOnly(sqlObjects, q, params, { maxCost: OBJ_MAX_PLAN_COST })`; commit.

### Task 8: `resolve.getObject` + counts/buckets/preview (TDD)

- [ ] `getObject(type,id)`: SELECT cols declaradas WHERE pk=$1 (404→null); monta `links[]`: one-side → count por estratégia (precomputed lê do row; mv corre SQL $1) + buckets se declarados; many-side → `preview` toOne (lookup entities by nif / muni by geocod; ausente → preview null + nota coverage). Estados vindos do boot. Testes: entidade com counts precomputed; município com count+buckets da MV; contrato com 3 previews (adjudicante, fornecedor, município); nif vazio → count 0 + nota.

### Task 9: `resolve.listLinked` (TDD)

- [ ] one-side: resolve chave do one (row já cached) → lista many com keyset (sort fixo: default do many) + filtro opcional `year` (`EXTRACT(YEAR FROM publication_date)=$n`); many-side: devolve `[preview]` (1 item). Testes: município→contratos paginado; contrato→adjudicante; year filtra.

### Task 10: rotas + mount + boot (TDD nível rota)

**Files:** Create `routes/ontology.ts`, `routes/objects.ts` · Modify `app.ts`, `server.ts`

- [ ] `GET /ontology` (cachedNs; inclui version, tipos c/ props meta, links c/ estado/coverage/counts de tipos) · `GET /objects/:type` · `GET /objects/:type/:id` · `GET /objects/:type/:id/links/:linkId` — erros 400/404 honestos; tudo `cachedNs("obj", …, 600)`.
- [ ] `server.ts`: `validateOntology(sql)` no arranque (log problems; guarda estados num módulo para as rotas).
- [ ] Testes com `app.request("/objects/municipio?…")` sobre seeds (Hono in-memory).
- [ ] Commit.

### Task 11: web — explorer mínimo

**Files:** Modify `apps/web/src/types.ts`, `api.ts`, `App.tsx`, `components/system/{rail.ts,command-actions.ts}` · Create `pages/ObjetosPage.tsx`, `pages/ObjetoPage.tsx`

- [ ] `api.ts`: `getOntology()`, `getObjects(type, qs)`, `getObject(type,id)`, `getObjectLinks(type,id,linkId,cursor?,year?)` (padrão `asJson`).
- [ ] `ObjetosPage` (`/objetos/:type`): título do tipo (via /ontology), pesquisa `q`, lista (título+subtítulo+2-3 props chave), botão "carregar mais" (cursor). Filtros via querystring deep-link (sem UI de construção — SP2).
- [ ] `ObjetoPage` (`/objeto/:type/:id`): cabeçalho (chip do tipo + título + subtítulo), grelha de props (formatos: € via `eur()`, datas YYYY-MM-DD, json em `<details>` "ver dados crus"), secções de links: badge kind (EXATO cinza-azul / DERIVADO cinza / PROVÁVEL âmbar — nunca vermelho), estado experimental → nota "fonte ainda não ingerida", count com coverage, buckets → mini barra por ano (divs), toOne → cartão clicável, toMany → lazy "ver lista" (10 + cursor) com cada item a navegar para `/objeto/...`.
- [ ] `App.tsx`: rotas; `rail.ts`: "Objetos" (grupo Investigar → `/objetos/entidade`); `command-actions.ts`: 3 ações "Objetos: Entidades/Contratos/Municípios".
- [ ] Build web limpo → commit.

### Task 12: verificação ponta-a-ponta

- [ ] `bun test apps/api` completa (parar API dev antes — pressão de ligações).
- [ ] Migração 060 na DB real + medição: abrir `/objeto/municipio/<geocod>` → secção contratos (count MV + buckets) → lista → contrato → adjudicante; **cada transição <1s** (network tab/preview_network); registar tempos.
- [ ] Commit final.

### Task 13: doutrina

- [ ] `docs/data-catalog.md`: secção "Ontologia (Foundry SP1)" (tipos/links/estados + regra "nenhum SQL de relação fora do registry"), corrigir 181,7M, nota de performance (counts pré-agregados; DESC NULLS LAST; índices 060). Commit.

---

## Self-Review (autor)
- **Cobertura do spec:** dia-0 §4 → T1-T3; ontologia §5 (countStrategy/coverage/estado/boot/props explícitas) → T4-T6; API §6 (filtros allowlist, keyset, 4 rotas GET; aggregate adiado p/ SP3 como na ordem §9) → T7-T10; explorer §7 mínimo (genérico só p/ tipos sem bespoke; ⌘K entrada estática — port completo é SP2) → T11; done §9 → T12. Pool dedicado §6 → `ontology/db.ts`. Buckets anuais: município (grátis via MV); entidade-por-ano adiado p/ SP2 (sem MV por NIF — anotado honesto).
- **Divergências deliberadas:** sem `offset` (keyset only — nada na UI v1 o usa; menos superfície); `GENERIC_PLAN` no gate com params (PG16) em vez de bind no EXPLAIN (protocolo incerto).
- **Placeholders:** nenhum "TBD"; passos estruturais (T11) apontam para padrões já existentes no repo (api.ts/asJson, eur(), rail).
- **Tipos:** contratos centrais definidos uma vez acima; tasks referem-nos.
