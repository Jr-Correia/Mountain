# Mountain Foundry — Arquitetura-norte

- **Data:** 2026-06-11
- **Estado:** arquitetura aprovada, endurecida por passagem multi-agente (9 agentes: 4 grounding contra schema + DB viva, 4 red-team, 1 síntese). Veredicto: **GO condicional — as correções abaixo SÃO o desenho**, não melhorias futuras.
- **Âmbito:** doc de arquitetura-norte que decompõe a visão em **fase dia-0 + 4 sub-projetos**. Cada sub-projeto terá o seu próprio spec → plano → implementação.
- **Relação com o Observatório:** complementar. O [Observatório](2026-06-07-observatorio-nacional-autonomo-arquitetura.md) generalizou o mundo das **séries**; o Foundry generaliza o mundo dos **objetos** e funde os dois na bancada.

---

## 0. Visão

> Transformar a Mountain de *coleção de páginas* em *plataforma de objetos* — uma **ontologia declarativa** sobre as tabelas existentes → uma **API genérica de objetos** → um **explorador universal** (com slots curados) → a **bancada generalizada** que analisa qualquer conjunto de objetos. Cada vista nova deixa de custar uma página; passa a custar uma declaração.

**O "erro" que isto ultrapassa (diagnóstico confirmado):** a plataforma tem dois mundos que não se falam — séries (generalizam) e objetos (26 páginas bespoke, cada cruzamento novo = código novo). As ligações entre dados existem (NIF, geocod, trgm, período) mas vivem em JOINs hard-coded e no `data-catalog.md` em prosa — não como camada consultável.

## 1. Princípios inegociáveis

1. **Pista ≠ veredicto, na UI também.** Secções EXATO / DERIVADO / PROVÁVEL nunca somadas; em links fuzzy o verdict vem antes da %; número sem denominador é proibido; cores de alarme reservadas a factos por chave.
2. **Fontes sempre.** Cada objeto liga à fonte; `raw jsonb` exposto por defeito (utilizador único; rever política se a plataforma abrir ao público) — mas só quando **declarado** como propriedade.
3. **Read-only, parametrizado, allowlisted.** Nenhum resolver concatena valores; identificadores (colunas/operadores) vêm exclusivamente da ontologia declarada.
4. **Counts nunca live.** Toda a contagem visível vem de pré-agregado, índice ou estimativa declarada.
5. **Sem identidade de pessoa por fusão de nomes.** Homonímia num produto anticorrupção = imputar sanções à pessoa errada. Fuzzy de pessoas só via padrão `mv_lead_*`+`lead_verdicts` (juiz-IA, confiança visível).
6. **Reutilizar antes de construir.** `guardSql`/`runReadOnly`, `cached()`, `mv_lead_*`+`lead_verdicts`, `schema-catalog`, registry do ask, `compose`/`mesh` da bancada.
7. **Nenhum SQL de relação novo fora do registry** (regra em vigor desde já) — senão ego-graph, explorer e ask divergem sobre "quem está ligado a quem".

## 2. Decisões (registo)

| # | Decisão | Escolha |
|---|---------|---------|
| D1 | Diagnóstico | Ilhas sem ontologia → **ontologia primeiro, exploração universal por cima** |
| D2 | Onde vive a ontologia | **C: declarativa em código + válvula de materialização** (matviews seletivas) |
| D3 | Tipo-pessoa v1 | **"Eleito" honesto** sobre `elected_officials` (grão = mandato, sem fusão de identidades); Pessoa canónica → v2 |
| D4 | Ingestão `company_officers` | Em paralelo — **bloqueada por `MJAS_RECAPTCHA_TOKEN`** (reCAPTCHA; não está no .env). Destravador pendente |
| D5 | Visão final do explorer | **Convergir com slots** — análises curadas viram slots registados por tipo; rotas antigas vivas até paridade |
| D6 | raw jsonb | **Exposto por defeito** (atrás de "ver dados crus") |
| D7 | Dimensões do `/aggregate` v1 | Só as matviews existentes (ano, geocod×ano, authority, pares, cpv, geo) — dimensão nova = matview nova = decisão de âmbito |

## 3. Realidade verificada (grounding contra a DB viva)

Factos medidos que **reformulam** o desenho ingénuo:

1. **Volumetria real:** `contracts` 2.175.269 (geocod em 88%; sentinela `''` = irrecuperável, migração 055); `entities` 207.706; `indicator_values` **181,7M** (não 35M — corrigir doutrina); `muni_crosswalk` 308; `elected_officials` 3.485; `events` 72.019 (municipality em ~27%); `sanctions_pep` 774k (**97% são PEPs pessoas** — `mv_lead_sanction` cobre só a fatia empresarial: hoje 6 leads).
2. **Pessoa refutado:** `politicians`, `company_officers`, `mandates` = **0 linhas**. Únicas fontes-pessoa reais: `elected_officials` (3.002 nomes) e `office_holders` (36), **0 overlap exato**, joins só por trgm. Âncoras duras futuras: `wikidata_id` (politicians) + BID-AR (`parliamentary_attendance.deputy_id`).
3. **Sem índices nos NIFs de contracts:** count por NIF num hub = seq scan paralelo de **8,6–11,9s** (EXPLAIN ANALYZE). `contractor` não tem trgm (só `contracting_authority`).
4. **Aggregate live proibitivo:** GROUP BY contractor = 12,5s com spill; o EXPLAIN-gate atual (teto 5M) não trava (custo real 996k).
5. **`runReadOnly` só aceita string** (sem bind params) — resolvers seriam forçados a interpolar = injeção.
6. **Município→Indicador por igualdade direta `region_code=geocod` apanha 0,9% das observações** — silenciosamente errado; obrigatório resolver via `regionCodesForMuni`/`region_code_dim` (`region_code = ANY(codes)`).
7. **FTS de contracts é índice de expressão** — a query da ontologia tem de reproduzir o `coalesce` exato (como `repo/search.ts`).
8. **Nomenclatura:** `refreshAllMatViews` não existe; MVs baratas → `refreshMatViews`, MVs trgm → `refreshLeadMatViews` (com `SET LOCAL pg_trgm.similarity_threshold`). Preservar a separação (senão a ingestão de contratos paga joins trgm 208k×774k).
9. **⌘K atual só filtra ações estáticas** — a promessa "salta para qualquer objeto" não tem suporte; existe um SearchBar órfão cuja lógica deve ser portada para o CommandPalette.

## 4. FASE DIA-0 (pré-requisitos bloqueantes — antes de qualquer SP)

1. **Migração de índices:** parciais em `contracts(contractor_nif)` e `contracts(contracting_authority_nif)`; btree em `cpv`, `contract_type`, `contractor`; composto `(geocod, publication_date DESC)`; opcional unique parcial `entities(nif) WHERE nif<>''`.
2. **`runReadOnly` com bind params:** estender para `(client, query, params)` com `tx.unsafe(query, params)`; EXPLAIN-gate igualmente parametrizado; `guardSql` mantido como defesa-em-profundidade.
3. **Cache endurecida:** chave = hash da forma canónica dos filtros ordenados; TTL 300–900s para listagens (24h só análises); invalidação geracional por prefixo (eliminar `KEYS*` bloqueante); `SET key val EX` atómico; cap LRU no Map de fallback; namespaces `obj` vs `analysis` com orçamento separado.

> Sem a fase dia-0, qualquer linha do SP1 é construir sobre areia (inseguro + 8–12s por página).

## 5. ONTOLOGIA — `apps/api/src/ontology/`

### 5.1 ObjectTypes
Um por ficheiro, mapeado à tabela real (pk, propriedades **explícitas** com rótulo/unidade — nunca `SELECT *`; denylist de colunas nunca-publicáveis verificada no boot; colunas de pesquisa; sort por defeito).

**v1 (SP1):** Entidade (`entities`), Contrato (`contracts`), Município (`muni_crosswalk`).
**SP2:** Evento (`events`), Sanção-empresas (`sanctions_pep` fatia corporate), Indicador (`indicators` — metadata; flag `observations: aggregate-only` validada no boot: **nenhum endpoint genérico pagina `indicator_values`**), **Eleito** (`elected_officials`, grão = mandato explícito no nome do tipo).
**v2 (gap declarado):** Pessoa canónica — condicionada a `politicians` populada (aliases + wikidata_id + BID-AR) e ingestões corridas (`company_officers` ⇐ `MJAS_RECAPTCHA_TOKEN`).

### 5.2 LinkTypes
`{from, to, kind: exato|derivado|provável, resolver, countStrategy, coverage, estado}`:

- **countStrategy** ∈ `precomputed | index | mv | estimate` — counts nunca live.
- **coverage** declarada (%, contagem, ressalvas — ex.: "46% das entidades sem NIF devolvem 0") e renderizada na UI com denominador.
- **estado** ∈ `ativo | experimental | bloqueado` — o validador de boot mede volumetria: link com 0 linhas fica `experimental` (UI explica "fonte ainda não ingerida"), nunca silêncio.

**Links v1:** Entidade→Contrato adjudicou/forneceu (NIF, exato — counts de `entities.num_contracts`/`as_*`); Contrato→Município (geocod com filtro `<> ''`, exato, coverage 88%).
**SP2:** Entidade↔Sanção-empresas (provável, `mv_lead_sanction`+`lead_verdicts`, "cruzamento em curso · N leads avaliados" + data de refresh); Eleito→Município (derivado, `lower()=lower()` vs crosswalk — 305/306 casam); Evento→Município (derivado, coverage 27% visível; backfill `events.geocod` agendado, análogo ao da 052); Município→Indicador (via `region_code_dim`, obrigatório).

### 5.3 Validador de boot
Combina o padrão `ask/registry` com `schema-catalog.ts`: colunas/pk via `information_schema.columns`; **matviews via `pg_catalog`** (information_schema não as inclui) com deteção de `WITH NO DATA` → alerta; check `count>0` → estado `experimental` (não falha o arranque); confirmação em `pg_indexes` dos índices exigidos por `filterableProps`/`searchColumns`. A ontologia nunca mente sobre o schema **nem sobre a volumetria**.

### 5.4 Válvula de materialização (critério numérico, escrito no registry)
Fuzzy/trgm → MV obrigatória desde o dia 1. Resolver exato → live só se **p95 cold medido < 500ms** com os índices certos; senão MV. Counts nunca live. Telemetria de latência por resolver/linkType alimenta a decisão.

## 6. API GENÉRICA — `routes/objects.ts`

- `GET /ontology` — tipos+links+estados+coverage (a UI desenha-se a partir disto); expõe `ontologyVersion` (hash do registry).
- `GET /objects/:type` — lista com filtros; **filtros são parte da ontologia**: mapa prop→{coluna, tipo, operadores} com operadores como templates constantes (`eq`; `in` cap ~200; `range` só date/numeric; `like` só em colunas com trgm/FTS declarado, wildcards escapados pelo servidor); fora da allowlist → 400 listando os válidos. **Paginação keyset** como contrato primário (cursor = base64 de [valor, pk]); offset só por conveniência, cap 10.000.
- `GET /objects/:type/:id` — propriedades + contagens de ligações por linkType (pré-agregadas) + **buckets anuais por linkType** (paridade com o timeline da EntityDetailPage).
- `GET /objects/:type/:id/links/:linkId` — paginado, aceita filtro `year`.
- `POST /objects/:type/aggregate` — **router de pré-agregados** (ano→`mv_series_contracts`; geocod×ano→`mv_series_contracts_muni`; authority→`mv_authority_totals`; pares→`mv_pair_totals`; cpv→`mv_authority_cpv`; geo→`mv_geo_*`); alta cardinalidade sem MV → **422 "requer matview"**; `MAX_PLAN_COST` interativo (~200k); resposta com contrato fixo `{groups, series: CountrySerie[], meta:{source, coverage, truncated}}`.

**Infra:** pool de leitura dedicado (separado do `sqlRo` max:4 do /ask) + semáforo de 2 concorrentes para aggregates com 429/Retry-After; `statement_timeout` 5–15s em todas as queries dinâmicas; slugs de tipo permanentes + aliases com 308/410; `ontologyVersion` nas chaves de cache.

## 7. OBJECT EXPLORER — `/objeto/:type/:id`

- **Slots curados por tipo** (desenhados de raiz): leads juiz-IA, sinais, ego-graph, timeline com filtro-ano, derrapagem/prazo-curto, raw. O explorer genérico é default **apenas para tipos sem página bespoke**; Entidade/Contrato migram por **checklist de paridade atrás de feature flag** com kill-switch; `/entidades/:id`, `/investigar/:id`, `/contratos/:id` ficam vivas até à convergência total (D5).
- **Preview-e-pivot** nas secções de link: contagem pré-agregada + top-N (5–10) por relevância declarada + sparkline anual (via MV) + botão "abrir como conjunto" → página de lista `/objetos/:type` (UI de primeira classe); acima de ~1000 ligados, a secção mostra resumo agregado; lazy-load por secção com skeleton/erro independentes.
- **Gramática visual da confiança (§1.1)** imposta pela ontologia, não por disciplina do dev.
- **⌘K universal:** portar a lógica do SearchBar órfão para o CommandPalette (fetch debounced ao /search generalizado por loop sobre `searchColumns` do registry; grupos por tipo com top 3–5 — sem cross-ranking global; subtítulo desambiguador; recentes como estado zero-query); apagar o componente órfão. **Pivots v1: 1 hop, lista fechada de 4, breadcrumb restaurável por URL.**

## 8. BANCADA GENERALIZADA

**Conjuntos de objetos persistidos server-side:** `POST` cria `{type, filters, metric, groupBy}` → `setId`; `fieldId = "objset:<setId>"` opaco (filtros inline colidiam com o separador `|` do `parseFieldId`). Branches explícitos em `getGeoSeries` (chama o aggregate router → devolve `CountrySerie`) e `resolveWorkbenchFields` (label/unit/deep-link). Substituir o descarte silencioso de fieldIds desconhecidos por entrada de erro na resposta (`{fieldId, error}`) — painéis guardados nunca degradam invisivelmente. Pivot série→objetos (da série agregada, abrir o conjunto no explorer).

## 9. Ordem de construção

0. **DIA-0** — índices + bind params + cache (§4). Bloqueante.
1. **SP1 — fatia vertical (tracer bullet):** registry+validador de boot + 3 tipos (Entidade, Contrato, Município) + 2 links exatos + `GET /objects/*` + explorer mínimo + entrada no ⌘K. **Done demonstrável: navegar Município→contratos→entidade no browser em <1s por página.**
2. **SP2 — alargar + confiança:** Evento, Sanção-empresas, Indicador, Eleito + links derivados/prováveis (gramática de confiança na UI) + páginas de lista + pesquisa global completa.
3. **SP3 — bancada × objetos:** objsets + aggregate router + integração compose/mesh + pivots bidirecionais.
4. **SP4 — consolidação:** `/network/ego` e GraphPage passam a iterar os LinkTypes do registry (mesmos resolvers, teste de paridade de vizinhos numa entidade conhecida); migração Entidade/Contrato por paridade de slots; capacidades do ask citam ObjectTypes; tipos/links v2.

## 10. Risk register

| Risco | Sev. | Mitigação |
|-------|------|-----------|
| Injeção SQL na API genérica (runReadOnly string-only, guardSql contornável) | **alta** | Dia-0: bind params; identificadores 100% allowlist da ontologia validada no boot; guardSql como defesa-em-profundidade |
| API inutilizável (seq scans 8–12s em hubs; aggregate 12,5s c/ spill; gate não trava) | **alta** | Dia-0: índices; countStrategy pré-agregado; aggregate=router de MVs com 422; statement_timeout |
| Identidade de pessoa por fusão de nomes (homonímia → imputação errada) | **alta** | Pessoa fora do v1; Eleito com grão=mandato; fuzzy só via mv_lead_*+lead_verdicts; v2 atrás de âncoras duras |
| Regressão funcional no explorer dia 1 (página genérica < páginas curadas) | **alta** | Slots curados desde o desenho; default genérico só para tipos novos; migração por paridade + flag + kill-switch |
| Cache flooding (chaves por querystring × TTL 24h × Redis 256MB allkeys-lru) | média | Hash canónico, TTL curto, invalidação geracional, SET..EX, cap LRU, namespaces |
| Links válidos mas vazios/parciais minam confiança (officers=0, sanção=6 leads, eventos=27%) | média | Validador de volumetria; estados ativo/experimental/bloqueado; coverage com denominador na UI; alerta WITH NO DATA |
| Divergência de definições de ligação (ontologia vs ego vs graph vs ask) | média | Regra "nenhum SQL de relação fora do registry" desde já; SP4 converge com teste de paridade |
| Over-engineering para um dev solo | média | Cortes v1; done demonstrável por SP; dimensão de aggregate nova = decisão de âmbito (D7) |
| Apodrecimento de deep-links/objsets (renomes de tipos) | média | Slugs permanentes + aliases + 308/410; ontologyVersion no cache; validação de objsets ao carregar |
| Município→Indicador silenciosamente errado (0,9% das linhas) | média | Resolver obrigatório via region_code_dim; flag aggregate-only no boot |

## 11. Testes

- **Validador de boot** é ele próprio o teste da ontologia (schema + índices + volumetria + matviews).
- Resolvers com fixtures; filtros fora da allowlist → 400; keyset estável entre ingestões.
- Aggregate router: cada dimensão → MV certa; alta cardinalidade → 422.
- Explorer: paridade de vizinhos ego↔ontologia (SP4); checklist de paridade de slots antes de qualquer redirect.
- Performance: p95 cold por resolver medido (telemetria) contra o gate de 500ms.

## 12. Pendentes / destravadores

- `MJAS_RECAPTCHA_TOKEN` para `company_officers` (publicacoes.mj.pt) — destrava Pessoa↔Entidade e o cruzamento PEP.
- Backfill `events.geocod` (lat/lng ou region → crosswalk).
- Corrigir doutrina: `indicator_values` ≈ **181,7M** linhas (não 35M); acrescentar secção "performance" ao `data-catalog.md` com as regras medidas (fuzzy→MV, ILIKE→trgm, counts pré-agregados, índices parciais).

## 13. Proveniência

Endurecido pela passagem multi-agente `foundry-hardening` (2026-06-11): 4 agentes de grounding (schema + **DB viva**, probes `audit-foundry-objects*.ts`) + 4 red-team (SQL dinâmico, API, UX explorer, modelo/ordem) + 1 síntese (29 correções, 10 riscos). Decisões D3–D6 do utilizador pós-síntese.
