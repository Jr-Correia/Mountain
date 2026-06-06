-- 4 novos tipos de lead de cruzamento (desenhados via workflow de investigação).
-- Todas WITH NO DATA → populadas por refreshLeadMatViews()/leads:refresh.
-- As 3 por NOME (media/interesses/eleito) usam pg_trgm com filtro explícito
-- similarity()>=0.9 e refrescam sob SET LOCAL pg_trgm.similarity_threshold=0.9.
-- A certificada é junção EXATA por NIF.

-- ── 1) MEDIA: dono/operador de órgão de comunicação que é adjudicatário ───────
-- Captura mediática / conflito de imprensa. media_ownership (ERC) NÃO traz NIF
-- (owner_nif/media_nif 100% vazios) → junção por owner_name (trgm ≥0.9). Só
-- papéis de PROPRIEDADE (operador/proprietário/titular), exclui cargos editoriais.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_lead_media AS
SELECT
  e.id                                              AS entity_id,
  e.name                                            AS entity_name,
  e.nif                                             AS nif,
  count(DISTINCT m.media_outlet)::int               AS media_count,
  (array_agg(DISTINCT m.media_outlet ORDER BY m.media_outlet))[1:6] AS media_outlets,
  (array_agg(DISTINCT m.role))[1:5]                 AS roles,
  max(similarity(e.name, m.owner_name))::float      AS sim,
  COALESCE(e.as_contractor_value, 0)                AS exposure,
  COALESCE(e.num_contracts, 0)                      AS num_contracts
FROM entities e
JOIN media_ownership m ON e.name % m.owner_name AND similarity(e.name, m.owner_name) >= 0.9
WHERE e.as_contractor_value > 0
  AND m.owner_name IS NOT NULL AND length(m.owner_name) >= 8
  AND m.role IN ('operador','proprietário','titular')
GROUP BY e.id, e.name, e.nif, e.as_contractor_value, e.num_contracts
WITH NO DATA;
CREATE INDEX IF NOT EXISTS idx_mv_lead_media_exposure ON mv_lead_media (exposure DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_mv_lead_media_entity   ON mv_lead_media (entity_id);

-- ── 2) INTERESSES: entidade no registo de interesses de deputado + contrato ───
-- Conflito de interesse. mp_interests.entity_nif 100% NULL → junção por
-- entity_name (trgm ≥0.9). is_public_org despromove câmaras/universidades/IPSS
-- (o "interesse" é um cargo público, não um conflito empresarial privado).
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_lead_interesses AS
SELECT
  e.id                                              AS entity_id,
  e.name                                            AS entity_name,
  e.nif                                             AS nif,
  count(DISTINCT i.deputy_name)::int                AS deputy_count,
  (array_agg(DISTINCT i.deputy_name))[1:5]          AS deputies,
  (array_agg(DISTINCT i.category))[1:5]             AS categories,
  max(similarity(e.name, i.entity_name))::float     AS sim,
  bool_or(e.name ~* '(c[aâ]mara|munic[ií]pio|universidade|instituto|polit[eé]cnico|faculdade|comunidade intermunicipal|miseric[oó]rdia|cruz vermelha|bombeiros|federa[cç][aã]o|junta de freguesia|seguran[cç]a social|sport|clube|futebol)') AS is_public_org,
  COALESCE(e.as_contractor_value, 0)                AS exposure,
  COALESCE(e.num_contracts, 0)                      AS num_contracts
FROM entities e
JOIN mp_interests i ON e.name % i.entity_name AND similarity(e.name, i.entity_name) >= 0.9
WHERE i.entity_name IS NOT NULL AND length(i.entity_name) >= 5
  AND COALESCE(e.as_contractor_value, 0) > 0
GROUP BY e.id, e.name, e.nif, e.as_contractor_value, e.num_contracts
WITH NO DATA;
CREATE INDEX IF NOT EXISTS idx_mv_lead_interesses_exposure ON mv_lead_interesses (exposure DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_mv_lead_interesses_entity   ON mv_lead_interesses (entity_id);

-- ── 3) CERTIFICADA: formadora certificada (DGERT) que é adjudicatária ─────────
-- Junção EXATA por NIF (certified_entities.nif ↔ entities.nif). Valor moderado
-- (formação financiada por FSE/PRR/FEDER → concentração de fundos a vigiar).
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_lead_certificada AS
SELECT
  e.id                                       AS entity_id,
  e.name                                     AS entity_name,
  e.nif                                      AS nif,
  (array_agg(c.certifier ORDER BY c.name))[1] AS certifier,
  (array_agg(c.status ORDER BY c.name))[1]   AS cert_status,
  (array_agg(c.areas ORDER BY c.name))[1]    AS areas,
  count(DISTINCT c.id)::int                  AS cert_count,
  COALESCE(e.as_contractor_value, 0)         AS exposure,
  COALESCE(e.num_contracts, 0)               AS num_contracts
FROM entities e
JOIN certified_entities c ON c.nif = e.nif
WHERE e.nif IS NOT NULL AND e.nif <> ''
GROUP BY e.id, e.name, e.nif, e.as_contractor_value, e.num_contracts
WITH NO DATA;
CREATE INDEX IF NOT EXISTS idx_mv_lead_certificada_exposure ON mv_lead_certificada (exposure DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_mv_lead_certificada_entity   ON mv_lead_certificada (entity_id);

-- ── 4) ELEITO: eleito local cujo NOME casa com um adjudicatário público ───────
-- Sinal-ouro de conflito de interesses (presidente de junta/câmara que adjudica
-- ao Estado em nome próprio). elected_officials SEM NIF → junção por person_name
-- (trgm ≥0.9). Pessoa↔pessoa: ALTO risco de homónimos → PISTA p/ juiz-IA.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_lead_eleito AS
SELECT
  e.id                                          AS entity_id,
  e.name                                        AS entity_name,
  e.nif                                         AS nif,
  count(DISTINCT eo.id)::int                    AS official_count,
  max(similarity(eo.person_name, e.name))::float AS sim,
  (array_agg(DISTINCT eo.person_name))[1:3]     AS matched_names,
  (array_agg(DISTINCT eo.office))[1:5]          AS offices,
  (array_agg(DISTINCT eo.municipality))[1:5]    AS municipalities,
  (array_agg(DISTINCT eo.party) FILTER (WHERE eo.party IS NOT NULL))[1:5] AS parties,
  COALESCE(e.as_contractor_value, 0)            AS exposure,
  COALESCE(e.num_contracts, 0)                  AS num_contracts
FROM entities e
JOIN elected_officials eo ON eo.person_name % e.name AND similarity(eo.person_name, e.name) >= 0.9
WHERE e.name IS NOT NULL AND e.name <> ''
  AND eo.person_name IS NOT NULL AND eo.person_name <> ''
  AND e.as_contractor_value > 0
GROUP BY e.id, e.name, e.nif, e.as_contractor_value, e.num_contracts
WITH NO DATA;
CREATE INDEX IF NOT EXISTS idx_mv_lead_eleito_expo   ON mv_lead_eleito (exposure DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_mv_lead_eleito_entity ON mv_lead_eleito (entity_id);
