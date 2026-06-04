# Fase 1 · Plano C — Portal da Transparência (emprego/remunerações no setor público)

> REQUIRED SUB-SKILL: subagent-driven-development. Steps use `- [ ]`.

**Goal:** Copiar para a nossa DB os dados de emprego público (e remunerações, se disponíveis) por entidade/período, publicados como open data pela Transparência via dados.gov.pt.

**Architecture:** Novo conector `sources/transparencia/` que reutiliza o cliente CKAN existente (`sources/dados-gov/client.ts`), arquiva o CSV cru (`archiveRaw`), faz parse puro e upsert no backbone genérico `indicators`/`indicator_values` (region_code = entidade; dims preservam setor/tipo de vínculo). Arquivo cru → independência.

**Tech Stack:** Bun + TS, PostgreSQL, `bun:test`, dados.gov.pt API uData (CKAN-like).

---

### Task C1: Reconhecimento ao vivo do dataset
**Files:** (nenhum — investigação; regista achados no relatório)

- [ ] Descobrir o(s) dataset(s) de **emprego nas Administrações Públicas** no dados.gov.pt (ex.: SIOE / "Boletim do Observatório do Emprego Público" / "Emprego nas Administrações Públicas"). Métodos: `GET https://dados.gov.pt/api/1/datasets/?q=emprego%20p%C3%BAblico` e variações; inspecionar `https://transparencia.gov.pt`. Anotar: `slug` do dataset, formato do recurso mais recente (CSV/XLSX), e as COLUNAS reais (cabeçalho) + uma amostra de linhas.
- [ ] Decidir o mapeamento para `Indicator`/`IndicatorValue`: 1 indicador por métrica (ex.: "trabalhadores em funções públicas"), `region_code`=código/normalização da entidade ou do território, `period`=trimestre/ano, `category`=setor/tipo de vínculo, `dims`=todas as colunas dimensionais. Documentar a decisão.

### Task C2: Parser puro `mapTransparencia` (TDD)
**Files:** Create `apps/api/src/sources/transparencia/parse.ts`; Test `apps/api/tests/transparencia.test.ts`; Create fixture `apps/api/tests/fixtures/transparencia-sample.csv`

- [ ] Criar a fixture CSV com 3–5 linhas REAIS (cabeçalho + linhas copiadas do recurso real descoberto em C1).
- [ ] Escrever teste a falhar: `mapTransparencia(csvText)` devolve `{ indicator, values }` (ou `MappedIndicator[]`) com: `indicator.id` = `transparencia:<code>`, `indicator.source` = "Transparência", `theme` = "emprego público", e `values` com `regionCode`, `period`, `value` (via `parseNum`) e `dims` preenchido com as colunas dimensionais. Asserir contagem de values e um valor concreto da fixture.
- [ ] Run `bun test apps/api/tests/transparencia.test.ts` → FAIL.
- [ ] Implementar `parse.ts`: parser CSV tolerante (separador detetado `;`/`,`), mapeia cada linha. Reutilizar `parseNum` de `repo/indicators`. PURO (sem rede/DB).
- [ ] Run → PASS. Commit (scoped: `git add apps/api/src/sources/transparencia/parse.ts apps/api/tests/transparencia.test.ts apps/api/tests/fixtures/transparencia-sample.csv`): `feat(transparencia): parser puro de emprego público`.

### Task C3: Conector `ingestTransparencia` (rede + arquivo + upsert)
**Files:** Create `apps/api/src/sources/transparencia/connector.ts`

- [ ] Implementar `ingestTransparencia()`: usa `resolveResourceUrl(slug, /\.csv$/i)` (ou `getDataset`+`matchResources`) do `dados-gov/client`; faz `fetch` do CSV; `archiveRaw({source:"Transparência", kind:"csv", fileName:..., url}, bytes)`; `mapTransparencia(text)`; `upsertIndicator` + `upsertIndicatorValues`. Tolerante a falhas (try/catch, log, devolve `{indicators, values}`). Segue o estilo de `sources/ine/connector.ts` (`ingestINE`).
- [ ] (Sem teste de rede — a lógica pura está em C2.) Commit: `feat(transparencia): conector ingestTransparencia (CKAN + archiveRaw + upsert)`.

### Task C4: Ligar à orquestração
**Files:** Modify `apps/api/src/ingest-indicators.ts`

- [ ] Importar `ingestTransparencia` e acrescentá-lo ao `Promise.allSettled([...])` e ao array `names` (com o nome "Transparência"), somando aos tallies. Manter o padrão existente (allSettled, uma fonte que falha não derruba as outras).
- [ ] Run `bun test apps/api` → suite verde. Commit: `feat(ingest): incluir Transparência na ingestão de indicadores`.

### Task C5: Catálogo
**Files:** Modify `docs/data-catalog.md`; also `git add` this plan doc.
- [ ] Documentar a fonte Transparência (linhagem dados.gov→CKAN→indicators; entidade como region_code; dims). Atualizar Registo de Chaves (entidade↔NIF é fast-follow). Changelog 2026-06-04. Commit (scoped docs): `docs(catalog): fonte Transparência (emprego público)`.

## Self-Review
- Spec §6.2 (Transparência via CKAN → indicators, sem scraping) ✔; arquivo cru §3 ✔; catálogo §9 ✔.
- Reutiliza `dados-gov/client`, `archiveRaw`, `upsert*` — sem duplicação.
- Placeholders: C1 é reconhecimento ao vivo (slug/colunas reais), com critério explícito; a fixture e o parser usam dados reais.
