# Sub-projeto 1 — "Primeira relação" (país×ano, ponta-a-ponta)

- **Data:** 2026-06-07
- **Pai:** [arquitetura-norte do Observatório Nacional Autónomo](2026-06-07-observatorio-nacional-autonomo-arquitetura.md) — camada BASE, §4/§5; é o 1.º dos 5 sub-projetos (§10).
- **Estado:** desenho aprovado; pronto para plano de implementação.

## Objetivo

Provar o pipeline estatístico anti-espúrio (`correlate.ts`) contra as armadilhas reais, com um operador `relate(X, Y)` sobre **séries país×ano**, exposto num ecrã honesto. É deliberadamente estreito: uma relação, sem lentes/loop/município/OKR. Se o coração estiver certo aqui, tudo o resto assenta em terreno seguro.

**Critério de sucesso:** o ecrã mostra um par **espúrio-de-propósito** (despesa total em contratos/ano × um indicador nacional fortemente tendencial mas sem relação real) com **|r|>0.9 em níveis** e veredito **"provável espúria"** (não sobrevive em diferenças) — e um par genuíno sobrevive. Tudo com fontes e linguagem *pista≠veredicto*.

## Âmbito

**Inclui:** `correlate.ts` (guardas de série temporal país×ano), adaptador de séries país, `relate(X,Y)`, `mv_series_contracts` mínimo, rotas `/relate` + `/relate/series`, ecrã `/relacionar`, testes TDD.

**Exclui (sub-projetos seguintes):** lentes/KPI/OKR, loop auto-research, geocodificação de contratos / nível município, Simpson & Moran (cross-section/geo), catálogo cru 35M, persistência de relações.

## Componentes

### 1. `apps/api/src/analysis/correlate.ts` (função pura — o coração)
Recebe duas séries alinhadas por `period_year` (país) e devolve um veredito. Guardas (só as de série temporal; espacial/Simpson ficam para §3+ do norte):

1. **Overlap:** anos comuns medidos em runtime; `N_overlap ≥ 8` senão `verdict='insuficiente'`.
2. **Estacionariedade:** ADF (e/ou KPSS) por série. Se I(1) → transformar em primeiras-diferenças ou Δlog **antes** de correlacionar.
3. **Correlação sobre as diferenças:** Pearson `rDiff`; **exigir** que Spearman sobre as diferenças tenha o mesmo sinal e seja significativo (`spearmanOk`).
4. **Inferência robusta:** erro-padrão HAC/Newey-West (lag=1 para N pequeno); `N_eff = N·(1−ρ1ρ2)/(1+ρ1ρ2)`.
5. **IC:** block-bootstrap + transformação z de Fisher. Se o IC cruza o nulo → não-validado.
6. **Gate Granger-Newbold:** se a correlação em **níveis** é alta mas Durbin-Watson < ~1 → marcar `likelySpurious` e exigir sobrevivência em diferenças.
7. **Saída:** `{ rLevels, rDiff, ci, n, nEff, adf:{x,y}, dw, spearmanOk, verdict: 'valido'|'espuria'|'insuficiente', avisos: string[] }`.

Funções estatísticas implementadas como helpers puros e testáveis (ADF, Newey-White SE, block-bootstrap, Fisher z, Durbin-Watson). Sem dependência de LLM.

### 2. Adaptador de séries país → `Série`
- **Indicadores país:** `indicator_values` com `region_code` de país (`PT`/`1`) — leitura direta como `{ period_year, value }[]`. Filtrar a indicadores cujo nível resolvido é país.
- **Despesa de contratos/ano:** **`mv_series_contracts`** (matview mínima): `SELECT extract(year from publication_date) AS period_year, sum(value_eur) AS total_value, count(*) AS n_contracts FROM contracts GROUP BY 1`. Registar o REFRESH em `apps/api/src/matviews.ts:refreshAllMatViews`; ler via `cached()`.
- Expõe ambas como séries `{ id, label, unit, source, points: {period_year, value}[] }`.

### 3. `relate(X, Y)`
Alinha as duas séries por `period_year` (interseção), recusa (lança erro claro) se overlap < `N_MIN` ou se as séries não são país×ano compatíveis, chama `correlate.ts`, e devolve `Relação = { x, y, correlate-output, pointsAligned (para scatter sobre diferenças), sources[] }`.

### 4. Rotas
- `GET /relate/series` → lista das séries país disponíveis (id, label, fonte, span).
- `GET /relate?x=<id>&y=<id>` → `Relação`. Cacheável via `cached()`. Erros (overlap insuficiente, id inválido) com mensagem honesta, não crash.

### 5. Ecrã `/relacionar`
- Dois pickers (X, Y) preenchidos por `/relate/series`; seed por defeito = o par espúrio-de-propósito.
- **Scatter sobre as diferenças** (não níveis) + linha de tendência.
- **Cartão de veredito:** badge (`válido`/`provável espúria`/`insuficiente`), `rDiff` com IC, `rLevels` (para contraste didático), N, N_eff, DW, avisos.
- Série crua (níveis) lado a lado + "ver detalhes" (ADF, bootstrap).
- Linguagem fixa não-removível: *"correlação, não causalidade; pista, não veredicto."*

## Testes (TDD — escrever primeiro)
1. **Espúrio (tem de apanhar):** duas séries I(1) independentes com tendência comum → `rLevels` alto, `verdict='espuria'`, aviso Granger-Newbold.
2. **Genuíno:** par com relação real em diferenças → `verdict='valido'`, Spearman concorda, IC não cruza nulo.
3. **Insuficiente:** N_overlap < 8 → `verdict='insuficiente'` (não reportar como sinal).
4. **Recusa:** séries de níveis geo incompatíveis ou sem overlap → `relate()` lança erro claro.
5. **Helpers puros:** ADF, Newey-West, block-bootstrap, Fisher z, DW — cada um com vetor de teste de resposta conhecida.
6. **Adaptador:** `mv_series_contracts` agrega por ano corretamente (fixture); indicador país lê direto.

## Reuso & convenções
- `cached()` + `cacheInvalidateAll`; matview registada em `refreshAllMatViews`.
- Datas: `to_char`/`extract` no SQL (postgres.js devolve `date` como objeto).
- `jsonb` vem como string → parse defensivo.
- Análises caras nunca num request — `mv_series_contracts` é matview; `/relate` lê de cache.
- Modo degradado: sem dados suficientes → veredito honesto, nunca crash. (Sem LLM neste sub-projeto.)

## Erros & edge cases
- Indicador país com buracos de anos → alinhar só anos comuns; reportar N real.
- Série constante / variância zero → `verdict='insuficiente'` com aviso.
- `value` nulo em `indicator_values` → excluir o ponto.
