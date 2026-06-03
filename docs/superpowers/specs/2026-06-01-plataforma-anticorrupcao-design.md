# Plataforma de Análise de Dados Públicos & Anti-Corrupção (Portugal) — Desenho

**Data:** 2026-06-01
**Estado:** Desenho aprovado (visão global). A detalhar implementação da Fase 0.
**Tipo:** Documento de desenho / master plan (decompõe-se em sub-projetos; cada fase terá o seu próprio spec + plano).

---

## 1. Contexto e objetivo

Plataforma para **cruzar dados públicos portugueses e detetar indícios de corrupção** envolvendo empresas, entidades públicas e titulares de cargos públicos — no espírito das ferramentas de jornalismo de investigação (ex.: Aleph da OCCRP, Linkurious, ICIJ).

Numa segunda frente, analisar **comportamento agregado da sociedade** (tensão, conflito, dinâmica de grupos políticos) a partir de fontes públicas.

O autor desenvolve **sozinho**, em fase de **exploração** (validar se vale a pena e o que é preciso). Por isso o princípio central é: **construir uma fatia de cada vez**, cada uma entregando algo utilizável.

### A reformulação técnica chave
"Encontrar corrupção" **não** é processar streams de redes sociais em tempo real. É **cruzar registos públicos para revelar relações escondidas e padrões suspeitos**. O coração do sistema é um **grafo de conhecimento** (entidades + relações) com **deteção de anomalias** por cima.

---

## 2. Âmbito e princípios

### O que é (alvos legítimos)
- Empresas, entidades públicas e titulares de cargos públicos **na sua função pública**.
- Dados **públicos e abertos** (contratação, registo comercial, gazeta oficial, etc.).

### O que NÃO é (linha vermelha)
- Vigilância de indivíduos privados, reconhecimento facial de pessoas comuns, dossiers para perseguir/assediar.

### Guardrails (requisitos, não opcionais)
- **"Pistas, não veredictos":** todos os módulos de deteção produzem *hipóteses/leads ranqueados para verificação humana* — nunca acusações ou rótulos de culpa.
- **"Multidões, não indivíduos":** análise comportamental/preditiva opera só ao nível **agregado** (região, tema, grupo). Nada de previsão sobre indivíduos.
- **Base legal:** RGPD art. 85.º (fins jornalísticos/interesse público), AI Act, e o facto de os dados-alvo serem abertos e relativos a função pública. Tratado como requisito de arquitetura (o que se guarda, durante quanto tempo).
- **Dados históricos de violência:** usados só para correlação agregada; são enviesados e esparsos — nunca para apontar a indivíduos.

---

## 3. Decisões principais

### 3.1 Construir lean de raiz (com Aleph como acelerador futuro)
Construir um núcleo próprio e leve. O valor único está na **análise de dados estruturados de contratação** (red flags), que o Aleph não faz bem. Quando se chegar à fase de documentos/pesquisa full-text (Fase 4), **integrar o Aleph** em vez de reinventar.

### 3.2 Stack
- **Espinha (ingestão, API, frontend): Bun + TypeScript.** Uma só linguagem ponta-a-ponta.
- **Base de dados: PostgreSQL.** Suficiente para milhões de registos; full-text e (mais tarde) PostGIS para geo. Grafo começa em SQL recursivo; evolui para Neo4j/Memgraph só se for necessário.
- **Python só mais tarde**, e só para módulos de ML/análise (Fase 4 / Track B), como **serviço à parte** que a espinha invoca. Razão: o ecossistema de resolução de entidades, NLP e ML vive em Python (`splink`/`dedupe`, `spaCy`/transformers, `scikit-learn`, `networkx`).
- **A Fase 0 não usa Python.**

**Porque não C/C# nem "processar em JS puro":** a interface é sempre web (site), logo TS é inevitável; o gargalo é a BD + I/O, não a velocidade do runtime, por isso a rapidez do Bun não muda o essencial; e o trabalho pesado de dados corre em bibliotecas vetorizadas (C/Rust por baixo), não em loops da linguagem. C# acrescentaria uma terceira linguagem sem ganho.

---

## 4. Arquitetura (camadas)

O sistema tem sempre esta forma — um **pipeline de dados + grafo de conhecimento + dashboards**:

1. **Ingestão** — um "conector" por fonte (BASE.gov.pt, registo comercial, DRE, GDELT...). Jobs agendados. Guarda o dado bruto tal-e-qual (camada *bronze*).
2. **Normalização + Resolução de Entidades** — limpar, padronizar e responder *"esta empresa/pessoa é a mesma daquele registo?"* (NIF/NIPC como chave forte; fuzzy matching para nomes). Produz entidades canónicas.
3. **Armazenamento** — PostgreSQL (registos + consultas pesadas); object storage (PDFs); índice full-text; grafo de relações.
4. **Motor de deteção** — red flags: regras + estatística (+ ML mais tarde). Marca padrões e atribui scores → leads.
5. **API** — consultas, páginas de entidade, travessias do grafo, pesquisa, alertas.
6. **Frontend (o "site")** — dashboards, visualização de grafo, gráficos.

### Entidades canónicas (modelo de domínio, alto nível)
- `Pessoa` (titular de cargo público / administrador) — chave: NIF
- `Empresa` — chave: NIPC
- `EntidadePublica` (adjudicante)
- `Contrato` (liga adjudicante ↔ adjudicatário)
- `Cargo` / `Nomeacao` (liga Pessoa ↔ EntidadePublica no tempo)
- Relações: `é_dono_de`, `administra`, `adjudicou`, `ocupa_cargo`, `relacionado_com`

---

## 5. Roadmap — dois tracks sobre a mesma fundação

### Track A — Núcleo / Accountability
- **Fase 0 — Fundação (1 fonte, fatia vertical):** BASE.gov.pt → Postgres → página web de pesquisa de contratos. Prova a stack ponta-a-ponta. *Sem grafo, sem ML.* ← **começamos aqui**
- **Fase 1 — Entidades + grafo básico:** ligar contratos ↔ empresas (NIPC) ↔ entidades adjudicantes; primeira visualização de relações.
- **Fase 2 — Motor de red flags (regras):** ajustes diretos repetidos, contratos "fatiados" (split abaixo de limites), empresas recém-criadas a ganhar, concentração de fornecedores. Dashboard de alertas.
- **Fase 3 — Mais fontes:** registo comercial / beneficiários efetivos (donos), DRE / nomeações. Grafo ganha profundidade (dono de empresa = titular de cargo público?).
- **Fase 4 — NLP / notícias / documentos:** texto, ligação de nomes, pesquisa full-text (integrar Aleph). Aqui entra OCR de PDFs digitalizados.
- **Fase 5 — Escala + ML + segurança:** scoring por ML, performance, multi-utilizador / controlo de acessos.

### Track B — Análise da Sociedade (depende da fundação)
- **B1 — Ingestão de eventos/sentimento:** GDELT (eventos/tom de notícias globais, ~15 min), ACLED (conflito/violência política), INE/Pordata/Eurostat (drivers socioeconómicos).
- **B2 — Índice de Tensão Social:** sinal agregado por região/tema (tom de notícias + stress económico + frequência de protestos). Série temporal + mapa.
- **B3 — Modelo de coligações ocultas ("máfia"):** deteção de redes encobertas — análise de rede comportamental sobre o grafo (quem vota/beneficia/defende em conjunto, co-ocorrências temporais) → ranking de leads. (Inspiração conceptual: jogo da Máfia/Werewolf de Dmitry Davidoff — papéis ocultos inferidos do comportamento.)
- **B4 — Previsão de tensão (agregada, experimental):** forecast a nível regional, claramente marcado como probabilístico. Horizonte de investigação (ref.: ViEWS, Uppsala). Não é promessa.

### Níveis de dificuldade (honestidade)
- Fase 0–2: alcançável a solo. **Ponto de partida.**
- B1–B2: médio; real com GDELT/INE.
- B3: difícil mas dependente do grafo já existir.
- Fase 5 / B4: fronteira de investigação; tratar como experimental.

---

## 5.1 Catálogo de fontes públicas (pluggable — crescer sempre)

Princípio do projeto: **quanto mais fontes, melhor.** A camada de ingestão é desenhada como *plugins* (um conector por fonte, interface comum), para somar fontes sem mexer no resto. Catálogo-alvo (não exaustivo; expandir continuamente):

**Contratação pública & despesa**
- **BASE.gov.pt** — contratos públicos PT (fonte da Fase 0)
- **TED** (Tenders Electronic Daily) — concursos públicos UE acima de limites
- **dados.gov.pt** — portal de dados abertos PT (agregador)
- **DGO / Portal da Transparência** — orçamento e despesa do Estado
- **Tribunal de Contas** — auditorias, relatórios, visto prévio

**Empresas & propriedade (beneficial ownership)**
- **Registo Comercial / publicacoes.mj.pt** — atos societários, administradores
- **RCBE** — Registo Central do Beneficiário Efetivo
- **VIES** — validação de NIF/IVA na UE
- **GLEIF** — Legal Entity Identifier (global)
- **OpenCorporates** — agregador internacional de empresas
- **Citius** — insolvências, processos

**Cargos públicos & política**
- **Diário da República (DRE)** — legislação, nomeações
- **Parlamento (parlamento.pt)** — deputados, votações, registo de interesses
- **Entidade para a Transparência / Tribunal Constitucional** — declarações de património e interesses
- **CNE** — resultados eleitorais
- **Autarquias / atas de câmaras municipais** — deliberações locais

**Justiça & risco**
- **dgsi.pt** — jurisprudência (decisões judiciais)
- **Listas de sanções** UE / ONU / OFAC
- **Listas PEP** (Politically Exposed Persons)

**Sociedade & eventos (Track B)**
- **GDELT** — eventos e tom emocional de notícias globais (~15 min)
- **ACLED** — eventos de conflito e violência política
- **INE / Pordata / Eurostat / Banco de Portugal** — indicadores socioeconómicos
- **Notícias / RSS / agregadores de media PT**
- **Google Trends** — atenção pública por tema
- **Contas públicas/oficiais** em redes sociais (com respeito por ToS e guardrails)

**Geo**
- **CAOP** (limites administrativos PT), **OpenStreetMap**

> Cada conector regista a sua proveniência e carimbo temporal (camada bronze), para auditoria e reprodutibilidade.

---

## 6. Fase 0 em detalhe (a primeira fatia)

**Objetivo:** provar a stack ponta-a-ponta com **uma** fonte real, sem complexidade prematura.

**Fonte:** contratação pública (BASE.gov.pt / dados.gov.pt). *Primeira tarefa:* confirmar o método de acesso (API vs. download de CSV/bulk) e a estrutura dos dados.

**Componentes:**
1. **Conector de ingestão (Bun/TS):** descarrega contratos, guarda o bruto, carrega de forma idempotente.
2. **Schema Postgres:** tabela de contratos com campos-chave — id, data, adjudicante (entidade pública), adjudicatário (empresa + NIPC), valor, tipo de procedimento (ajuste direto / concurso público / etc.), objeto/descrição, CPV.
3. **API (Bun/TS):** endpoints de pesquisa/listagem/filtro (por adjudicante, por fornecedor, por valor, por tipo de procedimento, por intervalo de datas) + detalhe de contrato.
4. **Frontend (React/TS):** página de pesquisa com filtros + tabela + página de detalhe + um gráfico simples (ex.: total por tipo de procedimento).

**Critério de sucesso:** conseguir, no browser e sobre dados reais carregados, responder a algo como *"todos os ajustes diretos da Câmara X acima de 50 000 € em 2024"*.

**Fora de âmbito da Fase 0:** grafo, resolução de entidades, red flags, ML, multi-utilizador, Python.

---

## 7. O que ficou deliberadamente de fora (YAGNI)
- **Análise de imagem/vídeo:** irrelevante para corrupção em dados públicos. Única necessidade futura realista = OCR de PDFs (Fase 4).
- **Microserviços, Kubernetes, Neo4j, ML:** nada disto na fundação. Introduzir só quando um problema concreto o exigir.
- **Multi-utilizador / autenticação a sério:** Fase 5.

---

## 8. Riscos principais
- **Scope creep** (o maior): a ambição "Palantir" mata o projeto se se tentar tudo de uma vez. Mitigação: fases, e o gate "a fundação primeiro".
- **Qualidade/acesso dos dados públicos:** APIs instáveis, formatos sujos, NIPCs em falta. Mitigação: camada bronze (guardar bruto) + resolução de entidades isolada na Fase 1.
- **Risco legal/reputacional:** outputs interpretados como acusações. Mitigação: guardrail "pistas, não veredictos" embebido no produto (linguagem, UI, scores como probabilidade de *merecer investigação*).
- **Manutenção a solo:** muitos conectores = muita manutenção. Mitigação: poucos conectores de alto valor primeiro.

---

## 9. Próximos passos
1. Aprovação deste documento pelo autor.
2. `writing-plans` → plano de implementação **detalhado da Fase 0**.
3. Execução da Fase 0 (sequencial; paralelismo de agentes fica para fases com módulos independentes — Fase 2/3, Track B).
