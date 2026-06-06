# Catálogo Rico + Apresentação Dinâmica Gerada pela IA — Design

**Data:** 2026-06-04
**Estado:** aprovado em brainstorming, a aguardar revisão do spec
**Âmbito desta v1:** duas melhorias ao motor `consulta_livre` — (A) catálogo de schema rico para a geração de SQL; (B) a IA gera a apresentação (HTML/CSS/JS) do resultado, num iframe sandboxed sobre os dados reais injetados.

---

## 1. Contexto e objetivo

O motor `consulta_livre` (ver `2026-06-04-motor-consulta-livre-design.md`) já gera SQL read-only verificado e responde à cauda longa. Duas lacunas observadas em uso:

1. **Falsos negativos no "não sei":** o gerador de SQL só recebe o `information_schema` cru (tabelas/colunas/tipos). Não sabe o que os dados *contêm* — que valores existem nas colunas categóricas, descrições, chaves de ligação. Resultado: às vezes diz "não temos dados" ou gera uma SQL que devolve 0 linhas, quando os dados existem mas sob outra forma (ex.: adivinha `events.type = 'Greve Geral'` em vez do valor real).
2. **Apresentação pobre:** o `VizRenderer` só desenha `bar`/`kpi`/`table`; `network`/`map`/`timeline` mostram JSON cru. Resultados de forma arbitrária (o que a consulta livre produz) não têm visualização adequada.

**Objetivo:** (A) alimentar a IA com a *estrutura rica* dos dados para escrever melhor SQL; (B) deixar a IA **gerar a apresentação** do resultado (gráfico/tabela/layout à medida), mantendo as garantias de confiança da plataforma.

### O que NÃO é
- A apresentação **não** re-consulta a BD (sem drill-down/filtros que pedem novos dados — v1 é um artefacto visual estático sobre os dados injetados).
- A IA **não** inventa números: desenha apenas os dados reais injetados.
- Continua tudo **só-de-leitura**.

---

## 2. Decisões fixadas (brainstorming 2026-06-04)

| Decisão | Escolha |
|---|---|
| Estrutura para a IA | Catálogo **rico**: introspeção + anotações + **valores distintos** de colunas categóricas |
| Mecanismo de apresentação | **iframe + HTML/CSS/JS livre** gerado pela IA, sobre `DATA` real injetado |
| Interatividade | **Visual sobre os dados injetados** (hover/ordenar/alternar séries) — **sem** re-consulta; sandbox selado |
| Substrato (v1) | **HTML/CSS/JS vanilla** (SVG/canvas); sem lib externa (sandbox sem rede) |
| Âmbito (v1) | Apresentação só para `consulta_livre` (capacidades curadas mantêm a sua viz) |
| Confiança | Narrador vê só `summary`; tabela crua + SQL **sempre** visíveis como verdade-base |
| Segurança | iframe `sandbox="allow-scripts"` **sem** `allow-same-origin`/rede; SQL read-only (já garantido) |

---

## 3. Arquitetura

### Parte A — Catálogo de schema rico
`buildSchemaCatalog` passa a produzir, por tabela não-oculta:
- **Introspeção** (`information_schema`): colunas + tipos (mantém — exatidão e auto-sync).
- **Anotações** (de um mapa curado `ask/sql/annotations.ts`, alimentado pelo `docs/data-catalog.md`): descrição curta da tabela e de colunas-chave + chaves de ligação relevantes.
- **Valores distintos** de colunas categóricas (a peça que **mata os falsos negativos**): para colunas numa **allowlist curada por tabela** (em `annotations.ts` — ex.: `contracts.procedure_type`, `contracts.contract_type`, `events.type`, `audit_reports.category`), obter os valores mais frequentes **sem varrer a tabela**, lendo `most_common_vals` de `pg_stats` (estatísticas que o Postgres já mantém após `ANALYZE`). Fallback: `SELECT DISTINCT col … LIMIT 30` com `statement_timeout` curto, só se `pg_stats` não tiver dados. **Nunca** `COUNT(DISTINCT)` / scan sobre tabelas grandes em tempo de pedido.
- **Cache** com TTL (estrutura+valores estáveis entre ingestões; rebuild periódico ou no arranque). Cai para introspeção simples se o enriquecimento falhar. Gated por `ASK_CATALOG_RICH` (default ligado; kill-switch).

O texto resultante (compacto) vai ao prompt do gerador de SQL e à deteção de lacuna.

> **Gaps verdadeiros mantêm-se:** se não há tabela/valores para o tópico (ex.: preços de cripto/commodities), continua a dar "não temos dados" — corretamente.

### Parte B — Apresentação dinâmica
Estende o pipeline de `consulta_livre`, **depois** de ter os dados reais:

1. `answerFreeQuery` corre como hoje → `summary.rows` (dados reais) + fonte SQL + `viz` determinística (mantida como verdade-base/fallback).
2. **Gerador de apresentação** — `generatePresentation({ question, columns, stats, sampleRows, llm })`: 2ª chamada LLM que recebe a pergunta + um **perfil do resultado completo** (não só 3 amostras, para não induzir escolhas que mentem sobre as 200 linhas): por coluna `{ nome, tipo (typeof), nDistinct, min/max p/ numéricas, nNulos }` calculado sobre **todas** as linhas + 2-3 linhas de amostra **só para forma** → devolve uma string **HTML auto-contida** (vanilla) que desenha `window.DATA` (que contém TODAS as linhas, até 200).
   - Instruções rígidas: render **apenas** a partir de `window.DATA` (todas as linhas, não as amostras); nunca escrever números à mão nem recalcular totais/percentagens; eixos não-enganadores (numéricos começam em 0 salvo justificação explícita); escolher a viz adequada ao **perfil** (não à amostra); auto-contido (sem libs/rede); responsivo; usar os **tokens de tema injetados** (cores/contraste).
   - **Guarda de entrada:** se `rows.length === 0`, **não** chamar o LLM → sem `presentation` (a tabela vazia determinística trata o caso).
3. **`buildSrcdoc(rows, aiHtml)`** (código, determinístico) monta o documento do iframe:
   ```html
   <!doctype html><meta charset="utf-8">
   <style>/* reset + tema mínimo injetado por nós */</style>
   <script>window.DATA = <JSON.stringify(rows) escapado para </script>>;</script>
   <body>… HTML/JS da IA …</body>
   ```
   O `JSON.stringify(rows)` é escapado contra quebra de `</script>`. O HTML da IA é inserido **a seguir** ao `DATA`.
4. Resultado: `presentation?: { html: string }` (o `srcdoc` completo) é **irmão de `summary`** no `CapabilityResult`/`AskResult` — **nunca aninhado dentro de `summary`**. Isto é crítico: o narrador faz `JSON.stringify(summary)` e valida números contra esse conjunto (`numbersConsistent`); meter o HTML em `summary` poluiria o prompt do narrador e o conjunto de números permitidos. `free-query` preenche o campo irmão; o `pipeline` passa-o através. **O narrador nunca vê o HTML.**
5. **Fallback:** se `generatePresentation` falhar, devolver string vazia/lixo, exceder timeout, ou exceção → `presentation` fica `undefined`. A resposta renderiza na mesma (viz determinística + tabela). **Nunca** bloqueia a resposta.

### Frontend (`AnswerPanel`)
Numa resposta `consulta_livre` com `presentation`:
- Renderiza `<iframe sandbox="allow-scripts" srcDoc={result.presentation.html} style={…} title="apresentação" />` por baixo da narrativa.
- **Sempre** (com ou sem iframe): a tabela determinística (`VizRenderer`/dados) + "ver SQL" + um novo "ver código" (o HTML da apresentação) — **verdade-base e auditabilidade**.
- Sem `presentation` → comportamento atual (viz determinística + SQL).

---

## 4. Linhas vermelhas (transversais, inegociáveis)

- **Anti-alucinação:** narrador continua a ver **só** `summary`; a apresentação desenha `DATA` real injetado; a **tabela crua + a SQL** estão sempre visíveis como verdade-base. Um gráfico que distorça é desmentido pela tabela ao lado.
- **Segurança:** `sandbox="allow-scripts"` **sem** `allow-same-origin` (o JS da IA fica numa origem opaca — não acede a cookies, `localStorage`, nem ao DOM/JS do parent) e **sem** `allow-same-origin` impede também leitura cross-origin; sem rede (sandbox não permite top-navigation; CSP no `srcdoc` bloqueia `connect-src`/`img-src` externos). O JS da IA não pode exfiltrar nem tocar na app. SQL read-only já garantido.
- **Auditabilidade:** "ver SQL" + "ver código" da apresentação.
- **Contenção ≠ sanity:** a `sanity` de `generatePresentation` (rejeitar vazio; exigir uma tag de bloco `div|svg|canvas|table|main|section|body`; strippar fences markdown; rejeitar `src=`/`href=` http externos) é **só qualidade**. A contenção real é **sandbox + CSP + escape de `DATA`**, e **todo** o HTML da IA é SEMPRE envolto por `buildSrcdoc` (nunca renderizado fora dele, nunca confiado pela sanity).
- **Acessibilidade:** o iframe é a vista *rica*; a **tabela determinística no parent é a fonte acessível** (leitores de ecrã / teclado). O iframe leva `title` descritivo; o prompt instrui `lang`, `aria-label` em SVG/canvas, contraste AA via os tokens de tema injetados, e `prefers-reduced-motion`.

---

## 5. Componentes / ficheiros

**Novos:**
- `apps/api/src/ask/sql/annotations.ts` — mapa curado `tabela → { description, columns?, joinKeys? }` (do `data-catalog.md`) + lista de colunas categóricas por tabela.
- `apps/api/src/ask/sql/present.ts` — `generatePresentation(...)` → `{ html }` (+ sanity).
- `apps/api/src/ask/sql/iframe.ts` — `buildSrcdoc(rows, aiHtml)` → string sandboxed (com CSP + escape de `DATA`).

**Alterados:**
- `apps/api/src/ask/sql/schema-catalog.ts` — enriquecer (anotações + distinct values + cache); manter assinatura `buildSchemaCatalog(client)` mas devolver o texto rico.
- `apps/api/src/ask/sql/free-query.ts` — após executar, chamar `generatePresentation` + `buildSrcdoc`; anexar `presentation` ao resultado (com try/catch → fallback).
- `apps/api/src/ask/types.ts` + `apps/web/src/api.ts` — `presentation?: { html: string }` em `CapabilityResult`/`AskResult`.
- `apps/api/src/ask/pipeline.ts` — passar `presentation` através ao `AskResult`.
- `apps/web/src/components/AnswerPanel.tsx` — iframe sandboxed + "ver código"; mantém tabela+SQL.
- `apps/api/src/ask/sql/constants.ts` — `ASK_PRESENT` (default 1), `ASK_PRESENT_TIMEOUT_MS` (~15000), `ASK_CATALOG_RICH` (default 1).

---

## 6. Testes (TDD, BD de teste isolada)

- **A — catálogo rico:** o texto inclui valores distintos de uma coluna categórica conhecida (ex.: `contracts.procedure_type`) e a descrição anotada; cai para introspeção simples se uma query de distinct falhar.
- **B — `buildSrcdoc`:** injeta `window.DATA` com os rows; escapa `</script>` em valores; inclui `sandbox` **sem** `allow-same-origin` (asserção na string/atributos) + CSP; insere o HTML da IA.
- **B — `generatePresentation`** (FakeLlm): devolve string html; sanity rejeita vazio/sem `<` → sinaliza fallback.
- **B — `free-query`:** anexa `presentation` (irmão de `summary`) quando gera; `presentation` ausente (fallback) quando a geração lança/expira; os `rows` continuam corretos em ambos os casos.
- **B — narrador isolado:** o `user`-prompt de `narrate` **não** contém o HTML da apresentação (garante que `presentation` é irmão de `summary`, não aninhado).
- **B — guarda de vazio:** `rows.length === 0` → `generatePresentation` não é chamado; `presentation` ausente, sem erro.
- **B — sanity (qualidade):** rejeita string sem tag de bloco e com fences markdown; e mesmo assim o resultado é sempre passado por `buildSrcdoc`.
- **Segurança (asserção):** o `srcdoc` nunca contém `allow-same-origin`; `DATA` é o único canal de dados.
- **Frontend:** `AnswerPanel` renderiza o iframe quando há `presentation`; tabela+SQL presentes sempre; sem `presentation` → sem iframe, sem erro.

---

## 7. Faseamento (um spec)

- **A — Catálogo rico** (pequeno, alto valor): `annotations.ts` + enriquecer `schema-catalog.ts` + cache + testes. Reduz falsos negativos já.
- **B — Apresentação dinâmica:** `iframe.ts` (`buildSrcdoc`) + `present.ts` (`generatePresentation`) + campo `presentation` + ligação no `free-query`/`pipeline` + iframe no `AnswerPanel` + fallback + testes.

---

## 8. Riscos / pontos em aberto

- **Latência / gating:** +1 chamada LLM (apresentação) por consulta livre, no **job assíncrono**. Gated por `ASK_PRESENT` (default ligado) com `ASK_PRESENT_TIMEOUT_MS` (~15s, via `AbortSignal` próprio); ao expirar/falhar → fallback determinístico. Em **modo degradado** (sem `OLLAMA_*` → `FakeLlm`), `generatePresentation` é **saltado** (não produzir HTML vazio/lixo).
- **Qualidade do vanilla-JS da IA** varia → o fallback determinístico + a tabela crua cobrem; v2 pode embutir uma lib de gráficos no template.
- **`DATA` grande** (até 200 linhas) infla o `srcdoc`/resultado guardado em `ask_jobs.result` — aceitável (cap já existe); se preciso, baixar o cap para apresentações.
- **Confiança no sandbox:** depende de `sandbox` sem `allow-same-origin` + CSP no `srcdoc`. Documentar e testar a asserção; é a parede de segurança.
- **Apresentação enganadora:** mesmo desenhando só `DATA`, a viz pode iludir (eixos truncados, pie com somas ≠ 100%, formatação errada). Mitigações: instruções explícitas (eixos em 0; sem recálculo) + a **tabela crua + SQL ao lado** como verdade-base + perfil completo (não amostra) no prompt. v2 pode acrescentar validações no `buildSrcdoc` (recusar pie >8 fatias, etc.).
- **Caching:** no acerto de cache devolve-se o `result` guardado **inteiro** — `summary` (DATA) **e** `presentation` vêm da **mesma** execução, logo nunca dessincronizam entre si. Caveat (aceite em v1): uma apresentação infeliz fica congelada ≤1h; mitigações futuras: TTL mais curto para `consulta_livre`, invalidação por ingestão, ou botão "regenerar".
