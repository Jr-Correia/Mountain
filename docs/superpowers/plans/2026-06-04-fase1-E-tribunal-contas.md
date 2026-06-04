# Fase 1 · Plano E — Tribunal de Contas (tornar o scraping funcional)

> REQUIRED SUB-SKILL: subagent-driven-development. `apps/api/**`+`docs/**` só; nunca `git add -A`; nunca `apps/web/`.

**Goal:** Ligar o scraper já existente do Tribunal de Contas à DB: `ingestTC()` que busca relatórios/auditorias, arquiva o HTML cru e faz upsert em `audit_reports` (tabela já existe).

**Architecture:** Reutiliza `sources/tribunal-contas/reports.ts` (`fetchReports`/`parseReports`, já implementados) + `repo/audits` + `archiveRaw`. Verificar seletores contra HTML real e afinar se preciso. Tolerante a falha (sem API, scraping frágil).

---

### Task E0 (nit do Plano D): alinhar comentário em `apps/api/src/sources/dre/parse.ts`
- [ ] O comentário no topo lista "Resolução" como sempre relevante, mas `ALWAYS_RELEVANT_TYPES` não a inclui (relevante só por keyword). Corrigir o comentário para refletir o código. Commit `docs(dre): alinhar comentário de relevância (Resolução só com keyword)`.

### Task E1: Verificar o scraper ao vivo
- [ ] `fetch` à listagem real do TC (`https://www.tcontas.pt/.../Relatorios.aspx`) e correr `parseReports(html)` mentalmente/num scratch: confirma que extrai ≥1 `AuditRecord` com título/data/url. Se os seletores falharem contra o HTML atual, afinar `parseReports` (mantendo os testes de `tests/audits.test.ts` verdes). Documentar o que encontraste.

### Task E2: `ingestTC()` + repo
**Files:** Modify `apps/api/src/sources/tribunal-contas/reports.ts` (ou novo `connector.ts`); usar/garantir `repo/audits` `upsertAuditReports`
- [ ] Garantir que `repo/audits.ts` tem `upsertAuditReports(records): Promise<number>` (bulk, `ON CONFLICT (id) DO UPDATE`, `raw` via `sql.json`). Se não existir, criar seguindo o padrão de `repo/indicators`.
- [ ] `ingestTC()`: `fetchReports()` → `archiveRaw({source:"Tribunal de Contas", kind:"html", ...})` do HTML de cada página (ou do conjunto) → `upsertAuditReports(records)`. Tolerante (try/catch, log), devolve `{ audits }`.
- [ ] Teste DB round-trip `apps/api/tests/audits-ingest.test.ts`: alimenta `upsertAuditReports` com 2 `AuditRecord` de fixture, confirma upsert idempotente + leitura. Commit `feat(tc): ingestTC + upsertAuditReports`.

### Task E3: Script + orquestração + catálogo
**Files:** Create `apps/api/src/ingest-audits.ts`; Modify `package.json`; Modify `docs/data-catalog.md`
- [ ] `ingest-audits.ts` com `withLock("ingest:audits", ...)` + `ingestion_runs` + `cacheInvalidateAll`. Script `"ingest:audits"` no `package.json`.
- [ ] Catálogo: atualizar `audit_reports` (linhagem scraping TC → archiveRaw → upsert; estado funcional; chaves: entity↔Nome, date↔Período). Changelog. `git add` este plano.
- [ ] `bun test apps/api` verde. Commit `feat(tc): script ingest:audits + catálogo`.

## Self-Review
- Spec §6.4 (TC funcional → audit_reports, tolerante, arquivo HTML) ✔. Reutiliza scraper + tabela existentes.
