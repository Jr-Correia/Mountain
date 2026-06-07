-- Série país×ano dos contratos (despesa total e nº de contratos por ano de
-- publicação). Alimenta o operador relate() do Observatório (Sub-projeto 1).
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_series_contracts AS
SELECT
  EXTRACT(YEAR FROM publication_date)::int AS period_year,
  SUM(value_eur)::numeric                  AS total_value,
  COUNT(*)::bigint                         AS n_contracts
FROM contracts
WHERE publication_date IS NOT NULL
GROUP BY 1
ORDER BY 1;

CREATE UNIQUE INDEX IF NOT EXISTS mv_series_contracts_year ON mv_series_contracts (period_year);
