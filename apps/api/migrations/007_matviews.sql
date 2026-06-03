-- Tabelas-resumo (materialized views) para escala de milhões: os detetores
-- pesados deixam de varrer `contracts` e passam a ler destes agregados, que são
-- recriados na ingestão. Reduz o cold-compute de ~minutos para segundos.

-- Agregados por par adjudicante↔adjudicatário.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_pair_totals AS
SELECT
  contracting_authority AS authority,
  contractor,
  count(*)::int                                   AS n,
  coalesce(sum(value_eur), 0)::float              AS total,
  max(value_eur)::float                           AS max_value,
  count(*) FILTER (WHERE procedure_type ILIKE '%ajuste%')::int             AS ajuste_n,
  coalesce(sum(value_eur) FILTER (WHERE procedure_type ILIKE '%ajuste%'), 0)::float AS ajuste_total,
  max(value_eur) FILTER (WHERE procedure_type ILIKE '%ajuste%')::float     AS ajuste_max_value,
  min(publication_date) FILTER (WHERE procedure_type ILIKE '%ajuste%')     AS ajuste_min_pub,
  max(publication_date) FILTER (WHERE procedure_type ILIKE '%ajuste%')     AS ajuste_max_pub
FROM contracts
WHERE contractor IS NOT NULL AND contracting_authority IS NOT NULL AND value_eur IS NOT NULL
GROUP BY 1, 2;

CREATE INDEX IF NOT EXISTS idx_mvpair_total      ON mv_pair_totals (total DESC);
CREATE INDEX IF NOT EXISTS idx_mvpair_authority  ON mv_pair_totals (authority);
CREATE INDEX IF NOT EXISTS idx_mvpair_contractor ON mv_pair_totals (contractor);

-- Agregados por adjudicante (entidade pública).
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_authority_totals AS
SELECT
  contracting_authority AS authority,
  count(*)::int                                   AS n,
  coalesce(sum(value_eur), 0)::float              AS total,
  count(*) FILTER (WHERE procedure_type ILIKE '%ajuste%')::int             AS ajuste_n,
  coalesce(sum(value_eur) FILTER (WHERE procedure_type ILIKE '%ajuste%'), 0)::float AS ajuste_total,
  count(*) FILTER (WHERE extract(month FROM coalesce(signing_date, publication_date)) = 12)::int AS dec_n,
  coalesce(sum(value_eur) FILTER (WHERE extract(month FROM coalesce(signing_date, publication_date)) = 12), 0)::float AS dec_total
FROM contracts
WHERE contracting_authority IS NOT NULL AND value_eur IS NOT NULL
GROUP BY 1;

CREATE INDEX IF NOT EXISTS idx_mvauth_authority ON mv_authority_totals (authority);
