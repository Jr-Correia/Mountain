-- Exclui geocod '' (irrecuperável) da MV município×ano.
DROP MATERIALIZED VIEW IF EXISTS mv_series_contracts_muni;
CREATE MATERIALIZED VIEW mv_series_contracts_muni AS
SELECT
  geocod,
  EXTRACT(YEAR FROM publication_date)::int AS period_year,
  SUM(value_eur)::numeric                  AS total_value,
  COUNT(*)::bigint                         AS n_contracts
FROM contracts
WHERE publication_date IS NOT NULL
  AND geocod IS NOT NULL
  AND geocod <> ''
GROUP BY 1, 2
ORDER BY 1, 2;

CREATE UNIQUE INDEX IF NOT EXISTS mv_series_contracts_muni_geocod_year
  ON mv_series_contracts_muni (geocod, period_year);
