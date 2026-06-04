# Expansão de Fontes de Dados — Fase 1 (round 1)

**Data:** 2026-06-04
**Estado:** desenho aprovado em princípio (delegação do detalhe ao implementador)
**Abordagem:** C — Híbrido faseado. Esta Fase 1 usa o padrão de conector-por-fonte já
existente; a generalização declarativa (auto-catálogo INE + registo de fontes) fica
para a Fase 2.

---

## 1. Contexto

A Mountain cruza dados públicos PT para detetar leads de corrupção. A ingestão já é
pluggable: cada fonte vive em `apps/api/src/sources/<nome>/` com um mapper/parser
**puro** (testável sem rede) e um `ingestX()` que faz **upsert (copy-to-DB)**.
Já existem conectores para INE, Eurostat, BPstat, dados.gov.pt, BASE.gov, SNS-BASE,
Tribunal de Contas (parcial) e Parlamento.

O PORDATA, analisado em separado, **não tem API** e a sua informação deriva
maioritariamente do **INE** (que tem API JSON) e do **dados.gov.pt** (CKAN). Logo,
"buscar mais dados do PORDATA" traduz-se em **aprofundar o INE** e **adicionar fontes
que publicam dados abertos**, em vez de scraping ao PORDATA.

## 2. Objetivos

1. Aumentar drasticamente o volume e a variedade de dados copiados para a nossa DB.
2. Adicionar 4 fontes novas: Portal da Transparência, DRE, Tribunal de Contas
   (tornar funcional), Portais municipais open data.
3. Aprofundar a cobertura municipal do INE (de ~25 para ~80–100 indicadores).

## 3. Princípio orientador (requisito de 1.ª ordem)

**Extrair o máximo e nunca ficar dependente de terceiros.** Em cada fonte:

- Guardar o **registo cru** (`raw jsonb`) além do normalizado.
- Arquivar um **snapshot dos artefactos descarregados** (dump/CSV/HTML) com referência
  numa tabela `source_files`, para re-processar localmente sem voltar à fonte.
- Preferir **bulk com texto integral** a metadados parciais.
- Preservar **todas as dimensões/categorias** (não colapsar).
- Copy-to-DB sempre; **nunca** query ao vivo a terceiros no caminho de leitura.
- **Atualizar o catálogo de dados** ([docs/data-catalog.md](../../data-catalog.md)) na
  mesma alteração que adiciona cada fonte/tabela: nova secção de tabela, novas chaves no
  Registo de Ligação, e entrada no Changelog. É o documento que a IA de correspondências
  vai ler — sem ele, os dados novos ficam "invisíveis" para o cruzamento.

## 4. Não-objetivos (ficam para a Fase 2)

- Auto-descoberta do catálogo completo do INE.
- Registo de fontes declarativo (`SourceRegistry`).
- Ligação rica entidade↔contratos para os dados da Transparência.
- Escalar os portais municipais para além de 2–3 (o adaptador fica genérico).
- **RCBE (beneficiário efetivo último):** fora de âmbito — acesso público eliminado em
  10/2025 (acórdão TJUE), só por "interesse legítimo" credenciado, sem open data/API.
  Substituído pelos Atos Societários (administradores/gerentes), que são abertos.

## 5. Arquitetura

Cada fonte = pasta em `apps/api/src/sources/<nome>/` com:
- `*.ts` puro de mapeamento/parse (sem I/O) — testado com fixtures.
- `connector.ts` (ou `source.ts`) com `ingestX()` tolerante a falhas.

Reutilizar: `repo/indicators`, `sources/dados-gov/client`, `repo/audits`,
`withLock`, `cacheInvalidateAll`, `ingestion_runs`.

### 5.1 Camada de arquivo cru (nova, transversal)

- Tabela `source_files (id, source, kind, url, fetched_at, path, sha256, bytes, meta jsonb)`.
- Convenção de pasta: `data/raw/<source>/<YYYY-MM-DD>/...`.
- Helper `archiveRaw(source, kind, url, bytes)` que grava o ficheiro e regista a linha.
- Onde aplicável, as tabelas normalizadas mantêm coluna `raw jsonb` por registo.

## 6. Desenho por fonte

### 6.1 INE — aprofundar (curadoria + preservar dimensões)

- Expandir `INE_INDICATORS` em [connector.ts](../../../apps/api/src/sources/ine/connector.ts)
  de ~25 → ~80–100 `varcd`, cobrindo:
  - **Finanças autárquicas:** receitas e despesas (corrente/capital), despesas com
    pessoal, transferências, investimento, dívida/passivo, impostos locais
    (IMI/IMT/derrama).
  - **Emprego público / pessoal das autarquias.**
  - **Social:** beneficiários de prestações, RSI, desemprego subsidiado.
- Os `varcd` exatos são validados ao vivo na implementação (o conector já ignora
  os que devolvem erro/forma inesperada).
- **Melhoria de extração:** o `mapIneIndicator` atual colapsa `dim_3_t`/`dim_2_t` numa
  só `category`. Preservar **todas** as dimensões (ex.: guardar o conjunto completo em
  `raw` por valor, ou estender `IndicatorValue` com `dims jsonb`).

### 6.2 Portal da Transparência — emprego/remunerações no setor público

- Nova `sources/transparencia/connector.ts` que **usa `dados-gov/client`**
  (`getDataset` + `resolveResourceUrl`) — a Transparência publica no dados.gov.pt.
- Resolver o(s) dataset(s) de emprego público (SIOE / "Emprego nas Administrações
  Públicas"), descarregar o CSV mais recente, **arquivar (`source_files`)**, fazer parse
  e upsert.
- **Modelo:** série por entidade/período em `indicators` (regionCode = entidade),
  sem migração nova. Ligação a `entities` é fast-follow (Fase 2).

### 6.3 DRE — legislação e nomeações (dump bulk com texto integral)

- Nova `sources/dre/`: loader do **dump aberto SQLite (texto integral)** de
  `dre.tretas.org`.
- Descarregar → **arquivar (`source_files`)** → filtrar tipos relevantes
  (nomeações, exonerações, despachos, concursos) → upsert em tabela nova.
- **Migração `legal_acts`:** `id, eli, type, number, date, series, issuer, summary,
  full_text, url, raw jsonb`.
- `repo/legal-acts.ts` com `upsertLegalActs`.
- **Limites:** janela temporal configurável (ex.: desde 2015) + incremental por data,
  para não re-importar tudo desde 1910 a cada run.
- ⚠️ Proveniência: mirror de terceiros (tretas.org). Fica registado em `source` e `raw`.
  (O dump é arquivado, por isso a independência mantém-se mesmo que o mirror caia.)

### 6.4 Tribunal de Contas — tornar o scraping funcional

- O parser já existe em [reports.ts](../../../apps/api/src/sources/tribunal-contas/reports.ts)
  (`[scraping/verificar]`).
- Tarefas: afinar seletores contra HTML real; criar `ingestTC()` que chama
  `fetchReports()`, **arquiva o HTML (`source_files`)** e faz upsert em `audit_reports`
  (`repo/audits`).
- A tabela `audit_reports` **já existe** (migração 011) — não é preciso migração nova.
- Aceitar fragilidade (sem API) — tolerante a falha, logado, visível na cobertura.

### 6.5 Portais municipais — adaptador CKAN/Opendatasoft

- Nova `sources/municipios-open/` com adaptador para **dois tipos de plataforma**:
  - CKAN: `/api/3/action/package_search` + `datastore_search`.
  - Opendatasoft: `/api/records/1.0/search`.
- Lista curada de 2–3 municípios com bons portais (ex.: Porto, Cascais, Águeda) +
  datasets de interesse (orçamento, fornecedores/pagamentos).
- Descarregar → **arquivar** → parse → upsert em `indicators` (Fase 1).
- Escalar a mais municípios é só acrescentar à lista (config).

### 6.6 Fundos Europeus — PRR + Portugal 2020/2030

- Nova `sources/fundos-eu/connector.ts`. Beneficiários e projetos publicados como
  **open data**: PRR em transparencia.gov.pt + coleção "Datasets do PRR" no dados.gov.pt
  (CKAN — reutiliza `dados-gov/client`); Portugal 2020/2030 nas listas de operações
  aprovadas.
- Descarregar → **arquivar (`source_files`)** → parse → upsert em tabela nova.
- **Migração `eu_grants`:** `id, programme` (PRR/PT2020/PT2030), `fund`, `beneficiary_name`,
  `beneficiary_nif`, `operation_title`, `approved_amount`, `paid_amount`, `municipality`,
  `region`, `start_date`, `end_date`, `status`, `url`, `raw jsonb`, `ingested_at`.
- **Valor de cruzamento:** empresa que ganha **contrato + subsídio** = lead forte. Liga por
  `beneficiary_nif` (NIF) e `municipality` a `contracts`/`entities`.

### 6.7 Atos Societários — administradores/gerentes (substituto legal do RCBE)

- Nova `sources/atos-societarios/connector.ts` sobre as Publicações de Atos Societários
  (`publicacoes.mj.pt`) + dataset "Publicações" no dados.gov.pt / Números da Justiça.
- ⚠️ **Não é o RCBE** (beneficiário efetivo último, legalmente restrito desde 10/2025) —
  dá **administradores/gerentes** (quem gere a empresa). É o sinal de rede legal e aberto.
- Modelo per-NIF: **enriquecer incrementalmente os maiores adjudicatários** de `entities`
  (pesquisa por NIF) → upsert em tabela nova.
- **Migração `company_officers`:** `id, company_nif, company_name, person_name, role`
  (gerente/administrador), `act_type`, `start_date`, `end_date`, `publication_id`, `url`,
  `raw jsonb`, `ingested_at`.
- **Valor de cruzamento:** mesma pessoa a gerir várias empresas que ganham contratos.
  Liga por `company_nif` (NIF) e `person_name` (Pessoa) a `entities`/`contracts`/`office_holders`.

## 7. Modelo de dados / migrações

- **Nova:** `source_files` (arquivo cru transversal).
- **Nova:** `legal_acts` (DRE) + `repo/legal-acts.ts`.
- **Nova:** `eu_grants` (Fundos EU/PRR) + `repo/eu-grants.ts`.
- **Nova:** `company_officers` (Atos Societários) + `repo/company-officers.ts`.
- **Já existe:** `audit_reports` (TC, migração 011) — reutilizar.
- **Estender:** `IndicatorValue` com `dims jsonb` (preservar dimensões INE) — ou guardar
  em `raw`; decidir na implementação consoante o schema atual de `indicator_values`.
- Migrações via `bun run db:migrate`.

## 8. Orquestração

- `ingest-indicators.ts` passa a incluir Transparência e municípios (são `indicators`),
  além de INE/Eurostat/BPstat.
- Scripts novos: `ingest:legal-acts` (DRE) e `ingest:audits` (TC), com lock próprio.
- Adicionar entradas no `package.json` e no `realtime/scheduler.ts`.
- Cada run regista em `ingestion_runs` e invalida cache no fim (padrão existente).

## 9. Cobertura / observabilidade

- Registar as fontes novas em `analysis/coverage.ts` para aparecerem no painel de fontes.
- Logging por fonte com contagens (indicadores/valores/atos/auditorias).

## 10. Testes (TDD)

- Cada mapper/parser puro com testes de fixture (sem rede):
  - INE: `mapIneIndicator` com fixture multi-dimensão.
  - Transparência: parser do CSV.
  - DRE: mapeamento de um registo do dump.
  - TC: `parseReports` (já tem base) contra snapshot real.
  - Municípios: parse de uma resposta CKAN e de uma Opendatasoft.
- Segue os 449 testes existentes; isolar DB de teste.

## 11. Riscos e mitigações

| Risco | Mitigação |
|---|---|
| `varcd` INE inválidos/instáveis | Conector já ignora falhas individuais; validar ao vivo |
| DRE: volume (1.4GB) | Streaming + janela temporal + incremental por data |
| DRE: mirror de terceiros | Arquivar o dump (`source_files`) → independência garantida |
| TC: scraping frágil | Tolerante a falha + logging + monitorização na cobertura |
| Municípios: heterogéneo | Adaptador por tipo de plataforma; limitar a 2–3 na Fase 1 |
| Perda de dimensões INE | Preservar todas as dimensões (`dims jsonb`/`raw`) |

## 12. Critérios de aceitação

- INE com ≥80 indicadores curados a ingerir (finanças/emprego/social).
- Transparência: ≥1 dataset de emprego público copiado para `indicators`, com snapshot.
- DRE: `legal_acts` populada na janela definida, com `full_text` e snapshot do dump.
- TC: `audits` populada a partir de scraping real, com snapshot HTML.
- Municípios: ≥2 portais (1 CKAN + 1 Opendatasoft) a ingerir, com snapshot.
- Fundos EU: `eu_grants` populada (PRR + ≥1 de PT2020/2030), com snapshot.
- Atos Societários: `company_officers` populada para os maiores adjudicatários, com snapshot.
- Todas as fontes visíveis no painel de cobertura; testes de mapper/parser a passar.
- [docs/data-catalog.md](../../data-catalog.md) atualizado para cada fonte nova (tabela,
  colunas, chaves de ligação, Changelog).
