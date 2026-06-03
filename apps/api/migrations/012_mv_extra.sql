-- MVs adicionais para os detetores do signals-extra deixarem de varrer os
-- milhões de contratos (CPV genérico por autoridade; monopólio por zona).

-- Por autoridade, entre contratos de alto valor (>=50k): quantos sem CPV válido.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_authority_cpv AS
SELECT
  contracting_authority AS authority,
  count(*)::int                                                            AS hi_n,
  count(*) FILTER (WHERE cpv IS NULL OR length(trim(cpv)) < 4)::int         AS no_cpv_n,
  coalesce(sum(value_eur) FILTER (WHERE cpv IS NULL OR length(trim(cpv)) < 4), 0)::float AS no_cpv_total
FROM contracts
WHERE value_eur >= 50000 AND contracting_authority IS NOT NULL
GROUP BY 1;
CREATE INDEX IF NOT EXISTS idx_mvauthcpv_authority ON mv_authority_cpv (authority);

-- Por zona (execution_location) × fornecedor: nº e valor (para monopólio territorial).
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_geo_contractor AS
SELECT
  execution_location AS zone,
  contractor,
  count(*)::int                      AS n,
  coalesce(sum(value_eur), 0)::float AS total
FROM contracts
WHERE execution_location IS NOT NULL AND contractor IS NOT NULL AND value_eur IS NOT NULL
GROUP BY 1, 2;
CREATE INDEX IF NOT EXISTS idx_mvgeo_zone ON mv_geo_contractor (zone);
