-- Recria mv_lead_ted para incluir um fornecedor TED representativo (o de maior
-- valor que casou com o nome da entidade). Necessário para o juiz-IA poder
-- comparar a identidade (entidade PT ↔ adjudicatário TED) e para a UI mostrar
-- "ganhou como 'X' no TED". MVs não suportam ADD COLUMN → DROP + CREATE (WITH NO
-- DATA, instantâneo; repopulada por refreshLeadMatViews / leads:refresh).
DROP MATERIALIZED VIEW IF EXISTS mv_lead_ted;
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_lead_ted AS
SELECT
  e.id                                       AS entity_id,
  e.name                                     AS entity_name,
  e.nif                                      AS nif,
  count(DISTINCT t.id)::int                  AS ted_notices,
  COALESCE(sum(t.value_eur), 0)              AS ted_value,
  (array_agg(t.supplier_name ORDER BY t.value_eur DESC NULLS LAST))[1] AS supplier_sample,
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
