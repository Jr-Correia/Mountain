# Motor de Consulta Genérica — Híbrido (capacidades curadas → SQL livre read-only verificado) — Design

**Data:** 2026-06-04
**Estado:** aprovado em brainstorming, a aguardar revisão do spec
**Âmbito desta v1:** dar ao motor de Pergunta-IA a capacidade de responder a (quase) tudo o que os dados suportam — indicadores, tabelas curadas **e** contratos — sem sacrificar fontes, anti-alucinação e auditabilidade.

---

## 1. Contexto e objetivo

O motor de Pergunta-IA ([`apps/api/src/ask/`](../../../apps/api/src/ask)) já funciona ponta-a-ponta: planner → executor → narrador, sobre um catálogo de **7 capacidades curadas** (`quem_governava`, `gasto_por_governo`, `sinais`, `coligacoes`, `risco_geografia`, `impacto_municipio`, `redes_decisor_beneficiario`).

O problema observado: quando a pergunta não bate com nenhuma das 7 capacidades, o motor responde sempre o mesmo *"Ainda não consigo responder a isto."* — mesmo quando **os dados existem**. Hoje há tabelas inteiras já ingeridas e **sem capacidade**: `parliament_initiatives`, `jurisprudence`, `cases`, `audit_reports`, `events`, e toda a espinha de `indicators`/`indicator_values` (INE/Eurostat/BPstat). São inalcançáveis pelo motor.

**Objetivo:** um segundo nível de resposta que cubra a cauda longa — qualquer pergunta que os dados públicos suportem — mantendo as garantias que tornam a Mountain de confiança.

### O que NÃO é
- Não é conversa aberta: continua **pergunta → painel** (um pedido, uma resposta).
- Não emite veredictos: gera **pistas** com fontes ("pista ≠ veredicto").
- Não escreve **na** base de dados: o Nível 2 é estritamente **só-leitura**.

### Evolução de um princípio
O design original do motor fixou *"a IA nunca gera SQL"*. Esse princípio tinha duas motivações: (a) **segurança** (não expor dados) e (b) **correção/confiança** (evitar respostas erradas mas convincentes). Decisão do dono do projeto, fixada no brainstorming de 2026-06-04:

- A motivação (a) **não se aplica**: os dados são públicos; a exposição não é risco.
- A motivação (b) **mantém-se e é endereçada de outra forma**: SQL **só-leitura** + **verificação adversarial** + **query auditável visível na resposta**, em vez da proibição total.

Ou seja, o Nível 2 deixa o LLM gerar SQL, mas dentro de uma jaula só-de-leitura, verificada, e transparente.

---

## 2. Decisões fixadas (do brainstorming, 2026-06-04)

| Decisão | Escolha |
|---|---|
| Alcance | **Tudo**: indicadores + tabelas curadas + contratos/entidades |
| Mecanismo da camada genérica | **SQL livre read-only** (não QuerySpec compilado) |
| Arranjo dos níveis | **Híbrido**: capacidades curadas primeiro → SQL livre como fallback |
| Confiança | **+ verificação adversarial** das queries de SQL livre |
| Catálogo de schema | **Introspeção** (`information_schema`) + anotações finas |
| Transparência | A **SQL executada** vai na resposta (auditável) |
| Anti-alucinação | Mantida: narrador vê **só** o `summary`; fontes sempre |

---

## 3. Arquitetura — dois níveis

### Nível 1 — capacidades curadas (preferido)
As capacidades existentes mantêm-se e são sempre tentadas primeiro pelo planner. Dão resposta precisa, visualização dedicada, fontes ricas e estão testadas. São o caminho preferido para perguntas comuns e de alto risco.

### Nível 2 — SQL livre read-only verificado (fallback)
Quando nenhuma capacidade curada serve, o motor cai para uma nova capacidade `consulta_livre`, que gera, verifica e corre SQL só-de-leitura ancorado no schema real.

### Catálogo de schema (peça partilhada)
Inventário máquina-legível do schema, **gerado por introspeção** de `information_schema` + uma camada fina de **anotações** (descrição de cada tabela, colunas relevantes, e as chaves de ligação da secção 1 do [`docs/data-catalog.md`](../../data-catalog.md)). Serve dois fins:
1. **Contexto do prompt** do gerador de SQL (o LLM vê tabelas/colunas reais → escreve SQL ancorado).
2. **Inventário do planner** para detetar lacunas de dados (tópico sem tabela → beco honesto).

Auto-sincroniza com a BD (manutenção mínima). Versão compacta (tabela + colunas + tipo + nota curta) para caber no prompt; chaves de ligação incluídas porque destravam os joins corretos.

---

## 4. Pipeline do Nível 2 (o coração desta v1)

```
1. planner: nenhuma capacidade curada serve            → mode = "sql"
2. gerar:   LLM escreve SQL  (pergunta + catálogo de schema compacto)
3. guarda estática (código, determinística):
            - exatamente 1 statement, a começar por SELECT ou WITH
            - proíbe ';' múltiplo, e INSERT/UPDATE/DELETE/DDL/COPY/GRANT/pg_sleep/dblink
            - todos os identificadores (tabelas/colunas) ∈ schema real
            - garante LIMIT (auto-wrap, ver passo 6)
            → falha: 1 retry alimentando o erro ao LLM; persiste → beco honesto
4. EXPLAIN (sem ANALYZE):
            - confirma que o Postgres planeia (objetos reais, SQL válida)
            - custo/linhas estimadas < teto → senão rejeita ou aperta o cap
5. VERIFICAÇÃO adversarial (2ª passagem do LLM):
            entrada = pergunta + schema + SQL gerada
            "Esta SQL responde FIELMENTE à pergunta? Procura: join errado,
             dupla-contagem, filtro em falta, semântica de datas, unidades."
            saída = { ok, problemas[], sqlCorrigida? }   (cético por omissão)
            → problemas: aplica sqlCorrigida → re-guarda + re-EXPLAIN + re-verifica 1×
            → ainda sem confiança: "não tenho confiança suficiente — reformula"
6. executar: ligação com role `mountain_ro` (só SELECT)
            BEGIN READ ONLY;  SET LOCAL statement_timeout = '5s';
            SELECT * FROM ( <sql do LLM> ) _q LIMIT 200;
            ROLLBACK;
7. moldar:  summary (linhas/escalar) + sources (= a SQL executada, auditável)
            + viz inferida (tempo→timeline; group→bar; escalar→kpi; lista→table)
            + notes ("calculado com esta query: …", "limitado a N linhas")
8. narrar:  recebe SÓ o summary → anti-alucinação intacta
```

### Tratamento de falhas (honestidade não-negociável)
- Erro de execução ou **zero linhas** → *"não consegui / sem dados"*, **nunca** número inventado.
- Verificação sem confiança → pede reformulação, não responde por adivinhação.
- Estes resultados são "não-sei" válidos, à imagem do `unanswerable` já existente no [`pipeline.ts`](../../../apps/api/src/ask/pipeline.ts).

---

## 5. Segurança & infraestrutura

Cinto **e** suspensórios — várias camadas independentes:

1. **Role Postgres dedicado `mountain_ro`**: `GRANT SELECT` apenas, `NOSUPERUSER`, `ALTER ROLE mountain_ro SET default_transaction_read_only = on`. Criado por migração/script de setup. O Nível 2 usa **uma ligação separada** com este role, via `DATABASE_URL_RO` — uma connection string **configurada à parte** (mesmo host/BD do `DATABASE_URL`, mas a autenticar como `mountain_ro`). Não é derivada em código (credenciais não se derivam); é uma variável de ambiente própria.
2. **Transação só-leitura**: `BEGIN READ ONLY … ROLLBACK` em torno de cada consulta.
3. **Guarda de statement** (passo 3): allowlist sintática (SELECT/WITH), bloqueio de DML/DDL e de funções perigosas, identificadores validados contra o schema real.
4. **`statement_timeout`**: 5s por consulta (default).
5. **Cap de linhas**: auto-wrap `SELECT * FROM (…) _q LIMIT 200` — limita o volume e neutraliza lixo apenso à query.
6. **EXPLAIN-gate** (passo 4): rejeita planos com custo estimado acima de um teto (defesa contra cross-joins de milhões de linhas, mesmo dentro do timeout).

> O `db/client.ts` ganha um segundo cliente (`sqlRo`) ligado por `DATABASE_URL_RO`. O cliente principal (escrita) **nunca** é usado pelo Nível 2.

---

## 6. Beco honesto + registo de lacunas

No passo 2, o LLM vê o catálogo de schema. Se nenhum dataset cobre o tópico (ex.: *"greves gerais"* — não há tabela de greves), devolve um sinal de **lacuna de dados**, e o pipeline distingue:

- **Lacuna de dados** → *"Não temos dados sobre X."* + **sugestões** do que o motor sabe responder (capacidades curadas) + **regista a lacuna** numa tabela `ask_gaps` (`topic`, `question`, `created_at`) — leads para o roadmap de novas fontes.
- **Lacuna de capacidade/confiança** → *"Percebi mas não consegui montar uma consulta de confiança — reformula (indica ano/entidade/região)."*

No frontend, o painel "SEM RESPOSTA" passa a mostrar as `suggestions` como **chips clicáveis**.

---

## 7. Transparência (vantagem de produto)

A **SQL executada** é devolvida no resultado (em `notes`/`sources`) e mostrada num painel "ver SQL". Numa plataforma de transparência, expor o método de cálculo é feature: a resposta torna-se auditável por quem souber ler SQL, e a "fraqueza" do SQL gerado por IA vira força (escrutínio público).

---

## 8. Invariantes anti-alucinação (preservados)

- Narrador vê **só** o `summary` calculado — nunca a pergunta nem a SQL → não pode inventar números.
- Fontes sempre (a SQL + as linhas devolvidas).
- "Pista ≠ veredicto": o Nível 2 produz estatística descritiva, não acusações.
- Temperatura baixa no gerador e no verificador (determinismo).

---

## 9. Testes (TDD, BD de teste isolada)

- **Guarda estática:** aceita SELECT/WITH; rejeita DML/DDL, `;` múltiplo, identificadores inexistentes; **tentativas de injeção** (SQL no meio de strings/aliases) neutralizadas.
- **EXPLAIN-gate:** plano de custo alto → rejeitado; SQL inválida → rejeitada.
- **Verificação adversarial** (FakeLlm): SQL com erro lógico → bloqueada; com `sqlCorrigida` → passa após re-verificação.
- **Execução read-only:** tentativa de escrita (INSERT/UPDATE) → falha pelo role `mountain_ro` (teste de defesa real, não mock).
- **Planner híbrido:** encaminha para capacidade curada vs `sql` vs lacuna; `suggestions` preenchidas.
- **Capacidade `consulta_livre`** (integração): pergunta estatística e agregado de contratos com filtro → summary + sources + viz coerentes.
- **E2E:** estatística (INE), agregado de contratos com filtro, e *"greves"* → beco honesto + sugestões.

---

## 10. Faseamento (um spec, plano faseado)

- **F1 — Pipeline seguro ponta-a-ponta:** catálogo de schema (introspeção+anotações) + role `mountain_ro` + cliente `sqlRo` + gerador de SQL + guarda estática + EXPLAIN-gate + caps + execução RO. (Sem verificação LLM ainda.)
- **F2 — Confiança:** verificação adversarial + ciclo de auto-correção (1×).
- **F3 — Encaminhamento & honestidade:** planner híbrido (curada → sql → lacuna) + beco honesto + `suggestions` + tabela `ask_gaps`.
- **F4 — Apresentação:** viz inferida + chips de sugestão no painel + painel "ver SQL".

---

## 11. Ficheiros (novos / alterados)

**Novos:**
- `apps/api/src/ask/sql/schema-catalog.ts` — introspeção + anotações → catálogo compacto.
- `apps/api/src/ask/sql/generate.ts` — prompt + chamada ao LLM que gera a SQL.
- `apps/api/src/ask/sql/guard.ts` — guarda estática + auto-wrap/cap.
- `apps/api/src/ask/sql/verify.ts` — verificação adversarial + auto-correção.
- `apps/api/src/ask/sql/execute.ts` — execução read-only (transação, timeout).
- `apps/api/src/ask/capabilities/consulta-livre.ts` — orquestra 2→7, devolve `{summary,sources,viz,notes}`.
- `apps/api/migrations/023_mountain_ro_role.sql` — role só-leitura + grants.
- `apps/api/migrations/024_ask_gaps.sql` — registo de lacunas.

**Alterados:**
- `apps/api/src/ask/planner.ts` — schema do plano estendido (`mode`, `suggestions`, `dataGapTopic`) + prompt híbrido.
- `apps/api/src/ask/pipeline.ts` — encaminha `mode="sql"`; beco honesto com sugestões/lacuna.
- `apps/api/src/ask/types.ts` — extensão do `Plan`.
- `apps/api/src/ask/runtime.ts` — regista `consulta_livre`; expõe a ligação RO.
- `apps/api/src/db/client.ts` — segundo cliente `sqlRo` (`DATABASE_URL_RO`).
- `apps/web/src/components/AnswerPanel.tsx` — chips de sugestão + painel "ver SQL".
- `.env` / `.env.example` — `DATABASE_URL_RO`.
- `docs/data-catalog.md` — nota: o catálogo de schema máquina-legível é o primo deste documento; manter anotações em dia.

---

## 12. Defaults assumidos (afináveis)

| Parâmetro | Default |
|---|---|
| `statement_timeout` | 5 s |
| Cap de linhas | 200 |
| EXPLAIN-gate | teto de custo estimado (a calibrar na F1) |
| Auto-correção na verificação | 1 tentativa antes de desistir |
| Modelo LLM | o configurado (`OLLAMA_MODEL`, hoje `qwen3-coder:480b`) |

---

## 13. Riscos / pontos em aberto

- **Contratos/entidades** são a fatia mais perigosa (milhões de linhas): o EXPLAIN-gate + caps + `statement_timeout` são a defesa; calibrar o teto de custo na F1 com queries reais.
- **Latência:** gerar + EXPLAIN + verificar + (talvez) corrigir + executar = várias chamadas. Aceitável para pergunta→painel assíncrono; medir e, se preciso, tornar a verificação opcional por confiança do planner.
- **Qualidade do catálogo de schema:** anotações pobres → SQL pior. Amarrar a manutenção à disciplina já existente do `data-catalog.md`.
- **Desambiguação de indicadores:** centenas de séries em `indicators`; o LLM pode escolher a errada. Mitiga-se com boas anotações e, se necessário, um retrieval por `pg_trgm` antes de gerar a SQL (candidato a refinamento pós-F1).
