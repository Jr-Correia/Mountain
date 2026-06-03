# Mountain — Roadmap de Expansão (visão "ver tudo, histórico completo")

> **Data:** 2026-06-02
> **Estado:** roadmap vivo. Cada item é uma unidade pequena e independente.
> **Objetivo:** olhar para a plataforma e ter a noção de **tudo** — quem governava em cada época,
> que contratos/indícios existiam, que catástrofes (incêndios, sismos, cheias) ocorreram,
> o que dizia a imprensa, e como tudo se interliga ao longo do tempo (desde 1755 até hoje).

## Princípios

1. **Tudo tem tempo e tudo tem fonte.** Cada dado carrega `occurred_at` (quando aconteceu) e proveniência (fonte + URL + data de recolha). Sem isto não entra.
2. **Indício, não veredicto.** A plataforma gera *leads* para investigação humana. Linguagem cuidada, sempre. Nunca afirma culpa.
3. **Pluggable.** Fontes e detetores são conectores: adicionar um é criar um ficheiro e registá-lo. (Mantém o padrão `RealtimeSource` / `RecordSource`.)
4. **Mais fontes é melhor.** Na dúvida, integrar. Marcar a maturidade: `[aberta]` (sem chave), `[token]` (precisa registo), `[scraping]`, `[verificar]`.
5. **Cruzar é o valor.** Um contrato sozinho é um facto; um contrato + quem governava + uma notícia + um evento é uma história.
6. **TS/Bun primeiro, o caminho mais rápido.** Heurísticas, regex e SQL antes de ML. Python só quando for genuinamente mais rápido para o resultado.

---

## Pilares

- **P0** — Espinha dorsal temporal & poder político ("quem governava")
- **P1** — Fontes de dados (expansão massiva)
- **P2** — Detetores de indícios de corrupção
- **P3** — Inteligência de notícias
- **P4** — Catástrofes, risco & ambiente
- **P5** — Grafo & interligações ("ligar tudo")
- **P6** — Histórico nacional & catálogo de casos
- **P7** — UX, visualização & narrativa ("ver tudo")
- **P8** — Plataforma, qualidade, proveniência & ética

---

## P0 — Espinha dorsal temporal & poder político

> A peça que liga tudo. "Quem estava a governar quando isto aconteceu?"

1. Migration `power`: tabela `governments` (número, designação, início, fim, PM, partidos da coligação).
2. Tabela `office_holders` (pessoa, cargo, organismo, início, fim, partido, fonte).
3. Tabela `politicians` (pessoa singular: nome canónico, aliases, data nasc., partido principal, wikidata_id).
4. Tabela `parties` (sigla, nome, fundação, espetro, cor).
5. Tabela `elections` (tipo: legislativas/autárquicas/presidenciais/europeias, data, resultados jsonb).
6. Tabela `mandates` (autarcas: município, nome, partido, início, fim).
7. Seed: 24 Governos Constitucionais (1976→hoje) com PM, partidos e datas.
8. Seed: Presidentes da República (1976→hoje).
9. Seed: ministros das Finanças e das Obras Públicas/Infraestruturas por governo (carteiras de maior contratação).
10. Seed: presidentes de câmara das 20 maiores cidades (mandatos recentes).
11. Serviço `whoGoverned(date)`: devolve governo + PM + presidente + (opcional) autarca por município.
12. Endpoint `GET /power/at?date=` — contexto político de uma data.
13. Endpoint `GET /power/governments` — lista de governos com agregados de contratação no mandato.
14. Coluna derivada/junção: associar cada contrato ao governo vigente na `signing_date`.
15. Agregação: gasto público total e por tipo de procedimento, por governo.
16. Agregação: nº de indícios (signals) por governo / por mandato autárquico.
17. Agregação: eventos (catástrofes) por governo, com resposta orçamental associada.
18. "Régua do poder": componente que, dado um intervalo, mostra a faixa de quem governava.
19. Resolver coligação de governo (ex. PSD/CDS, PS) e refletir no espetro político.
20. Linha do tempo unificada `GET /timeline?from=&to=&types=`: funde governos, contratos-marco, sinais, eventos e notícias num só fluxo ordenado.
21. Densidade temporal: contagem de itens por mês/ano para mini-mapa de navegação.
22. Marcadores de eleições e mudanças de governo na timeline.
23. Ligar `politicians` ↔ `entities`/`contracts` por heurística de nome (base para "revolving door").
24. Permalink de estado temporal (`?from=&to=&focus=`) para partilhar uma vista.
25. Cache da timeline e de `whoGoverned` (estende `cache.ts`).
26. Testes: `whoGoverned` em datas-fronteira (dia da posse, dia da demissão).
27. Atribuição de responsabilidade política a um indício é **contextual, não causal** (nota explícita na UI).

## P1 — Fontes de dados (expansão massiva)

> Cada sub-item segue o padrão de conector. Marcar maturidade. Começar pelas `[aberta]`.

**Contratação & finanças públicas**
28. dados.gov.pt — contratos por ano em falta / anos anteriores a 2012 quando existam `[aberta]`.
29. Portal BASE via token IMPIC — detalhe que o XLSX não traz (concorrentes, peças) `[token]`.
30. Tribunal de Contas — relatórios de auditoria (lista + PDF) `[scraping]`.
31. Tribunal de Contas — vistos e recusas de visto `[scraping]`.
32. DGO — execução orçamental mensal do Estado `[aberta/verificar]`.
33. Orçamento de Estado — mapas por programa/ministério (por ano) `[aberta]`.
34. PRR — beneficiários e medidas (recuperarportugal.gov.pt) `[aberta/verificar]`.
35. Portugal 2020 / 2030 — lista de operações e beneficiários `[aberta]`.
36. Fundos europeus — Financial Transparency System (CE) para beneficiários PT `[aberta]`.
37. eSPap / compras centralizadas do Estado `[verificar]`.
38. Despesa de saúde — SNS (já parcial) alargar a todos os anos `[aberta]`.
39. Autarquias — portais de transparência municipal (amostra das maiores) `[scraping]`.

**Entidades, empresas & beneficiários**
40. RCBE — Registo Central do Beneficiário Efetivo (quem está por trás das empresas) `[token/verificar]`.
41. Portal Justiça / publicações.mj.pt — atos societários (constituições, alterações, dissoluções) `[scraping]`.
42. Insolvências e PER (Citius) `[scraping]`.
43. Empresas: NIF → data de constituição, CAE, capital social, sede `[verificar]`.
44. Mapear administradores/sócios ↔ empresas (rede societária) `[verificar]`.
45. Detetar morada partilhada entre empresas concorrentes.

**Poder político & transparência**
46. Entidade para a Transparência — declarações únicas (rendimentos, património, interesses) `[verificar]`.
47. Tribunal Constitucional / ECFP — contas e financiamento de partidos e campanhas `[scraping]`.
48. Assembleia da República — deputados, grupos, comissões `[aberta]`.
49. AR — registo de interesses dos deputados `[aberta/scraping]`.
50. AR — iniciativas legislativas e votações nominais `[aberta]`.
51. AR — presenças e faltas `[aberta]`.
52. Governo — composição (membros, tutelas) por governo `[aberta]`.
53. Governo — agenda pública dos membros (pegada de lobby) `[scraping]`.
54. Diário da República (DRE) — nomeações e exonerações `[aberta]`.
55. DRE — legislação (leis, decretos-lei, portarias) com indexação por tema `[aberta]`.
56. DRE — contratos e concursos publicados em 2.ª série `[aberta]`.

**Justiça & integridade**
57. DGSI — acórdãos dos tribunais superiores (STJ, TR, STA, TC) `[scraping]`.
58. Filtrar acórdãos por crimes de corrupção/peculato/prevaricação/tráfico de influência.
59. Ministério Público / DCIAP — comunicados de operações e acusações `[scraping]`.
60. Polícia Judiciária — comunicados de detenções/buscas `[scraping]`.
61. MENAC (Mecanismo Nacional Anticorrupção) — recomendações e dados `[verificar]`.
62. TransparencyIndex / fontes internacionais (CPI) para contexto comparativo `[aberta]`.

**Socioeconómico & território**
63. INE — indicadores por município/NUTS (substituir seed por dados reais) `[aberta]`.
64. PORDATA — séries históricas socioeconómicas `[verificar]`.
65. Censos — população por município/freguesia (séries) `[aberta]`.
66. Geometrias administrativas (CAOP): distritos, concelhos, freguesias (GeoJSON) `[aberta]`.
67. Geocodificação de entidades/contratos por local de execução.

68. Registo de cada fonte numa tabela `sources_catalog` (nome, maturidade, último sucesso, cadência).
69. Página/endpoint "Fontes" que mostra estado de saúde de cada conector.
70. Normalizador comum de NIF/nome de entidade partilhado entre todas as fontes.
71. Deduplicação de entidades entre fontes (mesma empresa, nomes diferentes).
72. Backfill histórico controlado (ingestão por ano, idempotente).
73. Proveniência por registo: `source_url`, `retrieved_at`, `source_hash`.

## P2 — Detetores de indícios de corrupção

> Estender `signals.ts`. Novos detetores em `signals-extra.ts` para isolamento.

74. Empresa recém-criada a ganhar contrato avultado (idade da empresa < N meses vs valor).
75. Concorrente único / ausência de concorrência em concurso público.
76. Prazo anormalmente curto entre publicação do anúncio e adjudicação.
77. Reincidência: entidade/empresa presente em vários tipos de sinal (índice de recorrência).
78. Aditamentos sucessivos que elevam o valor muito acima do contratual (já há derrapagem — somar aditamentos múltiplos).
79. Adjudicação no limiar + aditamento logo depois (contornar limite).
80. Empresa com sede em offshore / país de risco a contratar com o Estado.
81. Mesmo administrador em empresas que concorrem ao mesmo concurso (conluio).
82. Morada/contacto partilhados entre adjudicatário e concorrentes.
83. Picos de adjudicação imediatamente antes de eleições.
84. Adjudicatário que é também doador de campanha do partido no poder.
85. "Revolving door": titular de cargo público → administrador de empresa beneficiária.
86. Concentração geográfica anómala (uma empresa domina um concelho).
87. CPV trocado/genérico para mascarar o objeto.
88. Contratos de emergência repetidos pela mesma autoridade (uso abusivo de urgência).
89. Fornecedor de um organismo que muda de nome mas mantém NIF (rebranding).
90. Crescimento súbito de faturação pública de uma empresa (curva anómala).
91. Índice de risco composto por entidade (0-100) agregando todos os sinais.
92. Índice de risco por organismo adjudicante.
93. Índice de risco por governo/mandato (contexto P0).
94. Explicabilidade: cada sinal lista os contratos e a regra exata que disparou.
95. Falsos-positivos conhecidos: lista de exclusão curada (ex. grandes hospitais).
96. Severidade calibrada e documentada por detetor.
97. Endpoint `GET /signals/entity/:id` — todos os sinais de uma entidade.
98. Testes por detetor com fixtures realistas.

## P3 — Inteligência de notícias

99. Migration `news` (id, fonte, título, url, publicado_em, autor, corpo, raw).
100. Agregador multi-RSS: Público, Expresso, Observador, DN, JN, CM, RTP, SIC, TSF, Sábado, Eco, Sapo `[aberta]`.
101. Conector por feed isolado e tolerante a falhas (uma fonte em baixo não derruba as outras).
102. Deduplicação de notícias (mesma história em vários media).
103. Classificação por tema (regras/keywords): corrupção, justiça, incêndios, sismos, cheias, política, economia.
104. Marcação de eventos críticos: detenção, busca, acusação, condenação, demissão.
105. Extração de entidades por dicionário (políticos, empresas, organismos conhecidos).
106. Ligação notícia ↔ entidade/contrato (quando menciona nome/NIF conhecido).
107. Ligação notícia ↔ evento (catástrofe) por proximidade temporal e geográfica.
108. Agrupamento em "casos" (cluster de notícias do mesmo tema/entidades ao longo do tempo).
109. Linha do tempo de um caso (do primeiro indício à decisão judicial).
110. Sentimento/tom simples (factual vs alegação) — heurístico.
111. Endpoint `GET /news?theme=&from=&entity=`.
112. Endpoint `GET /news/cases` — casos detetados com cronologia.
113. Alertas: nova notícia que liga uma entidade já sinalizada.
114. Mapa de calor mediático (que temas dominam em cada período).
115. (Fase posterior, Python) NER e classificação por modelo se as heurísticas não chegarem.

## P4 — Catástrofes, risco & ambiente

116. Migration: `occurred_at` histórico nos eventos + índice por (tipo, região, ano).
117. Seed de catástrofes históricas marcantes: terramoto de Lisboa 1755.
118. Seed: sismos relevantes (1909 Benavente, 1969 Cabo S. Vicente, Açores 1980/1998).
119. Seed: grandes incêndios (2003, 2005, 2017 Pedrógão/Outubro), com vítimas e área ardida.
120. Seed: cheias históricas (1967 Lisboa, etc.) e temporais marcantes.
121. Histórico sísmico — catálogo IPMA/IGN para série longa `[verificar]`.
122. Histórico de área ardida — ICNF (por ano e concelho) `[aberta/verificar]`.
123. Causas de incêndios e investigação (ICNF/GNR/PJ) — estatística de origem `[verificar]`.
124. "Incendiários": estatística de detenções/causas por dolo, por ano e região (dados oficiais agregados).
125. Risco de incêndio (perigosidade) por concelho — ICNF `[verificar]`.
126. Risco diário (IPMA/proteção civil) para a vista em tempo real `[aberta]`.
127. Seca e armazenamento de albufeiras — SNIRH/APA `[aberta/verificar]`.
128. Qualidade do ar — APA `[aberta]`.
129. Avisos meteorológicos IPMA (laranja/vermelho) histórico e atual `[aberta]`.
130. Mapa de calor por concelho: incêndios (área ardida, nº ocorrências).
131. Mapa de calor por concelho: sismos (frequência, magnitude máx.).
132. Mapa de calor por concelho: cheias/inundações.
133. Agregação `GET /hazards/by-municipality?type=&from=&to=`.
134. Ranking "onde há mais" por tipo de evento e período.
135. Sazonalidade: distribuição mensal de incêndios/cheias.
136. Tendência plurianual por tipo (sobe/desce).
137. Previsão simples de risco de incêndio por concelho (sazonal + tendência).
138. Previsão de ocorrências (extrapolação) — claramente marcada EXPERIMENTAL.
139. **Cruzamento-chave:** contratos de emergência/reconstrução após cada catástrofe (gasto associado).
140. Custo público de resposta a catástrofes por evento/ano.
141. Detetar sobre-contratação na sequência de uma catástrofe (oportunismo).
142. Quem governava durante cada grande catástrofe (liga a P0).
143. Ficha de evento histórico (contexto, números, fontes, consequências).
144. Endpoint `GET /hazards/historic` — catálogo histórico navegável.

## P5 — Grafo & interligações

145. Grafo unificado: nós pessoa, empresa, organismo, partido, caso, evento.
146. Arestas tipadas: adjudica, governa, administra, doa, menciona, responde-a, condenado-por.
147. Perfil de entidade (empresa/organismo): timeline própria + sinais + notícias + contratos.
148. Perfil de político: cargos (P0), contratos ligados, casos, declarações.
149. "Como se liga A a B": caminho mais curto no grafo entre dois nós.
150. Vizinhança de risco: entidades a N saltos de uma entidade sinalizada.
151. Comunidades/clusters no grafo (estende coalitions a multi-tipo).
152. Centralidade: quem são os "hubs" de poder/contratação.
153. Filtro do grafo por período (só arestas ativas no intervalo).
154. Filtro por tipo de nó/aresta.
155. Exportar sub-grafo (JSON) de uma investigação.
156. Endpoint `GET /graph/entity/:id/ego?depth=`.
157. Endpoint `GET /graph/path?from=&to=`.
158. Marcação visual de nós sinalizados e do seu peso de risco.

## P6 — Histórico nacional & catálogo de casos

159. Tabela `cases` (nome, resumo, período, estado judicial, entidades, fontes).
160. Catálogo curado de casos marcantes: BPN, BES/GES, Face Oculta, Freeport, Marquês, Tecnoforma, Tutti Frutti, Vórtex, Influencer, etc.
161. Ligar cada caso a entidades, políticos e contratos relevantes (quando existam nos dados).
162. "Quem governava" automático por caso (datas → P0).
163. Cronologia nacional: eventos políticos marcantes (25 Abril, adesão CEE 1986, troika 2011, etc.).
164. Resultados eleitorais por ano (legislativas) — para contexto.
165. Linha do tempo "século XVIII→hoje" com camadas selecionáveis.
166. Estado de cada caso (arquivado, em julgamento, condenação, absolvição) com fonte.
167. Ligar casos ↔ notícias (P3) e ↔ acórdãos (P1/justiça).
168. Ficha de caso navegável (página dedicada).
169. Métrica: tempo entre indício e decisão judicial (lentidão do sistema).
170. Mapa de casos por região/organismo.

## P7 — UX, visualização & narrativa

171. **Máquina do Tempo** (página `/historico`): slider de período + camadas (poder, contratos, sinais, eventos, notícias).
172. Painel de contexto: "Em [ano], governava [X]; aconteceu [Y]; gastou-se [Z]".
173. Mapa coroplético nacional por concelho (escolher métrica: gasto, sinais, incêndios, sismos).
174. Alternância de métrica no mapa com legenda dinâmica.
175. "Scrubbing" temporal: arrastar no tempo e ver o mapa/grafo animar.
176. Pesquisa global (entidades, pessoas, casos, contratos, notícias) numa só barra.
177. Resultados de pesquisa unificados e tipados.
178. Ficha de entidade rica (já em P5) com separadores.
179. Ficha de político rica.
180. Ficha de caso rica.
181. Storytelling: modo "história" que percorre um caso passo a passo.
182. Comparador: dois governos/períodos lado a lado.
183. "Top" dinâmicos: maiores contratos, maiores derrapagens, mais sinais, mais área ardida.
184. Filtros avançados transversais (período, região, tema, severidade).
185. Exportar qualquer vista (CSV/JSON) e permalink.
186. Modo escuro / claro coerente (já há base escura).
187. Acessibilidade: contraste, navegação por teclado, legendas.
188. Estados vazios e de carregamento informativos.
189. "O que isto significa": tooltips que explicam cada índice/heurística.
190. Página inicial reformulada como "estado da nação" (resumo vivo).
191. Indicador de frescura dos dados (quando foi a última ingestão por fonte).
192. Partilha social com cartão de pré-visualização (OG image) por ficha.

## P8 — Plataforma, qualidade, proveniência & ética

193. Tabela/registo de proveniência transversal (fonte, url, hash, data) para auditoria.
194. Painel "Fontes & Saúde": estado, última corrida, contagens, erros.
195. Scheduler robusto: retries, backoff, jitter, dedupe de corridas.
196. Cache com TTL por tipo de consulta (estende `cache.ts`).
197. Rate-limiting e cortesia (User-Agent, respeito por robots) nos scrapers.
198. Idempotência de toda a ingestão (upsert por chave estável).
199. Migrations versionadas e ordenadas (evitar colisões de numeração).
200. Testes de integração por conector (fixtures gravadas).
201. Observabilidade: logs estruturados + métricas de ingestão.
202. Dashboard de `ingestion_runs` na web.
203. Documentação de cada fonte (como obter, formato, limites legais).
204. **Ética/RGPD:** distinguir figuras públicas (cargo) de privadas; minimizar dados pessoais sensíveis.
205. Disclaimer permanente "indício, não veredicto" + metodologia pública.
206. Direito de resposta/correção (processo documentado).
207. Licenças de dados respeitadas e citadas por fonte.
208. Snapshots/versionamento de datasets para reprodutibilidade.
209. Configuração por `.env` de tokens (IMPIC, etc.) sem segredos no repo.
210. Script único `ingest:all` que corre todas as fontes maduras.
211. Seeds reproduzíveis e versionados (poder, casos, eventos históricos).
212. CI: correr testes em cada push.

---

## ORDEM DE EXECUÇÃO (Fases)

A ordem maximiza valor cedo e desbloqueia o resto. A **Fase 1** corre **em paralelo** (tarefas em ficheiros disjuntos).

### Fase 1 — A espinha dorsal + provas de valor (paralelizável já)
- **P0 fundação** (1-13, 18-22, 26): poder político + `whoGoverned` + timeline.
- **P2 novos detetores** (74-77, 90-94, 97): em `signals-extra.ts`.
- **P3 notícias** (99-108, 111-112): multi-RSS + classificação + casos.
- **P4 histórico + mapas de calor** (116-120, 130-134, 139, 142-144): seeds 1755+ e "onde há mais".
- **P7 Máquina do Tempo** (171-173, 183, 190-191): a página que mostra tudo.
- **P8 base** (193, 199, 209): proveniência mínima + numeração de migrations + env.

### Fase 2 — Mais fontes e profundidade
- P1 fontes `[aberta]` (DRE, AR, INE, CAOP, PRR, PT2020, financiamento de partidos).
- P5 grafo unificado + perfis (145-150, 156-158).
- P6 catálogo de casos (159-168).
- P4 risco/previsão (125-138).

### Fase 3 — Fontes difíceis (scraping/token) e cruzamentos finos
- P1 justiça (DGSI, MP, PJ), Tribunal de Contas, RCBE, declarações.
- P2 detetores que dependem de societária/financiamento (80-85).
- P5 caminhos/centralidade/comunidades (151-155).

### Fase 4 — Polimento, ML e escala
- P3/P4 Python (NER, modelos) se necessário.
- P7 narrativa avançada, comparadores, storytelling, OG cards.
- P8 CI, observabilidade, dashboards, reprodutibilidade.

---

## Execução paralela da Fase 1

Para correr agentes em paralelo sem colisões, primeiro fixa-se a **fundação** (numeração de migrations + tipos base), depois cada agente trabalha num conjunto de ficheiros disjunto:

| Agente | Pilar | Ficheiros (disjuntos) |
|---|---|---|
| A | P0 poder | `migrations/006_power.sql`, `src/domain/power.ts`, `src/analysis/power.ts`, `scripts/seed-power.ts`, `src/routes/power.ts` |
| B | P2 detetores | `src/analysis/signals-extra.ts`, `src/routes/signals.ts` (secção nova), testes |
| C | P3 notícias | `migrations/007_news.sql`, `src/realtime/sources/news.ts`, `src/analysis/news.ts`, `src/routes/news.ts` |
| D | P4 catástrofes | `migrations/008_hazards.sql`, `scripts/seed-historic-events.ts`, `src/analysis/hazards.ts`, `src/routes/hazards.ts` |
| E | P7 web | `apps/web/src/pages/HistoricoPage.tsx`, componentes próprios, registo de rota |

Integração: registar rotas em `app.ts`, registar fontes em `registry.ts`, correr migrations, testar, commit.
