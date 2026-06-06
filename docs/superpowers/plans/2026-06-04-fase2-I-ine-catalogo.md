# Fase 2 · Plano I — Auto-catálogo INE (espelhar a largura do PORDATA)

> REQUIRED SUB-SKILL: subagent-driven-development. `apps/api/**`+`docs/**` só; nunca `git add -A`; nunca `apps/web/`.

**Goal:** Espelhar a largura do PORDATA copiando o **catálogo completo de indicadores do INE** (~10k) para a nossa DB e ingerindo os valores por **vagas priorizadas** — sem curadoria manual e sem scraping ao PORDATA.

**Architecture:** Nova tabela `ine_catalog` (todos os indicadores disponíveis + estado de ingestão). Harvester que descarrega o catálogo XML (`xml_indic.jsp?opc=2`), arquiva o cru e faz upsert. Ingestor por vagas que seleciona indicadores do catálogo (por tema/prioridade, `LIMIT`) e, para cada, reutiliza a lógica INE existente (`pindica` → `mapIneIndicator` → upsert em `indicators`/`indicator_values`), marcando o catálogo como ingerido. Rate-limit educado.

**Tech Stack:** Bun + TS, PostgreSQL, `bun:test`. API Catálogo INE (XML) + API Dados (JSON, já usada).

---

### Task I1: Reconhecimento da estrutura XML do catálogo
- [ ] `fetch` a `https://www.ine.pt/ine/xml_indic.jsp?opc=3&lang=PT` (~260, mais pequeno) com UA browser. Documentar a ESTRUTURA XML real: nome do elemento por indicador, e os campos (varcd, tema, subtema, título, nível geográfico, periodicidade, último período, data de atualização, link `json_dataset`, link `json_metainfo`). Guardar 3–5 elementos reais para a fixture. (NÃO descarregar opc=2 completo agora — é grande; só na execução do harvest.)

### Task I2: Migração `ine_catalog`
**Files:** Create `apps/api/migrations/0NN_ine_catalog.sql` (próximo número livre)
- [ ] `ine_catalog (varcd text PK, theme text, subtheme text, title text, geo_level text, periodicity text, last_period text, updated_date date, json_dataset_url text, raw jsonb NOT NULL, harvested_at timestamptz NOT NULL DEFAULT now(), values_ingested_at timestamptz, value_count int)` + índices `(theme)`, `(values_ingested_at)`. `bun run db:migrate`. Commit `feat(db): tabela ine_catalog`.

### Task I3: Parser XML puro + TDD
**Files:** Create `apps/api/src/sources/ine/catalog-parse.ts`; Test `apps/api/tests/ine-catalog-parse.test.ts`; fixture `apps/api/tests/fixtures/ine-catalog-sample.xml`
- [ ] Fixture com 3–5 indicadores reais (de I1).
- [ ] Teste a falhar: `parseIneCatalog(xml): IneCatalogEntry[]` extrai varcd, theme, subtheme, title, geoLevel, periodicity, lastPeriod, updatedDate, jsonDatasetUrl. Tolerante (ignora elementos malformados). Asserir campos concretos.
- [ ] Implementar parser PURO (regex tolerante sobre os elementos repetidos, estilo do parser do TC). Run → PASS. Commit `feat(ine): parser puro do catálogo XML`.

### Task I4: Harvester `harvestIneCatalog`
**Files:** Create/Modify `apps/api/src/sources/ine/catalog.ts`; repo `apps/api/src/repo/ine-catalog.ts`; reset helper
- [ ] `repo/ine-catalog.ts`: `IneCatalogEntry` + `upsertIneCatalog(entries): Promise<number>` (bulk, ON CONFLICT (varcd) DO UPDATE dos metadados — NÃO sobrescrever `values_ingested_at`/`value_count`), `selectCatalogForIngest({themes?, limit})` (`WHERE values_ingested_at IS NULL [AND theme = ANY] ORDER BY <prioridade> LIMIT`), `markCatalogIngested(varcd, valueCount)`. `resetIneCatalog()` no helper. Teste round-trip.
- [ ] `harvestIneCatalog()`: fetch `xml_indic.jsp?opc=2&lang=PT` → `archiveRaw({source:"INE-catálogo", kind:"xml", ...})` → `parseIneCatalog` → `upsertIneCatalog`. Tolerante. Commit `feat(ine): harvester do catálogo (~10k) + repo ine_catalog`.

### Task I5: Refactor — extrair `ingestOneIne` reutilizável
**Files:** Modify `apps/api/src/sources/ine/connector.ts`
- [ ] Extrair de `ingestINE` uma função `ingestOneIne(entry: { varcd; theme?; unit? }): Promise<{ values: number }>` (fetch pindica + validar + `mapIneIndicator` + upsert). `ingestINE` passa a chamá-la na iteração da lista curada (comportamento inalterado; testes existentes verdes). Unit, se não vier no entry, derivar do título (parêntese, ex. "(€)","(N.º)","(%)") ou null. Commit `refactor(ine): ingestOneIne reutilizável`.

### Task I6: Ingestor por vagas `ingestIneCatalogWave`
**Files:** Create `apps/api/src/sources/ine/catalog.ts` (mesmo módulo); script `apps/api/src/ingest-ine-catalog.ts`
- [ ] `ingestIneCatalogWave({ themes?, limit = 200, delayMs = 150 }): Promise<{ indicators; values }>`: `selectCatalogForIngest` → para cada, `ingestOneIne({varcd, theme})` (com pausa `delayMs` entre chamadas, educado), `markCatalogIngested`. Tolerante por indicador.
- [ ] `ingest-ine-catalog.ts`: dois modos via argv — `harvest` (corre `harvestIneCatalog`) e `wave` (corre `ingestIneCatalogWave` com `--limit`/`--themes`), ambos com `withLock` + `ingestion_runs` + `cacheInvalidateAll`. Scripts no `package.json`: `"ine:catalog:harvest"` e `"ine:catalog:wave"`.
- [ ] Catálogo de dados: documentar `ine_catalog` + o pipeline de vagas. Changelog. `git add` este plano. `bun test apps/api` verde. Commit `feat(ine): ingestor por vagas + scripts + catálogo`.

## Self-Review
- Espelha PORDATA via catálogo INE (sem scraping/curadoria manual); reutiliza `mapIneIndicator`+`indicators`; arquivo cru; vagas priorizadas com estado em `ine_catalog`; rate-limit educado.
- Excel só seria preciso para indicadores fora da API pindica (fora de âmbito desta vaga; fallback futuro).
