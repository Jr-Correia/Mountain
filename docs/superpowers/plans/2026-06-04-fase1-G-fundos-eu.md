# Fase 1 · Plano G — Fundos Europeus (PRR + Portugal 2020/2030)

> REQUIRED SUB-SKILL: subagent-driven-development. `apps/api/**`+`docs/**` só; nunca `git add -A`; nunca `apps/web/`.

**Goal:** Copiar beneficiários/operações de fundos europeus (PRR e PT2020/2030) para a nossa DB, ligáveis por NIF/Nome+Município a `contracts`/`entities` (empresa com contrato **e** subsídio = lead forte).

**Architecture:** Nova tabela `eu_grants`. Novo `repo/eu-grants.ts`. Novo `sources/fundos-eu/` com mapper puro + conector via cliente CKAN do dados.gov.pt (coleção "Datasets do PRR") e/ou export open data da transparencia.gov.pt. `archiveRaw`. Script `ingest:eu-grants`.

---

### Task G1: Reconhecimento
- [ ] Encontrar dataset(s) de beneficiários/operações PRR no dados.gov.pt (`GET https://dados.gov.pt/api/1/datasets/?q=PRR` e `?q=recuperar+portugal`), e/ou export da `transparencia.gov.pt/pt/fundos-europeus/prr/pesquisar/beneficiario/`. Para PT2020/2030, procurar "lista de operações aprovadas". Anotar slug/URL, formato (CSV/XLSX), COLUNAS reais (beneficiário, NIF, designação da operação, montante aprovado, montante pago, fundo, região/município, datas) + amostra. Reutilizar `sources/dados-gov/client.ts` quando for dados.gov.

### Task G2: Migração `eu_grants`
**Files:** Create `apps/api/migrations/0NN_eu_grants.sql` (usar o próximo número livre)
- [ ] `eu_grants (id text PK, programme text, fund text, beneficiary_name text, beneficiary_nif text, operation_title text, approved_amount numeric(16,2), paid_amount numeric(16,2), municipality text, region text, start_date date, end_date date, status text, url text, raw jsonb NOT NULL, ingested_at timestamptz DEFAULT now())` + índices `(beneficiary_nif)`, `(municipality)`, `(programme)`. `bun run db:migrate`. Commit `feat(db): tabela eu_grants`.

### Task G3: Repo `eu-grants.ts`
**Files:** Create `apps/api/src/repo/eu-grants.ts`; reset helper
- [ ] `EuGrant` + `upsertEuGrants(grants): Promise<number>` (bulk, ON CONFLICT id, `sql.json` raw). `resetEuGrants()` no helper. Teste round-trip `apps/api/tests/eu-grants.test.ts`. Commit `feat(repo): upsertEuGrants`.

### Task G4: Mapper puro + TDD
**Files:** Create `apps/api/src/sources/fundos-eu/parse.ts`; Test `apps/api/tests/fundos-eu.test.ts`; fixture real
- [ ] `mapEuGrant(record, cfg)` → `EuGrant` com `id` estável (NIF+operação+programa hash ou id da fonte), `beneficiary_nif` normalizado (9 díg.), montantes via `parseNum`, `programme`/`fund`. Teste com fixture real. Implementar PURO. Commit `feat(fundos-eu): mapper puro mapEuGrant`.

### Task G5: Conector + script + catálogo
**Files:** Create `apps/api/src/sources/fundos-eu/connector.ts`, `apps/api/src/ingest-eu-grants.ts`; Modify `package.json`, `docs/data-catalog.md`
- [ ] `ingestFundosEu()`: resolve recurso (CKAN client ou URL direto), fetch, `archiveRaw`, parse (CSV/XLSX→CSV se preciso, reutilizar `xlsx` já existente), `upsertEuGrants`. Tolerante.
- [ ] `ingest-eu-grants.ts` com `withLock("ingest:eu-grants", ...)` + `ingestion_runs` + `cacheInvalidateAll`. Script no `package.json`.
- [ ] Catálogo: `eu_grants` (linhagem; chaves beneficiary_nif↔NIF, municipality↔Município; cruza com contracts). Changelog. `git add` este plano. `bun test apps/api` verde. Commit `feat(fundos-eu): conector + script + catálogo`.

## Self-Review
- Spec §6.6 (Fundos EU → eu_grants, cruza por NIF/Município) ✔; arquivo cru ✔; catálogo ✔.
