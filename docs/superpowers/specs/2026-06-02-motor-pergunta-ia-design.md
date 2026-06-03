# Motor "Pergunta aos Dados" + Lente Política — Design

**Data:** 2026-06-02
**Estado:** aprovado em brainstorming, a aguardar revisão do spec
**Âmbito desta v1:** o motor de IA pergunta→painel + a primeira capacidade política nativa.

---

## 1. Contexto e objetivo

A plataforma Mountain já tem um backend rico (2,1M contratos, ~25 rotas, deteção de
sinais, coligações, grafo, poder político, parlamento, jurisprudência, auditorias).
Falta-lhe uma **camada de IA conversacional** que deixe qualquer pessoa fazer uma
pergunta em linguagem natural — *"que anéis de fornecedores cresceram sob o governo
de X?"*, *"gasto em saúde por governo"* — e receber uma resposta **com visualização e
fontes verificáveis**, sem ter de saber que endpoint chamar.

O objetivo é um **"analista" automático** por cima do backend existente: interpreta a
pergunta, escolhe a análise certa, executa-a sobre os dados reais, e devolve um
mini-relatório (narrativa + gráfico + fontes). Serve tanto perguntas sobre contratação
como sobre **política** (a "lente do jogo da máfia" aplicada ao poder).

### O que NÃO é
- Não é um chatbot de conversa aberta. É **pergunta → painel** (um pedido, uma resposta).
- Não inventa dados nem gera SQL livre. Só corre análises que existem em código.
- Não emite veredictos. Gera **pistas** com fontes — herda a cultura do código atual
  ("gera PISTAS, não veredictos").

---

## 2. Decisões fixadas (do brainstorming)

| Decisão | Escolha |
|---|---|
| Foco | Motor de IA **e** lente política, via arquitetura de capacidades plugáveis |
| Vertentes políticas | 4: portas giratórias, redes decisor↔beneficiário, social↔poder, coordenação parlamentar |
| Forma do produto | **Pergunta → painel** (narrativa + visualização + fontes) |
| Motor LLM | **Ollama-cloud**, atrás de interface trocável (protocolo OpenAI-compatible) |
| Abordagem do motor | **A — catálogo de capacidades**; a IA é router + narrador, **nunca** gera SQL |
| Execução | **D3** — cérebro em TS na API + fila assíncrona sobre o Redis que já existe |
| n8n | Fica para automações de fundo (ingestão, alertas), **fora** do caminho da pergunta |
| Faseamento | **v1** = motor + capacidades existentes + 1 capacidade política nativa |

---

## 3. Arquitetura

Quatro peças, **todas em TypeScript, na API** (cérebro em código, não no n8n):

1. **Registo de capacidades** — cada análise é uma `Capability`: `id`, `description`
   (linguagem natural, é o que o LLM lê), `params` (schema zod), `run(params)` que
   devolve `{ summary, sources, viz, notes }`. As existentes são "embrulhadas"; as
   políticas entram como novas.
2. **Planner (LLM)** — lê a pergunta + o catálogo → devolve um `Plan` em JSON validado:
   **uma** capacidade + parâmetros, ou `unanswerable`. (Planeamento multi-capacidade =
   v2; ver §6.)
3. **Executor (TS)** — corre a capacidade do plano contra o Postgres (índices, mat
   views, cache), junta `summary` + `sources` + `viz`. Determinístico e testável.
4. **Narrador (LLM)** — recebe **só o `summary`** já calculado → escreve a narrativa
   curta e confirma o tipo de visualização. Instruído a citar números **exatos** e a
   **nunca** inventar.

### Fluxo de uma pergunta (assíncrono)

```
"gasto em saúde por governo"
   │
   ▼
POST /ask ─► cria ask_job (pending) ─► JobQueue (Redis) ─► Worker (Bun)
   │                                                          │
   ▼                                            ┌─────────────┤
{ jobId }                                       ▼             │
   │                                1. PLANNER (Ollama)       │  pergunta + catálogo
   │                                       ▼                  │  → Plan { capability, params }
   │                                2. EXECUTOR (TS)          │  Postgres+cache → summary+sources+viz
   │                                       ▼                  │
   │                                3. NARRADOR (Ollama)      │  summary → narrativa
   │                                       ▼                  │
   │                                grava AskResult (done) ◄──┘
   ▼
polling GET /ask/:id ─► PAINEL: narrativa + gráfico + 🔗 Fontes verificáveis
```

A fila garante: perguntas pesadas não prendem o browser, concorrência limitada, e
**rate-limit a um só sítio** para o Ollama-cloud.

---

## 4. Modelo de dados

### Tabela `ask_jobs` (migration 018) — fonte de verdade do estado + resultado

```sql
CREATE TABLE ask_jobs (
  id           text PRIMARY KEY,          -- uuid
  question     text NOT NULL,
  question_norm text NOT NULL,            -- normalizada (p/ cache de perguntas iguais)
  status       text NOT NULL,             -- 'pending'|'running'|'done'|'failed'
  plan         jsonb,                     -- Plan escolhido pelo planner
  result       jsonb,                     -- AskResult (narrativa+viz+sources+notes)
  error        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz
);
CREATE INDEX ask_jobs_norm_idx ON ask_jobs (question_norm, created_at DESC);
```

Persistir em Postgres (não só Redis) dá: auditabilidade, histórico ("perguntas
recentes"), e **cache de perguntas** — se `question_norm` foi respondida há < 1h,
devolve o resultado sem gastar LLM.

### Tipos centrais (`apps/api/src/ask/types.ts`)

```ts
interface Plan {
  capabilityId: string | null;        // null ⇒ unanswerable
  params: unknown;                     // validado pelo schema da capacidade
  unanswerableReason?: string;         // quando capabilityId é null
  confidence?: number;
}

interface Source {                     // sempre presente, é o que torna a resposta verificável
  kind: "contract" | "entity" | "government" | "initiative" | "signal";
  id: string;
  label: string;
  href?: string;                       // link p/ a página existente (ex: /contracts/:id)
  meta?: Record<string, unknown>;      // valor, data, etc.
}

interface VizSpec {
  kind: "timeline" | "bar" | "map" | "network" | "table" | "kpi";
  data: unknown;
  encoding?: Record<string, unknown>;  // eixos, série, etc.
}

interface CapabilityResult {
  summary: unknown;                    // PEQUENO — é tudo o que o narrador vê
  sources: Source[];
  viz: VizSpec;
  notes?: string[];                    // avisos ("pista, não veredicto"; "dados parciais")
}

interface AskResult extends CapabilityResult {
  question: string;
  narrative: string;                   // escrita pelo narrador a partir do summary
  capabilityId: string;
  unanswerable?: { reason: string };
}
```

---

## 5. Capacidades

### Interface (`apps/api/src/ask/capability.ts`)

```ts
interface Capability<P = any> {
  id: string;
  description: string;                 // p/ o planner escolher
  examples?: string[];                 // perguntas-exemplo (melhora o routing)
  params: z.ZodType<P>;                // valida os params extraídos pelo LLM
  run(params: P): Promise<CapabilityResult>;
}
```

### Catálogo v1 (`apps/api/src/ask/registry.ts`)

Embrulha o que **já existe** (cada uma adiciona `sources` + `viz`):

| `id` | Reusa | Exemplo de pergunta |
|---|---|---|
| `gasto_por_governo` | `power.listGovernments` + filtro CPV/setor | "gasto em saúde por governo" |
| `sinais` | `signals.getSignals` | "que sinais de fracionamento há em Braga?" |
| `coligacoes` | `coalitions.detectCoalitions` | "mostra anéis de empresas" |
| `risco_geografia` | `society.riskByGeography` | "distritos com mais risco" |
| `impacto_municipio` | `society.impactByMunicipality` | "concelhos sob mais tensão" |
| `quem_governava` | `power.whoGoverned` | "quem governava em 2017?" |
| `redes_decisor_beneficiario` | **NOVA** (§9) | "que anéis cresceram sob o governo de X?" |

Princípio: **cada capacidade encapsula o seu próprio cruzamento** (ex.: "redes por
governo" faz o join contratos×governo×coligações lá dentro, em SQL/TS testável). Assim
o planner só tem de escolher 1 capacidade + extrair params — a tarefa em que os modelos
open-weight são fiáveis.

---

## 6. O LLM trocável (`apps/api/src/ask/llm.ts`)

```ts
interface LlmClient {
  // Devolve JSON validado contra `schema` (usado pelo planner).
  complete<T>(opts: { system: string; user: string; schema: z.ZodType<T> }): Promise<T>;
  // Devolve texto livre (usado pelo narrador).
  narrate(opts: { system: string; user: string }): Promise<string>;
}
```

- Impl. default: `OllamaClient` falando o protocolo OpenAI-compatible
  (`OLLAMA_BASE_URL`, `OLLAMA_API_KEY`, `OLLAMA_MODEL`).
- Para os testes: `FakeLlm` determinístico (devolve planos/narrativas fixos). A
  interface trocável serve o produto **e** os testes.
- v1 favorece **single-capability routing**. O planeamento multi-capacidade
  (compor 2-3 capacidades + join genérico) fica para v2, quando o leque de perguntas
  exigir cruzamentos que nenhuma capacidade composta cobre.

---

## 7. Honestidade e anti-alucinação (transversal, não-negociável)

1. **Fontes sempre** — toda a resposta traz `sources[]` com os registos concretos,
   ligados às páginas existentes. Sem fontes, não há resposta.
2. **O narrador só vê `summary`** — números calculados pelo código. O prompt proíbe
   inventar e exige citar valores exatos.
3. **Verificação pós-narrativa** (barata) — checar que os números citados na narrativa
   existem no `summary`; se divergirem, marcar `notes: ["narrativa revista"]` e cair
   para uma narrativa-template a partir do `summary`. (v1 mínimo; reforça em v2.)
4. **Unanswerable é um resultado válido** — se o planner não encontra capacidade, o
   painel diz *"ainda não consigo responder a isto"* + sugere o que sabe responder.
   Nunca improvisa.
5. **Pista ≠ veredicto** — `notes` herda os avisos do código atual; o painel mostra-os.

---

## 8. A capacidade política nativa v1: `redes_decisor_beneficiario`

**Hipótese:** anéis de fornecedores que partilham os mesmos patronos públicos e cujo
peso cresce sob um governo/tutela — a "lente da máfia" aplicada ao poder.

**Lógica (reusa `coalitions.ts` com filtro temporal):**
1. Resolver o governo (por `id`, nome do PM, ou período) → janela `[start, end]`.
2. Correr a deteção de coligações **restrita a contratos nessa janela** (parametrizar
   `detectCoalitions` para aceitar `from`/`to` — hoje corre sobre tudo).
3. Por anel: valor adjudicado na janela, nº de contratos, sinais associados.
4. **Fontes:** os contratos concretos que compõem cada anel (id, autoridade, empresa,
   valor, data) → verificáveis.

- **viz:** `network` (o anel) ou `bar` (anéis por valor no mandato).
- **notes:** "anel = empresas que partilham patronos; PISTA de rede, não prova de conluio".

Pequeno trabalho de base: dar a `detectCoalitions` um filtro de janela temporal.

---

## 9. Tratamento de erros

| Situação | Comportamento |
|---|---|
| Ollama-cloud indisponível | job → `failed`; painel: "motor indisponível, tenta mais tarde" |
| Plano inválido / capacidade inexistente | validação zod; se nada cobre → `unanswerable` (não é erro) |
| Capacidade falha (erro de query) | captura; narra o que houver + `notes: ["dados parciais"]` |
| Timeout da pergunta | job → `failed` com razão; cap configurável (ex. 60s) |
| Rate-limit do Ollama | fila com concorrência limitada + retry/backoff |
| Pergunta vazia/enorme | rejeitada na rota (cap de tamanho) |

---

## 10. Testes (`bun test apps/api`, DB de teste isolada)

- **Capacidades** — isoladas, **sem LLM**: dado `params`, devolve `summary`/`sources`
  corretos. (O grosso do valor testa-se aqui, determinístico.)
- **Planner** — com `FakeLlm`: parsing/validação do `Plan`; perguntas conhecidas →
  capacidade esperada; pergunta fora do catálogo → `unanswerable`.
- **Executor** — com capacidades fake: corre o plano, agrega, recolhe fontes.
- **Narrador** — com `FakeLlm` + verificação anti-alucinação (números da narrativa ∈ summary).
- **Pipeline e2e** — `FakeLlm` determinístico: pergunta → AskResult completo.
- **Rota** — `POST /ask` cria job; `GET /ask/:id` faz polling até `done`.
- **`redes_decisor_beneficiario`** — sobre fixtures: janela de governo filtra os
  contratos certos; fontes batem com os contratos da janela.

---

## 11. Segurança e custo

- **Sem SQL gerado por LLM** — a abordagem A elimina a superfície de injeção.
- **Rate-limit por IP** nas rotas `/ask`; cap de tamanho da pergunta.
- **Dados públicos** — só OSINT agregado chega ao LLM (nunca 2,1M linhas; só o `summary`).
- **Cache de perguntas** (`question_norm`, TTL ~1h) corta custo e latência de repetições.
- **Concorrência limitada** na fila protege o Postgres e respeita os limites do Ollama.

---

## 12. Estrutura de ficheiros

```
apps/api/src/ask/
  types.ts            # Plan, Source, VizSpec, CapabilityResult, AskResult
  capability.ts       # interface Capability
  registry.ts         # catálogo (existentes embrulhadas + políticas)
  llm.ts              # LlmClient + OllamaClient + FakeLlm
  planner.ts          # pergunta + catálogo → Plan (JSON validado)
  executor.ts         # corre a capacidade, junta summary+sources+viz
  narrator.ts         # summary → narrativa + verificação anti-alucinação
  pipeline.ts         # planner → executor → narrador (o cérebro)
  queue.ts            # interface JobQueue + impl (ver §15)
  worker.ts           # consome a fila → pipeline → grava AskResult
  capabilities/
    contracts.ts  signals.ts  coalitions.ts  geography.ts  power.ts
    decisor-beneficiario.ts        # capacidade política v1
apps/api/src/routes/ask.ts          # POST /ask, GET /ask/:id, GET /ask/capabilities
apps/api/migrations/018_ask_jobs.sql
apps/web/src/pages/PerguntarPage.tsx # o painel (pergunta → resultado)
apps/web/src/components/
  AnswerPanel.tsx  VizRenderer.tsx  SourceList.tsx
```

Rotas finas (estilo `society.ts`); a lógica vive em `ask/`.

---

## 13. Faseamento

- **v1 (este spec):** motor completo + capacidades existentes embrulhadas +
  `redes_decisor_beneficiario` + painel `PerguntarPage`. Zero fontes novas.
  - *Stretch (não bloqueia a v1):* versões *lite* de portas giratórias / coautorias
    parlamentares, **apenas se** o esforço for trivial sobre os dados atuais.
- **v2:** fonte de **indicadores socioeconómicos** (INE/PORDATA) → capacidade
  `indicador_por_governo` (desemprego/inflação por mandato — o padrão "X por governo");
  planeamento multi-capacidade; streaming de progresso no painel.
- **v3:** fontes difíceis — **greves** (curadoria de pré-avisos + notícias),
  **votações da AR** (coordenação parlamentar completa), **cargos sociais** das
  empresas (portas giratórias completas).

---

## 14. Decisões em aberto / pré-requisitos

- **Implementação da fila:** BullMQ (robusto, mas traz `ioredis`) vs fila leve própria
  sobre `Bun.redis` (LIST/`BRPOPLPUSH`) vs Postgres `SKIP LOCKED`. Recomendação:
  começar com fila leve própria (alinha com o ethos Bun-nativo e o `Bun.redis` já
  usado); reavaliar BullMQ se precisarmos de retries/backoff sofisticados. **Decidir no
  plano de implementação.**
- **Modelo Ollama-cloud:** precisa de bom output JSON/estruturado (ex. da família
  qwen2.5 / llama3.x / gpt-oss). A confirmar quando a conta estiver pronta.
- **Pré-requisitos de ambiente:** `OLLAMA_BASE_URL`, `OLLAMA_API_KEY`, `OLLAMA_MODEL`
  (novos); `REDIS_URL` e `DATABASE_URL` já existem.
- **Nome do produto/aba:** "Perguntar" é provisório.

---

## 15. Fora de âmbito (YAGNI nesta v1)

- Chat com memória de conversa (foi explicitamente preterido a favor de pergunta→painel).
- Planeamento multi-capacidade e join genérico (v2).
- Greves, votações nominais, cargos sociais (v3 — fontes difíceis).
- IA a correr dentro do n8n (arquitetura D3 mantém o cérebro em TS).
- Geração de SQL por LLM (excluída por design).
