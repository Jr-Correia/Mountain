# Fase 1 · Plano F — Portais municipais (adaptador CKAN/Opendatasoft)

> REQUIRED SUB-SKILL: subagent-driven-development. `apps/api/**`+`docs/**` só; nunca `git add -A`; nunca `apps/web/`.

**Goal:** Copiar dados granulares de portais municipais de open data (orçamento/fornecedores/indicadores locais) para a nossa DB, via um adaptador que fala dois protocolos: CKAN e Opendatasoft.

**Architecture:** Novo `sources/municipios-open/` com: um cliente por tipo de plataforma (CKAN `package_search`+`datastore_search`; Opendatasoft `/api/records/1.0/search`), uma lista curada de 2–3 municípios+datasets, mapper(s) puros para `Indicator`/`IndicatorValue` (region_code = município; dims = colunas), `archiveRaw`, upsert. Ligado ao `ingest-indicators.ts`.

---

### Task F1: Reconhecimento ao vivo
- [ ] Confirmar endpoints e 1 dataset útil por plataforma:
  - **CKAN** (ex.: Porto `https://opendata.porto.digital`, Águeda `https://ckan.sig.cm-agueda.pt`): `GET /api/3/action/package_search?q=orçamento|fornecedores|despesa` → `result.results[].resources[]`; recurso com `datastore_active` → `GET /api/3/action/datastore_search?resource_id=...&limit=...`.
  - **Opendatasoft** (ex.: Cascais `https://data.cascais.pt`): `GET /api/records/1.0/search/?dataset=...&rows=...`.
  Anotar: município, plataforma, baseUrl, dataset/resource id, e as COLUNAS reais + amostra. Escolher datasets que mapeiem bem para uma série (valor por período/categoria).

### Task F2: Cliente do adaptador (puro onde possível)
**Files:** Create `apps/api/src/sources/municipios-open/client.ts`
- [ ] Funções de fetch finas: `ckanDatastore(baseUrl, resourceId, limit)` e `odsRecords(baseUrl, dataset, rows)`. Devolvem os registos crus (array de objetos). Tolerantes (erro → []).

### Task F3: Mapper puro + TDD
**Files:** Create `apps/api/src/sources/municipios-open/parse.ts`; Test `apps/api/tests/municipios-open.test.ts`; fixtures `apps/api/tests/fixtures/ckan-sample.json` e `ods-sample.json`
- [ ] Fixtures com registos REAIS (de F1).
- [ ] Teste a falhar: `mapMunicipioDataset(records, cfg)` → `{ indicator, values }` com `id` = `municipio:<muni>:<dataset>`, `source` = "Município:<nome>", `region_code` = município, `value` via `parseNum`, `dims` = colunas. Asserir valores concretos para CKAN e ODS.
- [ ] Implementar `parse.ts` PURO. Run → PASS. Commit `feat(municipios): adaptador CKAN/ODS — parser puro`.

### Task F4: Conector `ingestMunicipios`
**Files:** Create `apps/api/src/sources/municipios-open/connector.ts`
- [ ] Lista curada `MUNI_DATASETS` (2–3 entradas validadas em F1: { muni, platform, baseUrl, datasetOrResource, theme, unit }). `ingestMunicipios()`: para cada entrada, fetch via client → `archiveRaw` → `mapMunicipioDataset` → upsert. Tolerante por entrada. Commit `feat(municipios): ingestMunicipios (CKAN/ODS + archiveRaw + upsert)`.

### Task F5: Orquestração + catálogo
**Files:** Modify `apps/api/src/ingest-indicators.ts`; Modify `docs/data-catalog.md`
- [ ] Acrescentar `ingestMunicipios` ao `Promise.allSettled` + `names` ("Municípios").
- [ ] Catálogo: fonte municípios (linhagem CKAN/ODS → indicators; region_code = município; escalar = config). Changelog. `git add` este plano.
- [ ] `bun test apps/api` verde. Commit `feat(municipios): orquestração + catálogo`.

## Self-Review
- Spec §6.5 (adaptador 2 plataformas, 2–3 municípios, → indicators) ✔; arquivo cru ✔; escalar por config ✔.
