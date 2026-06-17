# Catálogo de Dados da Mountain (dicionário + linhagem + chaves de ligação)

> **Para que serve este ficheiro.** É um documento **vivo** que descreve, para cada tabela:
> que colunas tem, o que se encontra em cada uma, **de onde veio** (fonte), **como foi
> transformada** e **como ficou**, e — o mais importante — **as chaves de ligação** que
> permitem cruzar dados entre fontes. Destina-se a ser lido por uma **IA em loop** que
> procura o máximo de correspondências lógicas entre datasets (deteção de leads).
>
> **Regra de manutenção (obrigatória):** sempre que se adicionam dados ou fontes novas,
> **atualizar este ficheiro na mesma alteração** — nova secção de tabela, novas chaves
> no registo de ligação, e uma entrada no Changelog (secção 7) a dizer o que mudou.
> Convém manter o nível: uma linha por coluna relevante + exemplos reais.

**Última atualização:** 2026-06-17 (**Mountain Foundry — SP2 Track G2**: +4 LinkTypes — `sancao-provavel`, `mandato-em`, `ocorreu-em`, `tem-indicador`; resolvers parametrizados; counts MV.) Anterior (**Mountain Foundry — SP2 Track G1**: +4 ObjectTypes — Evento, Eleito, Sanção-empresas, Indicador.) Anterior (**Mountain Maven — M0 fila unificada**: `GET /queue`, `/queue/summary`, `/queue/geo`, `/queue/:id`.) Anterior (2026-06-12): (**Mountain Foundry — DIA-0 + SP1 (tracer bullet)**: ontologia declarativa em `apps/api/src/ontology/` (3 ObjectTypes: Entidade=`entities`, Contrato=`contracts`, Município=`muni_crosswalk`; 3 LinkTypes EXATOS: `adjudicou`/`forneceu` por NIF com counts pré-computados, `localizado-em` por geocod com count+buckets via `mv_series_contracts_muni`) + API genérica `GET /ontology`, `GET /objects/:type` (filtros allowlist `f.<prop>[.op]` + keyset), `GET /objects/:type/:id`, `GET …/links/:linkId` + explorer web `/objetos/:type` e `/objeto/:type/:id` (+ rail e ⌘K). Migração **060** = índices dia-0 (NIFs parciais, cpv, contract_type, contractor, `(geocod, publication_date DESC NULLS LAST)`, pubdate DESC NULLS LAST) — **counts por NIF: seq scan 8–12s → index-only 14ms (medido)**; `runReadOnly` aceita bind params (EXPLAIN-gate via GENERIC_PLAN, PG16) + `maxCost` por superfície; cache geracional por namespace (`nsInvalidate` O(1), sem KEYS*) + SET..EX + cap LRU. Validação de boot (information_schema + pg_indexes + pg_matviews + reltuples → estados ativo/experimental/bloqueado por link). **REGRA: nenhum SQL de relação novo fora do registry da ontologia.** **Correção de doutrina: `indicator_values` ≈ 181,7M valores (não 35M).** E2E real: Lisboa(1106)→338.354 contratos→contrato→ULS Santa Maria (51.303) — 5–103ms frio por chamada. Suite **1593/0**. Pendentes: `MJAS_RECAPTCHA_TOKEN` p/ `company_officers` (destrava Pessoa↔Entidade no SP2); backfill `events.geocod`.) Anterior (2026-06-07): (**Observatório Sub-projeto 1 — `relate(X,Y)` país×ano + pipeline anti-espúrio + ecrã `/relacionar`**). Migração **051** → matview `mv_series_contracts` (despesa total e nº contratos por ano de publicação); `analysis/stats.ts` + `correlate.ts` + `relate.ts`; rotas `GET /relate/series` e `GET /relate?x=&y=`; adaptador `repo/series.ts` (indicadores país + séries de contratos). **+22 testes** (stats/correlate/relate); suite **1437/0**; web `/relacionar`. Anterior (2026-06-06): … (1) **GLEIF**: a API rejeita paginação offset além de 10 000 resultados (`page[number]*page[size] <= 10000`), pelo que PT (17 859 LEIs) ficava truncado nos 10 000 (56%). O conector passou a **particionar a query por `registration.status`** (valores mutuamente exclusivos, soma = total do país) e a **sub-partir baldes >10k por `entity.category`** — recuperando **17 859 entidades = cobertura 100,0%** (`lei_entities` 200→**17 859**), 0 skipped, 186 páginas. `buildGleifUrl` aceita filtros extra ANDed (+4 testes; 27/27 verdes); "no silent caps" avisa se as categorias conhecidas não somam o total; `GLEIF_PARTITION=0` mantém o single-pass legado para países <10k. (2) **OpenSanctions**: corrida completa sem cap (`OS_LIMIT=0`) na coleção `sanctions` (**63 327** de 283 318 lidas) + coleção `peps` completa (**714 797** de 1 893 329 lidas) → `sanctions_pep` 6 748→**774 717**. (3) **TED**: corrida completa (scroll por `iterationNextToken`, 784 páginas) → `ted_notices` 200→**78 400** (de 101 132 reportados; o token de iteração esgota aí). Sem alterações de schema; upserts idempotentes por PK. **GAP confirmado:** DRE/`legal_acts` continua bloqueado — os endpoints oficiais do Diário da República são uma SPA sem API REST aberta (redirecionam para página de erro) e o bulk continua a ser o dump tretas.org protegido por Cloudflare → precisa de download manual + `DRE_DUMP_PATH`. Anterior (2026-06-05): conector **GLEIF (LEI)** → NOVA tabela `lei_entities`, migração **044** — Legal Entity Identifiers (CC0, domínio público) de entidades PT: enriquece com LEI global de 20 chars, forma legal ELF, estado e registo oficial; base para mapear propriedade transfronteiriça via relações parent/ultimate-parent do GLEIF. Fonte = GLEIF API v1 `GET /api/v1/lei-records?filter[entity.legalAddress.country]=PT`, **sem autenticação**, paginação por `page[number]` (`meta.pagination.lastPage`). Parser puro `mapLeiRecord` testado em fixture REAL (5 registos PT), **24 testes verdes** próprios em isolamento (16 parser + 8 connector/repo); run live `GLEIF_MAX_PAGES=2` = **200 entidades** ingeridas (de **17 855** disponíveis), 0 skipped. JOINs verificados ao vivo: `registration_id`↔`entities.nif` (NIPC/NIF, exato) = 29/200 (ex.: JPM Automação 504496956, Gondo Eye 516182366); `legal_name`↔`entities.name` (gin_trgm `%`) = 181/200 LEI distintos. 190/200 registration_ids são NIFs de 9 dígitos (RA000487 = RNPC/IRN). Anterior: conector **TED** (Tenders Electronic Daily) → NOVA tabela `ted_notices`, migração **042** — procurement público da UE acima dos limiares; compradores/contratos PT que complementam o BASE.gov. Fonte = TED Search API v3 `POST /v3/notices/search`, **sem autenticação**, expert query `buyer-country=PRT`, scroll por `iterationNextToken`. Campos multilingues (`buyer-name`/`winner-name`/`notice-title`) resolvidos por preferência PT>EN. Parser puro testado em fixture REAL (5 notices PT), **24 testes verdes**; run live `TED_MAX_PAGES=2` = **200 notices** ingeridos (de 101 136 disponíveis), JOINs verificados: `supplier_name`↔`entities.name` (trgm) 75/75, `cpv=left(contracts.cpv,8)` 200/200. Anterior: conector DGSI jurisprudência CORRIGIDO — estava a ingerir 0 acórdãos por o dgsi.pt ter mudado de estrutura: URL antigo `/<base>.nsf/0?SearchView` dava 404/500 e os descritores vinham por `<br>` e não `;`. Recon ao vivo: pesquisa full-text Domino `/<base>.nsf/<viewId>?SearchView&Query=…&SearchMax=N` por tribunal (STJ+5 Relações), viewIds capturados; parser reescrito (datas MM/DD/YYYY→ISO, descritores `<br>`, relator, id por UNID) + novo `parseAcordaoDoc` para sumário (documento individual ISO-8859-1). 34 testes verdes em fixtures REAIS; run live = **300 acórdãos** ingeridos (50/tribunal), 30 com sumário, crime_tags corrupção=81/peculato=64/branqueamento=25/… Anterior: conector Financiamento dos Partidos (ECFP/Tribunal Constitucional) → NOVA tabela `party_financing`, migração 041 — subvenções públicas + donativos + contribuições por partido/ano, cruzáveis por NIF/nome do doador com `entities`/`contracts`; fonte = PDFs de contas anuais da ECFP. GAPS: a ECFP deixou de publicar a identidade dos doadores (CADA+RGPD, abr/2026) → só rubricas agregadas, `donor_nif`/`donor_name` NULL; maioria dos PDFs são scans sem texto; sem dataset em dados.gov.pt. Parser puro testado em fixture REAL (CHEGA 2024), run live 2024 = 7 rubricas ingeridas. Anterior: conector DGERT Certifica → NOVA tabela `certified_entities`, migração 039 — entidades formadoras certificadas pela DGERT, cruzáveis por NIF com `entities`/`contracts`/`eu_grants`; fonte = API JSON BI TableReport do portal Nuxt/masterlink, acesso headless confirmado com `X-Client-ID: dgert-ctx`, 3372 entidades; parser puro testado em fixture JSON REAL, smoke live page=1 rpp=10 + JOIN nif↔entities verificado)
**Stack:** Bun/TS + PostgreSQL. Migrações em `apps/api/migrations/`.
**Convenção transversal:** quase todas as tabelas de ingestão têm `raw jsonb` (payload
original cru) e `ingested_at timestamptz`. O `raw` é a rede de segurança para
re-processar sem voltar à fonte (princípio: independência de terceiros).

---

## Mountain Maven — Fila unificada (M0)

API em `apps/api/src/maven/` — agrega **signals** (`getSignals`), **leads** (`getLeads`) e **discoveries** (`listDiscoveries` de `hypothesis_pairs` com `status='survived'`) numa fila única `QueueItem`, com scoring determinístico (`score-config.ts` + `score.ts`) e normalização (`normalize.ts`).

**Contrato:** `MAVEN_CONTRACT_VERSION` = **1.0.1** (ver `maven/contract-version.ts`). `DiscoveryRowLite` usa campos alinhados à BD: `x_id`, `y_id`, `q_value`, `n_obs`, `result`.

| Endpoint | Descrição |
|---|---|
| `GET /queue` | Lista paginada (`?kind`, `?severity`, `?geocod`, `?limit` default 100 max 200, `?cursor` keyset base64 `{score,id}`). Resposta: `{ items[], meta: { total, truncated, refreshedAt, contractVersion }, nextCursor? }` |
| `GET /queue/summary` | Totais por `kind` e `severity`, `topScore`, `refreshedAt` |
| `GET /queue/geo` | Agregação por `geocod` (só itens com geocod); `label` via cache `muni_crosswalk` |
| `GET /queue/:id` | Item individual por ID estável (`signal:…`, `lead:…`, `discovery:…`) |

**Cache:** namespace geracional `cachedNs("queue", …)` com `ANALYSIS_TTL` (24h); invalidação futura via `nsInvalidate("queue")` pós-ingestão (`maven/refresh.ts`, Track F).

**Scoring:** `QueueScoreBreakdown` = base + severity + exposure + recency + confidence + kind, cap 100; ordenação `compareQueueItems` (score DESC, id ASC).

---

## Mountain Foundry — Ontologia (SP1 + SP2)

Declarativa em `apps/api/src/ontology/`. API: `GET /ontology`, `GET /objects/:type`, `GET /objects/:type/:id`, `GET /objects/:type/:id/links/:linkId`.

### SP1 (tracer bullet)

| ObjectType | id | Tabela | Links |
|---|---|---|---|
| Entidade | `entidade` | `entities` | `adjudicou`, `forneceu` (NIF exato) |
| Contrato | `contrato` | `contracts` | (lado many dos links acima + `localizado-em`) |
| Município | `municipio` | `muni_crosswalk` | `localizado-em` (geocod exato, 88% coverage) |

### SP2 (Track G — enriquecimento)

| ObjectType | id | Tabela | Notas |
|---|---|---|---|
| Evento | `evento` | `events` | pk `id`; `coverage`: municipality ~27% |
| Eleito | `eleito` | `elected_officials` | grão = **mandato** (`grainLabel`); sem fusão de identidades |
| Sanção (empresa) | `sancao-empresa` | `sanctions_pep` | `tableWhere`: `schema IN (Company, Organization, LegalEntity)` — não pessoas/PEP |
| Indicador | `indicador` | `indicators` | só metadata; `observations: aggregate-only` — **`indicator_values` (~181M) nunca paginável** pelo endpoint genérico |

### SP2 LinkTypes (Track G2)

| Link | id | kind | Junção | Count |
|---|---|---|---|---|
| Entidade ↔ Sanção (empresa) | `sancao-provavel` | provável | `mv_lead_sanction` (entity_id↔sanction_id) + `lead_verdicts` | MV `mv_lead_sanction` |
| Município ↔ Eleito | `mandato-em` | derivado | `lower(elected_officials.municipality)=lower(muni_crosswalk.municipio)` | MV (ambas direções) |
| Município ↔ Evento | `ocorreu-em` | derivado | `lower(events.municipality)=lower(crosswalk)` — ~27% events com municipality | MV (ambas direções) |
| Município ↔ Indicador | `tem-indicador` | derivado | `indicator_values.region_code IN (region_code_dim ∪ geocod)` — **não** `geocod=region_code` directo | MV DISTINCT via `region_code_dim` |

Estado `experimental` quando volumetria zero ou link declarado experimental (`sancao-provavel` ~6 leads hoje).

---

## 1. Registo de Chaves de Ligação (o núcleo para a IA de correspondências)

Estas são as "juntas" pelas quais se cruzam fontes. Cada chave lista onde vive e como
normalizar. **Quando se adiciona uma fonte, mapear as suas colunas a estas chaves.**

| Chave | Onde vive (tabela.coluna) | Formato / normalização | Força |
|---|---|---|---|
| **NIF** | `contracts.contracting_authority_nif`, `contracts.contractor_nif`, `entities.nif`, `announcements.entity_nif`, `company_officers.company_nif`, `entity_cae.nif`, `lei_entities.registration_id` (registeredAs GLEIF; em PT = NIPC/NIF), `party_financing.donor_nif` (doador↔adjudicatário; NULL na fonte ECFP agregada); `indicator_values.dims` em `sns:portal-base` (`nifs_dos_adjudicantes`/`nifs_das_adjudicatarias`) | 9 dígitos; pode faltar ou ser estrangeiro | ⭐⭐⭐ (ligação dura de entidade) |
| **Nome de entidade** | `contracts.contracting_authority`/`contractor`, `entities.name`, `announcements.entity_name`, `audit_reports.entity`, `cases.entities[]`, `tourism_establishments.name`, `regulated_entities.entity_name`, `ted_notices.buyer_name`/`supplier_name`, `sanctions_pep.name`/`aliases[]`, `lei_entities.legal_name` (GIN trigram) | texto livre; usar `pg_trgm` + canonicalização | ⭐⭐ (fuzzy, fallback do NIF) |
| **Município** | **`muni_crosswalk.municipio` (canónico, 308)**, `municipalities.name`, `contracts.execution_location` (campo 3), `events.municipality`, `mandates.municipality`, `indicator_values.region`, `tourism_establishments.municipality` (= `Concelho`) | nome PT; INE usa **geocod** numérico → resolver via `muni_crosswalk` (`byMunicipio`/`byGeocod`) | ⭐⭐⭐ (eixo territorial) |
| **Distrito** | `contracts.execution_location` (campo 2), `events.district` | `execution_location` = "Portugal, <Distrito>, <Município>" | ⭐⭐ |
| **Código geográfico (geocod)** | `indicator_values.region_code`; **canónico em `muni_crosswalk.geocod`** (DICOFRE 4 díg. do município) | INE: país=`PT`, nuts2/distrito=2 díg., **município=4 díg. (DICOFRE)**, freguesia=6 díg. | ⭐⭐⭐ (liga ao município/distrito via `muni_crosswalk`) |
| **Período / ano** | `indicator_values.period`/`period_year`; datas em `contracts`, `events`, `cases`, `governments`, `mandates`, etc. | ano isolado em `period_year`; datas ISO | ⭐⭐⭐ (eixo temporal — cruza com "quem governava") |
| **Pessoa (nome)** | `politicians.name`+`aliases[]`, `office_holders.holder`, `mandates.holder`, `cases.politicians[]`, `company_officers.person_name` | nome PT; `politicians.wikidata_id` é âncora forte | ⭐⭐ (fuzzy + aliases) |
| **Partido (sigla)** | `parties.id`, `governments.parties[]`, `office_holders.party`, `mandates.party`, `elections.results` (chaves), `cases.parties[]`, `parliament_initiatives.author_party`, `party_financing.party` | sigla normalizada (`PS`, `PSD`, `CDS-PP`, `AD`, `CH`) | ⭐⭐ |
| **Governo / mandato (poder no tempo)** | `governments.id` ← `office_holders.government_id`; `mandates` (município + intervalo) | intervalo `start_date`..`end_date` (NULL=em funções) | ⭐⭐⭐ ("quem governava quando X aconteceu") |
| **Contrato** | `contracts.id` ← `contract_amendments.contract_id` | id estável da fonte | ⭐⭐⭐ |
| **Nº de anúncio** | `announcements.n_anuncio` ↔ `contracts` (via `raw.nAnuncio`) | liga anúncio→contrato | ⭐⭐ |
| **CPV** | `contracts.cpv` (rótulo `"NNNNNNNN-X - desc"`), `mv_authority_cpv`, `ted_notices.cpv` (8 dígitos puros) | código CPV de categoria de aquisição; juntar TED↔contracts por `ted_notices.cpv = left(contracts.cpv, 8)` | ⭐ |
| **URL / domínio (web arquivado)** | `web_archive_snapshots.original_url`, `web_archive_snapshots.domain` | host minúsculo sem `www.`; liga a sítios de entidades (ex: `cm-porto.pt`) | ⭐⭐ (recupera páginas eliminadas/alteradas de uma entidade) |
| **Menção em notícia** | `news_articles.title`/`summary` (GIN tsvector PT), `news_articles.body` (ILIKE), `news_articles.tags[]`/`authors[]` (GIN) | texto livre PT; cruzar por `pg_trgm`/FTS com nomes; `published_at` dá o eixo temporal | ⭐⭐ (fuzzy; liga pessoa/entidade a cobertura noticiosa datada) |

> **✅ Ativo construído (2026-06-05):** o **crosswalk Município ↔ geocod INE ↔ distrito** está
> implementado na tabela `muni_crosswalk` (308 municípios, fonte GEO API PT / CAOP, com fallback
> a partir dos pares geocod↔nome já extraídos do INE em `indicator_values`). Destrava o cruzamento
> entre indicadores (geocod) e contratos/eventos (nome/distrito). Helpers `byGeocod`/`byMunicipio`
> em `repo/muni-crosswalk.ts`. Ver secção 2 (`muni_crosswalk`).

---

## 2. Tabelas de ingestão (dados primários copiados para a nossa DB)

### `contracts` — Contratos públicos
- **Linhagem:** BASE.gov/IMPIC → dados.gov.pt → `sources/base-gov` + `sources/dados-gov/contracts` → upsert.
- **Grão:** um contrato público.
- **Volume:** ordem dos milhões de linhas.

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | id do contrato na fonte |
| `source` | text | origem ("BASE"/"dados.gov") |
| `publication_date` | date | data de publicação |
| `signing_date` | date | data de assinatura |
| `adjudication_date` | date | data da decisão de adjudicação (promovida do `raw`) |
| `contract_type` | text | tipo de contrato |
| `procedure_type` | text | procedimento ("Ajuste Direto", "Concurso público"…) — sinal de risco |
| `contracting_authority` | text | **adjudicante** (entidade pública) → chave Nome |
| `contracting_authority_nif` | text | NIF do adjudicante → chave NIF |
| `contractor` | text | **adjudicatário** (fornecedor) → chave Nome |
| `contractor_nif` | text | NIF do adjudicatário → chave NIF |
| `object_description` | text | objeto do contrato (texto, indexado FTS pt) |
| `cpv` | text | código CPV → chave CPV |
| `value_eur` | numeric | valor (€) |
| `final_value_eur` | numeric | valor final após modificações |
| `price_change_reason` | text | fundamento da alteração de preço |
| `execution_location` | text | "Portugal, <Distrito>, <Município>" → chaves Distrito/Município |
| `raw` | jsonb | payload original cru |
| `ingested_at` | timestamptz | quando foi ingerido |

### `contract_amendments` — Modificações contratuais (aditamentos)
- **Linhagem:** Portal BASE/IMPIC → upsert. **Grão:** uma alteração a um contrato.
- **Liga a:** `contracts.id` via `contract_id`.
- Colunas: `id`, `contract_id`, `reason` (fundamento legal), `act_type`, `amendment_date`, `publication_date`, `altered_price`, `execution_deadline` (dias), `year`, `raw`, `ingested_at`.

### `announcements` — Anúncios de procedimento
- **Linhagem:** Portal BASE/IMPIC → upsert. **Grão:** um anúncio.
- **Valor:** traz `submission_deadline_days` (PrazoPropostas) — indicador de "janela curta" (Fazekas).
- **Liga a:** contratos via `n_anuncio` (no `raw.nAnuncio`); entidade via `entity_nif`.
- Colunas: `id`, `n_anuncio`, `entity_nif`, `entity_name`, `description`, `type_act`, `procedure_model`, `base_price`, `submission_deadline_days`, `publication_date`, `deadline_date`, `year`, `url`, `raw`, `ingested_at`.

### `entities` — Entidades (adjudicantes + adjudicatários, agregados)
- **Linhagem:** derivada da ingestão de contratos + dados.gov entities. **Grão:** uma entidade (por id/NIF).
- Colunas: `id`, `nif` (→ chave NIF), `name` (→ chave Nome), `country_code`, `country`, `num_contracts`, `as_contractor_count`, `as_contractor_value`, `as_authority_count`, `as_authority_value`, `source`, `raw`, `ingested_at`.
- Índices: `pg_trgm` em `name`, prefixo em `nif` — pesquisa rápida de ~200k+ entidades.

### `events` — Eventos / catástrofes (tempo real + histórico)
- **Linhagem:** IPMA (sísmica, avisos), GDACS, Fogos, **PROCIV/ANEPC** (Proteção Civil), **ICNF** (áreas ardidas históricas), notícias → `realtime/sources/*` / conectores históricos → upsert. Históricos curados (seed).
- **Grão:** um evento. Distinção `historic` (curado) vs tempo real.
- Colunas: `id`, `source`, `type`, `title`, `description`, `severity`, `lat`, `lng`, `region`, `occurred_at`, `url`, `raw`, `ingested_at`, `historic`, `metric_value`, `metric_unit`, `municipality` (→ chave Município), `district` (→ chave Distrito).

#### PROCIV / ANEPC — Ocorrências de Proteção Civil (`source="prociv.anepc"`)
- **Fonte:** Autoridade Nacional de Emergência e Proteção Civil (ANEPC). Os dados operacionais do **SADO** (Sistema de Apoio à Decisão Operacional) são expostos publicamente pela API de `api.fogos.pt` — o mirror comunitário oficial usado por imprensa/investigadores. Cobre a taxonomia **completa** de ocorrências (não só fogos): incêndios rurais e urbanos, acidentes rodoviários, buscas e resgates, inundações, riscos tecnológicos (gás/químicos) e operações.
- **Fluxo:** `ingestProciv` (`sources/prociv/connector.ts`) → fetch de 2 endpoints (`/v2/incidents/active` + `/v2/incidents/search?all=1&page=1`) → `archiveRaw` (snapshot JSON cru, `source="prociv.anepc"`, `kind="json"`) → `mapProciv` (parser puro `sources/prociv/parse.ts`) → `upsertEvents` (idempotente, id `prociv-<id>` ON CONFLICT DO UPDATE; alimenta também o Redis live feed). Dedupe entre endpoints pelo id. `AbortSignal.timeout(30s)` + delay 1500 ms entre endpoints; tolerante a endpoint em baixo.
- **Wiring:** script `ingest:prociv` (`apps/api/src/ingest-prociv.ts`, `withLock("ingest:prociv", 1800)` + `ingestion_runs`); **+ fonte realtime** `realtime/sources/prociv.ts` registada em `realtime/registry.ts` (daemon de eventos, intervalo 5 min).
- **Taxonomia `familiaName`/`natureza` (ANEPC) → `type`:** `isFire`/Mato/Agrícola/Povoamento Florestal → `incêndio`; Riscos Tecnológicos+Habitacional → `incêndio-urbano`; Riscos Tecnológicos+gás/químicos → `risco-tecnológico`; Colisão/Despiste/Atropelamento → `acidente`; Busca e Resgate → `resgate`; Inundação/Abastecimento de Água → `cheia`; Operações e Estados de Alerta → `operação`; resto → `proteção-civil`.
- **Severidade:** `important=true` → `vermelho`; estado em curso/despacho → `laranja`; concluída/vigilância → `null`.
- **Chaves de ligação:** `district`/`municipality` (de `district`/`concelho`) ↔ chave Município/Distrito; `occurred_at` (epoch `dateTime.sec` → ISO) ↔ período (cruza com "quem governava", contratos, auditorias); `raw.dico` (DICOFRE 4 díg.) ↔ `muni_crosswalk.geocod`.
- **Campos crus relevantes:** `sadoId`, `dico`, `naturezaCode`, `familiaName`, `especieName`, `status`/`statusCode`, `man`/`terrain`/`aerial` (meios), `regiao`/`sub_regiao`, `weather` (estação meteo mais próxima).

#### ICNF — Áreas Ardidas (incêndios históricos, `source="icnf.areas_ardidas"`, `historic=true`)
- **Fonte:** Instituto da Conservação da Natureza e das Florestas (ICNF), dataset **"Áreas ardidas (desde 1975)"** em `dados.gov.pt` (org ICNF). A cartografia nacional de áreas ardidas é publicada por imposição legal (n.º 5 do art.º 2.º do DL 124/2006, redação do DL 17/2009) através do serviço **WFS público** `https://si.icnf.pt/wfs/areas_ardidas` — uma `FeatureCollection` GeoJSON por camada `BDG:ardida_<ano>`. **Recon ao vivo (2026-06-06):** o dataset dados.gov.pt expõe só WMS/WFS (sem CSV/CKAN tabular), pelo que a ingestão vai diretamente ao WFS GetFeature (GeoJSON, EPSG:4326).
- **Dois esquemas (o parser tolera ambos):** camadas **anuais 2009→atual** = registo **por incêndio** (`Cod_SGIF`/`Cod_ANEPC`, `DH_Inicio`/`DH_Fim`, `PI_DICOFRE`, `PI_Conc`, `PI_Distrit`, `PI_Freg`, `PI_NUTS3`, `Causa_Cod`/`Causa_Tipo`/`Causa_Desc`, `AreaHaSIG`/`AreaHaPov`/`AreaHaMato`/`AreaHaAgri`); camadas **agregadas históricas** `ardida_1975_1989`/`1990_1999`/`2000_2008` = esquema **mínimo** (só `Ano` + `AreaHaSIG`).
- **Fluxo:** `ingestIcnf` (`sources/icnf/connector.ts`) → GetFeature por camada (anuais + agregadas) → `archiveRaw` (snapshot GeoJSON cru, `source="icnf.areas_ardidas"`, `kind="geojson"`) → `mapIcnf` (parser **puro** `sources/icnf/parse.ts`, só importa `parseNum`) → `upsertBurnEvents` (`repo/events-burn.ts`, idempotente; id `icnf-<Cod_SGIF>` ou `icnf-<featureId>` ON CONFLICT DO UPDATE; **escreve as colunas de hazards** `historic`/`metric_value`/`metric_unit`/`municipality`/`district` que o store genérico não preenche). `AbortSignal.timeout(60s)` + delay 1500 ms entre camadas; tolerante a camada em baixo / GeoJSON inválido.
- **Mapeamento → `events`:** `type="incêndio"`, `historic=true`, `metric_value=AreaHaSIG` (área ardida), `metric_unit="ha"`, `municipality=PI_Conc`, `district=PI_Distrit`, `region=PI_NUTS3`, `occurred_at=DH_Inicio` (per-fire) ou `<ano>-01-01` (agregado), `lat`/`lng`=centroide do MultiPolygon. **Severidade por escalão de área:** ≥1000 ha → `vermelho`, ≥100 ha → `laranja`, <100 ha → `verde`.
- **Wiring:** script `ingest:icnf` (`apps/api/src/ingest-icnf.ts`, `withLock("ingest:icnf", 3600)` + `ingestion_runs`; env `ICNF_FROM_YEAR`/`ICNF_TO_YEAR`/`ICNF_NO_AGGREGATE`). Histórico/em-lote (NÃO no daemon realtime de 5 min — é cartografia anual consolidada).
- **Chaves de ligação:** `municipality` (`PI_Conc`) ↔ `muni_crosswalk.municipio` (**recon: 216/216 concelhos distintos batem certo** com o crosswalk); `raw._geocod` (DICOFRE de concelho, 4 díg., derivado de `PI_DICOFRE`) ↔ `muni_crosswalk.geocod`; `district` ↔ chave Distrito; `occurred_at`/`Ano` ↔ período (cruza com "quem governava"). **Cruzamento-alvo:** área ardida por concelho/ano ↔ **contratos de limpeza de matos/reflorestação/gestão de combustível** (`contracts.execution_location`/`municipality`) e fundos (`eu_grants`) — deteta dinheiro de prevenção/recuperação onde mais arde.
- **Verificação ao vivo (2026-06-06):** camada `ardida_2024` ingerida end-to-end → **1558 incêndios** persistidos; os maiores batem certo com o registo histórico (Vila Nova de Paiva 20507 ha, Castro Daire 13736 ha, Sever do Vouga 8310 ha — mega-incêndios de setembro de 2024).

### `parliament_initiatives` — Iniciativas legislativas (AR)
- **Linhagem:** dados abertos do Parlamento → `sources/parlamento/initiatives` → upsert.
- Colunas: `id`, `legislature`, `number`, `type`, `title`, `author_party` (→ chave Partido), `authors[]` (→ chave Pessoa), `submitted_at`, `status`, `url`, `raw`, `ingested_at`.

### `jurisprudence` — Jurisprudência (acórdãos)
- **Linhagem:** DGSI (www.dgsi.pt, IBM/Lotus Domino) → pesquisa full-text por tribunal → `sources/dgsi/acordaos` + `connector` → `archiveRaw` → `upsertJurisprudence` → tabela. **Funcional** (corrigida 2026-06-05). Foco em descritores de corrupção/peculato/prevaricação/tráfico de influência/branqueamento.
- **Fluxo:** por tribunal, `GET /<base>.nsf/<viewId>?SearchView&Query=<crimes>&SearchMax=N` → `parseAcordaos` (tabela Domino: SESSÃO | PROCESSO | RELATOR | DESCRITOR) → opcional enriquecimento de `summary` via documento individual `?OpenDocument` (servido em ISO-8859-1; parser `parseAcordaoDoc`). Script: `ingest:jurisprudence` (`scripts/ingest-jurisprudence.ts`, args `[SearchMax=50] [enrichPerCourt=5]`).
- **Tribunais (base.nsf → viewId, recon 2026-06-05):** STJ `jstj`, TRL `jtrl`, TRP `jtrp`, TRC `jtrc`, TRE `jtre`, TRG `jtrg`. Os `viewId` (UNID Domino de 32 hex) são extraídos da vista por defeito de cada base; se o DGSI os rodar, basta recapturá-los de `/<base>.nsf`.
- **Arquivo cru:** `source_files` com `source="DGSI"`, `kind="html"`, `fileName="acordaos-<tribunal>-search.html"`.
- **Datas:** a página `?SearchView` renderiza a SESSÃO em **MM/DD/YYYY** (ordem americana Domino) — `normalizeDate` converte para ISO e é defensivo (se 1.º componente > 12 → DD/MM).
- **Chaves de ligação:**
  - `process_num` ↔ referência do processo judicial (ex. `1709/16.2JFLSB-D.C1`)
  - `date` ↔ `events.occurred_at`, período (`governments`, `mandates`)
  - `descriptors[]`/`crime_tags[]` ↔ tema de crime (corrupção/peculato/…) — liga a `cases`/`audit_reports` por tema
  - `raw.relator` — nome do relator (→ chave Pessoa, fuzzy)
- Colunas: `id` (`<court>:<docId UNID>` ou `<court>:<process_num>`), `court` (STJ/TRL/…), `process_num`, `date`, `descriptors[]`, `crime_tags[]`, `summary`, `url`, `raw` (inclui `relator`, `docId`), `ingested_at`.

### `audit_reports` — Relatórios/auditorias do Tribunal de Contas
- **Linhagem:** tcontas.pt (scraping HTML) → `sources/tribunal-contas/reports` + `connector` → `archiveRaw` → `upsertAuditReports` → tabela. **Funcional** (Fase 1, Plano E).
- **Fluxo:** `Anos.aspx` → extrai anos disponíveis → `detalhe.aspx?dset=YYYY` (divs `tc-item`) → `parseReports` → upsert. Script: `ingest:audits` (`ingest-audits.ts`, lock `ingest:audits`, 1800 s).
- **Arquivo cru:** `source_files` com `source="Tribunal de Contas"`, `kind="html"`, `fileName="relatorios-auditoria-anos.html"`.
- **Liga a:** `entities.name` via `entity` (→ chave Nome); `contracts.publication_date` via `date` (→ chave Período).
- **Chaves de ligação:**
  - `entity` ↔ `entities.name`, `contracts.contracting_authority` — entidade auditada (fuzzy, `pg_trgm`)
  - `date` ↔ `contracts.publication_date`, `events.occurred_at`, `mandates.start_date/end_date` — período da auditoria
  - `report_num` — referência interna TC (ex: "01/2025")
- Colunas: `id` (`tc:NN-YYYY` ou hash djb2), `title`, `report_num`, `date`, `entity`, `category`, `summary`, `url`, `raw jsonb`, `ingested_at`.

### `indicators` + `indicator_values` — Séries estatísticas (backbone genérico)
- **Linhagem:** INE (API JSON `pindica`), Eurostat, BPstat → `sources/{ine,eurostat,bpstat}/connector` → upsert. **Qualquer série mapeia para aqui.**
- `indicators` (1 linha por indicador): `id` ("ine:0008074"), `source`, `code`, `name`, `theme`, `unit`, `geo_level`, `periodicity`, `source_url`, `last_period`, `meta jsonb`, `updated_at`.
- `indicator_values` (1 linha por observação): `indicator_id` (FK), `region_code` (→ chave geocod), `region`, `period`, `period_year`, `category` (dimensão extra colapsada para compatibilidade), `value`, **`dims jsonb`** (todas as dimensões brutas do ponto, ex. `{"dim_1":"1","dim_1_t":"Total","dim_3":"28211_2840","dim_3_t":"Furto"}`). PK = (indicator_id, region_code, period, category).
- **`dims jsonb` (migração 022):** preserva TODAS as dimensões do ponto INE (dim_1/dim_1_t, dim_2/dim_2_t, dim_3/dim_3_t, …). Antes o mapper colapsava só a mais granular em `category` e perdia o resto. `category` mantém-se para retrocompatibilidade e como chave de conflito.
- **Cobertura INE (2026-06-04):** ~34 indicadores curados e validados ao vivo (5 temas): justiça/segurança (2), finanças públicas autárquicas (7, sendo 5 novos: relação receitas/despesas, receitas/hab, dívida/hab, dívida por natureza, proporção impostos), habitação (4), saúde (4), proteção social (4 novos: RSI N.º, RSI ‰, RSI €, desemprego N.º), população (2), trabalho (2), ambiente (3), economia (3), educação (2), ciência (1).

### `indicators` / `indicator_values` — Portais Municipais Abertos (CKAN/ODS)

- **Linhagem:** portais municipais open-data (CKAN CSV download, Opendatasoft v1/v2) → `sources/municipios-open/{client,parse,connector}` → `archiveRaw` + upsert em `indicators` + `indicator_values`. Orquestrado por `ingestMunicipios` em `ingest-indicators.ts`.
- **Protocolo CKAN:** download directo do URL de recurso CSV (vários portais PT têm `datastore_active=true` mas retornam 404 em `datastore_search`; o download directo funciona). Parsing com `parseCsvRecords` (tolerante, suporta `'` e `"`, delimitador `,`/`;`).
- **Protocolo ODS:** `odsRecords()` tenta primeiro ODS v2 (`/api/explore/v2.1/catalog/datasets/{id}/records`) e faz fallback para ODS v1 (`/api/records/1.0/search/`). Normaliza ambos para array plano de objectos.
- **Configuração por dataset:** `MuniDatasetCfg` especifica `valueCol`, `periodCol`, `categoryCol`; `MuniDatasetEntry` adiciona `platform`/`baseUrl`/`ckanDownloadUrl`/`odsDatasetId`.
- **`indicator.id`:** `municipio:<muni-slug>:<dataset-slug>` (ex: `municipio:porto:atd-presencial-por-area`).
- **`indicator.source`:** `Município:<nome>` (ex: `Município:Porto`).
- **`region_code` / `region`:** nome do município (ex: `"Porto"`).
- **`category`:** coluna `categoryCol` (rubrica, área de atendimento, assunto, …).
- **`dims jsonb`:** todas as colunas restantes não mapeadas em `value`/`period`/`category`.
- **`geoLevel`:** fixo `"município"`.
- **Arquivo cru:** `source_files` com `source="municipios:<muni-slug>"`, `kind="csv"|"json"`.

**Datasets curados (validados ao vivo 2026-06-04):**

| `indicator.id` | Município | Fonte / Protocolo | Colunas | Período | Tema |
|---|---|---|---|---|---|
| `municipio:porto:atd-presencial-por-area` | Porto | Porto Digital CKAN CSV | `Área de Atendimento`, `Ano`, `Proc. ATD Presencial` | 2017–2022 | administração municipal |
| `municipio:porto:bde-registos-por-assunto` | Porto | Porto Digital CKAN CSV | `Assunto`, `Ano`, `BdE Total` | 2015–2022 | economia local |

**Chaves de ligação:**
- `region_code` = nome município → liga a `municipalities.name` (eixo territorial) e a `mandates.municipality` (quem presidia quando).
- `period_year` → cruza com `contracts.publication_date`, `indicator_values` INE (mesmo município + ano), `events`, `governments`.
- `indicator.theme` = `"economia local"` (BdE) → liga a `contracts.cpv` (licenciamento) e `entities` (adjudicatários).

**Nota ODS:** em 2026-06-04 não foi encontrado nenhum portal municipal PT com ODS API activa nas tentativas (Cascais, Lisboa, Sintra, Funchal, Setúbal — todos ECONNREFUSED ou 404 nos endpoints ODS). O cliente `odsRecords()` e o mapper estão implementados e testados com fixture ODS v1 real; a entrada ODS em `MUNI_DATASETS` está ativa mas tolerante (skip silencioso se 0 registos).

### `indicators` / `indicator_values` — Transparência (emprego público DGAEP)

- **Linhagem:** Portal Transparência / DGAEP → dados.gov.pt (CKAN/uData) → `sources/transparencia/connector` (`ingestTransparencia`) → `archiveRaw` + upsert em `indicators` + `indicator_values`.
- **Dataset slug:** `evolucao-do-numero-de-trabalhadores-na-administracao-publica`
- **Recurso:** XLSX trimestral, 1 sheet, ~28 linhas de dados, colunas: `Data de atualização`, `Data de referência`, `População empregada a nível nacional`, `Trabalhadores na AP`, `Observações`.
- **Período:** trimestral (2019-Q1 → presente); `period` = `YYYY-QN`.
- **Grão:** um valor por indicador × trimestre. `region_code` = `"PT"` (dados nacionais).
- **Indicadores produzidos:**

| `indicator.id` | `indicator.code` | `name` | `unit` |
|---|---|---|---|
| `transparencia:pop-empregada-nacional` | `pop-empregada-nacional` | População empregada a nível nacional (trimestral) | N.º |
| `transparencia:trabalhadores-ap` | `trabalhadores-ap` | Trabalhadores na Administração Pública (trimestral) | N.º |

- **`dims jsonb`:** `{ "data_atualizacao": "YYYY-QN", "observacoes": "..." }` (preenchido quando presente na linha; `observacoes` aparece apenas nas linhas com dados provisórios).
- **`category`:** `""` (sem subcategoria — dados são nacionais sem breakdown adicional).
- **Chaves de ligação:**
  - `period` / `period_year` → cruzamento com contratos, eventos, governos, mandatos (eixo temporal).
  - `region_code = "PT"` → nível país; não liga directamente ao eixo município. Para cruzamento territorial, usar indicadores INE (geocod por município).
- **Nota — entidade↔NIF (fast-follow):** os datasets DGAEP por subsetor/área governativa (`distribuicao-dos-trabalhadores-nas-administracoes-publicas-por-subsetor-e-area-governativa`) incluem o código de subsetor (AC/AL/FSS/RAA/RAM) e a área governativa. Numa fase seguinte, importar esses dados com `region_code = <código_subsetor>` e ligar a `entities` por nome de área governativa → permite cruzar evolução de pessoal com contratos da mesma entidade.
- **Arquivo cru:** `source_files` com `source="Transparência"`, `kind="xlsx"`, ficheiro em `data/raw/transparncia/YYYY-MM-DD/transparencia-emprego-ap-YYYY-MM-DD.xlsx` (slug sem acento de "Transparência").

### `indicators` / `indicator_values` — Portal Transparência SNS (Opendatasoft)

- **Linhagem:** `transparencia.sns.gov.pt` (Opendatasoft v2.1, 144 datasets) → reutiliza `odsRecords()` de `sources/municipios-open/client.ts` → `sources/transparencia-sns/{parse,connector}` → `archiveRaw` + upsert em `indicators` + `indicator_values`. Orquestrado por `ingestTransparenciaSns` em `ingest-indicators.ts` (allSettled, label `"SNS"`).
- **API:** `GET /api/explore/v2.1/catalog/datasets/<dataset>/records?limit=<rows>` (catálogo descoberto ao vivo via `/catalog/datasets`). `SNS_ROWS=10000` por dataset.
- **Configuração por dataset:** `SnsDatasetCfg` especifica `dataset`, `valueCol`, `periodCol`, `regionCols[]` (1ª não-vazia → region; vazio → nacional `PT`/Portugal), `categoryCol?`, `theme`, `unit`, `periodicity`, `geoLevel?`. Lista curada em `SNS_DATASETS`.
- **`indicator.id`:** `sns:<dataset>` (ex: `sns:conta-do-servico-nacional-de-saude`). **`indicator.source`:** `SNS`. **`indicator.sourceUrl`:** `https://transparencia.sns.gov.pt/explore/dataset/<dataset>`.
- **`region_code` / `region`:** instituição/ARS/região (1ª `regionCols` não-vazia) ou `PT`/`Portugal` (datasets nacionais como a Conta do SNS).
- **`period`:** data normalizada do `periodCol` — `YYYY-MM-DD` colapsa para `YYYY-MM` (granularidade mensal); datasets de eventos (`periodicity:"diária"`, ex. contratos `portal-base`) preservam o dia.
- **`category`:** `categoryCol` quando definida (ex. `indicador` na monitorização sazonal, `tipos_de_contrato` no portal-base).
- **`dims jsonb`:** todas as colunas restantes não mapeadas em `value`/`period`/`category`/`regionCols`; objectos aninhados (ex. `localizacao_geografica`) são serializados em JSON string.
- **Arquivo cru:** `source_files` com `source="sns"`, `kind="json"`, ficheiro em `data/raw/sns/YYYY-MM-DD/<dataset>.json`.

**Datasets curados (validados ao vivo 2026-06-05 via catalog API):**

| `indicator.id` | Dataset | Valor | Período | Região | Categoria | Tema |
|---|---|---|---|---|---|---|
| `sns:conta-do-servico-nacional-de-saude` | Conta do SNS | `execucao_acumulada_despesa_efectiva` (M€) | `tempo` (mensal) | nacional (PT) | — | finanças públicas |
| `sns:demora-media-antes-da-cirurgia` | Demora Média antes da Cirurgia | `demora_media_antes_da_cirurgia` (dias) | `tempo` | `instituicao`/`regiao` | — | saúde |
| `sns:monitorizacao-sazonal-csh` | Atividade Cuidados Saúde Hospitalares | `valor` | `periodo` | `ars` | `indicador` | saúde |
| `sns:monitorizacao-sazonal-csp` | Atividade Cuidados Saúde Primários | `valor` | `periodo` | `ars` | `indicador` | saúde |
| `sns:tempo-medio-de-pagamento-das-instituicoes-do-sns-a-fornecedores` | Prazo Médio de Pagamento a Fornecedores | `prazo_medio_de_pagamento` (dias) | `tempo` | `instituicao`/`regiao` | — | finanças públicas |
| `sns:despesa-com-medicamentos-nos-hospitais-do-sns` | Despesa com Medicamentos nos Hospitais | `encargos_sns_hospitalar` (€) | `tempo` | `regiao` | — | finanças públicas |
| `sns:utentes-inscritos-em-cuidados-de-saude-primarios` | Utentes Inscritos em CSP | `utentes_inscritos_csp` (N.º) | `periodo` | `aces`/`ars` | — | saúde |
| `sns:portal-base` | Contratos Públicos do SNS (por NIF) | `preco_contratual` (€) | `data_de_celebracao_do_contrato` (diária) | `entidades_adjudicantes_normalizado` | `tipos_de_contrato` | contratação pública |

**Chaves de ligação:**
- `region` = nome da instituição/hospital (ex. `"Unidade Local de Saúde de Braga, EPE"`) → liga a `entities`/`contracts.contracting_entity` (mesma entidade de saúde). `sns:portal-base` traz NIFs (`nifs_dos_adjudicantes`/`nifs_das_adjudicatarias` em `dims`) → cruzamento directo com `entities.nif` e `contracts` (eixo NIF).
- `period` / `period_year` → eixo temporal (cruza com contratos, eventos, governos, "quem governava").
- `theme="contratação pública"` (`sns:portal-base`) → liga a `contracts`/`announcements` (contratos de saúde por entidade e NIF).

### `indicators` / `indicator_values` — SICO-eVM (mortalidade semanal por concelho)

- **Linhagem:** repositório aberto `dssg-pt/dados-SICOeVM` (espelho dos dados da SICO-eVM, plataforma de vigilância da mortalidade da DGS) → CSV raw no GitHub → `sources/sico-evm/{parse,connector}` → `archiveRaw` + upsert em `indicators` + `indicator_values`. Orquestrado por `ingestSicoEvm` em `ingest-indicators.ts` (allSettled, label `"SICO-eVM"`). SEM migração nova — mapeia para o backbone `indicators`/`indicator_values`.
- **Fonte (confirmada ao vivo 2026-06-05):** `https://raw.githubusercontent.com/dssg-pt/dados-SICOeVM/master/mortalidade_concelhos.csv` — **ramo `master`** (o `main` sugerido devolve 404). Matriz "larga": coluna `Semana` (formato `WW-YYYY`, ex. `01-2014`) + 1 coluna por concelho (≈278 concelhos); cada célula = nº de óbitos semanal (INT ≥ 0). ~540 linhas (semanas de Jan-2014 em diante). Existe também `mortalidade.csv` (por região/grupo etário/causa) — fast-follow.
- **Mapeamento (parser puro `mapSicoEvmConcelhos`):** "despivota" a matriz → 1 `IndicatorValue` por célula (semana × concelho). `indicator.id="sico-evm:mortalidade-concelhos"`, `source="SICO-eVM"`, `theme="saúde"`, `unit="óbitos"`, `geo_level="concelho"`, `periodicity="semanal"`.

| `indicator.id` | code | nome | unit | geo_level | periodicity |
|---|---|---|---|---|---|
| `sico-evm:mortalidade-concelhos` | `mortalidade-concelhos` | Mortalidade semanal por concelho (SICO-eVM) | óbitos | concelho | semanal |

- **`region_code` / `region`:** nome do concelho em minúsculas, como no CSV (ex. `lisboa`, `porto`, `vila nova de gaia`).
- **`period` / `period_year`:** `WW-YYYY` normalizado para **`YYYY-WNN`** (ex. `01-2014` → `2014-W01`); `period_year` = ano derivado (2014). `category=""` (a região carrega o concelho).
- **`dims` (jsonb):** `{ concelho, semana }` — `semana` preserva o valor original `WW-YYYY` (preservação máxima).
- **Arquivo cru:** `source_files` com `source="SICO-eVM"`, `kind="csv"`, ficheiro em `data/raw/sico-evm/YYYY-MM-DD/mortalidade_concelhos-YYYY-MM-DD.csv`.

**Chaves de ligação:**
- `region`/`region_code` = concelho → liga ao eixo geográfico municipal (cruza com `indicator_values` municipais INE, portais municipais, e entidades/contratos por município).
- `period_year` → eixo temporal (cruza com governos/autarcas — "quem governava" —, catástrofes históricas e séries INE de saúde/população).

### `indicators` / `indicator_values` — SIEJ (crimes registados por município)

- **Linhagem:** DGPJ / Estatísticas da Justiça (SIEJ) → dataset `crimes-registados-2014-1993-por-localizacao` no **dados.gov.pt** → ficheiro XLSX `Crimesregistados20141993porlocalizacao.xlsx` → `sources/siej/{parse,connector}` → `archiveRaw` + upsert em `indicators` + `indicator_values`. Orquestrado por `ingestSiej` em `ingest-indicators.ts` (allSettled, label `"SIEJ"`) **e** por script próprio `ingest-siej.ts` (lock `ingest:siej`, `bun run ingest:siej`). SEM migração nova — mapeia para o backbone `indicators`/`indicator_values`.
- **VALOR (porquê esta fonte):** é a **ÚNICA série de criminalidade com granularidade de MUNICÍPIO** disponível como dado aberto. A série de criminalidade do INE (e a série moderna do SIEJ em `numeros.justica.gov.pt` / `estatisticas.justica.gov.pt`) só descem a **NUTS** — redundante com o que já temos. Esta dá **município × ano**.
- **Fonte (confirmada ao vivo 2026-06-05):** URL resolvido dinamicamente via API uData (`resolveResourceUrl(slug, /\.xlsx$/i)`) → `https://dados.gov.pt/s/dadosGovFiles/Crimesregistados20141993porlocalizacao.xlsx` (HTTP 200, ~62 KB). Sheet "larga": col 0 `Distrito (Infração)`, col 1 `Município (Infração)`, cols 2..23 = `"<ANO> Nº Crimes"` (2014 → 1993). Valores com **separador de milhares por vírgula** (`"1,392"` = 1392) e segredo estatístico `".."` (→ null). 366 linhas (365 de dados, incl. linha `N.E.` = Não Especificado).
- **Mapeamento (parser puro `mapSiejCrimesMunicipio`):** "despivota" a matriz → 1 `IndicatorValue` por célula (município × ano). **Dedupe por `(município, ano)` preferindo o valor real ao segredo `".."`** — o ficheiro lista alguns municípios das ilhas 2× (linha da ilha detalhada com valor real + linha de agrupamento mais lato com `".."`); um "last-wins" ingénuo descartaria o real (ex.: Funchal 2014 = 2936). `indicator.id="siej:crimes-registados-municipio"`, `source="SIEJ"`, `theme="justiça"`, `unit="N.º"`, `geo_level="município"`, `periodicity="anual"`.

| `indicator.id` | code | nome | unit | geo_level | periodicity |
|---|---|---|---|---|---|
| `siej:crimes-registados-municipio` | `crimes-registados-municipio` | Crimes registados pelas autoridades policiais, por município (1993–2014) | N.º | município | anual |

- **`region_code` / `region`:** nome do município como no ficheiro (ex. `Lisboa`, `Porto`, `Águeda`). `category=""` (a região carrega o município; sem subtipo de crime nesta tabela).
- **`period` / `period_year`:** ano (`"2014"`, `period_year=2014`). Série anual 1993–2014 (22 anos).
- **`dims` (jsonb):** `{ distrito, municipio }` — preserva o distrito de infração (preservação máxima).
- **Run ao vivo executado (2026-06-05):** **6842 valores** (311 municípios distintos × 22 anos), 7392 células com valor + 638 segredo estatístico no raw; após dedupe/recuperação de ilhas, só **1 município fica all-null** (Santa Cruz da Graciosa). Spot-checks: Lisboa 2014 = 37803, Porto 1993 = 22243 / 2014 = 15212, Funchal 2014 = 2936 (recuperado do dedupe). Arquivo cru em `data/raw/siej/YYYY-MM-DD/siej-crimes-municipio-YYYY-MM-DD.xlsx`.
- **GAP honesto (limite da série):** a série municipal pública termina em **2014** (o ficheiro aberto da DGPJ não foi prolongado). Os dados pós-2014 do SIEJ por localização existem apenas na **tabela dinâmica SharePoint** (`estatisticas.justica.gov.pt/sites/siej`, sem endpoint de export estável; as URLs `.aspx` devolvem 404 a fetch direto) e a API de dados abertos moderna (`apiestatisticas.justica.gov.pt/OpenData/api/PT/Policias/CriminalidadeRegistada/...`, HTTP 200 verificado) **só expõe o nacional por tipo de crime** (Ano/TipoCrimeN1-3/NumeroCrimes) — sem geografia. Extensão pós-2014 ao nível municipal = fast-follow (requer scraping da tabela dinâmica SharePoint).

**Chaves de ligação:**
- `region`/`region_code` = município → liga ao eixo geográfico municipal via `muni_crosswalk` (cruza com séries municipais INE, contratos/entidades por município, autarcas/eleitos, e mortalidade SICO-eVM).
- `dims.distrito` → eixo distrital. `period_year` → eixo temporal (cruza com "quem governava" e séries INE).

### `indicators` / `indicator_values` — SNIRH (armazenamento mensal nas albufeiras)

- **Linhagem:** SNIRH / Agência Portuguesa do Ambiente (APAmbiente) → secção **"Dados Sintetizados" → Albufeiras** → página HTML estável `tabelageral.php` → `sources/snirh/{parse,connector}` → `archiveRaw` + upsert em `indicators` + `indicator_values`. Orquestrado por script próprio `ingest-snirh.ts` (lock `ingest:snirh`, `bun run ingest:snirh`). SEM migração nova — mapeia para o backbone `indicators`/`indicator_values`.
- **VALOR (porquê esta fonte):** primeira série **ambiental/hídrica** da plataforma — % de armazenamento das albufeiras por bacia hidrográfica, mensal, com ~16 anos de histórico. Cruza secas/cheias com "quem governava", catástrofes (PROCIV/IPMA) e contratos de obras hidráulicas.
- **Fonte (confirmada ao vivo 2026-06-05):** `https://snirh.apambiente.pt/snirh/_dadossintese/albufeiras/tabelas/tabelageral.php?percOUvolum=0&anohi={ANO}` (HTTP 200, ~23 KB, charset **ISO-8859-1** → decodificado como latin1). Cada `anohi=Y` devolve uma matriz com: cabeçalho de **12 bacias** (ARADE, AVE, CÁVADO/RIBEIRAS COSTEIRAS, DOURO, GUADIANA, LIMA, MIRA, MONDEGO, RIBEIRAS DO ALGARVE, RIBEIRAS DO OESTE, SADO, TEJO), linha de **capacidade total** (hm³ = 10⁶ m³) por bacia, e **3 blocos** de 12 meses (OUT→SET): `Média` (climatologia, ignorada), ano hidrológico `Y-1/Y` e `Y/Y+1`. Âncoras de 2 em 2 anos (2010..2024) cobrem 2009/10–2024/25 sem lacunas (upsert idempotente absorve sobreposições).
- **Mapeamento (parser puro `mapSnirhArmazenamento`, import-free):** "despivota" a matriz → 1 `IndicatorValue` por célula (bacia × mês). Ano hidrológico português Out→Set → período **civil** `YYYY-MM` (OUT/NOV/DEZ no 1.º ano; JAN..SET no 2.º). `indicator.id="snirh:armazenamento-albufeiras-pct"`, `source="SNIRH"`, `theme="ambiente"`, `unit="%"`, `geo_level="bacia hidrográfica"`, `periodicity="mensal"`.

| `indicator.id` | code | nome | unit | geo_level | periodicity |
|---|---|---|---|---|---|
| `snirh:armazenamento-albufeiras-pct` | `armazenamento-albufeiras-pct` | Armazenamento mensal nas albufeiras por bacia hidrográfica (% da capacidade) | % | bacia hidrográfica | mensal |

- **`region_code` / `region`:** nome canónico da bacia hidrográfica em maiúsculas (ex. `DOURO`, `TEJO`, `GUADIANA`). `category=""` (a região carrega a bacia).
- **`period` / `period_year`:** civil `YYYY-MM` (ex. `2024-10`); série mensal 2009-10 → 2025-09.
- **`dims` (jsonb):** `{ bacia, mes, ano_hidrologico, capacidade_hm3 }` — `mes` = mês hidrológico original (`OUT`…`SET`), `ano_hidrologico` = rótulo do bloco (`2024/2025`), `capacidade_hm3` = capacidade total da bacia (preservação máxima).
- **Run ao vivo executado (2026-06-05):** **2304 valores** (12 bacias × 192 meses = 16 anos hidrológicos), 8 snapshots HTML arquivados (`data/raw/snirh-albufeiras/YYYY-MM-DD/snirh-albufeiras-tabelageral-{ANO}.html`). Spot-checks vs fixture: DOURO 2024-10 = 72.4 %, GUADIANA 2025-04 = 97.4 %, ARADE 2023-10 = 25.5 %.

**Chaves de ligação (JOIN região↔`muni_crosswalk`):**
- A granularidade pública **estável** é a **bacia hidrográfica** (12), não a albufeira/concelho. O JOIN a `muni_crosswalk` é por **bacia → distritos dominantes** (1:N), não 1:1. Mapa indicativo (distritos predominantes por bacia, para cruzar com `muni_crosswalk.distrito`): DOURO→{Bragança, Vila Real, Viseu, Guarda, Porto}; TEJO→{Santarém, Lisboa, Portalegre, Castelo Branco}; GUADIANA→{Beja, Évora, Portalegre}; SADO→{Setúbal, Beja}; MONDEGO→{Coimbra, Viseu, Guarda}; AVE→{Braga, Porto}; CÁVADO/RIBEIRAS COSTEIRAS→{Braga, Viana do Castelo}; LIMA→{Viana do Castelo}; MIRA→{Beja}; ARADE + RIBEIRAS DO ALGARVE→{Faro}; RIBEIRAS DO OESTE→{Leiria, Lisboa, Santarém}.
- **GAP honesto (limite da fonte):** os **níveis hidrométricos por estação de rio** e as séries **por albufeira individual** (com concelho) ficam atrás da UI interativa stateful "Dados de Base" (`_dadosbase/…/janela_verdados.php`), cujo export depende do estado de filtros guardado na `PHPSESSID` — **sem URL de export estável/parametrizável** (verificado ao vivo: pedidos diretos devolvem "sessão terminou"). A granularidade albufeira→concelho e os níveis de rio são fast-follow (requerem replay do fluxo de sessão ou um canal open-data alternativo).

### `indicators` / `indicator_values` — OpenAQ (qualidade do ar, séries diárias por estação)

- **Linhagem:** OpenAQ API **v3** → `GET /v3/locations?iso=PT` (estações PT + sensores) + `GET /v3/sensors/{id}/days` (série diária por sensor) → `sources/openaq/{parse,connector}` → `archiveRaw` (JSON cru) + upsert em `indicators` + `indicator_values`. Orquestrado por `ingest-openaq.ts` (lock `ingest:openaq`, `bun run ingest:openaq`). SEM migração nova — mapeia para o backbone `indicators`/`indicator_values`.
- **VALOR (porquê esta fonte):** primeira série de **qualidade do ar** (poluentes PM2.5/PM10/NO₂/O₃/SO₂/CO) por **estação × dia**, com histórico multi-ano. Cruza poluição com "quem governava", indústria (CAE/atividade), tráfego e saúde (séries SNS/INE) por concelho.
- **⚠️ Chave de API obrigatória (recon ao vivo 2026-06-06):** a v3 **exige** `X-API-Key`. Sem chave, **qualquer** endpoint `/v3` devolve `HTTP 401 {"message":"Unauthorized. A valid API key must be provided in the X-API-Key header."}` (confirmado ao vivo em `GET /v3/locations?iso=PT`). O conector lê `OPENAQ_KEY` (ou `OPENAQ_API_KEY`); **sem chave** a ingestão regista um run `done`/skipped e sai limpo (não rebenta). Registo gratuito em `https://explore.openaq.org/`.
- **Fixtures (forma EXATA do contrato):** capturadas do **OpenAPI spec público** `https://api.openaq.org/openapi.json` (HTTP 200) — define `Location`, `SensorBase`, `ParameterBase`, `DailyData`, `Period`/`DatetimeObject`, `Coverage`. Ficheiros: `apps/api/tests/fixtures/openaq-locations-pt.json`, `openaq-sensor-3920-days.json`.
- **Mapeamento (parser puro `parseLocations` + `mapSensorDays`, import-free):** `parseLocations` filtra os sensores de poluentes (`AIR_PARAMS`); `mapSensorDays` "despivota" a série diária de cada sensor → 1 `IndicatorValue` por dia. **1 indicador por parâmetro** (`openaq:air-quality-{param}`). `source="OpenAQ"`, `theme="ambiente"`, `unit="µg/m³"`, `geo_level="estação"`, `periodicity="diária"`.

| `indicator.id` | code | nome | unit | geo_level | periodicity |
|---|---|---|---|---|---|
| `openaq:air-quality-pm25` | `air-quality-pm25` | Qualidade do ar — PM2.5 (média diária por estação) | µg/m³ | estação | diária |
| `openaq:air-quality-pm10` | `air-quality-pm10` | Qualidade do ar — PM10 (média diária por estação) | µg/m³ | estação | diária |
| `openaq:air-quality-no2` | `air-quality-no2` | Qualidade do ar — NO₂ (média diária por estação) | µg/m³ | estação | diária |
| `openaq:air-quality-o3` | `air-quality-o3` | Qualidade do ar — O₃ (média diária por estação) | µg/m³ | estação | diária |
| `openaq:air-quality-so2` / `…-co` | idem | SO₂ / CO (média diária por estação) | µg/m³ | estação | diária |

- **`region_code` / `region`:** `region_code` = **id da estação** (Location.id, ex. `2161`); `region` = nome da estação (ex. `Entrecampos`). `category` = nome do parâmetro (`pm25`/`pm10`/`no2`/`o3`).
- **`period` / `period_year`:** civil `YYYY-MM-DD` (data local do início do dia, `period.datetimeFrom.local`); série **diária**. `value` = média diária (`DailyData.value`); dia sem dados → `value=null` (period preservado).
- **`dims` (jsonb):** `{ station, station_id, param, concelho, locality, units, param_display, lat, lng, coverage_pct, observed_count }` — preservação máxima (estação, coordenadas, cobertura do dia, parâmetro de apresentação).

**Chaves de ligação (JOIN estação↔`muni_crosswalk`):**
- Cada estação OpenAQ traz `locality` (≈ concelho/cidade, ex. `Lisboa`, `Valongo`). O conector resolve o concelho via `byMunicipio(locality)` de `repo/muni-crosswalk` (match exato case-insensitive → fallback por prefixo único) e guarda o resultado em `dims.concelho`; cai para `locality` quando não há match. Daí cruza com `indicator_values`/`events`/contratos por concelho/distrito.
- **GAP honesto:** sem `OPENAQ_KEY` no ambiente/`.env.example` no momento da entrega, **a ingestão ao vivo não foi corrida** (401 esperado). Entregues: schema (backbone reutilizado), parser puro testado em fixture REAL (forma do OpenAPI spec) e conector que lê a chave de env — funciona end-to-end assim que `OPENAQ_KEY` for definida (validado: com chave dummy o fetch atinge `/v3/locations?iso=PT` e devolve 401, provando o wiring de URL + header).

### `eu_grants` — Beneficiários/Operações Fundos Europeus (PRR)

- **Linhagem:** Estrutura de Missão PRR / dados.gov.pt → `sources/fundos-eu/connector` (`ingestFundosEu`) → `archiveRaw` + `upsertEuGrants` → tabela.
- **Dataset slug:** `dataset-estrutura-de-missao-prr-entidades-1`
- **Recurso:** XLSX (~40 MB, ~760k linhas), atualizado regularmente.
- **Migração:** `025_eu_grants.sql`.
- **Grão:** uma relação entidade × projecto (beneficiário ou fornecedor de um projecto PRR).
- **Script de ingestão:** `ingest:eu-grants` (`ingest-eu-grants.ts`, `withLock("ingest:eu-grants", 3600)` + `ingestion_runs` + `cacheInvalidateAll`).
- **Colunas nativas mapeadas:**

| Coluna nativa | Coluna DB | Nota |
|---|---|---|
| `nif_entidade` | `beneficiary_nif` | 9 dígitos; `cd_entidade = nif_entidade` (redundante) |
| `ds_entidade` | `beneficiary_name` | nome em MAIÚSCULAS |
| `cd_projeto` | `operation_title` | código único do projecto PRR (ex: `14/C16-i02/2023.P7482`) |
| `valor_contratado` | `approved_amount` | montante aprovado/contratado (€) |
| `valor_pago` | `paid_amount` | montante pago até à data de referência |
| `localizacao_sede` | `municipality` | município (texto) |
| `papel_entidade` | `raw.papel_entidade` | "Beneficiário Final", "Beneficiário Intermediário", "Fornecedor" |

- **Campos derivados/fixos:**
  - `programme = "PRR"`, `fund = "RRF"` (fixo para esta fonte).
  - `region`, `start_date`, `end_date`, `status`: `null` — disponíveis no dataset "Projetos" (join por `cd_projeto`; fast-follow).
  - `id` = `prr:<cd_projeto>:<nif>:<município>` (estável, determinístico).

- **Normalização NIF:** dígitos extraídos com regex; `null` se resultado ≠ 9 dígitos. Suporta prefixos "PT", espaços, separadores.

- **Chaves de ligação:**
  - `beneficiary_nif` ↔ `entities.nif`, `contracts.contractor_nif`, `contracts.contracting_authority_nif` → **empresa que recebe subsídio E tem contratos públicos = lead forte**
  - `municipality` ↔ `municipalities.name`, `contracts.execution_location` (campo 3), `mandates.municipality` → eixo territorial
  - `operation_title` (cd_projeto) ↔ dataset "Projetos" PRR (join para datas e sumário)
  - `programme` / `fund` → filtro por fonte de financiamento

- **Casos de uso anti-corrupção:**
  - `SELECT * FROM eu_grants g JOIN contracts c ON c.contractor_nif = g.beneficiary_nif` → empresa recebe subsídio PRR E tem contratos adjudicados por entidades públicas
  - `SELECT * FROM eu_grants g JOIN entities e ON e.nif = g.beneficiary_nif WHERE e.num_contracts > N` → beneficiários PRR com histórico de contratação pública elevado

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `prr:14/C16-i02/2023.P7482:501373357:Braga` |
| `programme` | text | `"PRR"` |
| `fund` | text | `"RRF"` |
| `beneficiary_name` | text | `"IAPMEI - AGÊNCIA PARA A COMPETITIVIDADE E INOVAÇÃO, I.P."` |
| `beneficiary_nif` | text | `"501373357"` (9 dígitos) → **chave NIF** |
| `operation_title` | text | código do projecto PRR |
| `approved_amount` | numeric | valor contratado (€) |
| `paid_amount` | numeric | valor pago (€) |
| `municipality` | text | `"Braga"` → **chave Município** |
| `region` | text | `null` (fast-follow: dataset Projetos) |
| `start_date` | date | `null` (fast-follow) |
| `end_date` | date | `null` (fast-follow) |
| `status` | text | `null` (fast-follow) |
| `url` | text | `null` |
| `raw` | jsonb | linha original completa (todas as colunas nativas) |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `beneficiary_nif`, `municipality`, `programme`.

#### `eu_grants` (2.º produtor) — Pagamentos PAC FEAGA/FEADER (IFAP)

- **Reutiliza a mesma tabela `eu_grants`** (SEM nova migração) com `programme` = `PAC-FEAGA` / `PAC-FEADER` / `PAC-FEAGA-FEADER`.
- **Linhagem:** IFAP — motor de pesquisa público "Pagamentos efetuados aos beneficiários do FEAGA e do FEADER" → `sources/ifap/connector` (`ingestIfap`) → GET form (ViewState) → POST multipart de pesquisa + paginação AJAX (`partial/ajax`) → `archiveRaw` (HTML/CDATA) → `parseIfap` (parser puro) → `mapIfapRowToGrant` → `upsertEuGrants`.
- **Fonte (recon ao vivo 2026-06-05):** `https://apj13.ifap.pt/idigital.consultarFundos/pub/procurar.xhtml` (aplicação **JSF/PrimeFaces 12.0**). Página informativa: `https://www.ifap.pt/portal/efetuados-feaga-feader`.
- **Campos de formulário confirmados:** `content:exercicio` (ano; só **2024 e 2025** disponíveis — **retenção ~2 anos, ingestão urgente**), `content:denominacao`, `content:nomeGrupo`, `content:nifGrupo`, `content:distrito` (cód. 2 díg.), `content:concelho` (cód. 2 díg.), `content:medida`, `content:montanteMinimo/Maximo`, `content:procurar`, `javax.faces.ViewState`. Resultado: tabela `table-bordered`, **100 registos/página**.
- **Paginação confirmada:** postback AJAX ao link `content:j_idtNN:seguinte` com `javax.faces.partial.execute=<seguinteId>`, `javax.faces.partial.render=content`, `javax.faces.behavior.event=action` → `<partial-response><update id="content"><![CDATA[<form…>]]>`; o CDATA contém a página seguinte (parse directo).
- **Grão:** uma linha = (beneficiário × distrito/concelho × medida × exercício). Linhas de subtotal `<tr class="info">` (medida `Total`) são **ignoradas** pelo parser.
- **Script de ingestão:** `ingest:ifap` (`ingest-ifap.ts`, `withLock("ingest:ifap", 3600)` + `ingestion_runs` + `cacheInvalidateAll`). Env vars: `IFAP_YEARS` (CSV anos; default [ano-1, ano-2]), `IFAP_DISTRITOS` (CSV cód. distrito; default nacional), `IFAP_MAX_SLICES`.
- **Colunas nativas mapeadas:**

| Coluna nativa (HTML) | Coluna DB | Nota |
|---|---|---|
| Denominação | `beneficiary_name` | nome do beneficiário (MAIÚSCULAS) |
| NIF do Grupo de Empresas | `beneficiary_nif` | 9 díg. ou `null` (NIF individual **não** é exposto por privacidade — quase sempre `null`) |
| Distrito (`<h4>01 04</h4>AVEIRO/…`) | `region` | nome do distrito (ex.: `AVEIRO`); cód. em `raw.distritoCodigo` |
| Concelho (`…/AROUCA`) | `municipality` | nome do concelho (ex.: `AROUCA`); cód. em `raw.concelhoCodigo` |
| Medida (`<h4>I.1</h4>desc`) | `operation_title` | `<código> — <descrição>` (ex.: `I.1 — Apoio ao rendimento de base…`) |
| Montante (€) total | `approved_amount` = `paid_amount` | pagamentos **efetuados** → aprovado == pago |
| Montantes FEAGA/FEADER/Cofin./FEADER+Cofin. | `raw.montante*` | 5 componentes preservadas em `raw` |

- **Campos derivados/fixos:**
  - `programme`/`fund` derivados das componentes: FEAGA>0 & FEADER=0 → `PAC-FEAGA`/`FEAGA`; FEADER>0 & FEAGA=0 → `PAC-FEADER`/`FEADER`; ambos>0 → `PAC-FEAGA-FEADER`/`FEAGA+FEADER`.
  - `status = "pago"`, `url` = endpoint da aplicação IFAP.
  - `id` = `ifap:<hash djb2 de programme|nif-ou-nome|concelho|medida|exercício>` (estável, determinístico; não há identificador único na fonte).
- **Chaves de ligação:** `beneficiary_nif` ↔ `entities.nif`/`contracts.contractor_nif` (quando o grupo tem NIF); `region`/`municipality` ↔ `municipalities.name`, `mandates.municipality` (eixo territorial mesmo sem NIF).
- **Caso de uso anti-corrupção:** beneficiários PAC concentrados num concelho cruzados com autarcas/mandatos locais (clientelismo agrícola); empresa que recebe FEAGA/FEADER **e** ganha contratos públicos.
- **TDD com fixtures REAIS** (HTTP capturado, exercício 2024 / distrito 01 Aveiro): `ifap-results-sample.html` (100 registos = 77 medida + 23 subtotais; total reportado 20.974) + `ifap-noresult-sample.html` ("Não foram encontrados…", sem tabela). 34 testes verdes (18 parser + 16 mapper/round-trip).
- **Acesso confirmado ao vivo:** GET+POST+paginação AJAX funcionam end-to-end (página 1 → 2 verificadas: "registos 101 .. 200"). Sem captcha. Nota operacional: o host `apj13.ifap.pt` aceita ligação directa; o alias `aplj13.ifap.min-agricultura.pt` reseta a ligação (usar `apj13.ifap.pt`).

### `ted_notices` — TED (Tenders Electronic Daily / Suplemento JO da UE)

- **Linhagem:** TED Search API v3 → `sources/ted/connector` (`ingestTed`) → `archiveRaw` (JSON por página) + `mapTedNotice` (parser puro) → `upsertTedNotices` → tabela.
- **Fonte (recon ao vivo 2026-06-05, SEM autenticação):** `POST https://api.ted.europa.eu/v3/notices/search`
  - Body: `{ "query": "buyer-country=PRT SORT BY publication-date DESC", "fields": [...], "limit": 100, "paginationMode": "ITERATION" }` (+ `"iterationNextToken"` para scroll).
  - Resposta: `{ notices:[...], totalNoticeCount, iterationNextToken, timedOut }`.
  - **Expert query syntax**: `buyer-country=PRT`, `publication-date>=20260101`, `total-value>=N`, `classification-cpv=72000000`, combináveis com `AND`/`OR` e `SORT BY`.
- **Migração:** `042_ted_notices.sql`.
- **Grão:** um *notice* (anúncio de procedimento `cn-standard` OU anúncio de adjudicação `can-standard`), 1 linha por `publication-number`.
- **Script de ingestão:** `ingest:ted` (`ingest-ted.ts`, `withLock("ingest:ted", 3600)` + `ingestion_runs` + `cacheInvalidateAll`). Env: `TED_SINCE=YYYY-MM-DD` (incremental por data), `TED_MAX_PAGES=N` (teto de páginas; default 50 × 100 = 5 000 notices/corrida).
- **Por que complementa o BASE.gov:** o TED capta o procurement **acima dos limiares europeus** publicado no JO da UE (obras ≳5,5 M€, bens/serviços ≳140–215 k€) — frequentemente os contratos de maior valor, com o adjudicatário identificado em `winner-name`.
- **Campos nativos mapeados (parser puro `mapTedNotice`):**

| Campo nativo TED | Coluna DB | Nota |
|---|---|---|
| `publication-number` | `notice_id` | ex.: `387378-2026`; `id` = `ted:<publication-number>` |
| `notice-title` (multilingue `{lang:str}`) | `title` | `pickLang`: PT (`por`) > EN (`eng`) > 1.º idioma |
| `buyer-name` (multilingue `{lang:[str]}`) | `buyer_name` | comprador / entidade adjudicante |
| `buyer-country` (array ISO3 `["PRT"]`) | `buyer_country` | 1.º elemento |
| `winner-name` (multilingue `{lang:[str]}`) | `supplier_name` | 1.º adjudicatário (só em `can-standard`) |
| `total-value` (number) | `value_eur` | valor do contrato; `currency`=`'EUR'` quando presente (a projeção de pesquisa não devolve código de moeda; valores TED normalizados em EUR) |
| `classification-cpv` (array, c/ duplicados) | `cpv` | 1.º código CPV de **8 dígitos** |
| `procedure-type` | `procedure_type` | `open`, `restricted`, `neg-w-call`, … |
| `publication-date` (`"YYYY-MM-DD+TZ"`) | `publication_date` | `tedDate` remove o offset de timezone |
| `links.html.{POR\|ENG}` | `url` | link HTML para o notice (PT preferido) |

- **Chaves de ligação:**
  - `supplier_name` ↔ `entities.name`, `contracts.contractor` (**gin_trgm**, `%`/`ILIKE`) → empresa que ganha procurement UE **e** contratos nacionais
  - `buyer_name` ↔ `entities.name`, `contracts.contracting_authority` (**gin_trgm**) → entidade adjudicante cruzada com a sua atividade no BASE.gov
  - `cpv` ↔ `contracts.cpv` — ⚠️ `ted_notices.cpv` é o **código de 8 dígitos puro** (`"45234100"`), enquanto `contracts.cpv` guarda o rótulo completo (`"45234100-X - descrição"`); juntar por **`ted_notices.cpv = left(contracts.cpv, 8)`** (verificado: 200/200 notices casam)
- **Casos de uso anti-corrupção:**
  - adjudicatário do TED (grande contrato UE) cruzado por `winner-name`↔`entities.name`/`company_officers.person_name` → quem está por trás
  - mesmo comprador PT a fracionar entre BASE.gov (abaixo do limiar) e TED (acima) → padrão de splitting
  - concentração de adjudicações TED por CPV/comprador num período (`publication_date`, `procedure-type=open` vs `neg-w-call`)
- **TDD com fixture REAL** (`ted-pt-notices.json`, capturado da API ao vivo: 5 notices PT = 4 `cn-standard` + 1 `can-standard`): 24 testes verdes (parser `mapTedNotice`/`pickLang`/`tedDate` + connector paginação/idempotência/tolerância + round-trip `upsertTedNotices`).
- **Acesso confirmado ao vivo + run real:** smoke inicial (2026-06-05, `TED_MAX_PAGES=2`) = 200 notices; top adjudicações reais: Infraestruturas de Portugal → *Alexandre Barbosa Borges, S.A.* (24,9 M€), EDIA → *Ferrovial Construcción* (9,4 M€); JOIN verificado `supplier_name`↔`entities.name` (trgm) 75/75, `cpv`=`left(contracts.cpv,8)` 200/200. **Corrida completa (2026-06-06, `TED_MAX_PAGES=1100`):** **78 400 notices** ingeridos (784 páginas, 0 skipped) de `totalNoticeCount=101 132` — o scroll por `iterationNextToken` esgota o token às 784 páginas (restantes não recuperáveis por este modo de paginação).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `ted:387378-2026` |
| `notice_id` | text | `387378-2026` |
| `title` | text | título do notice (PT preferido) |
| `buyer_name` | text | `Serviços Partilhados do Ministério da Saúde, EPE` |
| `buyer_country` | text | `PRT` |
| `supplier_name` | text | `LATD DIGITAL ENABLERS, LDA` (null em `cn-standard`) |
| `value_eur` | numeric(16,2) | `408470.93` |
| `currency` | text | `EUR` |
| `cpv` | text | `72500000` (8 dígitos) |
| `procedure_type` | text | `open` |
| `publication_date` | date | `2026-06-05` |
| `url` | text | `https://ted.europa.eu/pt/notice/-/detail/387378-2026` |
| `raw` | jsonb | notice cru completo da API |
| `ingested_at` | timestamptz | momento da ingestão |

### `lei_entities` — GLEIF (Legal Entity Identifiers / LEI)

- **Linhagem:** GLEIF API v1 → `sources/gleif/connector` (`ingestGleif`, **particionado** por `registration.status` + sub-split `entity.category` p/ contornar o teto de 10k da API) → `archiveRaw` (JSON por página, nome com tag da partição) + `mapLeiRecord` (parser puro) → `upsertLeiEntities` → tabela.
- **Fonte (recon ao vivo 2026-06-05, SEM autenticação, licença CC0):** `GET https://api.gleif.org/api/v1/lei-records`
  - Query: `?filter[entity.legalAddress.country]=PT&page[size]=100&page[number]=N`
  - Resposta JSON:API: `{ meta:{ pagination:{ currentPage, lastPage, perPage, total } }, links:{ next, last }, data:[ { type:"lei-records", id, attributes:{...} } ] }`
  - **Paginação**: por `page[number]` (1..`meta.pagination.lastPage`); `total`=**17 855** entidades PT (golden copy diária).
- **Migração:** `044_lei_entities.sql`.
- **Grão:** uma entidade jurídica com LEI, 1 linha por `lei` (identificador global de 20 caracteres). PK = `lei`.
- **Script de ingestão:** `ingest:gleif` (`ingest-gleif.ts`, `withLock("ingest:gleif", 3600)` + `ingestion_runs` + `cacheInvalidateAll`). Env: `GLEIF_COUNTRY=ISO2` (default PT), `GLEIF_MAX_PAGES=N` (teto de páginas **por partição**; default 200, limitado pelo conector a `floor(10000/pageSize)=100`), `GLEIF_PARTITION=0` (single-pass legado, limitado a 10k pela API — para países <10k LEIs).
- **⚠️ Teto da API + solução:** a API GLEIF rejeita `page[number]*page[size] > 10000` ("Deep page-based pagination is not supported beyond 10000 results"). Para PT (17 859 LEIs) o single-pass perdia 44%. Solução = **partição por `registration.status`** (ISSUED/LAPSED/RETIRED/… mutuamente exclusivos, soma = total) e, para o único balde >10k (ISSUED=10 461), **sub-split por `entity.category`** (GENERAL 9 629 / FUND 791 / BRANCH 28 / SOLE_PROPRIETOR 6 / RESIDENT_GOVERNMENT_ENTITY 7 — todos <10k). Cobertura verificada **100,0%**.
- **Por que enriquece:** o LEI é o identificador global de entidade jurídica; via as relações `direct-parent`/`ultimate-parent` do GLEIF (não ingeridas nesta v1, disponíveis no `raw`/endpoints `/lei-records/{lei}/...`) permite reconstruir **cadeias de propriedade transfronteiriça** (holdings UE, offshore). A `legal_form` (código ELF, norma ISO 20275) e o `registration_id` (registo oficial) padronizam a identificação.
- **Campos nativos mapeados (parser puro `mapLeiRecord`):**

| Campo nativo GLEIF (`data[].attributes`) | Coluna DB | Nota |
|---|---|---|
| `lei` (ou `id` do recurso JSON:API) | `id` / `lei` | 20 chars alfanuméricos; PK estável |
| `entity.legalName.name` | `legal_name` | razão social |
| `entity.legalAddress.country` | `country` | ISO2 (`PT`) |
| `entity.legalForm.id` | `legal_form` | código ELF (ISO 20275): `USOG` (Lda), `DFE5`/`VF4C` (S.A.), … |
| `entity.status` | `status` | `ACTIVE` \| `INACTIVE` |
| `entity.registeredAt.id` | `registration_authority` | RA code GLEIF; **RA000487** = Registo Nacional de Pessoas Coletivas (IRN, PT) |
| `entity.registeredAs` | `registration_id` | ID no registo de origem; **em PT = NIPC/NIF** (9 dígitos) |
| (registo cru completo) | `raw` | inclui `registration.*`, endereços, `relationships` parent/ultimate-parent |

- **Chaves de ligação:**
  - `registration_id` ↔ `entities.nif`, `contracts.contractor_nif` (**b-tree exato**) → o `registeredAs` PT é, em regra, o **NIPC/NIF** (190/200 da amostra são NIFs de 9 dígitos). Ligação dura entidade↔LEI.
  - `legal_name` ↔ `entities.name`, `contracts.contractor` (**gin_trgm**, `%`/`ILIKE`) → fallback fuzzy quando o NIF não casa (entidade estrangeira, RA não-PT).
- **Casos de uso anti-corrupção:**
  - adjudicatário/empresa PT → LEI → relações `ultimate-parent` no `raw` → **beneficiário último transfronteiriço** (holding/offshore)
  - normalizar a identidade de entidades que aparecem em `contracts`/`eu_grants`/`ted_notices` com nomes ligeiramente diferentes (LEI + NIF como âncora dura)
  - cruzar `legal_form` (S.A. vs Lda vs sucursal) com padrões de contratação
- **TDD com fixture REAL** (`gleif-pt-lei.json`, capturado da API ao vivo: 5 registos LEI PT, ELF `USOG`/`VF4C`/`DFE5`): **24 testes verdes próprios** em isolamento (16 parser `mapLeiRecord` incl. robustez null/id-fallback/throw + 8 connector paginação/idempotência/tolerância + round-trip `upsertLeiEntities`).
- **Acesso confirmado ao vivo + run real:** smoke inicial (2026-06-05, `GLEIF_MAX_PAGES=2`) = 200 entidades; JOIN verificado `registration_id`=`entities.nif` = **29/200** exatos (ex.: *JPM - Automação e Equipamentos Industriais, S.A.* 504496956, *Gondo Eye, Lda* 516182366), `legal_name` % `entities.name` (trgm) = 181/200. **Corrida completa particionada (2026-06-06): 17 859 entidades = 100,0% dos LEIs PT** (era 200/10 000), 0 skipped, 186 páginas em ~10 partições. RA000487 (RNPC/IRN) domina (registration_id = NIF de 9 dígitos em PT). Snapshot cru por página (tag de partição no nome) em `data/raw/gleif/YYYY-MM-DD/`.

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `98450093B09B7B82BD30` (= `lei`) |
| `lei` | text | `98450093B09B7B82BD30` |
| `legal_name` | text | `Wisdom Embrace - Lda` |
| `country` | text | `PT` |
| `legal_form` | text | `USOG` (código ELF ISO 20275) |
| `status` | text | `ACTIVE` |
| `registration_authority` | text | `RA000487` (RNPC/IRN PT) |
| `registration_id` | text | `515985155` (= NIPC/NIF em PT) |
| `raw` | jsonb | registo lei-records cru completo (inclui relações parent) |
| `ingested_at` | timestamptz | momento da ingestão |

### `sanctions_pep` — OpenSanctions (sanções consolidadas + PEP)

- **Linhagem:** OpenSanctions bulk data → `sources/opensanctions/connector` (`ingestOpenSanctions`) → stream NDJSON FtM → `isRelevantOsEntity`/`mapOsEntity` (parser puro) → `archiveRaw` (amostra) → `upsertSanctionsPep` → tabela.
- **Fonte (recon ao vivo 2026-06-05, SEM login/API key):** `https://data.opensanctions.org/`
  - Índice da coleção: `GET https://data.opensanctions.org/datasets/latest/<coleção>/index.json` → `{ version, entity_count, resources:[{name,url}] }`. `latest` redireciona para a versão datada (ex.: `…/datasets/20260605/…`).
  - Dados: `resources[name="entities.ftm.json"].url` → ficheiro **JSON line-delimited** (NDJSON), **1 entidade FollowTheMoney (FtM) por linha**.
  - Coleções usadas: **`sanctions`** (≈283 239 entidades à data) e **`peps`**. Existe ainda `default` (consolidada, muito maior).
- **Licença:** **Creative Commons 4.0 Attribution-NonCommercial (CC-BY-NC 4.0)** — uso não-comercial / OSINT / cívico é livre, **com atribuição a OpenSanctions**; uso comercial exige licença paga. Ver `https://www.opensanctions.org/licensing/`. Coerente com a política de uso cívico do Mountain.
- **Migração:** `043_sanctions_pep.sql`.
- **Grão:** uma entidade FtM (Person/Company/Organization/LegalEntity), 1 linha por `id` OpenSanctions.
- **⚠️ CAP de linhas (LOGADO):** a coleção é grande; o conetor processa por omissão **50 000 linhas** (`limit`), registando aviso quando o cap é atingido. `OS_LIMIT=0` (Infinity) ingere tudo; `OS_COLLECTION=peps` muda a coleção. Filtramos só entidades RELEVANTES (`isRelevantOsEntity`): schema Person/Company/Organization/LegalEntity/PublicBody, alvo (`target!==false`), com tópico de risco (`sanction`/`role.pep`/`crime`/`debarment`/…).
- **Campos nativos mapeados (parser puro `mapOsEntity`):**

| Campo nativo FtM | Coluna DB | Nota |
|---|---|---|
| `id` | `id` (PK) | id estável OpenSanctions (ex.: `NK-223CQDBzp8MRkdJMDiqXn3`) |
| `caption` / `properties.name[0]` | `name` | nome de exibição |
| `schema` | `schema` | `Person`\|`Company`\|`Organization`\|`LegalEntity`\|… |
| `properties.alias` + `name[1..]` | `aliases` text[] | nomes alternativos, sem o principal, dedupe |
| `properties.country` + `nationality` | `countries` text[] | ISO2 minúsculas, dedupe |
| `properties.topics` | `topics` text[] | `sanction`\|`role.pep`\|`crime`\|`debarment`\|`export.control`\|… |
| `datasets` | `datasets` text[] | fontes (`us_ofac_sdn`, `eu_fsf`, `ua_nsdc_sanctions`, …) |
| `properties.birthDate[0]` | `birth_date` | texto (`"1979-01-01"` ou `"1969"`) |
| `properties.sourceUrl[0]` ⟶ ficha OS | `url` | link da fonte ou `opensanctions.org/entities/<id>/` |
| (entidade FtM completa) | `raw` jsonb | preservada |

- **Chaves de ligação (gin_trgm sobre `name`):**
  - `name` ↔ `entities.name`, `contracts.contractor_name`/`contracting_authority` (**gin_trgm**, `%`/`similarity`) → **entidade sancionada/PEP que ganha contratos públicos = lead forte**
  - `name` ↔ `politicians.name` (**gin_trgm**) → PEP internacional que coincide com político PT
  - `topics` (GIN) para filtrar sanção vs PEP vs crime; `countries` (GIN) para nexo PT
- **Casos de uso anti-corrupção:**
  - adjudicatário do BASE.gov/TED cujo nome casa com lista de sanções/PEP → due diligence imediata
  - administrador (`company_officers.person_name`) que é PEP ou está sancionado
  - concentração de entidades de um país sancionado a operar em PT (via `countries` + `entities`)
- **TDD com fixture REAL** (`sources/opensanctions/__fixtures__/entities.sample.ftm.json`, 3 entidades reais da coleção `sanctions`: Organization *Myanmar Yatai International Holding Group* `mm`/sanction, Company *OJSC EHMZ named after N. D. Zelinsky* `ru`/multi-fonte UE, Person *Michael Kuajien* `ke`/`ss`, nasc. 1979, OFAC): **30 testes verdes nos 2 ficheiros próprios em isolamento** (`opensanctions-parse.test.ts` 22 + `sanctions-pep-repo.test.ts` 8, incl. round-trip à BD, arrays `text[]`, filtro GIN por topics, idempotência, dedupe no lote).
- **Acesso confirmado ao vivo + run real:** smoke inicial (2026-06-05, `OS_LIMIT=8000`) = 6 748 entidades; JOIN verificado `sanctions_pep.name % entities.name`: *Satwinder Singh* (sim 1.00), *BGI Tech Solutions (Hongkong) Co., Ltd* ↔ entidade PT (0.88). **Corridas completas sem cap (2026-06-06, `OS_LIMIT=0`):** coleção `sanctions` = **63 327** entidades (283 318 lidas, 0 skipped, capped=false) + coleção `peps` (`OS_COLLECTION=peps`) = **714 797** entidades (1 893 329 lidas, 0 skipped) → tabela `sanctions_pep` com **774 717** linhas (dedupe por `id` entre coleções). Multiplica a base de cruzamento *nome ↔ adjudicatários/eleitos/administradores PT*. Snapshot cru (1.ª MB de cada coleção) em `data/raw/opensanctions/`.

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `NK-223CQDBzp8MRkdJMDiqXn3` |
| `schema` | text | `Person` \| `Company` \| `Organization` \| `LegalEntity` |
| `name` | text | `Michael Kuajien` |
| `aliases` | text[] | `{Michael Kuajian, Michael Kuajien Duer Mayok}` |
| `countries` | text[] | `{ke, ss}` (ISO2) |
| `topics` | text[] | `{sanction}` / `{role.pep}` |
| `datasets` | text[] | `{us_trade_csl, us_ofac_sdn}` |
| `birth_date` | text | `1979-01-01` |
| `url` | text | `https://sanctionssearch.ofac.treas.gov/Details.aspx?id=28033` |
| `raw` | jsonb | entidade FtM crua completa |
| `ingested_at` | timestamptz | momento da ingestão |

### `company_officers` — Administradores/Gerentes (substituto legal do RCBE)

- **Linhagem:** publicacoes.mj.pt (IRN/MJ) → POST /Pesquisa.aspx por NIF/NIPC → GET /DetalhePublicacao.aspx → `archiveRaw` (HTML) → `parseAtos` (parser puro) → `upsertCompanyOfficers` → tabela.
- **Migração:** `026_company_officers.sql`.
- **Grão:** uma pessoa num cargo de gerência/administração numa empresa, em associação com uma publicação de ato societário.
- **⚠️ NÃO é o RCBE:** estes são atos societários PÚBLICOS (gerentes/administradores nomeados/cessados). O RCBE (beneficiário efetivo último) foi tornado de acesso restrito por acórdão TJUE 22/11/2022 e eliminado como open data em 10/2025.
- **Acesso live:** protegido por reCAPTCHA v3 + ASP.NET NoBot. Requer `MJAS_RECAPTCHA_TOKEN` env var (token v3 válido < 2 min) ou proxy Playwright headless. Sem token, conector reporta 0 resultados (tolerante). Schema + parser + conector completos e funcionais.
- **Script de ingestão:** `ingest:company-officers` (`ingest-company-officers.ts`, `withLock("ingest:company-officers", 3600)` + `ingestion_runs` + `cacheInvalidateAll`). Env var opcional: `LIMIT` (número máximo de NIFs, default 200).
- **Empresas cobertas:** top-N adjudicatários com NIF em `entities` ordenados por `as_contractor_value` (as empresas com mais contratos públicos).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `atos:<sha256_32hex>` — hash(nif\|person\|actType\|startDate) |
| `company_nif` | text | NIPC/NIF da empresa (9 dígitos) → **chave NIF** |
| `company_name` | text | designação social ("TECH SOLUTIONS UNIPESSOAL LDA") |
| `person_name` | text | nome da pessoa ("MARIA FERNANDA COSTA RODRIGUES") → **chave Pessoa** |
| `role` | text | cargo: `"gerente"` \| `"administrador"` \| `"presidente"` \| `"vogal"` \| … |
| `act_type` | text | tipo de ato: `"Nomeação"` \| `"Cessação"` \| `"Alteração de gerência"` \| … |
| `start_date` | date | data do ato (extraída do texto ou fallback: data de publicação) |
| `end_date` | date | data de cessação (quando aplicável; normalmente `null` em nomeações) |
| `publication_id` | text | `lngIdPublicacao` na fonte (ex: `"7234501"`) |
| `url` | text | URL direta da publicação |
| `raw` | jsonb | payload original cru (texto completo do ato + metadados) |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `company_nif` (B-tree), `person_name` GIN pg_trgm, `role` (B-tree).

**Chaves de ligação:**
- `company_nif` ↔ `entities.nif`, `contracts.contractor_nif`, `contracts.contracting_authority_nif`, `eu_grants.beneficiary_nif` → **empresa com contratos + gerente = rede de poder empresarial**
- `person_name` ↔ `office_holders.holder`, `politicians.name`, `mandates.holder` — fuzzy pg_trgm (`%`) → **político que também é gerente = conflito de interesse**
- `start_date` / `end_date` ↔ datas de contratos/mandatos/governos → **quem geriu a empresa quando o contrato foi assinado**

**Casos de uso anti-corrupção:**
```sql
-- Gerentes de empresas adjudicatárias que também são titulares de cargo público
SELECT co.person_name, co.company_name, co.company_nif, oh.office, oh.organization
FROM company_officers co
JOIN office_holders oh ON oh.holder % co.person_name  -- pg_trgm fuzzy
WHERE co.role IN ('gerente','administrador');

-- Empresas com subsídio PRR cujos gerentes têm cargos públicos
SELECT g.beneficiary_name, g.approved_amount, co.person_name, oh.office
FROM eu_grants g
JOIN company_officers co ON co.company_nif = g.beneficiary_nif
JOIN office_holders oh ON oh.holder % co.person_name;

-- Rede gerente: pessoa que gere múltiplas empresas adjudicatárias
SELECT person_name, count(*) AS n_empresas, sum(e.as_contractor_value) AS total_contratos
FROM company_officers co
JOIN entities e ON e.nif = co.company_nif
GROUP BY person_name HAVING count(*) > 1
ORDER BY total_contratos DESC;
```

### `entity_cae` — Classificação de Atividade Económica (CAE) por NIF

- **Linhagem:** www.sicae.pt (SICAE — MJ/IRN + Finanças + INE) → GET /Consulta.aspx (extrai `__VIEWSTATE`+`__EVENTVALIDATION` ASP.NET WebForms + cookie de sessão) → POST /Consulta.aspx (`ctl00$MainContent$ipNipc`=NIF) → `archiveRaw` (HTML) → `parseSicae` (parser puro) → `upsertEntityCae` → tabela.
- **Migração:** `031_entity_cae.sql`.
- **Grão:** uma entidade (NIPC) com a sua CAE Rev.4 — 1 principal + N secundários.
- **Porquê:** enriquece as entidades com o **setor de atividade** (CAE), que não tínhamos. Permite cruzar contratos/subsídios com o ramo da empresa (ex.: empresa de construção a ganhar contratos de TI = sinal).
- **Acesso:** SEM captcha (ao contrário de `company_officers`). **HTTP only** (o site recusa HTTPS). A pesquisa por NIPC funciona diretamente com os tokens ASP.NET.
- **Script de ingestão:** `ingest:sicae` (`ingest-sicae.ts`, `withLock("ingest:sicae", 3600)` + `ingestion_runs` + `cacheInvalidateAll`). Env var opcional: `LIMIT` (número máximo de NIFs, default 200).
- **Empresas cobertas:** top-N adjudicatários com NIF em `entities` ordenados por `as_contractor_value` (as empresas com mais contratos públicos primeiro).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `nif` | text PK | NIPC/NIF (9 dígitos) → **chave NIF** (ex: `"500697256"`) |
| `cae_principal` | text | código CAE principal (5 dígitos), ex: `"70100"` (Atividades das sedes sociais) |
| `cae_secundarios` | text[] | códigos CAE secundários, ex: `{"55206","58130"}` |
| `firma` | text | denominação social no SICAE (ex: `"EDP, S.A."`) |
| `raw` | jsonb | payload parseado cru (source + nif + caes + firma) |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `cae_principal` (B-tree), `cae_secundarios` GIN (array_ops, para `@>`).

**Chaves de ligação:**
- `nif` ↔ `entities.nif`, `contracts.contractor_nif`, `contracts.contracting_authority_nif`, `company_officers.company_nif`, `eu_grants.beneficiary_nif` → **junta o setor de atividade a toda a rede de contratos/subsídios/gerentes**
- `cae_principal` / `cae_secundarios` ↔ taxonomia CAE Rev.4 (INE) → agregação por setor

**Casos de uso anti-corrupção:**
```sql
-- Adjudicatários cujo CAE não bate certo com o objeto dos contratos (sinal de favorecimento)
SELECT e.name, ec.cae_principal, ec.firma, e.as_contractor_value
FROM entity_cae ec
JOIN entities e ON e.nif = ec.nif
ORDER BY e.as_contractor_value DESC;

-- Concentração de valor contratado por setor (CAE principal)
SELECT ec.cae_principal, count(*) AS n_empresas, sum(e.as_contractor_value) AS total
FROM entity_cae ec
JOIN entities e ON e.nif = ec.nif
GROUP BY ec.cae_principal
ORDER BY total DESC;
```

### Tabelas de referência / poder
- `municipalities` — `name` PK, `population`, `unemployment_rate`, `purchasing_power`, `region`. (Eixo município, dados socioeconómicos seed.)
- `parties` — `id` (sigla), `name`, `founded`, `spectrum`, `color`.
- `governments` — `id`, `number`, `name`, `start_date`, `end_date`, `pm`, `parties[]`, `notes`, `source`. ("Quem governava o país quando.")
- `politicians` — `id`, `name`, `aliases[]`, `birth_date`, `main_party`, `wikidata_id`.
- `office_holders` — `id`, `holder`, `office`, `organization`, `party`, `start_date`, `end_date`, `government_id` (→ `governments.id`), `source`.
- `mandates` — `id`, `municipality`, `holder`, `party`, `start_date`, `end_date`, `source`. ("Quem presidia à câmara quando.")
- `elections` — `id`, `type`, `date`, `results jsonb`, `turnout`, `winner`, `source`.
- `cases` — catálogo de casos (corrupção/política): `id`, `name`, `summary`, `start_date`, `end_date`, `status`, `tags[]`, `entities[]`, `politicians[]`, `parties[]`, `amount_eur`, `sources jsonb`, `raw`. (Ligações curadas a entidades/pessoas/partidos.)

### `ine_catalog` — Catálogo de indicadores INE (espelho automático)

- **Linhagem:** INE `xml_indic.jsp?opc=2&lang=PT` (~10k indicadores) → `sources/ine/catalog-parse` → `repo/ine-catalog` → tabela. Harvest via `ine:catalog:harvest`; ingestão de valores via `ine:catalog:wave`.
- **Migração:** `027_ine_catalog.sql`.
- **Propósito:** espelhar a amplitude do catálogo INE sem curação manual. Alimenta o ingestor por vagas (`ingestIneCatalogWave`) que prioriza indicadores pendentes.
- **Pipeline:** `harvestIneCatalog()` → `parseIneCatalog(xml)` → `upsertIneCatalog(entries)` → `ine_catalog`. Depois: `ingestIneCatalogWave({ limit, themes })` → para cada entrada pendente `ingestOneIne({varcd, theme})` → `markCatalogIngested(varcd, valueCount)`.
- **Grão:** um indicador INE (uma linha por `varcd`).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `varcd` | text PK | código do indicador INE (`"0001461"`) |
| `theme` | text | tema principal (`"Agricultura, floresta e pescas"`) |
| `subtheme` | text | subtema (`"Produção vegetal"`) |
| `title` | text | título completo com unidade (`"Árvores de fruto e oliveiras vendidas (N.º) pelos viveiros"`) |
| `geo_level` | text | nível geográfico máximo (`"NUTS II"`, `"Portugal"`, `"NUTS III"`) |
| `periodicity` | text | periodicidade (`"Anual"`, `"Mensal"`) |
| `last_period` | text | último período disponível (`"S7A2025"`) |
| `updated_date` | date | data da última actualização da série (ISO) |
| `json_dataset_url` | text | URL da API pindica para este indicador |
| `raw` | jsonb | metadados extraídos do XML (todos os campos mapeados) |
| `harvested_at` | timestamptz | quando o catálogo foi colhido |
| `values_ingested_at` | timestamptz | quando os valores foram ingeridos para `indicator_values` (NULL = pendente) |
| `value_count` | int | número de linhas inseridas/actualizadas na última ingestão de valores |

**Índices:** `theme` (B-tree), `values_ingested_at` (B-tree — consulta rápida de pendentes).

**Scripts:**
- `bun run ine:catalog:harvest` — colhe catálogo XML completo, arquiva em `source_files`, faz upsert em `ine_catalog`. `withLock("ine:catalog:harvest", 900)`.
- `bun run ine:catalog:wave [--limit=N] [--themes=a,b] [--shard=K/I] [--continuous]` — ingere valores dos indicadores pendentes (vagas de N, pausa 150 ms entre pedidos). `withLock` (chave por shard: `ine:catalog:wave:K/I`, ou `ine:catalog:wave` sem shard).

**Drenagem paralela por shards (`--shard=K/I` + `--continuous`):**
- `--shard=K/I` restringe a vaga à fatia determinística `I` de `K`: a WHERE clause adiciona `AND mod(abs(hashtext(varcd)), K) = I`. `hashtext` é um builtin do Postgres determinístico por `varcd`, logo as `K` fatias (`I` ∈ 0..K-1) são **disjuntas e completas** — `K` workers drenam sem sobreposição nem buracos.
- `--continuous` corre vagas em loop até `countCatalogPending({ shard })` chegar a 0 (salvaguarda: pára também se uma vaga não progredir, i.e. só falhas a deixar `values_ingested_at` NULL). Loga progresso por vaga e um total final.
- Cada shard usa um lock distinto (`ine:catalog:wave:K/I`), pelo que os `K` processos correm em simultâneo sem se bloquearem mutuamente.
- `countCatalogPending({ themes?, shard? })` em `repo/ine-catalog.ts` conta os pendentes que correspondem aos mesmos filtros de tema/shard (usado pelo loop contínuo).
- **Exemplo — 6 workers paralelos** (um por terminal/processo, em background):
  ```bash
  for i in 0 1 2 3 4 5; do
    bun run ine:catalog:wave --shard=6/$i --continuous --limit=150 &
  done
  wait
  ```
  (Em PowerShell: `0..5 | ForEach-Object { Start-Process bun -ArgumentList "run","ine:catalog:wave","--shard=6/$_","--continuous","--limit=150" }`.)

**Drenagem agendada (`startCatalogDrainSchedule`):**
- A função `startCatalogDrainSchedule(intervalMs=300s, limit=150)` em `apps/api/src/realtime/scheduler.ts` drena automaticamente a fila `ine_catalog` (entradas com `values_ingested_at IS NULL`) no processo do servidor em produção.
- Cada tick conta os pendentes via SQL; se zero, loga "catálogo drenado" e sai; caso contrário chama `ingestIneCatalogWave({ limit })` e loga progresso (`N ind, V val, restam ~R`).
- Protegida por guard de re-entrada (`let running=false`): se a vaga anterior ainda estiver em curso quando o timer disparar, o tick é ignorado.
- Invocada no bloco `if (import.meta.main)` de `scheduler.ts` a par de `startScheduler()` e `startIndicatorsSchedule()`.

**Robustez do fetch pindica (`fetchPindicaJson`):**
- `ingestOneIne` delega o fetch ao helper exportado `fetchPindicaJson(varcd, opts)` em `connector.ts`.
- Comportamento: `AbortSignal.timeout(opts.timeoutMs ?? 45000)` + User-Agent browser; em HTTP 5xx, 429 ou erro de rede/timeout aguarda `backoffMs` (default 1500 ms) e retenta até `retries` (default 1) vezes extra; devolve `null` em falha definitiva ou resposta não-array (nunca lança).
- `ingestOneIne` trata `null` como "skip" e devolve `{ values: 0 }`, mantendo a tolerância por indicador do `ingestIneCatalogWave`.

**Chaves de ligação:**
- `varcd` → `json_dataset_url` → `ingestOneIne` → `indicators.id` (`ine:<varcd>`) → `indicator_values`
- `theme` / `subtheme` → filtragem por vaga temática (ex: `--themes=Saúde`)
- `values_ingested_at IS NULL` → pendentes para o próximo wave

**Casos de uso:**
```sql
-- Quantos indicadores por tema ainda por ingerir
SELECT theme, count(*) AS pendentes
FROM ine_catalog WHERE values_ingested_at IS NULL
GROUP BY theme ORDER BY pendentes DESC;

-- Indicadores recentemente actualizados pela fonte (atualização ≥ 2026)
SELECT varcd, title, updated_date FROM ine_catalog
WHERE updated_date >= '2026-01-01' ORDER BY updated_date DESC;
```

### `source_files` — Arquivo cru de artefactos descarregados
- **Linhagem:** qualquer conector/fonte → helper `archiveRaw` (em `apps/api/src/repo/source-files.ts`) → insert. `archiveRaw` escreve o ficheiro em `data/raw/<source>/<YYYY-MM-DD>/<fileName>`, calcula o SHA-256, e regista a linha nesta tabela num passo atómico.
- **Propósito:** independência de terceiros — garante que podemos re-processar qualquer artefacto localmente sem voltar à fonte original (dump SQLite, CSV, JSON, HTML, etc.).
- **Migração:** `021_source_files.sql`.
- **Grão:** um artefacto descarregado (ficheiro).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | bigserial PK | id sequencial |
| `source` | text | nome da fonte ("DRE", "dados.gov", "tcontas") |
| `kind` | text | tipo de artefacto ("dump-sqlite", "csv", "json-api", "html") |
| `url` | text | URL de onde foi descarregado (nullable) |
| `fetched_at` | timestamptz | momento do download (default `now()`) |
| `path` | text | caminho relativo em disco (`data/raw/dre/2026-06-04/dump.sqlite`) |
| `sha256` | text | hash SHA-256 do conteúdo (deteta duplicados/corrupção) |
| `bytes` | bigint | tamanho em bytes |
| `meta` | jsonb | metadados extras (versão, parâmetros, etc.) |

### `muni_crosswalk` — Crosswalk Município ↔ geocod ↔ distrito ↔ NUTS (ativo-chave)
- **Linhagem:** GEO API PT (`https://json.geoapi.pt/municipios/freguesias?json=1`, mapa administrativo oficial / CAOP) → `archiveRaw` (JSON cru, source=`crosswalk`) → `mapCrosswalk` (puro) → `upsertMuniCrosswalk` → tabela. **Fallback:** se a GEO API falhar (rede/limite de pedidos gratuitos), constrói a partir dos pares distintos `region_code`(4 díg.)↔`region` já extraídos do INE em `indicator_values` — dados do próprio INE, garantindo independência de terceiros.
- **Propósito:** **destrava o cruzamento território-a-território**. Os indicadores INE são chaveados por **geocod** (DICOFRE numérico); os contratos/eventos vêm por **nome de município/distrito**. Esta tabela é a ponte canónica. Resolve o item "Ativo a construir" da secção 1.
- **Migração:** `030_muni_crosswalk.sql`.
- **Grão:** um município (308 no total).
- **Cobertura verificada (2026-06-05):** 308 municípios, 20 distritos (18 continente + Madeira + Açores); **100% dos geocods de 4 dígitos em `indicator_values` (308/308) têm match** — junção INE↔crosswalk completa. `nuts2` preenchido em 199/308 (distritos inequívocos); null nos distritos que sob NUTS 2024 se dividem por várias NUTS II (Lisboa, Leiria, Santarém, Setúbal, Aveiro, Viseu) — preenchimento por município é fast-follow. `nuts3` null (não disponível no endpoint leve; enriquecível via detalhe por município).
- **Helpers de lookup** (`repo/muni-crosswalk.ts`): `byGeocod(geocod)` (normaliza zero à esquerda), `byMunicipio(nome)` (exacta case-insensitive → fallback prefixo único), `listMuniCrosswalk()`, `countMuniCrosswalk()`.
- **Chaves de ligação:**
  - `geocod` ↔ `indicator_values.region_code` (município, 4 díg.) — **junção dura** indicador↔município.
  - `municipio` ↔ `events.municipality`, `contracts.execution_location` (campo 3), `municipalities.name` (pg_trgm para grafias variadas).
  - `distrito` ↔ `events.district`, `contracts.execution_location` (campo 2).
  - primeiros 2 díg. de `geocod` = código DICOFRE de distrito (01–18 continente, 31/32 Madeira, 41–49 Açores).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `geocod` | text PK | DICOFRE 4 díg. do município (`1106`=Lisboa, `1312`=Porto, `0805`=Faro) |
| `municipio` | text | nome do município ("Lisboa") → chave Município |
| `distrito` | text | nome do distrito/RA ("Lisboa", "Madeira", "Açores") → chave Distrito |
| `nuts3` | text | NUTS III (nullable; enriquecimento por município) |
| `nuts2` | text | NUTS II estável quando inequívoco ("Norte", "Algarve", "Alentejo", RA); null se ambíguo |
| `raw` | jsonb | payload de proveniência (nome, dtmn, codigoine, distrito_codigo, n_freguesias) |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `municipio`, `distrito`, GIN `pg_trgm` em `municipio` (se a extensão existir).

### `legal_acts` — Atos do Diário da República (DRE)
- **Linhagem:** dre.tretas.org (mirror open-source do DRE oficial) → dump JSON/SQLite comprimido em bzip2 → `archiveRaw` → `mapDreAct` → `upsertLegalActs` → tabela.
- **Nota de proveniência:** terceiro (Helder Guerreiro / José Lopes, gitlab.com/hgg/dre). O dump é arquivado localmente em `data/raw/dre-tretas/` para independência de terceiros. O site oficial (dre.pt / diariodarepublica.pt) não disponibiliza dump open-data equivalente.
- **Migração:** `024_legal_acts.sql`.
- **Grão:** um ato publicado no Diário da República.
- **Filtro de ingestão:** tipos relevantes (Despacho, Portaria) ou sumário contendo nomeação/exoneração/concurso/designação; date.year >= 2015.
- **Chaves de ligação:**
  - `eli` ↔ URL ELI da norma (ligação cruzada entre atos)
  - `issuer` ↔ `entities.name`, `office_holders.holder` (quem emitiu o ato → liga a pessoa/organismo)
  - `date` ↔ `mandates.start_date/end_date`, `contracts.publication_date` (período)
  - `raw.emiting_body[]` → nome do ministério/organismo → liga a `contracts.contracting_authority`

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `dre_key` nativo ("20240102@s1") ou hash djb2 de type+number+date |
| `eli` | text | URI ELI da norma (quando disponível) |
| `type` | text | tipo do ato ("Despacho", "Portaria", "Aviso", "Lei", …) |
| `number` | text | número do ato ("15/2024") |
| `date` | date | data de publicação → chave Período |
| `series` | text | série do DR ("1", "2", "3") |
| `issuer` | text | corpo emitente ("Ministério da Saúde; Gabinete do Ministro") → chave Nome/Pessoa |
| `summary` | text | sumário (`notes`) do ato — contém nomes de nomeados/exonerados |
| `full_text` | text | texto integral (quando presente no dump SQLite) |
| `url` | text | URL do PDF oficial |
| `raw` | jsonb | payload original cru do dump |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `date`, `type`, `eli`, GIN `to_tsvector('portuguese', summary||issuer)`.

### `web_archive_snapshots` — Snapshots do Arquivo.pt (arquivo web PT)
- **Linhagem:** API `https://arquivo.pt/textsearch?q=<query>&maxItems=<n>&from=YYYYMMDD` → `archiveRaw` (JSON cru) → `mapArquivoItem` → `upsertWebArchiveSnapshots` → tabela.
- **Valor anti-corrupção:** recupera páginas **ELIMINADAS ou ALTERADAS** — adjudicações removidas, CVs de dirigentes, estruturas societárias antigas, deliberações apagadas. Cada snapshot guarda ponteiros para o **texto integral extraído** e o **screenshot** no wayback do Arquivo.pt.
- **Migração:** `029_web_archive.sql`.
- **Grão:** um snapshot (conteúdo arquivado num instante `tstamp`).
- **⚠️ Limites de taxa ESTRITOS:** o conector aplica delay generoso (default 1500ms) entre pedidos e `maxItems` pequeno (default 50); um IP que excede pode ser **bloqueado permanentemente**. Ingestão sobre lista CURADA de queries anti-corrupção (`CURATED_QUERIES`: ajuste direto, concurso público, adjudicação câmara municipal, grandes entidades).
- **Chaves de ligação:**
  - `domain` ↔ sítio web de uma entidade (ex: `cm-porto.pt`, `cm-lisboa.pt`) → liga a `entities.name`/`contracts.contracting_authority` por correspondência nome↔domínio
  - `snapshot_date` / `tstamp` ↔ chave Período (quando a página existia/foi alterada)
  - `snippet`/`title` (GIN tsvector PT) → texto livre para correspondência fuzzy a nomes/entidades

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `sha256(digest|tstamp)` truncado a 32 hex (conteúdo+instante = linha estável) |
| `original_url` | text | URL original arquivado ("http://www.cm-porto.pt/") |
| `domain` | text | host sem `www.` ("cm-porto.pt") → chave URL/domínio |
| `archive_url` | text | URL wayback do snapshot (`/wayback/<tstamp>/<url>`) |
| `tstamp` | text | instante do snapshot "YYYYMMDDhhmmss" |
| `snapshot_date` | date | `tstamp` truncado a dia → chave Período |
| `title` | text | título da página arquivada |
| `snippet` | text | excerto com termos da query realçados (`<em>`) |
| `extracted_text_url` | text | URL para o texto integral extraído (Arquivo.pt) |
| `screenshot_url` | text | URL para o screenshot da página |
| `digest` | text | digest do conteúdo (dedup nativo do arquivo) |
| `mime_type` | text | ex: "text/html" |
| `query` | text | query de pesquisa que descobriu este snapshot |
| `raw` | jsonb | item integral da API (preservação máxima) |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `domain`, `tstamp`, `snapshot_date`, `query`, `digest`, GIN `to_tsvector('portuguese', title||snippet)`.

### `news_articles` — Notícias estruturadas (imprensa PT, texto integral + autores + tags)
- **Linhagem:**
  - **publico.pt:** `GET https://www.publico.pt/api/list/<seccao>` (`ultimas`|`politica`|`economia`|`local`) → array JSON de artigos → `archiveRaw` (JSON cru) → `mapPublicoArticle` → `upsertNewsArticles` → tabela. Parser dedicado: extrai `autores[]` e `tags[]` aninhados (por `nome`), `isClosed` → paywall.
  - **eco.sapo.pt (e qualquer WordPress):** `GET /wp-json/wp/v2/posts?per_page=100&page=N&_embed=author,wp:term` via **adaptador REUTILIZÁVEL** `wpJsonFetch(baseUrl,{perPage,pages})` → `archiveRaw` → `mapWpPost` → `upsertNewsArticles`. `title/content/excerpt` vêm de `.rendered` (HTML limpo via `stripHtml`); autores/tags resolvidos por `_embedded` (`author[].name`, `wp:term[][].name`).
- **Valor anti-corrupção:** capta menções a entidades/pessoas em notícias com contexto temporal e de fonte. O texto integral (`body`) e o título/sumário (FTS PT) permitem correspondência a `entities.name`/`politicians.name`; `published_at` ancora no eixo temporal ("quem governava quando saiu a notícia").
- **Migração:** `032_news_articles.sql`.
- **Grão:** um artigo (identificado por fonte + URL canónico).
- **Tolerância:** conector tolerante por fonte (falha de uma secção/site não trava as restantes); delay educado (default 800ms) entre pedidos; `archiveRaw` de cada resposta crua (independência). `wpJsonFetch` pára na primeira página vazia/404 (fim natural).
- **Chaves de ligação:**
  - `title`/`summary` (GIN tsvector PT) e `body` (ILIKE) ↔ `entities.name`, `politicians.name`+`aliases[]` → **menções** (fuzzy, texto livre)
  - `published_at` ↔ chave Período → cruza com `governments`/`mandates` (poder no tempo) e datas de `contracts`/`cases`/`events`
  - `authors[]` (GIN) → jornalistas (rastreio de cobertura); `tags[]` (GIN) → temas/entidades nomeadas pela própria fonte
  - `source` ↔ publicação (publico.pt, eco.sapo.pt, …)

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `sha256(source|url)` truncado a 32 hex (fonte+URL = linha estável) |
| `source` | text | publicação ("publico.pt", "eco.sapo.pt") → chave Fonte |
| `title` | text | título do artigo |
| `url` | text | URL canónico (publico: `fullUrl`/`url`; WP: `link`) |
| `published_at` | timestamptz | data de publicação ISO (publico: `data`; WP: `date_gmt`→UTC) → chave Período |
| `section` | text | rubrica/secção ("Política", "Economia"); WP genérico = null |
| `type` | text | publico: NOTICIA/ENTREVISTA/OPINIAO/…; WP: "post" |
| `authors` | text[] | nomes dos autores (publico `autores[].nome`; WP `_embedded.author[].name`) |
| `tags` | text[] | etiquetas/temas (publico `tags[].nome`; WP `wp:term[].name`) |
| `summary` | text | descrição/excerpt (HTML limpo) |
| `body` | text | texto integral quando disponível (WP `content.rendered` limpo; publico `texto`) |
| `paywalled` | boolean | artigo fechado/pago (publico `isClosed`); WP público = false |
| `raw` | jsonb | item integral da fonte (preservação máxima) |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `source`, `published_at`, `type`, GIN `authors`, GIN `tags`, GIN `to_tsvector('portuguese', title||summary)`.
- **Script de ingestão:** `bun run ingest:news-articles` (`apps/api/src/ingest-news-articles.ts`). Env: `NEWS_WP_PAGES` (nº de páginas WP), `NEWS_DELAY_MS` (delay entre pedidos).

### `tourism_establishments` — Estabelecimentos licenciados do Turismo de Portugal (ArcGIS Hub)
- **Linhagem:**
  - **Feed DCAT-US (verificado ao vivo 2026-06-05):** `GET https://dadosabertos.turismodeportugal.pt/api/feed/dcat-us/1.1.json` → 34 datasets (27 com FeatureServer); cada `dataset` tem `title` + `distribution[]` onde a distribuição "ArcGIS GeoService" aponta para um FeatureServer/MapServer ArcGIS REST.
  - **Dados via ArcGIS REST:** `GET <featureServerUrl>/<layer>/query?where=1=1&outFields=*&f=json&resultOffset=N&resultRecordCount=1000` → pagina por `resultOffset` até features vazias (respeita `exceededTransferLimit`) → `archiveRaw` (features cruas) → `mapTurismoFeature(attrs, cfg)` → `upsertTourismEstablishments`.
  - **Adaptador REUTILIZÁVEL** `sources/arcgis-dcat/client.ts`: `fetchDcatFeed(baseUrl)` (datasets + `featureServerUrl` extraído das distribuições) e `fetchArcgisFeatures(featureServerUrl,{pageSize,layer})` (paginação + `geometryToLatLng` Web Mercator→WGS84). Serve qualquer portal Esri Open Data (APA, ICNF, …).
- **Datasets curados (5 de alto valor; nomes de campos VERIFICADOS ao vivo 2026-06-05):**
  - **Alojamento Local** (`OpenData_AL/MapServer/6`): `NrRNAL`→registo, `Denominacao`→nome, `Modalidade`→status, `Concelho`/`Distrito`/`LatLong`.
  - **Empreendimentos Turísticos** (`OpenData_ETExistentes/MapServer/0`; mirror acessível `services3.arcgis.com/.../ET_Existentes/FeatureServer/0`): `RNET`→registo, `Denominacao`, `Situacao`/`TipologiaET`→status.
  - **Agências de Viagens RNAVT** (`OpenData_AVT/MapServer/9`): `NrRNAVT`→registo, `Denominacao`/`Marca`.
  - **Casinos** (`OpenData_Casinos/MapServer/10`) e **Bingos** (`OpenData_Bingos/MapServer/11`): `Denominacao`, `EntidadeExploradora`→status (concessionária do jogo); sem nº de registo → id por `OBJECTID`.
- **Valor anti-corrupção:** entidades **licenciadas** (alojamento, empreendimentos, agências, **casinos e bingos**) cruzáveis por **nome + município** (e **NIF** quando presente) com `entities`/`contracts`/`company_officers`. Casinos/bingos são alvos de alto interesse (concessões de jogo, beneficiários/exploradoras). Coordenadas WGS84 permitem cruzamento geográfico.
- **Migração:** `033_tourism_establishments.sql`.
- **Grão:** um estabelecimento licenciado (id estável `"<kind>:<registo|objectid>"`).
- **Tolerância:** conector tolerante por dataset (falha de um — ex. host de origem `servergeo.sgeconomia.gov.pt` em baixo — não trava os restantes); fallback automático para `mirrorUrls` (cópia em `services3.arcgis.com`); `archiveRaw` das features cruas (independência). Coordenadas: prefere o campo `LatLong` (WGS84 nativo, decimais por vírgula "lat ; lng"), cai para a geometria convertida; rejeita coords implausíveis (fora de PT).
- **Chaves de ligação:**
  - `name` (GIN trigram) ↔ `entities.name`, `contracts.contractor`/`contracting_authority`, `company_officers.company_name` → **nome de entidade** (fuzzy)
  - `municipality` (= `Concelho`) ↔ chave Município (`muni_crosswalk.municipio`, `contracts.execution_location`) → eixo territorial
  - `district` (= `Distrito`) ↔ chave Distrito
  - `nif` ↔ chave NIF (quando presente; raro nestes datasets)
  - `registration_num` (RNAL/RNET/RNAVT) → identificador no respetivo registo nacional

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `"<kind>:<registo|objectid>"` (ex: `empreendimento:7859`, `casino:7`) |
| `kind` | text | `alojamento-local`\|`empreendimento`\|`agencia-viagens`\|`casino`\|`bingo`\|`outro` → filtro/segmentação |
| `name` | text | `Denominacao` (ex: "Casino Estoril") → chave Nome de entidade |
| `registration_num` | text | nº de registo nacional: `NrRNAL`/`RNET`/`NrRNAVT` |
| `municipality` | text | `Concelho` (ex: "Cascais") → chave Município |
| `district` | text | `Distrito` (ex: "Lisboa") → chave Distrito |
| `nif` | text | NIF/NIPC (9 díg.) quando presente na fonte → chave NIF |
| `lat` / `lng` | double precision | coordenadas WGS84 (de `LatLong` ou geometria convertida) |
| `status` | text | `Situacao`/`Modalidade`/`EntidadeExploradora` conforme dataset |
| `raw` | jsonb | `attributes` ArcGIS integrais (preservação máxima) |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `municipality`, `nif`, `kind`, GIN trigram `name`.
- **Script de ingestão:** `bun run ingest:turismo` (`apps/api/src/ingest-turismo.ts`). Env: `TURISMO_PAGE_SIZE`, `TURISMO_MAX_PAGES`, `TURISMO_TIMEOUT_MS`.

### `media_ownership` — Titularidade/controlo dos media (ERC — Registo de OCS / Transparência dos Media)
- **Objetivo:** mapear **quem controla os media** (operador, proprietária, direção editorial, titulares de participações) para detetar influência mediática e conflitos de interesse; cruzar com contratos e órgãos sociais.
- **Linhagem (recon ao vivo 2026-06-05):**
  - **Fonte ACESSÍVEL (pública, sem login):** Registo de OCS da ERC, publicado em **Google Sheets** públicas (uma folha por tipo de OCS). Listagem: `https://www.erc.pt/pt/registo-de-ocs/listagem-de-registos-` (slug real tem hífen final; `/transparencia-dos-media` e `listagem-registos-na-erc` da triagem dão 404→`?op=404`). Export CSV por folha: `https://docs.google.com/spreadsheets/d/<id>/export?format=csv`. **9 folhas confirmadas ao vivo** (TV, rádio, imprensa/empresas jornalísticas, agências noticiosas, publicações periódicas, distribuição, VOD/SAP, online, OCS de comunidades).
  - **Fonte RESTRITA (login-gated, NÃO pública):** "Plataforma da Transparência" `https://transparencia.erc.pt/` (redireciona para `/Account/Login`, ASP.NET/IIS; `portaltransparencia.erc.pt` idem) — onde os media SUBMETEM as declarações de **participações qualificadas ≥5% / órgãos sociais completos / fluxos financeiros**. **Sem endpoint de consulta pública.** As colunas `stake_pct`/`declared_flow_eur`/`organ` existem para acolher esses dados quando uma fonte aberta os disponibilizar (relatório anual ERC, dados.gov.pt). **Lacuna operacional documentada — não fabricada.**
- **O que É extraído (do registo público), por linha de registo → várias linhas `media_ownership`:**
  - **operador** (`role='operador'`) — empresa que opera o OCS (DESIGNAÇÃO SOCIAL OPERADOR / OPERADOR / EMPRESA JORNALÍSTICA)
  - **proprietário** (`role='proprietário'`) — proprietária declarada (NOME/DESIGNAÇÃO SOCIAL PROP; folha de comunidades tem coluna `Proprietário`)
  - **responsável de programação** / **responsável de informação** (direção editorial; RESPONSÁVEL PROGRAMAÇÃO/INFORMAÇÃO, DIRETOR INFORMAÇÃO, RESPONSÁVEL PELO CATÁLOGO no VOD)
  - **diretor** / **editor** (`role='diretor'`/`'editor'`, publicações periódicas)
  - **titular** (`role='titular'`, `organ='Titularidade das participações'`) — **nomes de titulares de participações declarados** na folha de OCS de comunidades (única folha pública com este campo)
  - `media_outlet` = serviço de programas / canal / OCS / denominação da publicação.
- **Migração:** `034_media_ownership.sql`.
- **Grão:** uma relação (OCS × titular/operador/membro de órgão); id estável `erc:<sha256_32hex>(mediaType|registo|outlet|role|owner)`.
- **Parser PURO** `sources/erc/parse.ts` (`parseErcRegisto`, import-free exceto `node:crypto`): mini-parser CSV (aspas/vírgulas/quebras embutidas), **deteção do cabeçalho** (varre as 1as 20 linhas à procura de coluna "registo" + coluna de operador/outlet — tolera linhas de título antes do cabeçalho e nº de colunas variável), **mapeamento de colunas por nome normalizado** (sem acentos), separa nomes múltiplos `"A; B"`/`"A / B"`, ignora valores `-`/`n/a`/vazios. Conector tolerante (`ingestErc`): enumera as folhas da listagem (`extractSheets` puro sobre HTML) → fetch CSV (`AbortSignal.timeout(30s)` + delay 1500 ms) → `archiveRaw` (source=`erc.pt`, kind=`csv`) → parse → `upsertMediaOwnership`; uma folha que falhe não trava as restantes.
- **Run ao vivo executado (2026-06-05):** 9/9 folhas com dados → **8 577 linhas** (2 399 operadores, 1 847 proprietárias, 1 672 editores, 1 664 diretores, 589 resp. programação, 397 resp. informação, 9 titulares de participações). **JOIN verificado:** `media_ownership.owner_name % entities.name` (trigram) liga os canais SIC↔entidade SIC (NIF 500229050) com similaridade 0,89.
- **Chaves de ligação:**
  - `owner_nif` ↔ `entities.nif` | `contracts.contractor_nif` (quase sempre null — o registo ERC não expõe NIF; enriquecimento futuro por nome→NIF via `entities`)
  - `owner_name` (GIN trigram) ↔ `politicians.name` | `company_officers.person_name` | `entities.name` → **dono/diretor de media que também é autarca/gestor/adjudicatário = conflito de interesse**
  - `media_nif` ↔ `entities.nif` (a empresa operadora; preenchível por enriquecimento)

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `erc:<sha256_32hex>` |
| `media_outlet` | text | nome do OCS / serviço de programas (ex: "SIC", "RTP Antena 1") |
| `media_nif` | text | NIF da empresa operadora (9 díg.), quando conhecido (hoje null) |
| `owner_name` | text | titular/operador/proprietário/membro de órgão → chave Nome (trigram) |
| `owner_nif` | text | NIF do titular (9 díg.), quando conhecido |
| `stake_pct` | numeric(7,4) | participação qualificada % (≥5%) — null até fonte aberta |
| `role` | text | `operador`\|`proprietário`\|`responsável de programação`\|`responsável de informação`\|`diretor`\|`editor`\|`titular` |
| `organ` | text | órgão social / direção (ex: "Direção de Informação", "Titularidade das participações") |
| `declared_flow_eur` | numeric(16,2) | fluxo financeiro declarado (€) — null até fonte aberta |
| `period` | text | período de referência (ex: "registo") |
| `url` | text | URL de origem (folha CSV) |
| `raw` | jsonb | campos crus da linha de registo |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `media_nif`, `owner_nif`, GIN trigram `owner_name`.
- **Script de ingestão:** `bun run ingest:erc` (`apps/api/src/ingest-erc.ts`). Env: `LIMIT` (nº máx. de folhas).

### `regulated_entities` — Entidades reguladas pela CMVM (intermediários, ROC/auditores, sociedades abertas, participações qualificadas e — alto valor — NÃO autorizadas)
- **Objetivo:** registar entidades sob a alçada de um regulador financeiro (default `CMVM`). **Categoria de maior valor anti-fraude: `nao-autorizado`** — entidades NÃO habilitadas a exercer intermediação financeira em Portugal (alertas CMVM) e alertas de autoridades congéneres (ESMA/IOSCO). Cruzar uma `nao-autorizado` contra contratantes públicos (NIF/nome) é uma pista forte.
- **`category` ∈** `{intermediario, sociedade-aberta, participacao-qualificada, roc, auditor, nao-autorizado}`.
- **Linhagem / recon ao vivo (2026-06-05):**
  - **Fonte ACESSÍVEL (pública, sem login) — listas de NÃO autorizadas (`nao-autorizado`):**
    - **Alertas CMVM** — Portal do Investidor `https://investidor.cmvm.pt/PInvestidor/Content?Input=4153BA2B…` — lista de **cards** OutSystems (`gc-card-layout`/`gc-date`); ~20 itens; texto `"CMVM alerta os investidores sobre a <Entidade>"` + data (`dia` `Mês` `ano` PT).
    - **Alertas de outras autoridades (ESMA/IOSCO)** — `…Content?Input=E437E5BA…` — **tabela paginada** (`<tr class="table-row">` + `<td data-header="Data|Autoridade de supervisão|Entidade|Site|Anexo">`); **31 757 itens** (15/página, ~2 118 páginas); a célula `Site` traz a **URL externa real** do alerta (FCA/FINMA/MFSA/CySEC…).
  - **Fonte RESTRITA / gap operacional (NÃO fabricado):** as **fichas SDI por entidade** (`web3.cmvm.pt/sdi/{ifs,auditores,emitentes,fundos}/.../ficha_*.cfm`) — onde viveriam intermediários/ROC/sociedades abertas/participações qualificadas com holders/officers/holdings — usam um **`num_ent` ENCRIPTADO** no URL (acesso direto → **403/404**), só alcançável navegando a app. Além disso, **ambos os portais (investidor.cmvm.pt / www.cmvm.pt) são SPAs OutSystems React**: um GET simples devolve apenas o **shell React de ~6 KB** (`<div id="reactContainer">`); os dados das listas vêm de um POST a `screenservices/.../DataActionGetContent` protegido por handshake OutSystems (X-CSRFToken + login anónimo por cookie + moduleVersion/apiVersion tokenizados) — replicado server-side devolve **HTTP 403 "Invalid Login"** sem um browser real. **As categorias `intermediario`/`sociedade-aberta`/`participacao-qualificada`/`roc`/`auditor` ficam preparadas no schema** para quando uma captura de ficha (browser headless) for ligada.
- **Migração:** `035_regulated_entities.sql`.
- **Grão:** uma entidade/alerta; id estável `cmvm:<category>:<slug-do-nome>-<hash8>` (cards) ou `cmvm:nao-autorizado:<slug(autoridade|entidade)>-<hash8>` (tabela) — determinístico, dedupe por id no lote + sufixo `-N` em colisão.
- **Parser PURO** `sources/cmvm/parse.ts` (import-free; tipo `ParsedRegulatedEntity` espelha o do repo): **auto-deteção de layout** (`parseCmvmAlertas`) → `parseCmvmAlertasCmvm` (cards: limpa o prefixo "CMVM alerta os investidores sobre [a|o]…", converte mês PT abreviado→ISO em `detail.alertDate`) **ou** `parseCmvmAlertasOutrasAutoridades` (tabela: mapeia por `data-header`, fallback posicional; data `dd-mm-aaaa`→ISO; extrai URL externa do `<td data-header="Site">` para `url`; autoridade em `detail.authority`). Todas as linhas: `category='nao-autorizado'`, `regulator='CMVM'`, `status='alerta'`, `nif=null` (alertas não trazem NIF).
- **Repo** `repo/regulated-entities.ts` (`upsertRegulatedEntities`, bulk 1000 + ON CONFLICT DO UPDATE; `detail`/`raw` via `sql.json`; default `regulator='CMVM'`).
- **Conector** `sources/cmvm/connector.ts` (`ingestCmvm`): resolve o HTML renderizado por esta ordem — (a) `opts.alertas{Cmvm,Outras}Html` injetado por um orquestrador com browser headless, (b) ficheiro apontado por `CMVM_ALERTAS_{CMVM,OUTRAS}_HTML`, (c) GET live tolerante (sem browser → shell SPA → 0 linhas, sem erro) — depois `archiveRaw` (source=`CMVM`, kind=`html`) → parse → `upsertRegulatedEntities`. Timeout 30 s + delay 1500 ms entre listas; **tolerante** (nunca lança; devolve `notes[]` com o que conseguiu). A lista CMVM (menor) é construída primeiro.
- **TDD com fixtures REAIS** (capturados ao vivo do DOM renderizado via browser, 2026-06-05): `cmvm-alertas-cmvm.html` (20 cards reais, ex.: Roctec Futures Limited, IQCapitalInvest, FNBC Invest/Seven Bank…) + `cmvm-alertas-outras-autoridades.html` (15 linhas reais com URLs FCA/FINMA/MFSA/CySEC). **33 testes verdes nos 3 ficheiros próprios** em isolamento (19 parser + 9 repo round-trip + 5 connector parse→upsert→archive idempotente).
- **Estado operacional:** schema + parser (testado em fixture real) + repo + conector + lógica de ingestão **completos**; a categoria `nao-autorizado` corre a 100% assim que se liga uma fonte de HTML renderizado (Playwright/Claude-in-Chrome) — um GET puro não chega (SPA).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `cmvm:nao-autorizado:roctec-futures-limited-1a2b3c4d` |
| `regulator` | text (default `CMVM`) | regulador supervisor |
| `category` | text | `nao-autorizado`\|`intermediario`\|`sociedade-aberta`\|`participacao-qualificada`\|`roc`\|`auditor` |
| `entity_name` | text | nome da entidade/pessoa (GIN trigram) |
| `nif` | text | NIF 9 díg. quando disponível (null nos alertas) |
| `status` | text | `alerta`\|`autorizado`\|`registado`\|`cancelado` |
| `detail` | jsonb | `{authority, alertDate, source}` (alertas) → holders/officers/holdings (fichas SDI, futuro) |
| `url` | text | URL do alerta externo (outras autoridades) / ficha (futuro) |
| `raw` | jsonb | payload cru do card/linha |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `nif`, `category`, GIN trigram `entity_name`.
- **Chaves de ligação:**
  - `nif` ↔ `entities.nif` | `contracts.contractor_nif` (`nif_adjudicatario`) → entidade regulada que também contrata com o Estado.
  - `entity_name` (GIN trigram) ↔ `entities.name` | `company_officers.person_name` | `media_ownership.owner_name` → **uma `nao-autorizado` cujo nome bate com um adjudicatário/gestor público = lead de risco forte**.
- **Script de ingestão:** `bun run ingest:cmvm` (`apps/api/src/ingest-cmvm.ts`). Env: `CMVM_ALERTAS_CMVM_HTML`/`CMVM_ALERTAS_OUTRAS_HTML` (paths de HTML renderizado), `CMVM_ALERTAS_{CMVM,OUTRAS}_URL` (override dos hashes `Input`).

### `elected_officials` — Registo de Eleitos Locais (SGMAI / SIREL) — autarcas e presidentes de junta
- **Objetivo:** ligar **PESSOA ↔ MUNICÍPIO ↔ PERÍODO** (presidente de câmara, presidente de junta de freguesia; vereadores/deputados como fast-follow) para **deteção de conflito de interesses** — o sinal-ouro é um autarca cuja empresa (ou empresa onde é sócio/administrador) ganha contratos no SEU município.
- **Linhagem (recon ao vivo 2026-06-05):**
  - **Fonte ACESSÍVEL (pública, sem login):** SGMAI → Administração Eleitoral → Autarquias → **"Registo de Eleitos Locais"** (sistema SIREL). Página: `https://www.sg.mai.gov.pt/AdministracaoEleitoral/Autarquias/RegistoEleitosLocais/Paginas/default.aspx`. Ficheiros descarregados (verificados ao vivo): `…/Documents/ListaPresidentesCM.pdf` (Presidentes de Câmara Municipal, 266 KB, `%PDF` válido) e `…/Documents/ListaPresidentesJF.pdf` (Presidentes de Junta de Freguesia, ~1 MB). **Dados à data de: maio 2026.**
  - **NÃO há export CSV/XLSX nativo** nesta página (ao contrário do que a triagem sugeria): os formatos publicados são **PDF** (e ZIPs de PDFs por distrito, para anos anteriores 2013/2017). Os "Resultados Eleitorais"/"Recenseamento" são portais separados; `dados.gov.pt` não tem dataset de eleitos autárquicos (q="eleitos autarquicas" → 0 resultados, verificado). **Lacuna documentada — não fabricada.**
  - **Armadilha SharePoint (capturada ao vivo):** a página lista também `ListaPresidentesCM_jan26.pdf`, cujo URL devolve **HTTP 200 mas HTML de erro** (não um PDF). O conetor protege-se com (a) resolução do href pelo nome canónico exato e (b) **guarda de magic-bytes `%PDF`** — respostas não-PDF são ignoradas.
- **Pipeline PDF→texto:** os PDFs são convertidos para **texto com layout preservado** via `pdftotext -layout -enc UTF-8` (poppler-utils, dependência de sistema). O **parser puro** opera sobre esse texto (uma coluna por campo), mantendo-se import-free e testável em fixture real. **Gap operacional:** `pdftotext` tem de existir no PATH em produção (`apt-get install poppler-utils` / `brew install poppler`); o conetor **degrada graciosamente** se ausente (arquiva o PDF, não parseia, devolve `pdftextAvailable=false`).
- **O que É extraído, por linha do PDF:**
  - **CM** (`office='presidente_camara_municipal'`): cabeçalho `DISTRITO DE X` → linhas `MUNICÍPIO  PRESIDENTE  FORÇA POLÍTICA`. Placeholder `a)` = "Informação não comunicada pela respetiva Câmara Municipal" → `person_name=null`. Linhas-fantasma de coligação (indentadas, só sigla) são ignoradas.
  - **JF** (`office='presidente_junta_freguesia'`): cabeçalho `DISTRITO DE X  Concelho de Y` → linhas `FREGUESIA  PRESIDENTE  FORÇA POLÍTICA`; o `Concelho de` dá o `municipality` e a freguesia vai para `parish` (apanha "União das freguesias de …").
- **Migração:** `036_elected_officials.sql`.
- **Grão:** um eleito (office × município × [freguesia|nome]); id determinístico `sgmai-eleitos:<slug>(office|municipality|parish|person_name)` (dedupe + sufixo em colisão).
- **Parser PURO** `sources/eleitos/parse.ts` (`parseEleitos`, import-free): split por runs de ≥2 espaços, contexto de distrito/concelho a partir dos cabeçalhos, deteção de linhas de dados por indentação (col ≤ 20) e ≥2 campos, filtragem de ruído (SIREL, paginação, legenda, cabeçalho de tabela) e de linhas-fantasma de coligação. Conetor tolerante `ingestEleitos` (`sources/eleitos/connector.ts`): resolve hrefs (fallback para URL canónico) → fetch (`AbortSignal.timeout(30s)` + delay 1500 ms) → guarda `%PDF` → `archiveRaw` (source=`sg.mai.gov.pt/SIREL`, kind=`pdf`) → `pdfToText` → parse → `upsertElectedOfficials`; um ficheiro que falhe não trava o outro.
- **Bugs de fidelidade de dados corrigidos (2026-06-05, feat/motor-consulta-livre):**
  - **BUG 1 — partido como nome (nome em branco):** quando o nome do eleito não foi comunicado, o pdftotext colapsa as colunas e a sigla do partido aparece no campo do nome (`fields[1]`). Afetava ~2.7% das CM e ~3.5% das JF (total ~118 linhas). Corrigido com `looksLikeParty()`: deteta tokens que são sigla conhecida ou coligação estrutural (`CAPS[./\-]CAPS`) e reposiciona-os para `party`, deixando `person_name=null`.
  - **BUG 2 — sangramento de nome em campo de freguesia:** linhas longas de freguesia com parêntesis (ex.: "União das freguesias de Escudeiros e Penso (Santo Estevão e Santo Tirso)") são quebradas pelo pdftotext numa linha física única com o nome do presidente colado sem ≥2 espaços de separação — o nome sangra para dentro de `parish`. Corrigido com `extractTrailingName()`: procura o ponto mais à esquerda onde começam ≥3 palavras consecutivas em CAPS (com conectores PT como "E", "DA", "DOS" tolerados), separa a freguesia do nome, e lê o partido de `fields[1]`.
- **Run ao vivo executado (2026-06-05):** 2/2 PDFs descarregados e parseados → **3 485 eleitos** (300 presidentes de câmara + 3 185 presidentes de junta de freguesia), **306 municípios distintos**. Run anterior tinha ~118 linhas corrompidas (partido como nome + nomes sangrados em parish) — corrigidas na re-ingestão após o fix. **JOINs verificados ao vivo:** `company_officers.person_name % elected_officials.person_name` (trigram, executa sobre índice GIN) e `municipality ↔ muni_crosswalk.municipio` (113 matches no test DB parcialmente semeado; 100% com crosswalk completo em produção).
- **Chaves de ligação:**
  - `person_name` (GIN trigram) ↔ `politicians.name` | `company_officers.person_name` → **autarca que também é sócio/gestor de empresa = vetor de conflito de interesse**.
  - `municipality` ↔ `muni_crosswalk.municipio` | `contracts` (`execution_location`) → cruzar autarca × contratos do seu município.
  - `mandate_start`/`mandate_end` ↔ **Period** (sobreposição temporal com datas de contrato).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `sgmai-eleitos:presidente-camara-municipal-agueda` |
| `person_name` | text | nome do eleito (null quando `a)`); chave Nome (trigram) |
| `party` | text | força política / coligação (ex: `PPD/PSD.CDS-PP`, `PS`) |
| `office` | text | `presidente_camara_municipal`\|`presidente_junta_freguesia`\|`vereador`\|`deputado` |
| `municipality` | text | município (sempre presente) → chave Município |
| `parish` | text | freguesia (só eleitos de junta de freguesia) |
| `district` | text | distrito / região autónoma |
| `election_type` | text | `autarquicas`\|`legislativas`\|… |
| `mandate_start` | date | início do mandato (do contexto da publicação) |
| `mandate_end` | date | fim do mandato (nulo/estimado) |
| `url` | text | URL do PDF de origem (SIREL) |
| `raw` | jsonb | campos crus da linha + contexto |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `municipality`, `party`, GIN trigram `person_name`.
- **Script de ingestão:** `bun run ingest:eleitos` (`apps/api/src/ingest-eleitos.ts`). Env: `MANDATE_START` (default `2025-10-12`), `MANDATE_END`.

### `certified_entities` — Entidades Formadoras Certificadas (DGERT)
- **Objetivo:** registar as **entidades de formação profissional certificadas pela DGERT** (Direção-Geral do Emprego e das Relações de Trabalho), identificáveis por **NIF/NIPC**. **Valor anti-corrupção:** muita formação é financiada por **FSE/PRR/FEDER** — uma entidade certificada que ganha **subvenções europeias** (`eu_grants`) e/ou **contratos públicos** (`contracts`) é um lead. Cruzamento direto por NIF.
- **Linhagem (recon ao vivo 2026-06-05):**
  - **Fonte ACESSÍVEL (pública, sem login):** Balcão DGERT (Certifica) → **"Pesquisa entidades formadoras certificadas DGERT"**. Portal: `https://balcao.dgert.gov.pt/certifica/processo-de-certificacao1/portal-certifica-entidades-certificadas-dgert`.
  - **NÃO é HTML scrape nem tem CSV/bulk:** o portal é um **SPA Nuxt (Vue SSR)** servido pela plataforma **masterlink.pt**; o body SSR (~812 KB) é só shell+CSS/JS (`siteTitle:"Loading…"`, `shouldFetchPageOnClient`). A lista vem por **API JSON "BI TableReport"** descoberta capturando o tráfego de rede no browser real (Claude-in-Chrome): `GET https://grp-2i3n08-api.platform.masterlink.pt/bi/tablereport/9336/17219/0?orderBy=&page=N&querystring&rpp=R`. **Acesso headless confirmado** com o header **`X-Client-ID: dgert-ctx`** (= `authClientId` do portal; `forceAuthentication=false`, derivado do bundle `_nuxt/*.js`) + `X-Portal-Code: 1`. Sem esse header → HTTP 500. **Smoke ao vivo:** page=1 rpp=10 → 10 entidades parseadas+upsertadas + 1 snapshot arquivado; `totalRecords=3372`.
  - **Estrutura do report (3 vistas/níveis do mesmo dataset):** **9336/17219** = vista **plana** (todos os campos numa linha; é a mesma fonte do botão "Download da Pesquisa") → **usada pelo conetor**. **9338/17218** = vista hierárquica drill-down (nível 0 lista → nível 1 morada/contactos → nível 2 áreas CNAEF). **9337/17217** = lista de referência das 116 áreas CNAEF (dropdown "Download da Listagem das Áreas").
  - Resposta: `{ header[], totalRecords, totalPages, data[] }`; cada coluna tem um `dataField` posicional (`n0C100`, `n0C101`, …) cujo significado vem do `title` no cabeçalho — o parser mapeia **por título** (tolerante a reordenação/renomeação dos códigos).
- **Colunas da fonte (vista plana 9336):** `NIPC` → `nif`; `Denominação social` → `name`; `Designação comercial`; `Morada`/`Localidade`/`Código Postal`/`Concelho`/`Distrito`; `Contactos` (HTML, limpo no parser); `Áreas de educação e de formação` (códigos CNAEF separados por vírgula, ex.: `090,146,213,341,…`) → `areas[]`.
- **GAP documentado — NÃO fabricado:** a lista pública contém **apenas entidades ATUALMENTE certificadas** e **não expõe estado** (revogada/caducada) nem **data de certificação**. Por isso `status='certificada'` por omissão e `certified_since=null` (não há data na fonte). As colunas `status`/`certified_since` existem no schema para acomodar revogada/caducada caso uma fonte futura (DRE / atos societários) as forneça.
- **Migração:** `039_certified_entities.sql`.
- **Grão:** uma entidade certificada; id determinístico `dgert:<nif>` (fallback `dgert:row-<linha>` quando o NIPC é inválido/ausente). Áreas CNAEF normalizadas a 3 dígitos (zero à esquerda preservado: `090`, não `90`), dedupe + ordenação estável.
- **Parser PURO** `sources/dgert/parse.ts` (`parseDgertPage` + `mapColumns`, import-free): mapeia colunas por título normalizado (NFD/lowercase), normaliza NIF (9 dígitos), limpa HTML/NBSP do campo Contactos, divide as áreas CNAEF, ignora linhas sem NIPC nem nome. Conetor tolerante `ingestDgert` (`sources/dgert/connector.ts`): page 1 descobre `totalPages` → pagina (`AbortSignal.timeout(30s)` + delay 1500 ms) → `archiveRaw` (source=`balcao.dgert.gov.pt/certifica`, kind=`json`) → parse → `upsertCertifiedEntities`; uma página que falhe não trava as restantes.
- **Chaves de ligação:**
  - `nif` ↔ `entities.nif` | `contracts.contractor_nif` | `eu_grants.beneficiary_nif` → **entidade de formação certificada que ganha subvenção FSE/PRR ou contrato público = lead** (verificado ao vivo: JOIN `certified_entities.nif = entities.nif`).
  - `name` (GIN trigram) ↔ `entities.name` | `company_officers.person_name` → fallback fuzzy quando o NIF não bate.

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `dgert:509889824` (ou `dgert:row-<linha>` sem NIF) |
| `nif` | text | NIPC/NIF 9 dígitos normalizado → chave de junção principal |
| `name` | text | denominação social (ex: `100% Genial, Unipessoal, Lda.`) |
| `certifier` | text | `DGERT` (default) |
| `areas` | text[] | códigos CNAEF (ex: `{090,345,862}`) |
| `status` | text | `certificada`\|`revogada`\|`caducada` (lista pública: sempre `certificada`) |
| `certified_since` | date | data de certificação (null: não exposta pela fonte pública) |
| `url` | text | URL do portal de pesquisa DGERT |
| `raw` | jsonb | linha crua + morada/concelho/distrito/contactos/áreas |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `nif`, `status`, GIN trigram `name`.
- **Script de ingestão:** `bun run ingest:dgert` (`apps/api/src/ingest-dgert.ts`). Env: `DGERT_RPP` (default 200), `DGERT_MAX_PAGES`.

### `infrastructure_poi` — Inventário físico de infraestrutura (OSM via Overpass API)
- **Objetivo:** mapa físico do território PT — **hospitais, polícia, quartéis de bombeiros, farmácias, centrais elétricas, escolas, abrigos**. Liga o equipamento físico aos dados de contratação: um hospital/escola que surge como `contracting_authority` em `contracts` (ou como `entities.name`) pode ser ligado ao seu POI físico; o `municipality` (de `addr:city`) liga a `muni_crosswalk`. Permite mapa (deck.gl) por categoria e geocodificação.
- **Linhagem (recon ao vivo 2026-06-05):**
  - **Fonte ACESSÍVEL (pública, ODbL, sem login):** OpenStreetMap via **Overpass API** — `POST https://overpass-api.de/api/interpreter` com body = **Overpass QL** (`URLSearchParams data=<QL>`). Recolha restrita a Portugal pela área `area["ISO3166-1"="PT"][admin_level=2]->.pt;`.
  - **Servidor PARTILHADO e rate-limited → conetor educado:** **uma query por categoria** (queries pequenas, não um monólito), **delay 5 s entre queries**, `AbortSignal.timeout(120s)` (Overpass é lento) + `[out:json][timeout:120]` no QL, `User-Agent` identificável, **sem retries agressivos** (não martelar).
  - **Verificação ao vivo (2026-06-05):** capturada fixture real (`out center tags`) com query `node/way(area)[amenity=fire_station]` no distrito de Beja → **18 elementos** (14 ways com `center`, 4 nodes). Smoke live do conetor (formato nacional `area["ISO3166-1"="PT"]`, categoria `hospital` scoped a Beja) → **HTTP 200**, 3 hospitais reais parseados com município e coordenadas (ex.: *Hospital José Joaquim Fernandes*, Beja — nome que liga a `contracts.contracting_authority`).
- **Query (por categoria):** `[out:json][timeout:120]; area["ISO3166-1"="PT"][admin_level=2]->.pt; ( node(area.pt)<sel>; way(area.pt)<sel>; ); out center tags;`. Seletores: `["amenity"="hospital"|"police"|"fire_station"|"pharmacy"|"school"|"shelter"]`, `["power"="plant"]`, `["emergency"="shelter"]`. `out center` devolve o `center{lat,lon}` dos ways (polígonos) como ponto.
- **Grão:** um equipamento físico (elemento OSM). **id determinístico** `osm:<osm_type>:<osm_id>` (ex.: `osm:node:1256691734`, `osm:way:235686084`) → upsert idempotente.
- **Parser PURO** `sources/osm-infra/parse.ts` (`parseOverpass`/`mapOverpassElement`/`categoryFromTags`, import-free): deriva `category` das tags, lat/lng de `node.lat/lon` ou `way.center`, `name` de `tags.name`, `municipality` de `addr:city` (fallback `addr:town`/`addr:municipality`), dedupe por id; elementos sem categoria-alvo são descartados. Conetor `sources/osm-infra/connector.ts` (`ingestOsmInfra`, `buildQuery`): itera categorias → POST → `archiveRaw` (source=`overpass-api.de`, kind=`json`, um ficheiro por categoria) → `parseOverpass` → `upsertInfraPoi`; uma categoria que falhe não trava as restantes.
- **Migração:** `037_infrastructure_poi.sql`.
- **Chaves de ligação:**
  - `municipality` ↔ `muni_crosswalk.municipio` (GIN trigram + btree) → POI por município.
  - `name` (GIN trigram) ↔ `entities.name` | `contracts.contracting_authority` → **hospital/escola/município que adjudica contratos = ligação equipamento↔despesa**.
  - `lat`/`lng` → geocodificação / mapa (deck.gl).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `osm:way:235686084` (`osm:<type>:<osm_id>`) |
| `osm_type` | text | `node`\|`way`\|`relation` |
| `osm_id` | bigint | id OSM (estável dentro do tipo) |
| `category` | text | `hospital`\|`police`\|`fire_station`\|`pharmacy`\|`power_plant`\|`school`\|`shelter` |
| `name` | text | `tags.name` (ex.: `Bombeiros Voluntários de Beja`); chave Nome (trigram) |
| `municipality` | text | `addr:city` quando presente → chave Município |
| `lat` | double precision | latitude (node) ou `center.lat` (way) |
| `lng` | double precision | longitude (node) ou `center.lon` (way) |
| `tags` | jsonb | tags OSM (chave→valor) |
| `raw` | jsonb | elemento Overpass cru (independência de terceiros) |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `category`, `municipality`, GIN trigram `name`.
- **Script de ingestão:** `bun run ingest:osm-infra` (`apps/api/src/ingest-osm-infra.ts`). Env: `OSM_CATEGORIES` (CSV opcional, ex.: `hospital,fire_station`; default = todas), `OVERPASS_URL` (override do endpoint). Lock `ingest:osm-infra`.
- **Estado:** schema + parser puro (TDD em fixture REAL) + repo (round-trip) + conetor **implementados e testados em isolamento** (34 testes verdes nos 3 ficheiros próprios: 19 parser + 10 repo + 5 connector buildQuery). Acesso live confirmado (HTTP 200). **Run nacional completo das 7 categorias ainda NÃO executado** (recolha live longa no servidor partilhado) — `ingest:osm-infra` pronto a correr.

### `infra_network` — Rede nacional da Infraestruturas de Portugal (IP, S.A.) — estações/apeadeiros ferroviários
- **Objetivo:** **nós da malha ferroviária nacional** (estações e apeadeiros) por **linha** e **município** → cruzar com **obras/contratos da IP** (a IP é parte em **6737 contratos** já ingeridos: `contracting_authority`/`contractor ILIKE '%Infraestruturas de Portugal%'`) e com a menção da linha no objeto do contrato (ex.: "Linha do Norte"). Mapa físico da rede ferroviária por município.
- **Linhagem (recon ao vivo 2026-06-06):**
  - **Fonte ACESSÍVEL (pública, sem login):** **dados.gov.pt**, organização **`infraestruturas-de-portugal-s-a-1`** (id `5eecd85a454ae353c2a1e2bc`), **5 datasets** confirmados ao vivo: `rede-rodoviaria-nacional` (.zip shapefile), `rede-ferroviaria-nacional` (.zip), **`estacoes-e-apeadeiros` (.xlsx + .zip)**, `ecopistas` (.zip), `rede-nacional-de-autoestradas-a-escala-1-10-000` (WFS). Reutiliza o cliente `sources/dados-gov/client.ts` (`resolveResourceUrl`/`getDataset`).
  - **Dataset TABULAR ingerido:** `estacoes-e-apeadeiros.xlsx` (33 896 bytes, `last_modified` 2026-04-15). Sheet única "Estações e Apeadeiros", **571 linhas** de dados. Cabeçalho REAL: `Designação | Estado | Desiggrupo | Designação Linha | Freguesia | Município | Distrito`. **O XLSX NÃO traz coordenadas** → `lat`/`lng` ficam `NULL` (a geometria vive nos shapefiles).
  - **Run live (2026-06-06):** **571 nós upsertados** (299 estações + 272 apeadeiros, 28 linhas distintas); **3 shapefiles .zip arquivados** em `source_files` (`rede-rodoviaria` 15.4 MB, `rede-ferroviaria` 734 KB, `ecopistas` 171 KB) **sem parsing de geometria**. `ingestion_runs` status `done`. **136/136** municípios do `infra_network` casam com `muni_crosswalk` (join territorial 100% — IP usa maiúsculas, join case-insensitive).
- **Grão:** um nó da rede (estação/apeadeiro). **id determinístico** `ip:estacoes:<slug(kind)>:<slug(name)>:<slug(line)>` (ex.: `ip:estacoes:estacao:maceda:linha-do-norte`) → upsert idempotente. `name` é distinto no dataset atual mas `(kind,name,line)` é a chave robusta.
- **Parser PURO** `sources/infra-pt/parse.ts` (`mapInfraEstacoes`/`slugify`/`normalizeKind`, import-free): resolve colunas pelos **nomes** do cabeçalho (robusto a reordenação), apara espaços (caso real `"Garvão "`), normaliza `Desiggrupo`→`kind` (`estação`/`apeadeiro`, minúsculas com acento), ignora linhas sem nome. Conetor `sources/infra-pt/connector.ts` (`ingestInfraPt`, `xlsxToMatrix`, `pickZipResource`): resolve URL → fetch (`AbortSignal.timeout(30s)` + delay 1.5 s) → guarda magic-bytes ZIP → `archiveRaw` (XLSX) → `xlsxToMatrix` → `mapInfraEstacoes` → `upsertInfraNetwork`; depois **arquiva os 3 shapefiles .zip** (`kind="shapefile-zip"`, archive-only). Tolerante: falha individual não trava o resto.
- **Migração:** `045_infra_network.sql`.
- **Chaves de ligação:**
  - `municipality` ↔ `muni_crosswalk.municipio` (GIN trigram + btree, case-insensitive) → nós por município.
  - `municipality`/`name`/`line` (GIN trigram) ↔ `contracts.contracting_authority`/`contractor`/`object_description` → **obras IP**: contratos cuja entidade é a IP ou cujo objeto menciona a linha/estação.
  - `lat`/`lng` → reservados (NULL nesta fonte; geometria nos shapefiles arquivados).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `ip:estacoes:estacao:maceda:linha-do-norte` |
| `source` | text | `infraestruturas-portugal` |
| `dataset` | text | `estacoes-e-apeadeiros` |
| `kind` | text | `estação`\|`apeadeiro` (Desiggrupo normalizado) |
| `name` | text | Designação (ex.: `Maceda`); chave Nome (trigram) |
| `line` | text | Designação Linha (ex.: `Linha do Norte`) |
| `status` | text | Estado (ex.: `Com Exploração`) |
| `parish` | text | Freguesia |
| `municipality` | text | Município (MAIÚSCULAS na fonte, ex.: `OVAR`) → chave Município |
| `district` | text | Distrito (ex.: `AVEIRO`) |
| `lat` | double precision | NULL (sem geometria no XLSX) |
| `lng` | double precision | NULL |
| `raw` | jsonb | linha crua (header→valor) — independência de terceiros |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `kind`, `line`, `municipality`, GIN trigram `name` e `municipality`.
- **Arquivo cru:** `source_files` com `source="infraestruturas-portugal"`: `kind="xlsx"` (estações) e `kind="shapefile-zip"` (rede rodoviária/ferroviária/ecopistas — bytes preservados, geometria **não** parseada). Ficheiros em `data/raw/infraestruturas-portugal/YYYY-MM-DD/`.
- **Script de ingestão:** `bun run ingest:infra-pt` (`apps/api/src/ingest-infra-pt.ts`). Lock `ingest:infra-pt`.
- **Estado:** schema + parser puro (TDD em fixture REAL — head do XLSX oficial) + repo (round-trip) + conetor (fetch injectado) **implementados e testados em isolamento** (23 testes verdes nos 3 ficheiros próprios: 11 parser + 8 repo + 4 connector). **Run live nacional EXECUTADO** (2026-06-06): **571 nós em `infra_network` + 3 shapefiles arquivados**. Shapefiles/WFS/rodoviária ficam por parsear (geometria) — arquivados para extração futura.

### `parliamentary_attendance` — Presenças às Reuniões Plenárias (Assembleia da República)
- **Objetivo (HIGH VALUE):** ligar **DEPUTADO ↔ REUNIÃO PLENÁRIA ↔ ESTADO** (presente / falta / ausência em missão / …) para **métricas de absentismo por pessoa e por partido** — ranking de faltas, deteção de deputados "fantasma", cruzamento com atividade legislativa (quem falta muito vs. quem apresenta iniciativas).
- **Linhagem (recon ao vivo 2026-06-05):**
  - **Fonte OFICIAL ACESSÍVEL (pública, sem login):** parlamento.pt → Deputados → **"Presenças às Reuniões Plenárias"**. Índice: `https://www.parlamento.pt/DeputadoGP/Paginas/reunioesplenarias.aspx` (lista de sessões; 98 registos na XVII à data). Detalhe por sessão: `https://www.parlamento.pt/DeputadoGP/Paginas/DetalheReuniaoPlenaria.aspx?BID=<id>` — **HTML com 230 linhas, uma por deputado** (nome + grupo parlamentar + estado + motivo). Acesso live confirmado **HTTP 200** com User-Agent de browser; conetor reutiliza a abordagem de `sources/parlamento/initiatives.ts`.
  - **Mapeamento BID→legislatura:** o índice dá, por sessão, o link `data → DetalheReuniaoPlenaria.aspx?BID=<id>` e um link "Número" para o PDF da agenda com nome `Fich=<LEG>_<SL>_<NR>_<data>.pdf` (ex.: `XVII_1_98_2026-06-03.pdf`) — daí extrai-se a **legislatura** (com fallback para o seletor "Legislatura XVII [..]" no topo).
  - **Estados crus observados (XVII, 2026-06-03) e normalização canónica:** `Presença (P)` → `presente` (200); `Falta ao Quórum de Votação` → `falta_injustificada` (18); `Ausência em Missão Parlamentar (AMP)` → `ausencia_missao` (11); `Presença Noutro Órgão (PNO)` → `presente_outro_orgao` (1). `normalizeStatus()` é defensivo por palavra-chave (apanha também `falta justificada`/`injustificada` futuras).
  - **FALLBACK descartado (lacuna documentada, não fabricada):** `labs.tretas.org/attendance` (CSV ~50 MB) está atrás de um **desafio Cloudflare** — devolve **HTTP 403 "Just a moment…"** a clientes automatizados mesmo com User-Agent de browser (verificado ao vivo 2026-06-05). Por isso usa-se exclusivamente a fonte OFICIAL, que aliás é mais rica (estado por deputado, não só faltas).
- **Migração:** `038_parliamentary_attendance.sql`.
- **Grão:** uma linha por (sessão × deputado); id determinístico `parl-presenca:<legislatura>:<session_id|date>:<deputy_id|slug(nome)>` (dedupe + sufixo `#n` em colisão).
- **Parser PURO** `sources/parlamento-presencas/parse.ts` (`parsePresencas`, import-free): extrai o título da sessão de `lblHeader` (→ tipo + data), itera as âncoras `hplDeputado` (nome + BID do deputado via `Biografia.aspx?BID=`), e por cada uma lê `lblGP` (partido), `lblPresenca` (estado cru → canónico) e `lblMotivo` (motivo). Conetor tolerante `ingestParliamentaryAttendance` (`sources/parlamento-presencas/connector.ts`): `parseSessionIndex` (puro) sobre o índice → fetch de cada detalhe (`AbortSignal.timeout(30s)` + delay 1500 ms) → `archiveRaw` (source=`parlamento.pt/presencas`, kind=`html`) → `parsePresencas` → `upsertParliamentaryAttendance`; uma sessão que falhe não trava as restantes. `maxSessions` (default 25) limita cada corrida.
- **Run live executado (2026-06-05, smoke fetch+parse):** índice → sessões parseadas; detalhe da sessão mais recente (BID 376699, 2026-06-03) → **230 deputados** parseados com breakdown de estados correto (200 presente / 18 falta_injustificada / 11 ausencia_missao / 1 presente_outro_orgao), partido, BID do deputado, legislatura XVII, data e tipo "Ordinária". **Run de ingestão completo (com upsert) ainda NÃO executado** — `ingest:attendance` pronto a correr.
- **Chaves de ligação:**
  - `deputy_name` (GIN trigram) ↔ `politicians.name` → estatísticas de presença por político (tolera variação de acentos/grafia).
  - `party` ↔ `parties` (sigla: PSD, PS, CH, IL, BE, CDS-PP, PAN, JPP, L, PCP, …) → **absentismo agregado por partido**.
  - `deputy_id` ↔ BID da biografia AR (estável por deputado); `session_date` ↔ **Period**.

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `parl-presenca:XVII:376699:7489` |
| `legislatura` | text | `XVII` (romana, da fonte) |
| `session_date` | date | data da reunião plenária (`2026-06-03`) → chave Período |
| `session_id` | text | BID da reunião na AR (`376699`) |
| `session_type` | text | `Ordinária`\|`Extraordinária`\|… (do título) |
| `deputy_id` | text | BID da biografia do deputado (`7489`), ou null |
| `deputy_name` | text | nome do deputado; chave Nome (trigram) |
| `party` | text | sigla do grupo parlamentar / partido (`PSD`) → chave Partido |
| `status` | text | `presente`\|`falta_justificada`\|`falta_injustificada`\|`ausencia_missao`\|`presente_outro_orgao`\|`desconhecido` |
| `reason` | text | motivo da falta/ausência (quando indicado), ou null |
| `raw` | jsonb | linha original (rótulos crus, ids HTML) |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `legislatura`, `session_date`, `party`, `status`, GIN trigram `deputy_name`.
- **Script de ingestão:** `bun run ingest:attendance [maxSessions]` (`apps/api/src/ingest-attendance.ts`, `withLock("ingest:attendance", 3600)` + `ingestion_runs` + `cacheInvalidateAll`).

### `mp_interests` — Registo de Interesses dos Deputados (Assembleia da República) — núcleo do conflito de interesses
- **Objetivo (VERY HIGH VALUE):** ligar **DEPUTADO ↔ INTERESSE DECLARADO** — cargos/funções, **participações sociais** (ações/quotas), atividades remuneradas, serviços prestados, apoios/benefícios e outras situações. É o dataset-núcleo do conflito de interesses: um Deputado com participação social numa empresa (ou cargo numa entidade) que ganha contratos públicos é o **sinal-ouro**.
- **Linhagem (recon ao vivo 2026-06-05):**
  - **Fonte OFICIAL ACESSÍVEL (pública, sem login):** parlamento.pt → Dados Abertos → **"Registo Biográfico"** (`/Cidadania/Paginas/DARegistoBiografico.aspx`, dataset descrito como "dados biográficos dos Deputados e aos seus **registos de interesses**"). Cada legislatura é uma pasta navegável (token `t=` = base64 do rótulo, ex.: `XV Legislatura`; `Path=` encriptado) que expõe **`RegistoInteressesXX_json.txt`** (JSON) e `RegistoInteressesXX.xml`, servidos por `https://app.parlamento.pt/webutils/docs/doc.txt?path=<token>&fich=RegistoInteressesXX_json.txt&Inline=true`. **Acesso live confirmado HTTP 200** (XV = 684 KB JSON).
  - **Estrutura:** array de Deputados; cada um com `RegistoInteressesV1..V5`. Nos exports atuais só **V3** (cabeçalho biográfico, sem line-items) e **V5** (modelo detalhado, legislatura **XV** em diante) aparecem populados. O V5 traz os arrays: `GenCargosMaisTresAnos`/`GenCargosMenosTresAnos` (cargos), `GenSociedade` (participações sociais — `Sociedade`/`Participacao`/`Natureza`), `GenServicoPrestado` (serviços), `GenApoios` (apoios), `GenOutraSituacao` (outras). Nome em `NomeIdentificacao` (capitalizado).
  - **GAP documentado (NÃO fabricado):** **XVI e XVII só publicam V3** (cabeçalho, 0 line-items) à data — as declarações detalhadas dessas legislaturas ainda não estão no export estruturado (provavelmente só em PDF por deputado). O conetor já as inclui (URLs conhecidos) e passa a extrair line-items assim que a AR publicar o V5. **A fonte NÃO publica NIF** (nem do Deputado nem das entidades): `entity_nif` fica normalmente NULL e o parser só o preenche se um NIF (9 dígitos) aparecer no texto livre — o cruzamento com `entities`/`contracts` é **por NOME** (trigram). Itens **"Nada a declarar"** são filtrados (não são interesses reais).
- **Migração:** `040_mp_interests.sql`.
- **Grão:** uma linha por **line-item** declarado; id determinístico `ar-ri:<legislatura>:<recordId|slug(nome)>:<categoria>:<slug(entidade|descrição)>:<n>`.
- **Parser PURO** `sources/registo-interesses/parse.ts` (`parseRegistoInteresses`, import-free): itera os Deputados, lê o V5, mapeia cada array `Gen*` para uma `category` canónica, constrói `period` (`início → fim`), filtra "Nada a declarar", extrai NIF do texto livre quando presente. Conetor tolerante `ingestRegistoInteresses` (`sources/registo-interesses/connector.ts`): descoberta dinâmica do URL na página da pasta (fallback para URLs conhecidos do recon) → fetch (`AbortSignal.timeout(30s)` + delay 1500 ms) → valida JSON (não HTML de erro) → `archiveRaw` (source=`parlamento.pt/RegistoInteresses`, kind=`json`) → parse → `upsertMpInterests`; uma legislatura que falhe não trava as outras.
- **Run live executado (2026-06-05, smoke fetch+parse da legislatura XV):** HTTP 200, 684 KB → **673 interesses extraídos**: 530 cargos, 65 apoios, **54 participações sociais**, 18 atividades, 6 outros (ex.: Pedro Coimbra — 117 440 ações do Banco Comercial Português, 7 520 da Pharol). **Run de ingestão completo (com upsert) ainda NÃO executado** — `ingest:interesses` pronto a correr.
- **Chaves de ligação:**
  - `deputy_name` (GIN trigram) ↔ `politicians.name` / `elected_officials.person_name` / `company_officers.person_name` → o Deputado e os seus interesses.
  - `entity_name` (GIN trigram) ↔ `entities.name` / `contracts.contractor_name` → **conflito**: a empresa onde o Deputado tem participação/cargo ganha contratos.
  - `entity_nif` ↔ `entities.nif` / `contracts.contractor_nif` (quando declarado — raro).
  - `legislatura` ↔ período parlamentar / `governments`.

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `ar-ri:XV:1893:participacao-social:banco-comercial-portugues:1` |
| `deputy_name` | text | nome do Deputado (`Pedro Artur Barreirinhas Sales Guedes Coimbra`); chave Nome (trigram) |
| `legislatura` | text | `XV`\|`XVI`\|… (romana, da fonte) |
| `category` | text | `cargo`\|`participacao-social`\|`atividade`\|`apoio`\|`outro` |
| `description` | text | descrição do interesse (`117440 ações — Sistema Financeiro`) |
| `entity_name` | text | entidade associada (`Banco Comercial Português`); chave Entidade (trigram) |
| `entity_nif` | text | NIF da entidade quando declarado (raro nesta fonte) |
| `role` | text | papel/cargo exercido (`Presidente do Conselho de Administração`) |
| `period` | text | período declarado (`2013-11-03 → 2015-10-22`) |
| `url` | text | URL de origem (ficheiro RegistoInteresses da AR) |
| `raw` | jsonb | item original do V5 |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `legislatura`, `category`, GIN trigram `deputy_name`, GIN trigram `entity_name`, `entity_nif` (parcial WHERE NOT NULL).
- **Script de ingestão:** `bun run ingest:interesses` (`apps/api/src/ingest-interesses.ts`, `withLock("ingest:interesses", 3600)` + `ingestion_runs` + `cacheInvalidateAll`; env `LEGISLATURAS=XV,XVI` limita).

### `party_financing` — Financiamento dos Partidos (ECFP / Tribunal Constitucional)
- **Objetivo (HIGH VALUE):** ligar **quem FINANCIA os partidos** (donativos, subvenções públicas, contribuições/quotas) a **quem GANHA contratos públicos**. Um doador que também é adjudicatário é o **sinal-ouro** anti-corrupção. O esquema prevê `donor_name`/`donor_nif` desde já para esse cruzamento.
- **Linhagem (recon ao vivo 2026-06-05):**
  - **Fonte OFICIAL ACESSÍVEL (pública, sem login):** `www.tribunalconstitucional.pt/tc` → **Entidade das Contas e Financiamentos Políticos (ECFP)** → **"Financiamento Partidário"**. Hub `contas_eleicoes-partidos.html` lista os anos (2004…2024+); cada ano `contas_eleicoes-partidos-YYYY.html` lista, por partido, um PDF de contas anuais `file/<n>_CA<ano>_<sigla>_Balanco_DResultados.pdf` (Balanço + Demonstração de Resultados) e, para alguns, `_ListaAcoesMeios.pdf`. **Acesso live confirmado:** 2024 → **18 PDFs de partidos** descarregados (HTTP 200).
  - **GAP nº1 (recon, NÃO fabricado) — sem detalhe por doador:** a ECFP **NÃO publica a identidade dos doadores**. Em **abril/2026**, na sequência de decisão da **CADA** e do **RGPD**, deixou de divulgar nome/NIF dos doadores — só disponibiliza listas de donativos com valores agregados. Logo `donor_name`/`donor_nif` ficam **NULL** nesta fonte; extraímos as **rubricas agregadas** por partido/ano (subvenção pública anual `751`, subvenções regionais, donativos `7531`, quotas/contribuições `72/7532`/`7533`). O NIF do **partido** (linha "Contribuinte:") vai para `raw.partyNif`.
  - **GAP nº2 (recon) — PDFs digitalizados:** a maioria dos PDFs de 2024 são **digitalizações sem camada de texto** (`pdftotext` devolve vazio → saltados, registados em `gaps`). No run live de 2024, só **2 de 18** tinham texto (CHEGA, CDS-PP). Cada partido usa um **template contabilístico próprio**: o parser extrai rubricas dos que seguem o plano de contas-padrão (ex.: CHEGA); o CDS-PP tem texto mas usa um modelo diferente (sem as rubricas `751/7531`) → 0 linhas. Anos antigos (≤2018) usam **outro esquema de nomes** de ficheiro (o conetor está afinado ao formato `_Balanco_DResultados.pdf` moderno).
  - **GAP nº3 (recon) — sem open-data:** `dados.gov.pt` **não tem dataset** de financiamento/contas de partidos (API `?q=financiamento partidos` e `?q=contas partidos` → `total: 0`, confirmado ao vivo). A única via é o scrape dos PDFs da ECFP.
- **Migração:** `041_party_financing.sql`.
- **Grão:** uma linha por **rubrica de financiamento** de um partido num ano; id determinístico `<slug(sigla)>-<ano>-<rubrica>` (ex.: `ch-2024-donativos`, `ch-2024-subv-anual`).
- **Parser PURO** `sources/financiamento-partidos/parse.ts` (`parseFinanciamentoPartidos`, import-free): sobre o texto de layout (`pdftotext -layout -enc UTF-8`), deteta o NIF do partido (`Contribuinte: NNN NNN NNN`) e, para cada rubrica de receita conhecida, classifica `kind` (`subvencao-publica`/`donativo`/`contribuicao`/`outro`) e extrai o 1.º montante em euros **VÁLIDO** na linha do rótulo (validação defensiva contra OCR partido — rejeita `63,541,28`). Conetor tolerante `ingestFinanciamentoPartidos` (`sources/financiamento-partidos/connector.ts`): por ano, GET da página anual → `extractTargetsFromYearHtml` (descobre PDFs + infere sigla) → fetch (`AbortSignal.timeout(30s)` + delay 1500 ms) → `archiveRaw` (source=`tribunalconstitucional.pt/ecfp`, kind=`party_financing_pdf`) → `pdfToText` (poppler-utils, como `eleitos`; degrada se ausente) → parse → `upsertPartyFinancing`; um ano/PDF que falhe não trava os restantes.
- **Run live executado (2026-06-05, ano 2024, com upsert na DB):** 18 PDFs vistos+arquivados, **2 com texto**, **7 rubricas ingeridas** (CHEGA: 3× `subvencao-publica`, 1× `donativo` = -10 026,26 €, 2× `contribuicao`, 1× `outro`; `partyNif`=515540420), 16 PDFs digitalizados saltados (em `gaps`). `donor_nif` NULL (fonte agregada).
- **Chaves de ligação:**
  - `party` ↔ `parties.id` (sigla normalizada via `PARTY_ALIASES`: `CHEGA`→`CH`, `LIVRE`→`L`, …).
  - `donor_nif` ↔ `entities.nif` / `contracts.contractor_nif` → **doador↔adjudicatário** (quando a fonte voltar a publicar doadores).
  - `donor_name` (GIN trigram) ↔ `politicians.name` / `entities.name` / `contracts.contractor_name`.
  - `year` ↔ período (`governments` / contratos do ano).

| Coluna | Tipo | O que contém / exemplo |
|---|---|---|
| `id` | text PK | `ch-2024-donativos` |
| `party` | text | sigla normalizada do partido (`CH`); chave → `parties.id` |
| `year` | int | ano do exercício (`2024`) |
| `kind` | text | `donativo`\|`subvencao-publica`\|`contribuicao`\|`outro` |
| `donor_name` | text | nome do doador — **NULL nesta fonte** (agregada) |
| `donor_nif` | text | NIF do doador — **NULL nesta fonte**; chave doador↔adjudicatário |
| `amount` | numeric(16,2) | montante em euros (`-10026.26`) |
| `source_doc` | text | nome do PDF (`21_CA2024_CHEGA_Balanco_DResultados.pdf`) |
| `url` | text | URL do documento na ECFP |
| `raw` | jsonb | rubrica original (`{label, rubricKey, partyNif}`) |
| `ingested_at` | timestamptz | momento da ingestão |

**Índices:** `party`, `year`, `donor_nif` (parcial WHERE NOT NULL), GIN trigram `donor_name`.
- **Script de ingestão:** `bun run ingest:financiamento` (`apps/api/src/ingest-financiamento.ts`, `withLock("ingest:financiamento", 3600)` + `ingestion_runs` + `cacheInvalidateAll`; env `YEARS=2024,2023` limita os anos).

### Tabelas operacionais (não são dados de domínio)
- `ingestion_runs` — registo de cada execução de ingestão (`source`, tempos, contagens, `status`, `error`).
- `ask_jobs` — fila do motor de Pergunta IA (`question`, `question_norm`, `status`, `plan jsonb`, `result jsonb`).
- `_migrations` — controlo de migrações aplicadas.

---

## 3. Camada derivada (materialized views — agregados para escala)

Recriadas na ingestão; os detetores leem destes em vez de varrer milhões de contratos.

- `mv_pair_totals` — por par **adjudicante↔adjudicatário**: `n`, `total`, `max_value`, e os equivalentes só de ajuste direto + janela de datas de ajuste.
- `mv_authority_totals` — por **adjudicante**: `n`, `total`, ajuste (`ajuste_n`/`ajuste_total`) e concentração em **dezembro** (`dec_n`/`dec_total`).
- `mv_authority_cpv` — por adjudicante, entre contratos ≥50k: quantos **sem CPV válido** (`no_cpv_n`/`no_cpv_total`).
- `mv_geo_contractor` — por **zona × fornecedor**: `n`, `total` (monopólio territorial).
- `mv_series_contracts` — **Observatório Sub-projeto 1:** série **país×ano** de contratos: `period_year`, `total_value` (Σ `value_eur`), `n_contracts`. Alimenta `relate()` via ids `contracts:total_value` e `contracts:n_contracts`. Refresh em `refreshMatViews()`.
- `mv_series_contracts_muni` — **Sub-projeto 3:** série **município×ano** (`geocod`, `period_year`, `total_value`, `n_contracts`) — só contratos com `geocod` resolvido.

**Coluna nova em `contracts`:** `geocod text` — DICOFRE 4 dígitos via `muni_crosswalk.byMunicipio(parse execution_location | Município de X)`. Script `bun run backfill:geocod`.

**API Observatório (camada BASE):**
- `GET /relate/series` — lista `CountrySerie` (indicadores país + séries de contratos).
- `GET /relate?x=<id>&y=<id>` — `RelateResult` com veredito `valido|espuria|insuficiente`, métricas (`rLevels`, `rDiff`, IC bootstrap, Durbin-Watson, avisos) e dados alinhados para gráfico.

---

## 4. Tabelas planeadas (Fase 1 — ver spec de 2026-06-04)

- ~~`legal_acts`~~ — **implementada** (migração 024, ver secção 2).
- **Transparência** (emprego/remunerações setor público) → entra em `indicators`/`indicator_values` (region_code = entidade) na Fase 1.
- **Portais municipais** (orçamento/fornecedores) → entra em `indicators` na Fase 1; fornecedores ligam-se por NIF/Nome a `entities`.
- ~~`eu_grants`~~ — **implementada** (migração 025, ver secção 2).
- ~~`company_officers`~~ — **implementada** (migração 026, ver secção 2). Atos Societários públicos (gerentes/administradores); schema + parser + conector funcionais; acesso live requer `MJAS_RECAPTCHA_TOKEN` (reCAPTCHA v3 protege a pesquisa).

---

## 5. Backlog de fontes (cauda longa — candidatas a próximas fases)

Alto valor anti-corrupção, por ordem de potência para cruzamento:

1. ~~**Financiamento dos partidos** (Entidade das Contas e Financiamentos Políticos) — doadores ↔ adjudicatários. ⭐⭐⭐~~ — **implementada** (migração 041, `party_financing`, ver secção 2). NOTA: a ECFP deixou de publicar a identidade dos doadores (CADA + RGPD, abr/2026) → só rubricas agregadas; donor_name/donor_nif ficam NULL até a lei mudar.
2. **Declarações de interesses/património** (TC / Parlamento) — conflitos de interesse de titulares. Liga por Pessoa. ⭐⭐⭐
3. **Segurança Social** — apoios e subsídios. Liga por NIF + Município. ⭐⭐
4. **Infraestruturas de Portugal, Portal das Finanças**, etc. ⭐

**Movidas para a Fase 1:** Fundos EU/PRR (`eu_grants`) e Atos Societários (`company_officers`).

**❌ Inviável — RCBE (beneficiário efetivo último):** acesso público eliminado em 10/2025
(acórdão TJUE de 22/11/2022); só por "interesse legítimo" credenciado, sem open data/API.
Substituído pelos Atos Societários (administradores/gerentes), que são abertos — mas note-se
que estes dão *quem gere*, não o *dono último*.

---

## 6. Como a IA deve usar este catálogo

1. Ler o **Registo de Chaves (secção 1)** → saber por que colunas pode juntar tabelas.
2. Para cada par de tabelas que partilham uma chave, propor correspondências e
   testar se têm **lógica** (mesmo NIF + sobreposição temporal + mesmo município = forte).
3. Privilegiar ligações ⭐⭐⭐ (NIF, Município, Período, Governo/Mandato, Contrato).
4. Usar `raw jsonb` quando um campo normalizado não chega.
5. Registar correspondências novas que descobrir como candidatas a colunas/índices.

---

## 7. Changelog (histórico: o que mudou, de onde veio, como ficou)

- **2026-06-17** — **Mountain Maven M0 — fila unificada.** `apps/api/src/maven/queue.ts` agrega `getSignals` + `getLeads` + `listDiscoveries` → `QueueItem` com scoring determinístico; rotas `GET /queue`, `/queue/summary`, `/queue/geo`, `/queue/:id`; cache `cachedNs("queue")`; contrato `MAVEN_CONTRACT_VERSION=1.0.1`; `DiscoveryRowLite` alinhado a `hypothesis_pairs` (`x_id`, `y_id`, `q_value`, `n_obs`, `result`). Estado: `done`.
- **2026-06-07** — **Observatório Sub-projeto 5 — OKR (metas oficiais).** Migração **054**: `indicator_targets` (`source_url NOT NULL`). `ingest:targets` (`ingest-indicator-targets.ts`) busca metas em fontes oficiais (Eurostat/EC/SDG); `lens-okr.ts` + coluna OKR em `/lentes` (só renderiza com meta ingerida). **+3 testes**. Estado: `done` (tabela vazia até fetchers encontrarem metas numéricas nas APIs).
- **2026-06-07** — **Observatório Sub-projeto 4 — loop auto-research.** Migração **053**: `correlation_runs`, `hypothesis_pairs`, `loop_jobs`. Pré-seleção por código (`loop-select.ts`, seeds das lentes) → `relate()` + `pValueFromCorrelate` + Benjamini-Hochberg (`stats.benjaminiHochberg`). Orquestrador `loop-run.ts`; script `loop:discovery`; scheduler `startLoopSchedule` (6h, `ENABLE_SCHEDULER=1`). Rotas `GET /discoveries`, `GET /discoveries/runs`; ecrã `/descobertas`. Sem LLM na v1. **+7 testes**; suite **1455/0**. Estado: `done`.
- **2026-06-07** — **Observatório Sub-projeto 3 — geocodificação de contratos.** Migração **052**: coluna `contracts.geocod` (DICOFRE 4 díg. via `muni_crosswalk`) + matview `mv_series_contracts_muni` (município×ano). `analysis/contract-geocod.ts` (parse `execution_location` + fallback autoridade câmara); geocod na ingestão (`upsertContracts`); `backfill:geocod` (`backfill-contract-geocod.ts`). **+6 testes**. Estado: `done`.
- **2026-06-07** — **Observatório Sub-projeto 2 — Lentes + KPI (3 audiências curadas).** `analysis/lenses.ts` (financeiro/segurança/saúde) + `lens-kpi.ts` (valor, Δ YoY, semáforo por polaridade curada). Rotas `GET /lenses`, `GET /lenses/:id`; ecrã `/lentes`. Links para `/relacionar?x=&y=`. **+5 testes**; suite **1442/0**. Estado: `done` (OKR adiado — Sub-projeto 5).
- **2026-06-07** — **Observatório Sub-projeto 1 — primeira relação país×ano ponta-a-ponta (`relate(X,Y)`).** Migração **051** → `mv_series_contracts` (`period_year`, `total_value`, `n_contracts` a partir de `contracts.publication_date`/`value_eur`). Pipeline estatístico anti-espúrio fail-closed: `analysis/stats.ts` (Pearson/Spearman/ADF/Newey-West/block-bootstrap/Fisher z) → `analysis/correlate.ts` (veredito `valido|espuria|insuficiente` sobre diferenças, gate Granger-Newbold/DW) → `analysis/relate.ts` (adaptador + alinhamento). `repo/series.ts` projeta indicadores `geo_level=país` + séries `contracts:*`. Rotas `GET /relate/series`, `GET /relate?x=&y=`; ecrã web `/relacionar` (pickers, badge, avisos, fontes). **+22 testes**; suite **1437/0**; build web OK. **Política de eixo:** país×ano por defeito; município bloqueado até geocodificação de contratos (Sub-projeto 3). **Juiz-IA leads (sessão Pordata):** passagem completa concluída — **724 vereditos** guardados (534 media, 23 interesses, 167 eleito; sanções/TED já julgados). Estado: `done`.
- **2026-06-06** — **Juiz-IA estendido aos 3 tipos casados por NOME (media/interesses/eleito) — fecha a precisão dos cruzamentos com risco de homónimo.** Estes leads vêm de junções trgm sem NIF → o LLM decide identidade vs homónimo. `lead-judge.ts`: `judgeNameMatchLead(llm, kind, input)` genérico + `NAME_JUDGE_SYSTEM` por tipo (media: empresa↔órgãos ERC; interesses: empresa↔registo AR; eleito: PESSOA↔PESSOA, pesa distintividade do nome + coerência geográfica, conservador→'incerto'). O contexto (outlets/deputados/cargo+município) vem das próprias MVs — sem nova migração. `judge-leads.ts` julga agora sanções + TED + media + interesses + eleito (incremental, `NAME_JUDGE_LIMIT`=200/tipo). `applyVerdict` ficou red-flag-aware: só `REDFLAG_KINDS` = **sancao/eleito** sobem a severity ALTO quando o juiz confirma 'provavel' (identidade confirmada = risco inerente: entidade sancionada / político que adjudica em nome próprio). Em media/interesses o 'provavel' só confirma o match — a severidade fica pelo score base, que já despromove organismos públicos (universidades/câmaras/clubes) via `is_public_org`, evitando promover ruído como "Município de Lisboa no registo de interesses". 'coincidencia' afunda sempre. **+5 testes** (prompt, FakeLlm, eleito red-flag/coincidência via getLeads); suite verde. **Operação:** o `leads:pipeline` / cron já corre o juízo incremental sobre os novos tipos. Estado: `done`.
- **2026-06-06** — **+4 tipos de lead de cruzamento (migração 050) — desenhados por um WORKFLOW de investigação (6 agentes paralelos a sondar tabelas candidatas, join real + amostra + desenho de MV).** Novos cruzamentos com `entities`/contratos: **`media`** (`mv_lead_media`) — dono/operador de órgão de comunicação (`media_ownership`/ERC) que adjudica → captura mediática; ERC não traz NIF → junção por `owner_name` (trgm ≥0.9), só papéis de propriedade (operador/proprietário/titular); **546** (MEO, NOS, SIC, Porto Editora, RTP…). **`interesses`** (`mv_lead_interesses`) — entidade no Registo de Interesses de deputado que adjudica → conflito de interesse; `entity_nif` 100% NULL → nome trgm ≥0.9 + flag `is_public_org` que despromove câmaras/universidades/IPSS; **35** (Pedrivalões 14,9M€, Deloitte 3,4M€…). **`certificada`** (`mv_lead_certificada`) — formadora certificada DGERT que adjudica; **NIF exato**, **1 872**, valor moderado (formação financiada por fundos). **`eleito`** (`mv_lead_eleito`) — eleito local (SGMAI) cujo nome casa com adjudicatário → sinal-ouro de conflito; sem NIF → nome trgm ≥0.9, pessoa↔pessoa (homónimos) → PISTA p/ juiz-IA; **179** (presidentes de junta/câmara adjudicatários em nome próprio). `analysis/leads.ts`: +4 `LeadKind` + mappers + `leadsX`, em `getLeads`/`getLeadsSummary`/`leadsForEntity`; `refreshLeadMatViews` refresca os trgm sob `SET LOCAL pg_trgm.similarity_threshold=0.9`. Web: filtros+chips dos 8 tipos em `/leads` e na ficha de entidade. **+1 teste**. **Limitação assumida:** as 3 junções por nome (media/interesses/eleito) têm risco de homónimos (threshold 0.9 + filtros mitigam; candidatas a juiz-IA). Tabelas rejeitadas pelo workflow: `audit_reports` (5 matches), `tourism` (3), `party_financing` (7), `company_officers`/`regulated_entities` (vazias). **Chaves:** `mv_lead_media/interesses/eleito` por nome trgm; `mv_lead_certificada.nif` ↔ `entities.nif`. Estado: `done`.
- **2026-06-06** — **Novo tipo de lead "SUBSÍDIO + CONTRATO" (migração 049 `mv_lead_subsidio`) — concentração de dinheiro público.** Cruza `eu_grants` (subsídios EU/PAC, 898k linhas, 39 610 NIFs) com `entities` por **NIF EXATO** (`beneficiary_nif ↔ entities.nif`): entidades que recebem subsídios **E** ganham contratos públicos (padrão de captura). Junção exata → alta confiança, **sem juiz-IA**. MV agrega por entidade: `grant_count`, `subsidy_approved`/`subsidy_paid`, `programmes[]`, `exposure` (€ adjudicado). `analysis/leads.ts`: novo `LeadKind="subsidio"` + `mapSubsidio`/`leadsSubsidio`, incluído em `getLeads`/`getLeadsSummary`/`leadsForEntity`. Refresh em `refreshLeadMatViews` (exato, rápido, sem threshold trgm). **Qualidade:** o topo bruto eram organismos públicos que GEREM fundos (IAPMEI/IHRU/Fundo Ambiental, ~0 contratos) — ruído. Corrigido em código (sem nova migração): `leadsSubsidio` filtra a quem ganha contratos COMO ADJUDICATÁRIO (`exposure>0`) e ordena/pontua pelo **mínimo entre subsídio e contratos** (a magnitude da "captura" — ambos têm de ser altos); o summary conta igual. **12 773 adjudicatários** com subsídio (de 15 694 brutos); topo real = METROS. Sebastião Alcântara (€322M+€322M), MEO (€85M+€1,29B), DST (€15M+€1,36B), Capgemini, etc. (grandes adjudicatários com subsídios PRR). Web: `/leads` ganha filtro+KPI "Subsídios + contrato"; aparece também na ficha de entidade. **+1 teste**. **Chave de ligação:** `eu_grants.beneficiary_nif` ↔ `entities.nif` (= `mv_lead_subsidio.nif`). Estado: `done`.
- **2026-06-06** — **Juiz-IA estendido ao TED + agendamento (cron) + leads na ficha de entidade (migração 048).** (1) **TED no juiz:** `mv_lead_ted` recriada (migração 048) com `supplier_sample` (o adjudicatário TED de maior valor que casou) para o LLM poder comparar identidade e a UI mostrar "ganha no TED como 'X'". `lead-judge.ts` ganhou `TED_JUDGE_SYSTEM`/`buildTedJudgeUser`/`judgeTedLead` (foco em identidade/homónimo, não país). `judge-leads.ts` julga agora sanções (todas) **e** TED (os de maior valor, até `TED_JUDGE_LIMIT`=150), incremental. `applyVerdict` ficou **kind-aware**: 'coincidencia' afunda sempre; 'provavel' só força severity ALTO nas sanções (red flag) — em TED confirma identidade sem inflar severidade. Run ao vivo (cap 25): Vodafone/Petrogal/MEO/Luságua → **provável 95%** (identidades reais confirmadas). (2) **Cron:** `startLeadsSchedule()` (scheduler.ts) corre o pipeline 1×/12h com guard de staleness (`max(judged_at)`) + re-entrada; ligado no `server.ts` (ENABLE_SCHEDULER=1) e no entrypoint `bun run scheduler`. (3) **Ficha de entidade:** `leadsForEntity(entityId)` (consulta as 3 MVs por `entity_id` indexado + aplica veredictos) → rota `GET /leads/entity/:id` → painel "Leads de cruzamento internacional" na `EntityDetailPage` (só aparece se houver; mostra tipo+juízo IA+cruzamento; coincidências esbatidas). **+7 testes** (juiz TED, leadsForEntity, applyVerdict kind-aware); suite **1407/0**; web build OK; validado ao vivo (juízo TED real + rota da ficha). **Chave nova:** `mv_lead_ted.supplier_sample`. Estado: `done`.
- **2026-06-06** — **Pipeline de leads (`leads:pipeline`) + filtro por veredicto na página — o "loop" num comando.** `leads-pipeline.ts` (`runLeadsPipeline`) encadeia `runLeadsRefresh` (re-materializa os cruzamentos) + `runJudgeLeads` (juiz-IA incremental sobre os leads novos) — para correr após (re)ingerir fontes ou periodicamente (cron/scheduler). Página `/leads`: novo `SegControl` de veredicto (QUALQUER / PROVÁVEL / COINCIDÊNCIA / POR JULGAR) + KPI das sanções mostra "N prováveis (juiz-IA)". Sem mudança de schema. Estado: `done`.
- **2026-06-06** — **JUIZ-IA dos leads (migração 047 `lead_verdicts`) — um LLM (Ollama-cloud) classifica cada lead de sanção em provável-mesma-entidade vs coincidência de nome; o "loop de correspondências lógicas".** O name-matching trigram das sanções tinha ~67% de falsos positivos (empresa/hotéis PT homónimos de entidades sancionadas noutro país). Solução: tabela **`lead_verdicts`** (`lead_id` PK ↔ `Lead.id` / `kind` / `entity_id` / `verdict` provavel\|coincidencia\|incerto / `confidence` 0..1 / `reasoning` / `model` / `judged_at`). `analysis/lead-judge.ts` (`VerdictSchema` zod, prompt `JUDGE_SYSTEM` que pesa **país** + **generalidade do nome** + **setor/CAE**, `judgeSanctionLead(llm,input)` tolerante → 'incerto' em erro); reusa o `LlmClient`/`makeLlm()` do motor Pergunta IA (Ollama-cloud, OpenAI-compatible). Script `judge-leads.ts` (`leads:judge`, incremental — só julga leads novos; `FORCE=1` re-julga; junta `entity_cae` para contexto setorial; lock `judge:leads` + `cacheInvalidateAll`). `getLeads` passou a **anexar o veredicto e RE-PRIORIZAR**: 'coincidencia' afunda (score×0.35, severity baixo), 'provavel' sobe (score≥88, alto). Página `/leads` mostra chip do veredicto + confiança + fundamentação (tooltip). **Run ao vivo (qwen3, 6 leads de sanção):** Idronaut S.r.l (OFAC/IT) ×2 → **provavel** 95%/90% (sobe a alto, topo); "Digital Lab" (RU) → coincidencia 80%; "Ministry of Defence" (SY) → coincidencia 95%; 2 hotéis (CU) → coincidencia 90% — **falsos positivos cortados de 5/6 → 0** no topo, validado end-to-end via HTTP. **5 testes** novos (prompt puro + FakeLlm determinístico + re-priorização). **Chave de ligação:** `lead_verdicts.lead_id` ↔ `Lead.id` (= `sancao:<entity_id>:<sanction_id>`); `entity_id` ↔ `entities.id`. **Próximo:** estender o juízo a TED/LEI e a um loop periódico; alimentar de volta um threshold adaptativo. **Estado:** schema + juiz + script + integração + UI + testes completos e corridos ao vivo (LLM real) → `done`.
- **2026-06-06** — **Camada de LEADS DE CRUZAMENTO (migração 046) — liga as fontes internacionais (OpenSanctions/GLEIF/TED) aos adjudicatários nacionais; primeira materialização do "loop de correspondências".** As tabelas `sanctions_pep`/`lei_entities`/`ted_notices` estavam ingeridas mas **nunca cruzadas** com `entities`/`contracts` (só apareciam nos próprios repos). Esta camada materializa 3 cruzamentos em MVs (joins trgm a 208k entidades são caros — ~68s — logo precomputados, nunca num request): **`mv_lead_lei`** = `entities.nif = lei_entities.registration_id` (EXATO, 134ms, **3 485** entidades nacionais com LEI global — ex.: Infraestruturas de Portugal, Petrogal, REN, EDP, CP); **`mv_lead_sanction`** = sancionado empresa/org (`topic=sanction`, schema Company/Organization/LegalEntity — ~3,5k do lado pequeno) `%` contratante nacional (trgm ≥ 0.82, **6** matches); **`mv_lead_ted`** = adjudicatário TED `%` entidade nacional (trgm ≥ 0.85, agregado, **2 036**). Threshold trgm fixado por `SET LOCAL` no refresh (transação-scoped, sem leak no pool) + filtro `similarity()` explícito nas MVs (precisão independente do GUC). Refresh: `refreshLeadMatViews()` (matviews.ts) / `bun run leads:refresh` (lock `refresh:leads` + `cacheInvalidateAll`). Análise `analysis/leads.ts` (`getLeads`/`getLeadsSummary` → forma comum `Lead{kind,severity,score,entity,matched,source,similarity,exposure,detail}`); rota `/leads` (+`/summary`, `?kind`/`?severity`/`?limit`/`?count`); página web `/leads` ("Leads de Cruzamento", grupo Centro). **5 testes** próprios verdes (round-trip fixtures→refresh→getLeads). **Qualidade verificada (honesto):** LEI e TED de alta confiança; nas 6 sanções, **1 real** (Idronaut S.r.l., OFAC/Itália) + ~4-5 coincidências de nome (empresa/hotéis PT homónimos de entidades sancionadas em RU/SY/CU) — *name-matching* puro tem falsos positivos; a UI mostra país+fonte+semelhança ("pistas, não veredictos"). **Próximo passo de precisão:** juiz-IA por lead (nome+país+setor) para classificar real vs coincidência — o "loop de correspondências lógicas". **Chaves de ligação novas:** `mv_lead_*.entity_id` ↔ `entities.id`; `mv_lead_lei.lei` ↔ `lei_entities.lei` (GLEIF); `mv_lead_sanction.sanction_id` ↔ `sanctions_pep.id`. **Estado:** schema (MVs) + refresh + análise + rota + página + testes completos, populados e validados ao vivo end-to-end → `done`.
- **2026-06-06** — **Escalonamento à escala completa de 3 fontes internacionais + correção do teto da API GLEIF (sem novas tabelas/migrações — só mais dados e uma melhoria de linhagem).** Motivação: as fontes internacionais estavam só em modo *smoke* (cap/teto), longe da extração máxima. **(1) GLEIF — bug corrigido.** A API rejeita paginação offset além de 10 000 resultados (`page[number]*page[size] <= 10000`, HTTP 400 "Deep page-based pagination is not supported beyond 10000 results"); o single-pass parava nos 10 000 dos 17 859 LEIs PT (56%). **Solução (conector `sources/gleif/connector.ts`):** `buildGleifUrl(country,page,size,filters?)` passou a aceitar filtros extra ANDed; novo `ingestPartition()` (paginador por partição, tolerante, `archiveRaw` com tag) + `fetchPartitionTotal()`; `ingestGleif` em modo **particionado por `registration.status`** (ISSUED/LAPSED/RETIRED/ANNULLED/MERGED/DUPLICATE/TRANSFERRED/PENDING_*, mutuamente exclusivos → soma = total do país) e, para o único balde >10k (ISSUED=10 461), **sub-split por `entity.category`** (GENERAL 9 629 / FUND 791 / BRANCH 28 / SOLE_PROPRIETOR 6 / RESIDENT_GOVERNMENT_ENTITY 7 — todos <10k). Princípio "no silent caps": avisa se as categorias conhecidas não somam o total do status; `GLEIF_PARTITION=0` mantém o single-pass legado para países <10k; `GLEIF_MAX_PAGES` passa a ser teto **por partição** (limitado a `floor(10000/pageSize)=100`). **+4 testes** ao `buildGleifUrl` (filtros/compat) → **27/27 verdes**. **Run real particionado:** `lei_entities` 200 → **17 859 entidades = cobertura 100,0%**, 0 skipped, 186 páginas, ~10 partições. **(2) OpenSanctions — corridas completas sem cap (`OS_LIMIT=0`):** coleção `sanctions` = **63 327** entidades (283 318 lidas, 0 skipped, `capped=false`) + coleção `peps` (`OS_COLLECTION=peps OS_LIMIT=0`) = **714 797** entidades (1 893 329 lidas, 0 skipped) → `sanctions_pep` 6 748 → **774 717** (dedupe por `id` entre coleções). Multiplica drasticamente a base de cruzamento *nome ↔ adjudicatários/eleitos/administradores PT* — o cerne do valor anti-corrupção. **(3) TED — corrida completa** (`TED_MAX_PAGES=1100`, scroll por `iterationNextToken`): `ted_notices` 200 → **78 400** (784 páginas, 0 skipped) de `totalNoticeCount=101 132`; o token de iteração esgota às 784 páginas (restantes não recuperáveis por este modo). **Sem alterações de schema; todos os upserts idempotentes por PK** (re-correr é seguro). **GAP confirmado (não fabricado):** **DRE / `legal_acts` continua a 0** — sondados endpoints oficiais do Diário da República (`diariodarepublica.pt/dr/api/*`) que redirecionam todos para `/dr/error` (é uma SPA, sem API REST aberta); o bulk continua a ser o dump `dre.tretas.org` protegido por Cloudflare. Mantém-se a precisar de **download manual + `DRE_DUMP_PATH`** (não se construiu bypass de bot-detection por princípio). Idem `company_officers` (Atos Societários, token reCAPTCHA) e `regulated_entities` (CMVM, browser headless). **Ficheiros:** `sources/gleif/connector.ts`, `ingest-gleif.ts`, `tests/gleif-connector.test.ts` (commit `feat(gleif): partição por registration.status…`). **Estado:** GLEIF/OpenSanctions/TED escalados e corridos ao vivo end-to-end → `done`.
- **2026-06-05** — **OpenSanctions (sanções consolidadas + PEP) → `sanctions_pep` (NOVA tabela) — rastreio de adjudicatários/administradores/políticos PT contra listas internacionais de sanções (OFAC/UE/ONU/…) e listas de Pessoas Politicamente Expostas.** Tabela `sanctions_pep` implementada (migração **043**): `id` text PK (id estável OpenSanctions, ex.: `NK-…`) / `schema` (Person\|Company\|Organization\|LegalEntity) / `name` / `aliases text[]` / `countries text[]` (ISO2) / `topics text[]` (`sanction`\|`role.pep`\|`crime`\|`debarment`\|…) / `datasets text[]` (fontes) / `birth_date` text / `url` / `raw jsonb` / `ingested_at`; índices **GIN trigram `name`**, **GIN `topics`**, **GIN `countries`**, btree `schema`. **Recon ao vivo (2026-06-05, SEM login/API key):** `GET https://data.opensanctions.org/datasets/latest/<coleção>/index.json` → `{ version, entity_count, resources:[{name,url}] }` (`latest`→versão datada `…/20260605/…`); `resources[name="entities.ftm.json"].url` é um ficheiro **NDJSON, 1 entidade FollowTheMoney (FtM) por linha**. Coleção **`sanctions`** com **283 239 entidades** à data; também `peps` e `default`. **Licença documentada: CC-BY-NC 4.0** (Creative Commons Attribution-NonCommercial) — uso não-comercial/OSINT livre com atribuição, comercial exige licença paga (`opensanctions.org/licensing/`); coerente com o uso cívico do Mountain. **Forma real dos campos FtM** (capturada e tratada): `caption`→`name`; `properties.alias` + `name[1..]`→`aliases` (sem o principal, dedupe); `properties.country`+`nationality`→`countries` (ISO2 minúsculas, dedupe); `properties.topics`→`topics`; `datasets`→`datasets`; `properties.birthDate[0]`→`birth_date`; `properties.sourceUrl[0]`→`url` (fallback ficha OS). **⚠️ CAP LOGADO:** o conetor processa por omissão **50 000 linhas** (`limit`), com aviso quando atingido (`OS_LIMIT=0` ingere tudo; `OS_COLLECTION=peps` muda a coleção); só ingere entidades RELEVANTES (`isRelevantOsEntity`: schema pessoa/empresa/organização, `target!==false`, com tópico de risco). Parser PURO `sources/opensanctions/parse.ts` (`mapOsEntity`+`isRelevantOsEntity`, import-free exceto tipo). Repo `repo/sanctions-pep.ts` (`upsertSanctionsPep` bulk 1000 + ON CONFLICT DO UPDATE, dedupe por id no lote, arrays nativos, `raw` via `sql.json`). Conetor tolerante `sources/opensanctions/connector.ts` (`ingestOpenSanctions({collection?,limit?})`): resolve URL via index.json → **stream NDJSON incremental** (parse linha-a-linha, sem carregar tudo) → filtra+mapeia → upsert em lotes → `archiveRaw` da **1.ª MB** como snapshot (o ficheiro completo é >200 MB) com metadados (version/license/cap); `AbortSignal.timeout(60s)` no fetch + delay. **TDD com fixture REAL** (`sources/opensanctions/__fixtures__/entities.sample.ftm.json`, 3 entidades reais da coleção `sanctions`: Organization *Myanmar Yatai International Holding Group* mm/sanction, Company *OJSC EHMZ named after N. D. Zelinsky* ru/multi-fonte UE, Person *Michael Kuajien* ke/ss nasc.1979 OFAC): **30 testes verdes nos 2 ficheiros próprios em isolamento** (`opensanctions-parse.test.ts` 22 + `sanctions-pep-repo.test.ts` 8, incl. round-trip à BD, arrays `text[]`, filtro GIN por topics, idempotência, dedupe no lote, robustez sem id). **Run de ingestão ao vivo (upsert na DB real, `OS_LIMIT=8000`):** **6 748 entidades** ingeridas, 8 000 lidas, **0 skipped** (restantes filtradas como auxiliares), version `20260605134703-ieg`; por schema Person=3226/Organization=2756/LegalEntity=568/Company=198; top topics `sanction`=6014, `export.control`=1716, `debarment`=208. **JOIN verificado ao vivo** `sanctions_pep.name % entities.name` (gin_trgm): *Satwinder Singh* (similaridade 1.00), *BGI Tech Solutions (Hongkong) Co., Ltd* ↔ entidade PT (0.88) — entidades sancionadas REAIS já presentes na nossa tabela `entities`. Snapshot cru (1.ª MB) em `data/raw/opensanctions/`. Script `ingest:sanctions` (`ingest-sanctions.ts`, `withLock("ingest:sanctions",7200)` + `ingestion_runs` + `cacheInvalidateAll`; env `OS_COLLECTION`/`OS_LIMIT`). **Chaves de ligação:** `name`/`aliases[]` (GIN trigram) ↔ `entities.name`/`contracts.contractor_name`/`politicians.name`/`company_officers.person_name`; `topics` (GIN) sanção vs PEP; `countries` (GIN) nexo PT. **Estado:** schema + parser (fixture real) + repo + conetor + ingestão completos e corridos ao vivo end-to-end → `done`.
- **2026-06-05** — **TED (Tenders Electronic Daily / Suplemento JO da UE) → `ted_notices` (NOVA tabela) — procurement público da UE acima dos limiares, compradores/contratos PT que complementam o BASE.gov.** Tabela `ted_notices` implementada (migração **042**): `id` text PK (`ted:<publication-number>`) / `notice_id` / `title` / `buyer_name` / `buyer_country` / `supplier_name` / `value_eur numeric(16,2)` / `currency` / `cpv` / `procedure_type` / `publication_date date` / `url` / `raw jsonb` / `ingested_at`; índices `publication_date`, `cpv`, GIN trigram `buyer_name` e `supplier_name`. **Recon ao vivo (2026-06-05, SEM autenticação):** `POST https://api.ted.europa.eu/v3/notices/search` com body `{ query, fields, limit:100, paginationMode:"ITERATION" }` devolve `{ notices:[...], totalNoticeCount, iterationNextToken, timedOut }`. **Expert query syntax** confirmada ao vivo: `buyer-country=PRT SORT BY publication-date DESC` (+ `AND publication-date>=YYYYMMDD` para incremental). **Forma real dos campos** (capturada e tratada): `buyer-name`/`winner-name` são **multilingues `{lang:[str]}`** (prefere `por`>`eng`>1.º idioma via `pickLang`); `notice-title` multilingue `{lang:str}`; `buyer-country` é **array** `["PRT"]`; `classification-cpv` é array **com duplicados** (fica o 1.º, código de 8 dígitos puro); `total-value` é number; `publication-date` é `"YYYY-MM-DD+02:00"` (offset removido por `tedDate`); `links.html.{POR|ENG}` dá o URL. Sem código de moeda na projeção → `currency='EUR'` (convenção TED). Parser PURO `sources/ted/parse.ts` (`mapTedNotice`+`pickLang`+`tedDate`, import-free exceto `parseNum`). Repo `repo/ted.ts` (`upsertTedNotices` bulk 500 + ON CONFLICT DO UPDATE, dedupe por id no lote, `raw` via `sql.json`). Conetor tolerante `sources/ted/connector.ts` (`ingestTed({since?,country?,maxPages?,pages?})`): scroll por `iterationNextToken` → `archiveRaw` por página (source=`TED`, kind=`json`) → parse por linha → upsert; `AbortSignal.timeout(30s)` + retry leve em 5xx/429/timeout + delay 500 ms entre páginas; erro de página aborta a corrida devolvendo o já ingerido; opção `pages` permite injetar respostas (testes sem rede). **TDD com fixture REAL** (`tests/fixtures/ted-pt-notices.json`, capturado ao vivo: 5 notices PT = 4 `cn-standard` + 1 `can-standard` `387378-2026` → *LATD DIGITAL ENABLERS, LDA*, 408 470,93 €): **24 testes verdes nos 2 ficheiros próprios em isolamento** (`ted-parse.test.ts` 16 + `ted-connector.test.ts` 8, incl. round-trip à BD, paginação 2 páginas, idempotência, tolerância). **Run de ingestão ao vivo (upsert na DB real, `TED_MAX_PAGES=2`):** **200 notices PT** ingeridos, 0 skipped, `totalNoticeCount=101 136` disponível; 188 com valor, 75 com adjudicatário, 200 com CPV; arquivo cru em `data/raw/ted/`. Top adjudicações reais: Infraestruturas de Portugal→*Alexandre Barbosa Borges, S.A.* (24,9 M€), EDIA→*Ferrovial Construcción* (9,4 M€), Município de Braga→*Atlântinível* (8,6 M€). **Chaves de ligação (verificadas ao vivo):** `supplier_name`/`buyer_name` (GIN trigram) ↔ `entities.name`/`contracts.contractor`/`contracts.contracting_authority` (75/75 fornecedores casam `entities.name` por `%`); `cpv` ↔ `contracts.cpv` por **`ted_notices.cpv = left(contracts.cpv, 8)`** (200/200 casam — `ted.cpv` é o código de 8 dígitos puro, `contracts.cpv` guarda o rótulo `"NNNNNNNN-X - desc"`). Script `ingest:ted` (`ingest-ted.ts`, `withLock("ingest:ted",3600)` + `ingestion_runs` + `cacheInvalidateAll`; env `TED_SINCE`/`TED_MAX_PAGES`). **Estado:** schema + parser (fixture real) + repo + conetor + ingestão completos e corridos ao vivo end-to-end → `done`.
- **2026-06-05** — **DGSI (jurisprudência) → `jurisprudence` CORRIGIDO — conector voltou a funcionar (estava a ingerir 0).** O conector `sources/dgsi/acordaos.ts` devolvia 0 acórdãos: o URL antigo `/<base>.nsf/0?SearchView&Query=…` dava **HTTP 404/500** porque a vista Domino "0" não existe (estrutura do dgsi.pt mudou, como aconteceu com o Tribunal de Contas), e o parser esperava descritores separados por `;` quando na realidade vêm separados por `<br>`. **Recon ao vivo (2026-06-05):** o dgsi.pt corre **IBM/Lotus Domino**; cada tribunal é uma base `.nsf` (jstj=STJ, jtrl/jtrp/jtrc/jtre/jtrg = Relações de Lisboa/Porto/Coimbra/Évora/Guimarães). A pesquisa full-text funcional é `GET http://www.dgsi.pt/<base>.nsf/<viewId>?SearchView&Query=<q>&SearchMax=<n>` onde `<viewId>` é o UNID (32 hex) da vista por defeito da base (extraído dos links `?OpenDocument` de `/<base>.nsf`; os 6 IDs capturados estão hard-coded em `COURTS`). A página de resultados é uma `<table>` Domino: `[ícone relevância] | SESSÃO (MM/DD/YYYY) | PROCESSO (link ?OpenDocument) | RELATOR | DESCRITOR (separados por <br>)`. O **sumário** NÃO está na lista — está no documento individual (`?OpenDocument`), servido em **ISO-8859-1** (a lista é UTF-8). **Correções:** (1) URLs por tribunal com o `viewId` correto + `?SearchView` (`searchUrl()`); (2) `parseAcordaos` reescrito para a tabela real — extrai `process_num`, `court`, `date` (via `normalizeDate`, MM/DD/YYYY→ISO, defensivo se dia>12), `descriptors[]` (split `<br>`, fallback `;`), `relator`, `url`, `crime_tags`; `id` estável = `<court>:<docId UNID>`; (3) novo parser puro `parseAcordaoDoc` para o documento individual (extrai `summary`/`date`/`descritores`/`relator`/`decisão`); (4) conetor `sources/dgsi/connector.ts` (`ingestJurisprudence`): por tribunal → fetch → `archiveRaw` (source=`DGSI`, kind=`html`) → parse → enriquecimento opcional de N sumários (latin1, delay 400 ms) → `upsertJurisprudence`; tolerante a falhas por tribunal (`AbortSignal.timeout(30s)` + delays). **Query de pesquisa:** `corrupção OR peculato OR prevaricação OR "tráfico de influência" OR branqueamento OR concussão OR "participação económica em negócio"`. **TDD com fixtures REAIS** (`dgsi-stj-search-sample.html` + `dgsi-trl-search-sample.html` = páginas `?SearchView` reais; `dgsi-stj-doc-sample.html` = documento individual real ISO-8859-1): **34 testes verdes no ficheiro próprio em isolamento** (parser de resultados STJ+TRL, parser de documento/sumário, `searchUrl`/`COURTS`, `classifyCrimes`). **Run de ingestão completo ao vivo (upsert na DB real):** **300 acórdãos** ingeridos (50/tribunal × 6 tribunais), 30 com sumário enriquecido, 12 snapshots HTML arquivados em `source_files`; distribuição `crime_tags`: corrupção=81, peculato=64, branqueamento=25, prevaricação=10, fraude=4, tráfico de influência=2, abuso de poder=2, participação económica em negócio=1. **Chaves de ligação:** `process_num` (ref. processo); `date` ↔ `events.occurred_at`/período; `descriptors[]`/`crime_tags[]` ↔ tema de crime; `raw.relator` ↔ chave Pessoa (fuzzy). Script `ingest:jurisprudence` (`scripts/ingest-jurisprudence.ts`, args `[SearchMax] [enrichPerCourt]`) adicionado ao `package.json`. **Estado:** parser (fixtures reais) + conetor + ingestão corridos ao vivo end-to-end → `done`.
- **2026-06-05** — **Financiamento dos Partidos (ECFP / Tribunal Constitucional) → `party_financing` (NOVA tabela) — subvenções públicas + donativos + contribuições por partido/ano.** Tabela `party_financing` implementada (migração **041**): `id` text PK / `party` / `year` int / `kind` (`donativo`\|`subvencao-publica`\|`contribuicao`\|`outro`) / `donor_name` / `donor_nif` / `amount numeric(16,2)` / `source_doc` / `url` / `raw jsonb` / `ingested_at`; índices `party`, `year`, `donor_nif` (parcial WHERE NOT NULL), GIN trigram `donor_name`. **Objetivo (HIGH VALUE):** cruzar **doador↔adjudicatário** (quem financia partidos e também ganha contratos = sinal-ouro) — por isso `donor_name`/`donor_nif` estão no schema desde já. **Recon ao vivo (2026-06-05):** a **ECFP** publica em `www.tribunalconstitucional.pt/tc` → "Financiamento Partidário" → `contas_eleicoes-partidos-YYYY.html` (2004…2024+); cada ano lista, por partido, um PDF de contas anuais `file/<n>_CA<ano>_<sigla>_Balanco_DResultados.pdf` (Balanço + Demonstração de Resultados). **3 GAPS documentados (NÃO fabricados):** (1) **sem detalhe por doador** — em **abril/2026**, por decisão da **CADA** + RGPD, a ECFP **deixou de divulgar a identidade dos doadores** (só valores agregados) → `donor_name`/`donor_nif` ficam **NULL**; extraímos as **rubricas agregadas** (subvenção pública `751`, subvenções regionais, donativos `7531`, quotas/contribuições `72/7532`/`7533`); o NIF do **partido** (linha "Contribuinte:") vai para `raw.partyNif`. (2) **PDFs digitalizados** — a maioria dos PDFs de 2024 são **scans sem camada de texto** (no run live só **2/18** tinham texto: CHEGA, CDS-PP); cada partido usa **template contabilístico próprio** (CDS-PP tem texto mas modelo diferente → 0 rubricas). (3) **sem open-data** — `dados.gov.pt` não tem dataset (`?q=financiamento partidos`/`?q=contas partidos` → `total:0`, confirmado ao vivo). Parser PURO `sources/financiamento-partidos/parse.ts` (`parseFinanciamentoPartidos`, import-free): sobre texto de layout (`pdftotext -layout`), deteta o NIF do partido e classifica cada rubrica de receita (`kind`), extraindo o 1.º montante em euros **válido** na linha do rótulo (validação defensiva contra OCR partido — rejeita `63,541,28`). Repo `repo/party-financing.ts` (`upsertPartyFinancing` bulk 1000 + ON CONFLICT DO UPDATE; helpers `countPartyFinancing`/`byParty`/`donorsWhoAreContractors`). Conetor tolerante `sources/financiamento-partidos/connector.ts` (`ingestFinanciamentoPartidos`): por ano, GET da página → `extractTargetsFromYearHtml` (descobre PDFs + infere sigla via `PARTY_ALIASES`) → fetch (`AbortSignal.timeout(30s)` + delay 1500 ms) → `archiveRaw` (source=`tribunalconstitucional.pt/ecfp`, kind=`party_financing_pdf`) → `pdfToText` (poppler-utils, como `eleitos`; degrada se ausente) → parse → upsert; um ano/PDF que falhe não trava os restantes. **TDD com fixture REAL** (`CA2024_CHEGA_Balanco_DResultados.layout.txt`, contas anuais CHEGA 2024 capturadas ao vivo): **15 testes verdes nos 2 ficheiros próprios em isolamento** (10 parser: NIF do partido, kinds, montantes, donor null, ids estáveis, tolerância a vazio; 5 conetor: descoberta de alvos, round-trip à BD, idempotência, PDF sem texto → gap, ano sem página → gap). **Run de ingestão completo ao vivo (ano 2024, com upsert na DB real):** 18 PDFs vistos+arquivados, 2 com texto, **7 rubricas ingeridas** (CHEGA: 3× `subvencao-publica`, 1× `donativo`=-10 026,26 €, 2× `contribuicao`, 1× `outro`; `partyNif`=515540420), 16 scans saltados (em `gaps`). Script `ingest:financiamento` (`ingest-financiamento.ts`, `withLock("ingest:financiamento",3600)` + `ingestion_runs` + `cacheInvalidateAll`; env `YEARS=2024,2023`). **Chaves de ligação:** `party` ↔ `parties.id`; `donor_nif` ↔ `entities.nif`/`contracts.contractor_nif`; `donor_name` (GIN trigram) ↔ `politicians.name`/`entities.name`/`contracts.contractor_name`; `year` ↔ período (`governments`). **Estado:** schema + parser (fixture real) + repo + conetor + ingestão completos e corridos ao vivo end-to-end; `done_with_concerns` por a fonte ser agregada (sem doadores) e maioritariamente digitalizada.
- **2026-06-05** — **DGERT (Balcão Certifica) → `certified_entities` (NOVA tabela) — entidades formadoras certificadas, cruzáveis por NIF com contratos/grants.** Tabela `certified_entities` implementada (migração 039): `id`/`nif`/`name`/`certifier` (default `DGERT`)/`areas text[]` (códigos CNAEF)/`status`/`certified_since date`/`url`/`raw jsonb`/`ingested_at`; índices `nif`, `status`, GIN trigram `name`. **Objetivo anti-corrupção:** muita formação é FSE/PRR-financiada → uma entidade certificada que ganha subvenções europeias (`eu_grants.beneficiary_nif`) e/ou contratos públicos (`contracts.contractor_nif`) é um lead. **Recon ao vivo (2026-06-05, browser headless Claude-in-Chrome):** o portal `balcao.dgert.gov.pt/certifica/…/portal-certifica-entidades-certificadas-dgert` é um **SPA Nuxt (Vue SSR) na plataforma masterlink.pt** — o GET puro devolve só shell+CSS/JS (~812 KB, `siteTitle:"Loading…"`, `shouldFetchPageOnClient`); **a lista NÃO está no HTML** (ao contrário do que a triagem "HTML scrape" sugeria). Capturando o tráfego de rede na página real, a lista vem por **API JSON "BI TableReport"**: `GET https://grp-2i3n08-api.platform.masterlink.pt/bi/tablereport/9336/17219/0?orderBy=&page=N&querystring&rpp=R`. **Acesso headless CONFIRMADO** com o header **`X-Client-ID: dgert-ctx`** (= `authClientId` extraído do bundle `_nuxt/*.js`; `forceAuthentication=false` → portal público) + `X-Portal-Code: 1`; sem esse header → HTTP 500. Resposta `{ header[], totalRecords, totalPages, data[] }`; **3 372 entidades** à data. **3 vistas do mesmo dataset:** 9336/17219 (plana, todos os campos por linha — usada), 9338/17218 (drill-down 3 níveis: lista→morada→áreas CNAEF), 9337/17217 (referência das 116 áreas CNAEF). Colunas com `dataField` posicional (`n0C100`…) cujo significado vem do `title` → o parser mapeia **por título** (tolerante). **GAP documentado — NÃO fabricado:** a lista pública só contém entidades **atualmente certificadas** e **não expõe estado** (revogada/caducada) nem **data de certificação** → `status='certificada'`, `certified_since=null`; colunas presentes no schema para enriquecimento futuro (DRE/atos). Parser PURO `sources/dgert/parse.ts` (`parseDgertPage`+`mapColumns`, import-free): mapeia colunas por título normalizado, normaliza NIF (9 dígitos), limpa HTML/NBSP de Contactos, divide áreas CNAEF (3 dígitos, zero à esquerda preservado: `090`≠`90`, dedupe+sort), ignora linhas sem NIPC nem nome; id `dgert:<nif>` (fallback `dgert:row-<linha>`). Repo `repo/certified-entities.ts` (`upsertCertifiedEntities` bulk 1000 + ON CONFLICT DO UPDATE, `areas` via `sql.array`, `raw` via `sql.json`; helpers `countCertifiedEntities`/`byNif`). Conetor tolerante `sources/dgert/connector.ts` (`ingestDgert`): page 1 descobre `totalPages` → pagina (`AbortSignal.timeout(30s)` + delay 1500 ms) → `archiveRaw` (source=`balcao.dgert.gov.pt/certifica`, kind=`json`) → parse → upsert; uma página que falhe não trava as restantes. Script `ingest:dgert` (`ingest-dgert.ts`, `withLock("ingest:dgert",3600)` + `ingestion_runs` + `cacheInvalidateAll`; env `DGERT_RPP` default 200/`DGERT_MAX_PAGES`). **TDD com fixture JSON REAL** (`dgert-list-sample.json`, page=1 rpp=12 capturada ao vivo: 100% Genial, 1013 LDA, 2045 Empresa de Segurança, …): **30 testes verdes nos 2 ficheiros próprios em isolamento** (18 parser: mapeamento de colunas, NIF, áreas CNAEF com zero à esquerda, HTML em contactos, designação vazia, robustez; 12 repo round-trip: array `text[]`, idempotência, `byNif`, **JOIN `certified_entities.nif = entities.nif`**). **Smoke ao vivo executado:** `ingestDgert({rpp:10,maxPages:1})` → 10 entidades parseadas+upsertadas + 1 snapshot `source_files` arquivado; `byNif("509889824")` devolve `100% Genial, Unipessoal, Lda.` com 16 áreas CNAEF, `status=certificada`. **Chaves de ligação:** `nif` ↔ `entities.nif`/`contracts.contractor_nif`/`eu_grants.beneficiary_nif`; `name` (GIN trigram) ↔ `entities.name`/`company_officers.person_name`. **Estado:** schema + parser (fixture real) + repo + conetor + ingestão completos e corridos ao vivo end-to-end.
- **2026-06-04** — Linha de base. Documentado o schema atual (migrações 001–020):
  contratos + modificações + anúncios + entidades (contratação pública); eventos/catástrofes;
  poder (partidos/governos/políticos/titulares/mandatos/eleições); casos; parlamento;
  jurisprudência; auditorias TC; indicadores (INE/Eurostat/BPstat); matviews de agregação.
  Definido o Registo de Chaves de Ligação e o backlog de fontes.
- **2026-06-04** — `source_files` implementada (migração 021) + helper `archiveRaw`: infraestrutura transversal de arquivo cru. Fonte movida da secção "Planeadas" para "Tabelas de ingestão" (secção 2). Diretório `data/raw/` adicionado ao `.gitignore`.
- **2026-06-04** — **dims jsonb + expansão INE finanças/social.** Migração 022 adiciona coluna `indicator_values.dims jsonb`: o mapper INE (`mapIneIndicator`) passa a recolher TODAS as chaves `dim*` de cada ponto (dim_1/dim_1_t, dim_2/dim_2_t, …) em vez de colapsar apenas a mais granular em `category`. `upsertIndicatorValues` persiste `dims` via `sql.json`. `INE_INDICATORS` expandido de 25 para 34 indicadores validados ao vivo: 5 de finanças autárquicas (relação receitas/despesas correntes %, receitas op. não financeiras/hab, dívida/hab, dívida por natureza, proporção impostos nas receitas) + 4 de proteção social (beneficiários RSI N.º, RSI ‰/1000 hab, valor RSI €, beneficiários subsídio desemprego N.º). Nota: pessoal ao serviço das autarquias não foi encontrado via `pindica.jsp` — DGAEP publica estes dados em PDF/SIEP, não como série aberta INE.
- **2026-06-04** — **Plano C — Portal da Transparência (emprego público).** Adicionada fonte DGAEP via dados.gov.pt CKAN. Dataset `evolucao-do-numero-de-trabalhadores-na-administracao-publica` (XLSX trimestral). Conector `ingestTransparencia` (C3): resolve URL via `dados-gov/client`, faz fetch XLSX com `xlsx` lib, converte datas para `YYYY-QN`, `archiveRaw` bytes, `mapTransparencia` (parser puro) → 2 indicadores (`transparencia:pop-empregada-nacional` + `transparencia:trabalhadores-ap`), upsert em `indicators` + `indicator_values`. Wired em `ingest-indicators.ts` (C4). 11 testes verdes (fixture CSV real, cobertura de BOM, separador, dims, valores concretos). `region_code = "PT"` (nacional); fast-follow: importar subsetor por área governativa para cruzar pessoal↔contratos.
- **2026-06-04** — **Plano D — DRE (Diário da República).** Tabela `legal_acts` implementada (migração 024). Fonte: dump open-source dre.tretas.org (mirror de dre.pt). Dump JSON (~90 MB comprimido) e SQLite (~1.4 GB comprimido, inclui texto integral). Schema: `dreapp_document` (id, dre_key, doc_type, number, emiting_body, source, date, series, dr_number, part, notes, dre_pdf, in_force, conditional, timestamp) + `dreapp_documenttext` (text). Mapper puro `mapDreAct`: id via `dre_key` (fallback djb2 hash), issuer normalizado de array/string, fullText do campo `text`. Classificação `isRelevantAct`: tipos sempre relevantes (Despacho, Portaria) + keywords de nomeação/exoneração/concurso/designação no sumário. Loader `ingestDre`: incremental (MAX(date)), filtro year >= 2015, archiveRaw para dumps < 500 MB, batches 500. Script `ingest:legal-acts` com `withLock("ingest:legal-acts", 3600)` + `ingestion_runs` + `cacheInvalidateAll`. Fixture de 5 registos reais (3 Despachos nomeação/exoneração, 1 Aviso concurso, 1 Lei). 20 testes verdes (4 repo + 16 mapper/classificação). Nota: uploads.tretas.org usa Cloudflare → dump deve ser descarregado manualmente; usar `DRE_DUMP_PATH` env var.
- **2026-06-04** — **Plano E — Tribunal de Contas (funcional).** Tabela `audit_reports` tornou-se funcional. O site tcontas.pt foi reestruturado (URL antiga 404); novo fluxo: `Anos.aspx` → lista de anos → `detalhe.aspx?dset=YYYY` (divs `tc-item` com h4 + p + tc-date + tc-info). `parseReports` atualizado: estratégia 1 (tc-item divs, novo); fallback para tabela SharePoint (fixtures legacy) e divs genéricos. `fetchReports` agora itera anos via `extractAvailableYears`. `ingestTC` em `connector.ts`: fetchReports → archiveRaw (HTML de Anos.aspx) → upsertAuditReports; tolerante a falhas. Alias `upsertAuditReports` exposto em `repo/audits.ts`. Script `ingest:audits` (`ingest-audits.ts`, `withLock("ingest:audits", 1800)` + `ingestion_runs` + `cacheInvalidateAll`). 6 novos testes DB round-trip (`audits-ingest.test.ts`). 523 testes verdes. `audit_reports.entity` → chave Nome; `audit_reports.date` → chave Período.
- **2026-06-04** — **Plano F — Portais Municipais (CKAN/ODS).** Adaptador `sources/municipios-open/` implementado (client + parse + connector). Dois datasets Porto Digital confirmados ao vivo: `porto/atd-presencial-por-area` (procura de atendimento presencial por área × ano, 2017-2022) e `porto/bde-registos-por-assunto` (registos Balcão do Empreendedor por assunto × ano, 2015-2022). Protocolo CKAN via CSV download directo (datastore_search retorna 404 neste portal). Cliente ODS implementado (v2 + v1 fallback) e testado com fixture ODS v1 real; nenhum portal municipal PT ODS estava acessível em 2026-06-04 (placeholder tolerante em `MUNI_DATASETS`). `mapMunicipioDataset` puro (sem IO): id = `municipio:<muni>:<dataset>`, source = `Município:<nome>`, regionCode = município, period + value + category de colunas configuráveis, dims = colunas restantes. `ingestMunicipios` wired em `ingest-indicators.ts` (allSettled + label "Municípios"). 28 testes verdes (fixtures reais); suite total: 551.
- **2026-06-04** — **Plano G — Fundos Europeus (PRR).** Tabela `eu_grants` implementada (migração 025). Fonte: Dataset "Estrutura de Missão PRR — Entidades" (dados.gov.pt, slug `dataset-estrutura-de-missao-prr-entidades-1`), XLSX ~40 MB, ~760k linhas, colunas: `nif_entidade`, `ds_entidade`, `cd_projeto`, `valor_contratado`, `valor_pago`, `localizacao_sede`, `papel_entidade`. NIF normalizado para 9 dígitos (strip não-dígitos, null se ≠ 9). Id estável: `prr:<cd_projeto>:<nif>:<município>`. `programme="PRR"`, `fund="RRF"` fixos; `region`/`start_date`/`end_date` null (fast-follow: dataset Projetos via join `cd_projeto`). Conector `ingestFundosEu`: resolve URL via `dados-gov/client`, fetch XLSX, `archiveRaw`, `xlsx.utils.sheet_to_json`, `mapEuGrant` por linha, `upsertEuGrants` (bulk 1000, ON CONFLICT DO UPDATE). Script `ingest:eu-grants` (`ingest-eu-grants.ts`, `withLock("ingest:eu-grants", 3600)` + `ingestion_runs` + `cacheInvalidateAll`). 24 testes verdes (6 repo round-trip + 18 mapper puro). **Chave anti-corrupção principal:** `eu_grants.beneficiary_nif` ↔ `contracts.contractor_nif` (empresa recebe subsídio PRR E tem contratos públicos = lead forte).
- **2026-06-04** — **Plano H — Atos Societários (company_officers).** Tabela `company_officers` implementada (migração 026). Fonte: publicacoes.mj.pt (IRN/MJ) — atos de registo comercial por NIF/NIPC. Parser puro `parseAtos` extrai person_name, role (gerente/administrador/…), actType (Nomeação/Cessação/Alteração…), startDate da expressão "Data do ato: DD/MM/YYYY" no texto do ato; id estável = `atos:<sha256_32hex>(nif|person|actType|startDate)`. `upsertCompanyOfficers` (bulk 500, ON CONFLICT DO UPDATE). Índice GIN pg_trgm em `person_name` para fuzzy join a `office_holders`/`politicians`. Script `ingest:company-officers` (`withLock("ingest:company-officers",3600)` + `ingestion_runs`). 22 testes parser + 7 testes repo (29 novos), 604 total verdes. **Limitação de acesso documentada:** publicacoes.mj.pt protege /Pesquisa.aspx com Google reCAPTCHA v3 + ASP.NET NoBot; sem token o conector reporta 0 results (tolerante); solver NoBot usa parser aritmético seguro (sem eval). Requer `MJAS_RECAPTCHA_TOKEN` env var ou proxy headless. Chave anti-corrupção principal: `company_nif` ↔ `entities.nif`/`contracts.contractor_nif`; `person_name` ↔ `office_holders.holder` (pg_trgm).
- **2026-06-04** — **Plano I — Auto-catálogo INE (Fase 2).** Tabela `ine_catalog` implementada (migração 027). Espelha o catálogo completo INE (~10k indicadores) sem curação manual. Parser puro `parseIneCatalog` (regex tolerante sobre XML do `xml_indic.jsp`): extrai `varcd`, `theme`, `subtheme`, `title`, `geo_level` (`geo_lastlevel`), `periodicity`, `last_period` (`last_period_available`), `updated_date` (converte `DD-MM-YYYY` → ISO), `json_dataset_url` (`json_dataset`); desembrulha CDATA e decodifica entidades XML. `upsertIneCatalog` (bulk 500, ON CONFLICT preserva `values_ingested_at`/`value_count`). `selectCatalogForIngest({ themes?, limit })` + `markCatalogIngested`. `ingestOneIne` refactorizado como exportação reutilizável (fetch + validate + map + upsert para um varcd). `harvestIneCatalog()` — fetch `opc=2` (120s timeout), `archiveRaw`, parse, upsert. `ingestIneCatalogWave({ themes?, limit, delayMs })` — selecciona pendentes, ingere um a um com pausa de 150 ms, tolerante por indicador, marca cada sucesso; falhas deixam `values_ingested_at` NULL (retry automático no próximo wave). Scripts `ine:catalog:harvest` e `ine:catalog:wave [--limit=N] [--themes=a,b]` com `withLock` + `ingestion_runs` + `cacheInvalidateAll`. 46 testes novos verdes (16 parser + 7 repo + 20 connector + 3 catalog). Estrutura XML real: elemento `<indicator id="varcd">`, tags filho `<theme>`, `<subtheme>`, `<title>`, `<varcd>`, `<geo_lastlevel>`, `<periodicity>`, `<dates><last_period_available>`, `<dates><last_update>` (DD-MM-YYYY), `<json><json_dataset>` — todos com CDATA.
- **2026-06-04** — Planeada a Fase 1 (spec `2026-06-04-expansao-fontes-fase1-design.md`):
  INE-profundo + Transparência + DRE (`legal_acts`) + TC funcional + portais municipais +
  Fundos EU/PRR (`eu_grants`) + Atos Societários (`company_officers`) + arquivo cru
  (`source_files`). RCBE marcado inviável (restrição legal 10/2025) → substituído por
  Atos Societários.
- **2026-06-05** — **Retry pindica + drenagem agendada do catálogo INE (Fase 2-I continuação).**
  `fetchPindicaJson(varcd, opts)` extraído como helper exportado de `connector.ts`: faz fetch
  ao pindica op=2 com `AbortSignal.timeout` (default 45s), retenta em HTTP 5xx/429 e erros
  de rede/timeout com backoff configurável (default 1500 ms, 1 retry extra), devolve `null`
  em falha definitiva ou resposta inválida — nunca lança. `ingestOneIne` usa-o e devolve
  `{ values: 0 }` em vez de lançar, mantendo a tolerância por indicador no wave.
  `startCatalogDrainSchedule(intervalMs=300s, limit=150)` adicionada e exportada de
  `scheduler.ts`: guard de re-entrada, conta pendentes via SQL, chama `ingestIneCatalogWave`,
  loga progresso; invocada no bloco `import.meta.main`. 7 novos testes verdes (5 retry + 2
  drain), suite total 653.
- **2026-06-05** — **Drenagem paralela por shards do catálogo INE (Fase 2-I continuação).**
  `selectCatalogForIngest` ganha opção `shard?: { k, i }` → adiciona
  `AND mod(abs(hashtext(varcd)), k) = i` à WHERE clause (partição determinística por `varcd`,
  disjunta e completa entre os k workers). Novo `countCatalogPending({ themes?, shard? })`
  conta pendentes com os mesmos filtros. `ingestIneCatalogWave` aceita e propaga `shard`.
  Script `ine:catalog:wave` parseia `--shard=K/I` (valida 0<=I<K) e `--continuous` (loop de
  vagas até a fatia esvaziar, com salvaguarda de vaga-sem-progresso); lock por shard
  (`ine:catalog:wave:K/I`) permite K processos em simultâneo. 6 novos testes verdes
  (3 shard disjunto/completo + 4 countCatalogPending — um sobreposto), suite total 659.
- **2026-06-05** — **SIEJ — crimes registados por MUNICÍPIO (1993–2014).** Nova fonte de
  criminalidade com granularidade **municipal** (a série INE de crimes é só NUTS — esta dá
  município × ano, alto valor). Linhagem: DGPJ / Estatísticas da Justiça (SIEJ) → dados.gov.pt
  dataset `crimes-registados-2014-1993-por-localizacao`, ficheiro XLSX
  `Crimesregistados20141993porlocalizacao.xlsx` (URL resolvido via API uData
  `resolveResourceUrl`). Parser puro `mapSiejCrimesMunicipio` (`sources/siej/parse.ts`):
  despivota a matriz larga (Distrito/Município + 22 colunas de ano) → 1 `IndicatorValue` por
  célula; parseia separador de milhares por vírgula (`"1,392"`=1392), `".."`=null;
  **dedupe por (município, ano) preferindo o valor real ao segredo** (o ficheiro lista
  municípios das ilhas 2×, um "last-wins" descartaria o real — ex. Funchal 2014=2936).
  1 indicador `siej:crimes-registados-municipio` (source=`SIEJ`, theme=`justiça`,
  geo_level=`município`, periodicity=`anual`), dims `{ distrito, municipio }`. Conector
  `ingestSiej` (`sources/siej/connector.ts`): fetch+timeout+magic-bytes(ZIP)+`archiveRaw`+
  `xlsxToMatrix`+upsert. Wired em `ingest-indicators.ts` (allSettled, label `"SIEJ"`) **e**
  script próprio `ingest-siej.ts` (`bun run ingest:siej`, `withLock("ingest:siej",1800)`+
  `ingestion_runs`+`cacheInvalidateAll`). **Run ao vivo (2026-06-05):** 6842 valores, 311
  municípios × 22 anos; só 1 município all-null após recuperação de ilhas. 14 testes verdes
  (11 parser + 3 DB round-trip) com fixture XLSX REAL. **GAP honesto:** série municipal pública
  termina em 2014; pós-2014 só na tabela dinâmica SharePoint (sem export estável) e na API
  moderna `apiestatisticas.justica.gov.pt` que só expõe o nacional por tipo de crime (sem geo).
  SEM migração nova (backbone `indicators`/`indicator_values`).
  Invocação de 6 workers paralelos: `for i in 0..5: bun run ine:catalog:wave --shard=6/$i --continuous`.
- **2026-06-05** — **Conector Turismo de Portugal (`tourism_establishments`) + adaptador ArcGIS-DCAT reutilizável.**
  Tabela `tourism_establishments` implementada (migração 033): estabelecimentos LICENCIADOS
  do Turismo de Portugal (ArcGIS Hub). **Adaptador genérico `sources/arcgis-dcat/client.ts`**
  (serve qualquer portal Esri Open Data): `fetchDcatFeed(baseUrl)` lê o feed DCAT-US 1.1
  (`/api/feed/dcat-us/1.1.json`) e devolve datasets com `featureServerUrl` extraído das
  distribuições; `fetchArcgisFeatures(url,{pageSize,layer})` consulta o ArcGIS REST
  FeatureServer/MapServer (`<url>/<layer>/query?where=1=1&outFields=*&f=json&resultOffset=N&resultRecordCount=1000`),
  pagina por `resultOffset` respeitando `exceededTransferLimit`, e converte geometria de ponto
  Web Mercator (3857/102100) → WGS84 (`geometryToLatLng`/`mercatorYToLat`/`mercatorXToLng`);
  ambos com `AbortSignal.timeout` (30s). `buildQueryUrl` lida com URLs que já incluem o índice
  da layer (`.../MapServer/6`) ou apenas o serviço (`.../FeatureServer`). Mapper PURO
  `sources/turismo/parse.ts` (`mapTurismoFeature(attrs, cfg)`, só importa `parse-num`):
  `cfg` mapeia os nomes REAIS de campos ArcGIS por dataset; preferência de coordenadas
  LatLong (WGS84 nativo, "lat ; lng" com vírgula decimal) → geometria; `extractNif` (9 díg.);
  id estável `"<kind>:<registo|OBJECTID>"`. Repo `repo/tourism.ts` (`upsertTourismEstablishments`,
  bulk 1000 + ON CONFLICT DO UPDATE, `sql.json` para `raw`). Conector `sources/turismo/connector.ts`
  (`ingestTurismo` sobre `TURISMO_DATASETS` curados) — fetch→archiveRaw→map→upsert por dataset,
  tolerante (falha de um não trava os restantes), com fallback de `mirrorUrls`. 5 datasets de
  alto valor (campos verificados ao vivo 2026-06-05): **Alojamento Local** (`OpenData_AL/6`,
  `NrRNAL`), **Empreendimentos Turísticos** (`OpenData_ETExistentes/0`, `RNET`; mirror acessível
  `services3.arcgis.com/.../ET_Existentes/FeatureServer/0`), **Agências de Viagens RNAVT**
  (`OpenData_AVT/9`, `NrRNAVT`), **Casinos** (`OpenData_Casinos/10`) e **Bingos**
  (`OpenData_Bingos/11`). Script `ingest:turismo` (`ingest-turismo.ts`,
  `withLock("ingest:turismo",3600)` + `ingestion_runs` + `cacheInvalidateAll`). Fixtures REAIS:
  feed DCAT real (34 datasets) + 3 features ET reais; adaptador validado ao vivo (paginou
  1000 features ET com coords WGS84 corretas). 41 testes verdes nos 4 ficheiros próprios
  (12 adaptador + 17 mapper + 8 repo + 4 connector). **Chaves anti-corrupção:** `name`
  (GIN trigram) ↔ `entities.name`/`contracts.contractor`/`company_officers.company_name`;
  `municipality` (= `Concelho`) ↔ chave Município; `nif` ↔ chave NIF (quando presente).
  **Nota de infra:** o host de origem `servergeo.sgeconomia.gov.pt` (AL/Casinos/Bingos/AVT)
  estava com ENOTFOUND em 2026-06-05 (afeta inclusive o backend do próprio Hub); o conector é
  tolerante e usa o mirror `services3.arcgis.com` para ET. Re-correr a ingestão quando o host
  recuperar para popular os restantes 4 datasets.
- **2026-06-05** — **Arquivo.pt — recuperação de páginas eliminadas/alteradas.** Tabela `web_archive_snapshots` implementada (migração 029). Fonte: API `arquivo.pt/textsearch?q=<query>&maxItems=<n>&from=YYYYMMDD` (JSON com `response_items[]`: title, originalURL, linkToArchive, tstamp `YYYYMMDDhhmmss`, snippet, linkToExtractedText, linkToScreenshot, digest, mimeType + `next_page`). Valor anti-corrupção: recupera adjudicações removidas, CVs de dirigentes, estruturas societárias antigas, deliberações apagadas — guardando ponteiros para o texto integral extraído e o screenshot no wayback. Mapper puro `mapArquivoItem`/`mapArquivoResponse` (`sources/arquivo-pt/parse.ts`): id estável = `sha256(digest|tstamp)` truncado a 32 hex (conteúdo+instante = linha única, independente da query que o descobriu); `domain` derivado de `original_url` (host minúsculo sem `www.`); `snapshot_date` = `tstamp` truncado a dia; descarta itens sem `originalURL`/`tstamp`. `upsertWebArchiveSnapshots` (`repo/web-archive.ts`, bulk 1000, ON CONFLICT DO UPDATE). Conector `ingestArquivo(queries, opts)` itera lista CURADA (`CURATED_QUERIES`: ajuste direto, concurso público, adjudicação câmara municipal, declaração de interesses, grandes entidades como CM Lisboa/Porto, Parque Escolar, Infraestruturas de PT): por query faz fetch (retry conservador em 429/5xx/timeout) → `archiveRaw` do JSON cru → map → upsert; falha por query não interrompe as restantes. **⚠️ Limites de taxa ESTRITOS** (IP que excede pode ser bloqueado permanentemente): delay generoso default 1500 ms ENTRE pedidos + `maxItems` pequeno default 50; `fetchImpl`/`sleepImpl` injectáveis para testes (sem rede, sem esperas reais). Script `ingest:arquivo` (`ingest-arquivo.ts`, `withLock("ingest:arquivo", 3600)` + `ingestion_runs` + `cacheInvalidateAll`; overrides via `ARQUIVO_FROM`/`ARQUIVO_MAX_ITEMS`/`ARQUIVO_DELAY_MS`). Fixture real capturado ao vivo (5 itens de "ajuste direto câmara municipal"). 25 novos testes verdes (16 parser/helpers + 7 repo round-trip — adaptado para 9 testes — + 4 connector com fetch/sleep injectados), suite total 684. **Chave anti-corrupção principal:** `web_archive_snapshots.domain` ↔ sítio web de entidade (ex: `cm-porto.pt`) → liga a `entities.name`/`contracts.contracting_authority`; `snapshot_date` → chave Período.
- **2026-06-05** — **Portal Transparência SNS (Opendatasoft).** Conector `sources/transparencia-sns/{parse,connector}` para `transparencia.sns.gov.pt` (Opendatasoft v2.1, 144 datasets de saúde pública PT). SEM migração nova — mapeia para o backbone `indicators`/`indicator_values`. Reutiliza `odsRecords()` de `sources/municipios-open/client.ts` (ODS v2.1 `/api/explore/v2.1/catalog/datasets/<id>/records`, fallback v1). Mapper puro `mapSnsRecords(records, cfg)`: id = `sns:<dataset>`, source = `SNS`, region = 1ª `regionCols` não-vazia (instituição/ARS/região) ou `PT`/Portugal (nacional), period = data do `periodCol` normalizada (`YYYY-MM-DD`→`YYYY-MM`; `periodicity:"diária"` preserva dia p/ contratos), category = `categoryCol` opcional, dims = colunas restantes (objectos aninhados como `localizacao_geografica` serializados em JSON). Lista curada `SNS_DATASETS` (8 datasets validados ao vivo via catalog API): `conta-do-servico-nacional-de-saude` (execução orçamental, M€), `demora-media-antes-da-cirurgia`, `monitorizacao-sazonal-csh`/`-csp`, `tempo-medio-de-pagamento-...-a-fornecedores`, `despesa-com-medicamentos-nos-hospitais-do-sns`, `utentes-inscritos-em-cuidados-de-saude-primarios`, `portal-base` (contratos SNS por NIF, valor `preco_contratual`, NIFs em dims). `ingestTransparenciaSns` (per dataset: fetch ODS → `archiveRaw` source=`sns` kind=json → map → upsert; tolerante por dataset) wired em `ingest-indicators.ts` (allSettled + label "SNS"); corre via script existente `ingest:indicators` (sem script novo). 36 novos testes verdes (33 mapper com fixture real de 3 shapes + 3 repo round-trip), suite total 717. **Chave anti-corrupção principal:** `sns:portal-base` traz NIFs adjudicantes/adjudicatários (em dims) → cruza com `entities.nif`/`contracts.contractor_nif`; `region` = nome de hospital/ULS → liga a `contracts.contracting_authority`.
- **2026-06-05** — **SICO-eVM (mortalidade semanal por concelho).** Conector `sources/sico-evm/{parse,connector}` para o espelho aberto `dssg-pt/dados-SICOeVM` dos dados da SICO-eVM (vigilância da mortalidade, DGS). SEM migração nova — mapeia para o backbone `indicators`/`indicator_values`. **Fonte confirmada ao vivo:** CSV raw `mortalidade_concelhos.csv` no **ramo `master`** (o `main` indicado devolve 404 — corrigido para `master` após verificação via GitHub API: `default_branch=master`). Matriz "larga": coluna `Semana` (`WW-YYYY`) + 1 coluna por concelho (≈278 concelhos), célula = óbitos semanais. Mapper PURO `mapSicoEvmConcelhos(csv)` (reutiliza `parseNum` + split CSV simples com trim p/ absorver o espaço inicial das linhas de dados): "despivota" → 1 `IndicatorValue` por célula (semana × concelho); 1 indicador `sico-evm:mortalidade-concelhos` (source `SICO-eVM`, theme `saúde`, unit `óbitos`, geo_level `concelho`, periodicity `semanal`). `period` = `WW-YYYY` → **`YYYY-WNN`** (`01-2014`→`2014-W01`), `period_year` derivado; `region`/`region_code` = concelho (minúsculas); `category=""`; `dims={concelho,semana}` (semana = valor original). `ingestSicoEvm` (fetch CSV raw → `archiveRaw` source=`SICO-eVM` kind=csv → map → `upsertIndicator`+`upsertIndicatorValues`; tolerante) wired em `ingest-indicators.ts` (allSettled + label "SICO-eVM"); corre via script existente `ingest:indicators` (sem script novo, como SNS/Municípios). 15 novos testes verdes (12 parser com fixture CSV real — cabeçalho + 5 linhas reais, 5 concelhos: abrantes/agueda/almada/lisboa/porto; cobre BOM, zero preservado, period YYYY-WNN, dims, lastPeriod — + 3 repo round-trip), suite total 735. **Chave anti-corrupção principal:** `region`/`region_code` = concelho → liga ao eixo geográfico municipal (entidades/contratos por município, séries INE municipais); `period_year` → eixo temporal ("quem governava" autárquico, catástrofes históricas).
- **2026-06-05** — **Crosswalk Município ↔ geocod ↔ distrito ↔ NUTS (ativo-chave construído).** Tabela `muni_crosswalk` implementada (migração 030). **Resolve o "Ativo a construir" da secção 1** — a ponte que faltava entre indicadores INE (chaveados por geocod/DICOFRE) e contratos/eventos (chaveados por nome de município/distrito). **Fonte primária confirmada ao vivo:** GEO API PT `https://json.geoapi.pt/municipios/freguesias?json=1` (mapa administrativo oficial / CAOP) — endpoint leve (~90 KB, 308 municípios) com `{nome, dtmn, codigoine, freguesias[]}`; `dtmn`/`codigoine` = DICOFRE 4 díg. do município (== `region_code` de 4 díg. em `indicator_values`). **⚠️ A GEO API tem limite estrito de pedidos gratuitos** (responde 200 com `{msg:"...limit of free requests..."}`) e os endpoints com geometria são pesados (16 MB) → escolhido o endpoint freguesias (sem geometria, sem rate-limit observado). Tabela estática autoritativa `sources/crosswalk/distritos.ts`: código DICOFRE de distrito (2 primeiros díg. do geocod) → nome + NUTS II estável (01–18 continente, 31/32 Madeira, 41–49 ilhas Açores). Mapper PURO `mapCrosswalk(records)` (`sources/crosswalk/parse.ts`): geocod normalizado a 4 díg., distrito via prefixo, `nuts2` do fallback estável (null se ambíguo sob NUTS 2024), `nuts3` null, dedupe por geocod, ignora registos sem geocod/distrito/nome. **Fallback robusto** (`buildMuniCrosswalk` em `connector.ts`): se a GEO API falhar, constrói a partir dos pares distintos `region_code`(4 díg.)↔`region` já extraídos do INE em `indicator_values` (independência de terceiros). Repo `repo/muni-crosswalk.ts`: `upsertMuniCrosswalk` (bulk 1000, ON CONFLICT DO UPDATE; **COALESCE em nuts2/nuts3** preserva enriquecimento posterior quando o novo valor é null) + helpers de lookup `byGeocod`/`byMunicipio`/`listMuniCrosswalk`/`countMuniCrosswalk`. Script `ingest:crosswalk` (`ingest-crosswalk.ts`, `withLock("ingest:crosswalk", 600)` + `ingestion_runs` + `cacheInvalidateAll`). **Ingestão ao vivo executada:** 308 municípios upserted (fonte `geoapi`); junção verificada — **308/308 geocods de 4 díg. de `indicator_values` têm match no crosswalk** (100%); 20 distritos; nuts2 em 199/308. 23 novos testes verdes (15 parser puro + 8 repo round-trip, com fixture real de 11 municípios cobrindo continente + Madeira + Açores), suite total 767. **Chave anti-corrupção principal:** `muni_crosswalk.geocod` ↔ `indicator_values.region_code` (liga séries INE municipais a qualquer município) e `muni_crosswalk.municipio`/`distrito` ↔ `events.municipality`/`contracts.execution_location` (liga eventos/contratos ao eixo territorial INE).
- **2026-06-05** — **SICAE — CAE (setor de atividade) por NIF.** Tabela `entity_cae` implementada (migração 031). Fonte: `www.sicae.pt/Consulta.aspx` (SICAE — sistema oficial MJ/IRN + Finanças + INE). **ASP.NET WebForms, HTTP only** (o site recusa HTTPS) — mesmo padrão de scrape do conector de atos societários, mas **SEM captcha**. Campos de formulário confirmados ao vivo: `__VIEWSTATE`, `__EVENTVALIDATION` (não há `__VIEWSTATEGENERATOR`), `ctl00$MainContent$ipNipc` (NIF), `ctl00$MainContent$btnPesquisa`. Parser PURO `parseSicae(html, searchedNif?)` (`sources/sicae/parse.ts`): extrai a 1ª linha de dados da grid `ctl00_MainContent_ConsultaDataGrid` (ignora `gridHeader`), devolve `{nif, caePrincipal, caeSecundarios[], firma}` — CAEs = códigos de 5 dígitos dentro dos `<div>` das células Principal/Secundários; o principal é removido dos secundários; firma do `<div class="upperFirma">`; devolve `null` no marcador "Não existem dados para o critério de pesquisa indicado." (sem resultados) ou HTML sem grid. `upsertEntityCae` (`repo/entity-cae.ts`, bulk 1000, ON CONFLICT DO UPDATE; `cae_secundarios text[]` via array nativo, `raw` via `sql.json`). Conector `ingestSicae({limit})` (`sources/sicae/connector.ts`): selecciona top-N adjudicatários com NIF em `entities` ordenados por `as_contractor_value`; por NIF faz GET (extrai `__VIEWSTATE`+`__EVENTVALIDATION`+cookie) → POST (`ipNipc`) com `AbortSignal.timeout(20s)` + delay polido 1200 ms → `archiveRaw` (HTML) → `parseSicae` → acumula → upsert em lote; tolerante por NIF. Script `ingest:sicae` (`ingest-sicae.ts`, `withLock("ingest:sicae", 3600)` + `ingestion_runs` + `cacheInvalidateAll`; `LIMIT` env var, default 200). **TDD com fixtures REAIS** (HTML obtido por HTTP): `sicae-result-sample.html` (NIPC 500697256 = EDP, S.A.; principal 70100, secundários 55206+58130) + `sicae-noresult-sample.html`. 19 novos testes verdes (11 parser + 8 repo round-trip), suite total 787. **Chave anti-corrupção principal:** `entity_cae.nif` ↔ `entities.nif`/`contracts.contractor_nif`/`company_officers.company_nif`/`eu_grants.beneficiary_nif` → junta o **setor de atividade** a toda a rede de contratos/subsídios/gerentes (ex.: empresa cujo CAE não bate certo com o objeto dos contratos que ganha = sinal).
- **2026-06-05** — **Notícias estruturadas (news_articles) — imprensa PT com autores/tags/texto integral.** Tabela `news_articles` implementada (migração 032). Captura notícias para cruzar menções de entidades/pessoas (contexto anti-corrupção). **Duas fontes verificadas ao vivo:** (1) **publico.pt** `GET /api/list/<seccao>` (`ultimas`/`politica`/`economia`/`local`) — array JSON com `titulo`, `descricao`, `url`/`fullUrl`, `data` (ISO c/ offset), `rubrica`, `tipo` (NOTICIA/ENTREVISTA/OPINIAO/…), `autores[]` (aninhado, `.nome`), `tags[]` (aninhado, `.nome`), `isClosed` (paywall); parser dedicado `mapPublicoArticle`. (2) **eco.sapo.pt** (e QUALQUER WordPress) `GET /wp-json/wp/v2/posts?per_page=100&page=N&_embed=author,wp:term` — WP REST padrão (`title/content/excerpt.rendered`, `date_gmt`, `_embedded.author[].name`, `_embedded[wp:term][][].name`); mapper `mapWpPost`. **Adaptador REUTILIZÁVEL** `wpJsonFetch(baseUrl, {perPage, pages})` (`sources/news/wp-json.ts`): pagina sequencialmente, pede `_embed`, timeout por pedido (`AbortSignal.timeout`), delay educado entre páginas, pára na 1ª página vazia/404 (fim natural), `onPage` hook para arquivo cru, `fetchImpl`/`sleepImpl` injectáveis — serve qualquer site WP. Mappers PUROS (import-free, só `node:crypto`) em `sources/news/parse.ts`: id estável = `sha256(source|url)` truncado a 32 hex; `stripHtml` (limpa `.rendered`), `toIso`/`wpDateToIso` (anexa `Z` ao `date_gmt` UTC sem sufixo); descartam itens sem título+url. `upsertNewsArticles` (`repo/news-articles.ts`, bulk 1000, ON CONFLICT DO UPDATE; `authors`/`tags text[]` nativos, `raw` via `sql.json`, `published_at` ISO→timestamptz). Conector `ingestNewsArticles(opts)` (`sources/news/connector.ts`): publico (4 secções) + WP (eco) por omissão; cada fonte fetch → `archiveRaw` (source=`news`) → map → upsert, **tolerante por fonte** (falha de uma secção/site não trava as outras), delay 800 ms entre pedidos. Script `ingest:news-articles` (`ingest-news-articles.ts`, `withLock("ingest:news-articles", 3600)` + `ingestion_runs` + `cacheInvalidateAll`; overrides `NEWS_WP_PAGES`/`NEWS_DELAY_MS`). Índices: `source`, `published_at`, `type`, GIN `authors`, GIN `tags`, GIN FTS `to_tsvector('portuguese', title||summary)`. **TDD com fixtures REAIS** (capturados ao vivo 2026-06-05: 5 artigos publico + 3 posts eco c/ `_embed`). 43 novos testes verdes (25 mapper/helpers puros + 10 repo round-trip + 8 connector/adaptador WP com fetch/sleep injectados). **Chaves anti-corrupção principais:** `title`/`summary` (GIN FTS PT) + `body` (ILIKE) ↔ `entities.name`/`politicians.name`+`aliases[]` (menções, texto livre); `published_at` ↔ chave Período → `governments`/`mandates` ("quem governava quando saiu a notícia"); `authors[]`/`tags[]` (GIN) para rastreio de cobertura/temas.
- **2026-06-05** — **IFAP — Pagamentos FEAGA/FEADER (PAC) por beneficiário (reutiliza `eu_grants`, SEM migração nova).** 2.º produtor da tabela `eu_grants` com `programme` `PAC-FEAGA`/`PAC-FEADER`/`PAC-FEAGA-FEADER`. **Vetor clássico de clientelismo/fraude na PAC, complementa o PRR. ⚠️ Retenção ~2 anos na fonte → ingestão urgente** (na recon só 2024 e 2025 disponíveis). **Fonte confirmada ao vivo (2026-06-05):** motor de pesquisa público `https://apj13.ifap.pt/idigital.consultarFundos/pub/procurar.xhtml` (aplicação **JSF/PrimeFaces 12.0**; página informativa `www.ifap.pt/portal/efetuados-feaga-feader`). **SEM captcha.** Fluxo verificado end-to-end: GET form (extrai `javax.faces.ViewState`+cookie JSESSIONID) → POST `multipart/form-data` com critério (`content:exercicio` ano obrigatório; `content:distrito`/`content:concelho`/`content:medida`/`content:montanteMinimo/Maximo` opcionais + `content:procurar`) → tabela `table-bordered` de **100 registos/página**. **Paginação AJAX descodificada:** postback `partial/ajax` ao link `content:j_idtNN:seguinte` com `javax.faces.partial.execute=<seguinteId>` + `javax.faces.partial.render=content` + `javax.faces.behavior.event=action` → `<partial-response><update id="content"><![CDATA[<form…>]]>` (CDATA = página seguinte; `parseIfap` corre directo; verificado "registos 101 .. 200"). Parser PURO `parseIfap(html)` (`sources/ifap/parse.ts`, import-free exceto `parseNum`+tipo `EuGrant`): extrai as 12 colunas (Exercício, Denominação, Nome Grupo, NIF Grupo, Distrito/Concelho `<h4>01 04</h4>AVEIRO/AROUCA`, Cód. Postal, Medida `<h4>I.1</h4>desc`, FEAGA, FEADER, Cofinanciado, FEADER+Cofin, Montante total), **ignora linhas de subtotal `<tr class="info">` (medida `Total`)**, montantes em formato PT (`1.312,17`→1312.17). `parseIfapTotal` lê "…de um total de 20.974". Mapper `mapIfapRowToGrant`: `programme`/`fund` derivados das componentes FEAGA/FEADER; `region`=distrito, `municipality`=concelho, `operation_title`=`<cód> — <desc>` da medida, `approved_amount`=`paid_amount`=montante total (pagamentos efetuados), `status="pago"`, `beneficiary_nif` quase sempre `null` (NIF individual não exposto por privacidade — só NIF de grupo), `id`=`ifap:<hash djb2 de programme|nif-ou-nome|concelho|medida|exercício>` (estável). Conector `ingestIfap({years?, distritos?, maxSlices?})` (`sources/ifap/connector.ts`): itera slices (exercício × distrito), por slice GET→POST→paginação AJAX com `AbortSignal.timeout(30s)` + delay polido 1500 ms → `archiveRaw` (HTML/CDATA, source=`ifap`) → parse → map → `upsertEuGrants` (bulk 1000); tolerante por slice. Script `ingest:ifap` (`ingest-ifap.ts`, `withLock("ingest:ifap", 3600)` + `ingestion_runs` + `cacheInvalidateAll`; env `IFAP_YEARS`/`IFAP_DISTRITOS`/`IFAP_MAX_SLICES`; default = 2 exercícios mais recentes, nacional). **TDD com fixtures REAIS** (HTTP capturado, exercício 2024 / distrito 01 Aveiro): `ifap-results-sample.html` (100 registos = 77 medida + 23 subtotais; total 20.974) + `ifap-noresult-sample.html`. 34 novos testes verdes (18 parser + 16 mapper/round-trip em `eu_grants`). **Acesso ao vivo confirmado:** GET+POST+paginação funcionam (páginas 1→2). Nota operacional: usar host `apj13.ifap.pt` (o alias `aplj13.ifap.min-agricultura.pt` reseta a ligação). **Chave anti-corrupção principal:** `eu_grants.region`/`municipality` (PAC concentrada por concelho) cruzada com autarcas/mandatos locais (clientelismo agrícola territorial), e `beneficiary_nif`↔`contracts.contractor_nif` quando o grupo tem NIF.
- **2026-06-05** — **ERC — Transparência dos Media (media_ownership) — quem controla os media.** Tabela `media_ownership` implementada (migração 034). **Objetivo:** mapear titularidade/controlo dos OCS (operador, proprietária, direção editorial, titulares de participações) → influência mediática e conflitos de interesse, cruzável com contratos e órgãos sociais. **Recon ao vivo (2026-06-05):** os slugs da triagem (`/pt/transparencia-dos-media`, `listagem-registos-na-erc`) dão 404 (redirect `?op=404`); os reais têm hífen final (`/pt/transparencia-dos-media-`, `/pt/registo-de-ocs/listagem-de-registos-`). **Fonte ACESSÍVEL pública (sem login):** o **Registo de OCS** da ERC é publicado em **9 Google Sheets** públicas (uma por tipo: TV, rádio, empresas jornalísticas, agências noticiosas, publicações periódicas, distribuição, VOD/SAP, online, OCS de comunidades), exportáveis em CSV via `docs.google.com/spreadsheets/d/<id>/export?format=csv` — confirmado ao vivo. **Fonte RESTRITA (login-gated, NÃO pública):** a "Plataforma da Transparência" `https://transparencia.erc.pt/` redireciona para `/Account/Login` (ASP.NET/IIS, sem consulta pública) — é onde os media submetem **participações qualificadas ≥5% / órgãos sociais completos / fluxos financeiros**; **lacuna operacional documentada, não fabricada** (colunas `stake_pct`/`declared_flow_eur`/`organ` ficam à espera de fonte aberta). Parser PURO `parseErcRegisto` (`sources/erc/parse.ts`, import-free exceto `node:crypto`): mini-parser CSV próprio (aspas/vírgulas/quebras embutidas), **deteção de cabeçalho** (varre 1as 20 linhas por coluna "registo" + operador/outlet — tolera linhas de título e nº de colunas variável entre folhas), **mapeamento de colunas por nome normalizado sem acentos**, separa `"A; B"`, ignora `-`/`n/a`. Por cada linha de registo emite várias linhas `media_ownership`: **operador**, **proprietário**, **responsável de programação/informação**, **diretor**, **editor**, **titular** (este último — `Titularidade das participações` — só existe na folha pública de OCS de comunidades, único campo público de participações). id estável `erc:<sha256_32hex>(mediaType|registo|outlet|role|owner)`. `upsertMediaOwnership` (`repo/media-ownership.ts`, bulk 1000, ON CONFLICT DO UPDATE). Conector `ingestErc` (`sources/erc/connector.ts`): `extractSheets` (puro sobre o HTML da listagem) → por folha fetch CSV (`AbortSignal.timeout(30s)` + delay 1500 ms) → `archiveRaw` (source=`erc.pt`, kind=`csv`) → parse → upsert; **tolerante por folha**. Script `ingest:erc` (`ingest-erc.ts`, `withLock("ingest:erc", 3600)` + `ingestion_runs` + `cacheInvalidateAll`; env `LIMIT`). **Run ao vivo executado:** 9/9 folhas → **8 577 linhas** (2 399 operadores, 1 847 proprietárias, 1 672 editores, 1 664 diretores, 589+397 responsáveis, 9 titulares de participações); **JOIN verificado** `owner_name % entities.name` (trigram) liga canais SIC↔entidade SIC (NIF 500229050, sim 0,89). **TDD com fixtures REAIS** (CSV capturado ao vivo das 5 folhas-tipo + HTML da listagem): 36 testes verdes em isolamento (parser multi-layout + `extractSheets` + repo round-trip). **Chave anti-corrupção principal:** `media_ownership.owner_name` (GIN trigram) ↔ `politicians.name`/`company_officers.person_name`/`entities.name` → **dono/diretor de media que também é autarca/gestor/adjudicatário = conflito de interesse**; `owner_nif`/`media_nif` ↔ `entities.nif`/`contracts.contractor_nif` (enriquecimento por nome→NIF, dado que o registo ERC não expõe NIF).
- **2026-06-05** — **SGMAI / SIREL — Registo de Eleitos Locais → `elected_officials` (NOVA tabela) — PESSOA↔MUNICÍPIO↔PERÍODO para conflito de interesses.** Tabela `elected_officials` implementada (migração 036): `id`/`person_name`/`party`/`office`/`municipality`/`parish`/`district`/`election_type`/`mandate_start`/`mandate_end`/`url`/`raw jsonb`/`ingested_at`; índices `municipality`, `party`, GIN trigram `person_name`. **Objetivo anti-corrupção:** ligar um autarca à sua empresa (sócio/administrador) que ganha contratos no SEU município. **Recon ao vivo (2026-06-05):** a página "Registo de Eleitos Locais" (`sg.mai.gov.pt/AdministracaoEleitoral/Autarquias/RegistoEleitosLocais/Paginas/default.aspx`) **NÃO publica CSV/XLSX** (ao contrário da triagem) — só **PDF**: `ListaPresidentesCM.pdf` (Presidentes de Câmara Municipal, 266 KB) e `ListaPresidentesJF.pdf` (Presidentes de Junta de Freguesia, ~1 MB), mais ZIPs de PDFs por distrito para anos antigos (2013/2017). `dados.gov.pt` não tem dataset de eleitos autárquicos (q="eleitos autarquicas" → 0, verificado). **Armadilha SharePoint capturada:** a página lista também `ListaPresidentesCM_jan26.pdf` cujo URL devolve **HTTP 200 + HTML de erro** (não PDF) → o conetor protege-se com resolução do href canónico exato + **guarda de magic-bytes `%PDF`**. **Pipeline PDF→texto:** `pdftotext -layout -enc UTF-8` (poppler-utils) preserva as colunas; o **parser puro** opera sobre o texto. **Gap operacional documentado (NÃO fabricado):** `pdftotext` é dependência de sistema (PATH em produção: `apt-get install poppler-utils`); ausente → conetor arquiva o PDF, não parseia, `pdftextAvailable=false` (degradação graciosa). Parser PURO `sources/eleitos/parse.ts` (`parseEleitos`, import-free): split por runs de ≥2 espaços; contexto distrito/concelho dos cabeçalhos (`DISTRITO DE X`, `Concelho de Y`); deteção de linhas de dados por indentação (col ≤ 20) + ≥2 campos; filtra ruído (SIREL/paginação/legenda/cabeçalho de tabela) e **linhas-fantasma de coligação** (indentadas, só sigla); `a)` ("Informação não comunicada") → `person_name=null`; formato JF dá `parish`+`municipality` (apanha "União das freguesias de …"); id determinístico `sgmai-eleitos:<slug>(office|municipality|parish|person_name)`. Repo `repo/elected-officials.ts` (`upsertElectedOfficials` bulk 1000 + ON CONFLICT DO UPDATE, `raw` via `sql.json`; helpers `countElectedOfficials`/`byMunicipality`). Conetor `sources/eleitos/connector.ts` (`ingestEleitos`): resolve hrefs (fallback URL canónico) → fetch (`AbortSignal.timeout(30s)` + delay 1500 ms) → guarda `%PDF` → `archiveRaw` (source=`sg.mai.gov.pt/SIREL`, kind=`pdf`) → `pdfToText` (subprocesso `pdftotext`, tolerante à ausência) → parse → upsert; tolerante por ficheiro. Script `ingest:eleitos` (`ingest-eleitos.ts`, `withLock("ingest:eleitos", 3600)` + `ingestion_runs` + `cacheInvalidateAll`; env `MANDATE_START` default `2025-10-12`/`MANDATE_END`). **Run ao vivo executado:** 2/2 PDFs descarregados+parseados → **3 485 eleitos** (300 presidentes de câmara + 3 185 de junta de freguesia), **306 municípios distintos**; ÁGUEDA = 1 presidente CM (JORGE HENRIQUE FERNANDES DE ALMEIDA, CDS-PP) + 15 JF. **JOINs verificados ao vivo:** `company_officers.person_name % elected_officials.person_name` (trigram sobre índice GIN) e `municipality ↔ muni_crosswalk.municipio` (113 matches no test DB parcial). **TDD com fixtures REAIS** (texto `pdftotext -layout` capturado ao vivo: head de `ListaPresidentesJF.pdf` + `ListaPresidentesCM.pdf`): **22 testes verdes em isolamento** (15 parser multi-formato JF/CM + 7 repo round-trip). **Chaves anti-corrupção principais:** `person_name` (GIN trigram) ↔ `politicians.name`/`company_officers.person_name` (autarca que é sócio/gestor); `municipality` ↔ `muni_crosswalk.municipio`/`contracts.execution_location` (autarca × contratos do seu município); `mandate_start`/`mandate_end` ↔ Period (sobreposição temporal com datas de contrato). **Estado:** schema + parser (fixture real) + repo + conetor + ingestão completos e corridos ao vivo end-to-end.
- **2026-06-05** — **CMVM (Portal do Investidor / SDI) → `regulated_entities` (NOVA tabela) — entidades reguladas, com foco anti-fraude nas NÃO autorizadas.** Tabela `regulated_entities` implementada (migração 035): `id`/`regulator` (default `CMVM`)/`category`/`entity_name`/`nif`/`status`/`detail jsonb`/`url`/`raw jsonb`/`ingested_at`; índices `nif`, `category`, GIN trigram `entity_name`. `category ∈ {intermediario, sociedade-aberta, participacao-qualificada, roc, auditor, nao-autorizado}`. **Recon ao vivo (2026-06-05, browser headless):** os dois portais CMVM (`investidor.cmvm.pt`/`www.cmvm.pt`) são **SPAs OutSystems React** — um GET puro devolve só o shell de ~6 KB (`<div id="reactContainer">`); as listas vêm de POST a `screenservices/.../DataActionGetContent` (handshake X-CSRFToken + login anónimo + moduleVersion tokenizado → replicado server-side dá **403 "Invalid Login"**). **Fontes ACESSÍVEIS confirmadas e capturadas (category `nao-autorizado`, fraud-alert gold):** (1) **Alertas CMVM** `…/Content?Input=4153BA2B…` — **cards** `gc-card-layout`/`gc-date` (~20 itens; "CMVM alerta os investidores sobre a <Entidade>" + data PT); (2) **Alertas de outras autoridades (ESMA/IOSCO)** `…/Content?Input=E437E5BA…` — **tabela paginada** `<tr class="table-row">` + `<td data-header="Data|Autoridade de supervisão|Entidade|Site|Anexo">` (**31 757 itens**; a célula `Site` traz a **URL externa real** do alerta FCA/FINMA/MFSA/CySEC). **Gap operacional documentado (NÃO fabricado):** as **fichas SDI por entidade** (`web3.cmvm.pt/sdi/{ifs,auditores,emitentes,fundos}/.../ficha_*.cfm`, com holders/officers/holdings) usam um **`num_ent` ENCRIPTADO** no URL → acesso direto **403/404**, só via navegação na app; por isso as categorias `intermediario`/`sociedade-aberta`/`participacao-qualificada`/`roc`/`auditor` ficam **preparadas no schema** para quando uma captura de ficha (browser headless) for ligada. Parser PURO `sources/cmvm/parse.ts` (import-free): `parseCmvmAlertas` auto-deteta layout → `parseCmvmAlertasCmvm` (limpa prefixo, mês PT abreviado→ISO em `detail.alertDate`) **ou** `parseCmvmAlertasOutrasAutoridades` (mapeia por `data-header`, fallback posicional, `dd-mm-aaaa`→ISO, extrai URL externa → `url`, autoridade → `detail.authority`); todas as linhas `category='nao-autorizado'`/`regulator='CMVM'`/`status='alerta'`/`nif=null`; id estável `cmvm:<category>:<slug>-<hash8>` (dedupe por id + sufixo em colisão). Repo `repo/regulated-entities.ts` (`upsertRegulatedEntities`, bulk 1000 + ON CONFLICT DO UPDATE, `detail`/`raw` via `sql.json`, default `regulator='CMVM'`). Conector `sources/cmvm/connector.ts` (`ingestCmvm`): resolve HTML por (a) string injetada por orquestrador com browser, (b) ficheiro `CMVM_ALERTAS_{CMVM,OUTRAS}_HTML`, (c) GET live tolerante (sem browser → 0 linhas, sem erro) → `archiveRaw` (source=`CMVM`, kind=`html`) → parse → upsert; **timeout 30 s + delay 1500 ms; tolerante** (nunca lança; devolve `notes[]`); a lista CMVM (menor/mais valiosa) primeiro. Script `ingest:cmvm` (`ingest-cmvm.ts`, `withLock("ingest:cmvm", 3600)` + `ingestion_runs` + `cacheInvalidateAll`). **TDD com fixtures REAIS** (DOM renderizado capturado ao vivo via browser): `cmvm-alertas-cmvm.html` (20 cards reais) + `cmvm-alertas-outras-autoridades.html` (15 linhas reais com URLs FCA/FINMA/MFSA/CySEC). **33 testes verdes nos 3 ficheiros próprios em isolamento** (19 parser + 9 repo round-trip + 5 connector parse→upsert→archive idempotente). **Chave anti-corrupção principal:** `regulated_entities.entity_name` (GIN trigram) ↔ `entities.name`/`company_officers.person_name`/`media_ownership.owner_name` e `nif` ↔ `entities.nif`/`contracts.contractor_nif` → **uma entidade `nao-autorizado` cujo nome/NIF bate com um adjudicatário público = lead de risco forte**. **Estado:** schema + parser (fixture real) + repo + conector + ingestão completos; a categoria `nao-autorizado` corre a 100% assim que se liga uma fonte de HTML renderizado (Playwright/Claude-in-Chrome) — um GET puro não chega (SPA).
- **2026-06-05** — **OSM Overpass → `infrastructure_poi` (NOVA tabela) — inventário físico de infraestrutura de Portugal.** Tabela `infrastructure_poi` implementada (migração 037): `id` (text PK `osm:<type>:<osm_id>`)/`osm_type`/`osm_id bigint`/`category`/`name`/`municipality`/`lat`/`lng double precision`/`tags jsonb`/`raw jsonb`/`ingested_at`; índices `category`, `municipality`, GIN trigram `name`. **Objetivo:** mapa físico do território — hospitais, polícia, quartéis de bombeiros, farmácias, centrais elétricas, escolas, abrigos — cruzável com contratos/entidades (um hospital/escola/município que surge como `contracting_authority`). **Fonte ACESSÍVEL pública (ODbL, sem login):** OpenStreetMap via **Overpass API** `POST https://overpass-api.de/api/interpreter` (body = Overpass QL). Recolha restrita a PT por `area["ISO3166-1"="PT"][admin_level=2]->.pt;`; query por categoria `( node(area.pt)<sel>; way(area.pt)<sel>; ); out center tags;` (o `out center` dá o ponto dos ways/polígonos). Seletores: `["amenity"="hospital"|"police"|"fire_station"|"pharmacy"|"school"|"shelter"]`, `["power"="plant"]`, `["emergency"="shelter"]`. **Servidor partilhado/rate-limited → conetor educado:** UMA query por categoria, **delay 5 s entre queries**, `AbortSignal.timeout(120s)` + `[out:json][timeout:120]`, `User-Agent` identificável, sem retries agressivos. Parser PURO `sources/osm-infra/parse.ts` (`parseOverpass`/`mapOverpassElement`/`categoryFromTags`, import-free): `category` das tags, lat/lng de `node.lat/lon` ou `way.center`, `name` de `tags.name`, `municipality` de `addr:city` (fallback `addr:town`/`addr:municipality`), dedupe por id, descarta elementos sem categoria-alvo. Repo `repo/infrastructure-poi.ts` (`upsertInfraPoi` bulk 1000 + ON CONFLICT DO UPDATE, `tags`/`raw` via `sql.json`; helpers `countInfraPoi`/`countInfraPoiByCategory`/`byCategory`/`byMunicipality`). Conetor `sources/osm-infra/connector.ts` (`ingestOsmInfra`, `buildQuery`): itera categorias → POST → `archiveRaw` (source=`overpass-api.de`, kind=`json`, um ficheiro por categoria) → parse → upsert; tolerante por categoria. Script `ingest:osm-infra` (`ingest-osm-infra.ts`, `withLock("ingest:osm-infra", 3600)` + `ingestion_runs` + `cacheInvalidateAll`; env `OSM_CATEGORIES` CSV opcional/`OVERPASS_URL`). **TDD com fixture REAL** (query live capturada — fire_station no distrito de Beja via `out center tags`: 18 elementos, 14 ways com `center` + 4 nodes): **34 testes verdes nos 3 ficheiros próprios em isolamento** (19 parser + 10 repo round-trip + 5 connector buildQuery). **Acesso live confirmado (HTTP 200):** smoke do conetor (formato nacional `area["ISO3166-1"="PT"]`, hospitais scoped a Beja) → 3 hospitais reais com município+coordenadas (ex.: *Hospital José Joaquim Fernandes*, Beja). **Chaves de ligação:** `municipality` ↔ `muni_crosswalk.municipio` (GIN trigram); `name` (GIN trigram) ↔ `entities.name`/`contracts.contracting_authority` (equipamento↔despesa); `lat`/`lng` → mapa (deck.gl). **Estado:** schema + parser (fixture real) + repo + conetor + script completos e testados; **run nacional das 7 categorias ainda NÃO executado** (recolha live longa no servidor partilhado) — `ingest:osm-infra` pronto a correr.
- **2026-06-05** — **parlamento.pt → `parliamentary_attendance` (NOVA tabela) — presenças/faltas dos deputados em plenário (absentismo por pessoa e partido), HIGH VALUE.** Tabela `parliamentary_attendance` implementada (migração 038): `id` (text PK)/`legislatura`/`session_date date`/`session_id`/`session_type`/`deputy_id`/`deputy_name`/`party`/`status`/`reason`/`raw jsonb`/`ingested_at`; índices `legislatura`, `session_date`, `party`, `status`, GIN trigram `deputy_name`. **Objetivo:** ranking de faltas, deteção de deputados "fantasma", cruzamento absentismo × atividade legislativa. **Recon ao vivo (2026-06-05):** **fonte OFICIAL** parlamento.pt → Deputados → "Presenças às Reuniões Plenárias". Índice `…/DeputadoGP/Paginas/reunioesplenarias.aspx` (cada sessão: link data → `DetalheReuniaoPlenaria.aspx?BID=<id>` + link "Número" para PDF `Fich=<LEG>_<SL>_<NR>_<data>.pdf` → daí a **legislatura**). Detalhe `…/DetalheReuniaoPlenaria.aspx?BID=<id>` = **HTML com 230 linhas, uma por deputado** (âncora `hplDeputado` com nome+BID, `lblGP` partido, `lblPresenca` estado, `lblMotivo` motivo); **HTTP 200 confirmado** com User-Agent de browser (reutiliza a abordagem de `sources/parlamento/initiatives.ts`). **Estados crus → canónico:** `Presença (P)`→`presente`, `Falta ao Quórum de Votação`→`falta_injustificada`, `Ausência em Missão Parlamentar (AMP)`→`ausencia_missao`, `Presença Noutro Órgão (PNO)`→`presente_outro_orgao` (`normalizeStatus` defensivo por palavra-chave, apanha também `falta justificada`/`injustificada`). **FALLBACK descartado (lacuna documentada, NÃO fabricada):** `labs.tretas.org/attendance` (CSV ~50 MB) está atrás de **Cloudflare** — **HTTP 403 "Just a moment…"** a clientes automatizados mesmo com User-Agent de browser (verificado ao vivo); a fonte oficial é mais rica (estado por deputado, não só faltas) e foi usada em exclusivo. Parser PURO `sources/parlamento-presencas/parse.ts` (`parsePresencas`/`normalizeStatus`/`parseSessionTitle`, import-free): título de `lblHeader` → tipo+data; itera âncoras `hplDeputado` (nome + BID via `Biografia.aspx?BID=`), lê `lblGP`/`lblPresenca`/`lblMotivo` por janela; id determinístico `parl-presenca:<leg>:<session_id|date>:<deputy_id|slug(nome)>` (dedupe + sufixo `#n`). Repo `repo/parliamentary-attendance.ts` (`upsertParliamentaryAttendance` bulk 1000 + ON CONFLICT DO UPDATE, `raw` via `sql.json`). Conetor `sources/parlamento-presencas/connector.ts` (`ingestParliamentaryAttendance`, `parseSessionIndex` puro): índice → sessões (BID+data+legislatura) → por sessão fetch detalhe (`AbortSignal.timeout(30s)` + delay 1500 ms) → `archiveRaw` (source=`parlamento.pt/presencas`, kind=`html`) → parse → upsert; tolerante por sessão; `maxSessions` default 25. Script `ingest:attendance` (`ingest-attendance.ts`, `withLock("ingest:attendance", 3600)` + `ingestion_runs` + `cacheInvalidateAll`). **TDD com fixtures REAIS** (HTML capturado ao vivo: detalhe BID 376699 de 2026-06-03 com o bloco de título + 5 linhas reais cobrindo os 4 estados; índice com 3 sessões reais): **30 testes verdes nos 2 ficheiros próprios em isolamento** (23 parser/índice + 7 repo round-trip). **Run live executado (smoke fetch+parse end-to-end):** índice → sessões; detalhe da sessão mais recente → **230 deputados** com breakdown correto (200 presente / 18 falta_injustificada / 11 ausencia_missao / 1 presente_outro_orgao), partido, BID, legislatura XVII, data, tipo "Ordinária". **Run de ingestão completo (com upsert) ainda NÃO executado** — `ingest:attendance` pronto a correr. **Chaves de ligação:** `deputy_name` (GIN trigram) ↔ `politicians.name`; `party` ↔ `parties` (sigla) → absentismo agregado por partido; `session_date` ↔ Period.
- **2026-06-05** — **parlamento.pt → `mp_interests` (NOVA tabela) — Registo de Interesses dos Deputados (núcleo do conflito de interesses), VERY HIGH VALUE.** Tabela `mp_interests` implementada (migração 040): `id` (text PK)/`deputy_name`/`legislatura`/`category`/`description`/`entity_name`/`entity_nif`/`role`/`period`/`url`/`raw jsonb`/`ingested_at`; índices `legislatura`, `category`, GIN trigram `deputy_name`, GIN trigram `entity_name`, parcial `entity_nif` (WHERE NOT NULL). **Objetivo:** declarações de interesses dos Deputados — cargos/funções, **participações sociais** (ações/quotas), atividades remuneradas, serviços prestados, apoios/benefícios e outras situações; um Deputado com participação/cargo numa empresa que ganha contratos públicos = sinal-ouro. **Recon ao vivo (2026-06-05):** **fonte OFICIAL ACESSÍVEL** parlamento.pt → Dados Abertos → "Registo Biográfico" (`/Cidadania/Paginas/DARegistoBiografico.aspx`, descrito como "dados biográficos dos Deputados e aos seus **registos de interesses**"). Cada legislatura é uma pasta navegável (token `t=`=base64 do rótulo "XV Legislatura"; `Path=` encriptado) que expõe **`RegistoInteressesXX_json.txt`** (JSON) + `RegistoInteressesXX.xml`, servidos por `app.parlamento.pt/webutils/docs/doc.txt?path=<token>&fich=…&Inline=true`. **JSON: array de Deputados com `RegistoInteressesV1..V5`** — só **V3** (cabeçalho biográfico, 0 line-items) e **V5** (modelo detalhado, **legislatura XV** em diante) aparecem populados; V5 traz arrays `GenCargosMaisTresAnos`/`GenCargosMenosTresAnos` (cargos), `GenSociedade` (participações — `Sociedade`/`Participacao`/`Natureza`), `GenServicoPrestado`, `GenApoios`, `GenOutraSituacao`; nome em `NomeIdentificacao`. **GAPs documentados (NÃO fabricados):** (1) **XVI e XVII só publicam V3** (cabeçalho, 0 line-items) à data — declarações detalhadas dessas legislaturas ainda não no export estruturado (provavelmente só PDF por deputado); o conetor já as inclui e extrai assim que a AR publicar o V5. (2) **A fonte NÃO expõe NIF** (nem do Deputado nem de entidades — verificado: 0 NIFs em todo o ficheiro XV): `entity_nif` fica NULL salvo se um NIF aparecer no texto livre; cruzamento por **NOME** (trigram). (3) Itens **"Nada a declarar"** filtrados (não são interesses reais). Parser PURO `sources/registo-interesses/parse.ts` (`parseRegistoInteresses`, import-free): itera Deputados → lê V5 → mapeia cada `Gen*` para `category` canónica (`cargo`/`participacao-social`/`atividade`/`apoio`/`outro`), constrói `period` (`início → fim`), filtra "Nada a declarar", extrai NIF do texto livre quando presente; id determinístico `ar-ri:<leg>:<recordId|slug(nome)>:<categoria>:<slug(entidade|descrição)>:<n>`. Repo `repo/mp-interests.ts` (`upsertMpInterests` bulk 1000 + ON CONFLICT DO UPDATE, `raw` via `sql.json`; helpers `countMpInterests`/`byDeputy`/`byEntityName`). Conetor `sources/registo-interesses/connector.ts` (`ingestRegistoInteresses`, `discoverJsonUrl`): descoberta dinâmica do URL na página da pasta (fallback para URLs conhecidos do recon) → fetch (`AbortSignal.timeout(30s)` + delay 1500 ms) → valida JSON (não HTML de erro) → `archiveRaw` (source=`parlamento.pt/RegistoInteresses`, kind=`json`) → parse → upsert; tolerante por legislatura; `fetchImpl` injetável para testes. Script `ingest:interesses` (`ingest-interesses.ts`, `withLock("ingest:interesses", 3600)` + `ingestion_runs` + `cacheInvalidateAll`; env `LEGISLATURAS=XV,XVI` limita). **TDD com fixture REAL** (`registo-interesses-xv-sample.json` — 3 Deputados reais de `RegistoInteressesXV_json.txt`: 2 V5 ricos — Pedro Coimbra com 14 participações sociais BCP/Pharol/… + cargos + apoio; Diogo Rodrigues com cargos + "Nada a declarar" a filtrar — e 1 V3-only): **26 testes verdes nos 3 ficheiros próprios em isolamento** (14 parser + 9 repo round-trip + 3 connector fetch-injetado/idempotência/tolerância). **Run live executado (smoke fetch+parse end-to-end, legislatura XV):** HTTP 200, 684 KB → **673 interesses extraídos** (530 cargos, 65 apoios, **54 participações sociais**, 18 atividades, 6 outros). **Run de ingestão completo (com upsert) ainda NÃO executado** — `ingest:interesses` pronto a correr. **Chaves de ligação:** `deputy_name` (GIN trigram) ↔ `politicians.name`/`elected_officials.person_name`/`company_officers.person_name`; `entity_name` (GIN trigram) ↔ `entities.name`/`contracts.contractor_name` → **conflito: empresa com participação/cargo do Deputado ganha contratos**; `entity_nif` ↔ `entities.nif`/`contracts.contractor_nif` (quando declarado); `legislatura` ↔ período parlamentar.
