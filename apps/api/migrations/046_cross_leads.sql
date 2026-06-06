-- Leads de cruzamento: liga as fontes internacionais (GLEIF/OpenSanctions/TED)
-- às entidades/contratos nacionais. Estas MVs materializam joins caros (trgm a
-- 208k entidades × centenas de milhar de sanções/PEP) para que as rotas leiam
-- barato. Criadas WITH NO DATA — a migração é instantânea; são populadas por
-- refreshLeadMatViews() (matviews.ts) / `bun run apps/api/src/refresh-leads.ts`,
-- nunca no caminho de um request.
--
-- A precisão NÃO depende do GUC de sessão pg_trgm.similarity_threshold: cada MV
-- inclui um filtro explícito similarity(...) >= T. O refresh ainda assim faz
-- SET LOCAL do threshold (= T) por velocidade (o índice GIN devolve menos
-- candidatos). pg_trgm já existe (migração 021).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) LEI ↔ NIF (exato, alta confiança). Entidade nacional com Legal Entity
--    Identifier global do GLEIF — âncora dura para propriedade transfronteiriça.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_lead_lei AS
SELECT
  e.id                                                                AS entity_id,
  e.name                                                              AS entity_name,
  e.nif                                                               AS nif,
  l.lei                                                               AS lei,
  l.legal_name                                                        AS legal_name,
  l.legal_form                                                        AS legal_form,
  l.status                                                            AS lei_status,
  l.registration_authority                                           AS reg_authority,
  (COALESCE(e.as_contractor_value, 0) + COALESCE(e.as_authority_value, 0)) AS exposure,
  COALESCE(e.num_contracts, 0)                                        AS num_contracts
FROM entities e
JOIN lei_entities l ON l.registration_id = e.nif
WHERE e.nif IS NOT NULL AND e.nif <> ''
WITH NO DATA;
CREATE INDEX IF NOT EXISTS idx_mv_lead_lei_expo   ON mv_lead_lei (exposure DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_mv_lead_lei_entity ON mv_lead_lei (entity_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) Sancionado (empresa/organização) ↔ contratante nacional (trgm ≥ 0.82).
--    Filtra o lado das sanções a schema empresa/org + tópico "sanction" (poucos
--    milhares de 774k) para o join arrancar pelo lado pequeno e ser rápido.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_lead_sanction AS
SELECT
  e.id                                       AS entity_id,
  e.name                                     AS entity_name,
  e.nif                                      AS nif,
  s.id                                       AS sanction_id,
  s.name                                     AS sanction_name,
  s.schema                                   AS sanction_schema,
  s.topics                                   AS topics,
  s.countries                                AS countries,
  s.datasets                                 AS datasets,
  s.url                                      AS sanction_url,
  round(similarity(e.name, s.name)::numeric, 3) AS sim,
  COALESCE(e.as_contractor_value, 0)         AS exposure,
  COALESCE(e.num_contracts, 0)               AS num_contracts
FROM sanctions_pep s
JOIN entities e ON e.name % s.name
WHERE 'sanction' = ANY(s.topics)
  AND s.schema IN ('Company', 'Organization', 'LegalEntity')
  AND s.name IS NOT NULL AND length(s.name) >= 8
  AND similarity(e.name, s.name) >= 0.82
WITH NO DATA;
CREATE INDEX IF NOT EXISTS idx_mv_lead_sanction_sim    ON mv_lead_sanction (sim DESC);
CREATE INDEX IF NOT EXISTS idx_mv_lead_sanction_expo   ON mv_lead_sanction (exposure DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_mv_lead_sanction_entity ON mv_lead_sanction (entity_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3) Adjudicatário TED (procurement UE acima dos limiares) ↔ entidade nacional
--    (trgm ≥ 0.85), agregado por entidade: nº de notices + valor total UE.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_lead_ted AS
SELECT
  e.id                                       AS entity_id,
  e.name                                     AS entity_name,
  e.nif                                      AS nif,
  count(DISTINCT t.id)::int                  AS ted_notices,
  COALESCE(sum(t.value_eur), 0)              AS ted_value,
  round(max(similarity(e.name, t.supplier_name))::numeric, 3) AS sim,
  COALESCE(e.as_contractor_value, 0)         AS exposure,
  COALESCE(e.num_contracts, 0)               AS num_contracts
FROM ted_notices t
JOIN entities e ON e.name % t.supplier_name
WHERE t.supplier_name IS NOT NULL AND length(t.supplier_name) >= 8
  AND similarity(e.name, t.supplier_name) >= 0.85
GROUP BY e.id, e.name, e.nif, e.as_contractor_value, e.num_contracts
WITH NO DATA;
CREATE INDEX IF NOT EXISTS idx_mv_lead_ted_value  ON mv_lead_ted (ted_value DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_mv_lead_ted_entity ON mv_lead_ted (entity_id);
