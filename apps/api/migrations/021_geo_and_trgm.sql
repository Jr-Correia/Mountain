-- Performance: pré-computar a geografia de risco e indexar o ILIKE do cruzamento
-- municipal. Tira do warm o parsing de execution_location (~28s em 2M linhas ×2)
-- e o N+1 de full scans do impactByMunicipality.

-- Risco por (distrito, concelho), já parseado de execution_location. O
-- riskByGeography passa a reagregar esta MV (algumas centenas de linhas) em vez
-- de varrer ~2M contratos e fazer regexp_replace+split_part por linha em cada warm.
-- O parsing acontece UMA vez no REFRESH (na ingestão), não duas vezes por warm.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_geo_risk AS
WITH first_loc AS (
  -- multi-localização vem separada por newline OU por tags <BR/>; normaliza as
  -- tags para newline e fica só com a primeira localização.
  SELECT split_part(regexp_replace(execution_location, '<[^>]*>', chr(10), 'g'), chr(10), 1) AS part,
         value_eur, procedure_type
  FROM contracts
  WHERE execution_location IS NOT NULL AND value_eur IS NOT NULL
), loc AS (
  SELECT regexp_replace(btrim(split_part(part, ',', 2)), '\s+', ' ', 'g') AS district,
         regexp_replace(btrim(split_part(part, ',', 3)), '\s+', ' ', 'g') AS municipality,
         value_eur, procedure_type
  FROM first_loc
)
SELECT district, municipality,
  count(*)::int                                                       AS n,
  coalesce(sum(value_eur), 0)::float                                  AS total,
  count(*) FILTER (WHERE procedure_type ILIKE '%ajuste%')::int        AS ajuste_n,
  coalesce(sum(value_eur) FILTER (WHERE procedure_type ILIKE '%ajuste%'), 0)::float AS ajuste_total,
  count(*) FILTER (WHERE procedure_type ILIKE '%ajuste%' AND (
    (value_eur >= 19000 AND value_eur < 20000) OR
    (value_eur >= 28500 AND value_eur < 30000) OR
    (value_eur >= 71250 AND value_eur < 75000)))::int                 AS near_n
FROM loc
WHERE district <> '' AND district <> 'Portugal'
GROUP BY 1, 2;
CREATE INDEX IF NOT EXISTS idx_mvgeorisk_district ON mv_geo_risk (district);

-- impactByMunicipality faz `contracting_authority ILIKE '%nome%'` (wildcard à
-- esquerda) — um btree normal não serve, daí o full scan por município (N+1).
-- pg_trgm torna o ILIKE indexável, e a query passa a ser uma só (LATERAL).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_contracts_authority_trgm ON contracts USING gin (contracting_authority gin_trgm_ops);
