-- Geocodificação dos contratos (Observatório Sub-projeto 3).
-- geocod = DICOFRE 4 dígitos via muni_crosswalk; desbloqueia cruzamentos município×ano.
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS geocod text;

CREATE INDEX IF NOT EXISTS idx_contracts_geocod
  ON contracts (geocod) WHERE geocod IS NOT NULL;

-- Série município×ano (só linhas com geocod resolvido).
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_series_contracts_muni AS
SELECT
  geocod,
  EXTRACT(YEAR FROM publication_date)::int AS period_year,
  SUM(value_eur)::numeric                  AS total_value,
  COUNT(*)::bigint                         AS n_contracts
FROM contracts
WHERE publication_date IS NOT NULL AND geocod IS NOT NULL
GROUP BY 1, 2
ORDER BY 1, 2;

CREATE UNIQUE INDEX IF NOT EXISTS mv_series_contracts_muni_geocod_year
  ON mv_series_contracts_muni (geocod, period_year);
