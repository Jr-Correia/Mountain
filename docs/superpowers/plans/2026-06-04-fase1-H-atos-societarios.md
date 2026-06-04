# Fase 1 · Plano H — Atos Societários (administradores/gerentes — substituto legal do RCBE)

> REQUIRED SUB-SKILL: subagent-driven-development. `apps/api/**`+`docs/**` só; nunca `git add -A`; nunca `apps/web/`.

**Goal:** Construir a rede "quem gere a empresa" (administradores/gerentes) — substituto legal e aberto do RCBE — ligável por NIF/Pessoa a `entities`/`contracts`/`office_holders`.

**Architecture:** Nova tabela `company_officers`. Novo `repo/company-officers.ts`. Novo `sources/atos-societarios/` com parser puro + conector que enriquece incrementalmente os maiores adjudicatários (por NIF) a partir das Publicações de Atos Societários (publicacoes.mj.pt) e/ou do dataset "Publicações" no dados.gov.pt. `archiveRaw`. Script `ingest:company-officers`.

> ⚠️ NÃO é o RCBE (beneficiário efetivo último, restrito). Dá administradores/gerentes (atos societários públicos).

---

### Task H1: Reconhecimento
- [ ] Explorar o acesso programático: (a) `publicacoes.mj.pt` — como se pesquisa por NIF/NIPC (form/URL, formato da resposta HTML); (b) dataset "Publicações" no dados.gov.pt (`GET https://dados.gov.pt/api/1/datasets/?q=publica%C3%A7%C3%B5es`) e Números da Justiça (numeros.justica.gov.pt/open-data). Decidir o caminho mais viável (per-NIF scraping vs dataset bulk). Anotar formato + amostra. Se o acesso for difícil/bloqueado, documentar e escolher o caminho que render dados reais; é aceitável começar com cobertura parcial.

### Task H2: Migração `company_officers`
**Files:** Create `apps/api/migrations/0NN_company_officers.sql` (próximo número livre)
- [ ] `company_officers (id text PK, company_nif text, company_name text, person_name text, role text, act_type text, start_date date, end_date date, publication_id text, url text, raw jsonb NOT NULL, ingested_at timestamptz DEFAULT now())` + índices `(company_nif)`, GIN/trgm em `person_name`. `bun run db:migrate`. Commit `feat(db): tabela company_officers`.

### Task H3: Repo `company-officers.ts`
**Files:** Create `apps/api/src/repo/company-officers.ts`; reset helper
- [ ] `CompanyOfficer` + `upsertCompanyOfficers(rows): Promise<number>` (bulk, ON CONFLICT id, sql.json raw). `resetCompanyOfficers()`. Teste round-trip `apps/api/tests/company-officers.test.ts`. Commit `feat(repo): upsertCompanyOfficers`.

### Task H4: Parser puro + TDD
**Files:** Create `apps/api/src/sources/atos-societarios/parse.ts`; Test `apps/api/tests/atos-societarios.test.ts`; fixture real (HTML ou JSON de H1)
- [ ] `parseAtos(payload, companyNif)` → `CompanyOfficer[]` extraindo pessoa, papel (gerente/administrador), tipo de ato, datas. `id` estável (nif+pessoa+ato+data hash). Teste com fixture real. Implementar PURO. Commit `feat(atos): parser puro parseAtos`.

### Task H5: Conector + script + catálogo
**Files:** Create `apps/api/src/sources/atos-societarios/connector.ts`, `apps/api/src/ingest-company-officers.ts`; Modify `package.json`, `docs/data-catalog.md`
- [ ] `ingestCompanyOfficers({ limit = 200 } = {})`: seleciona os maiores adjudicatários com NIF de `entities` (`SELECT nif,name FROM entities WHERE nif IS NOT NULL AND as_contractor_count>0 ORDER BY as_contractor_value DESC LIMIT n`), para cada NIF faz fetch (publicacoes.mj.pt ou dataset) → `archiveRaw` → `parseAtos` → `upsertCompanyOfficers`. Tolerante por NIF, com pausa/limite para não martelar o servidor.
- [ ] `ingest-company-officers.ts` com `withLock("ingest:company-officers", ...)` + `ingestion_runs` + `cacheInvalidateAll`. Script no `package.json`.
- [ ] Catálogo: `company_officers` (substituto do RCBE; linhagem; chaves company_nif↔NIF, person_name↔Pessoa; cruza com contracts/entities/office_holders). Changelog. `git add` este plano. `bun test apps/api` verde. Commit `feat(atos): conector + script + catálogo`.

## Self-Review
- Spec §6.7 (Atos Societários, per-NIF, substituto RCBE, ligação NIF/Pessoa) ✔; arquivo cru ✔; catálogo ✔.
