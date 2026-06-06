-- Lead "subsídio + contrato": entidades que recebem subsídios EU/PAC (eu_grants)
-- E ganham contratos públicos (estão em entities, derivada de contracts). Junção
-- EXATA por NIF (beneficiary_nif ↔ entities.nif) → alta confiança, sem juiz-IA.
-- Padrão de captura/concentração de dinheiro público a vigiar. WITH NO DATA —
-- populada por refreshLeadMatViews() / leads:refresh.
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_lead_subsidio AS
SELECT
  e.id                                       AS entity_id,
  e.name                                     AS entity_name,
  e.nif                                      AS nif,
  count(DISTINCT g.id)::int                  AS grant_count,
  COALESCE(sum(g.approved_amount), 0)        AS subsidy_approved,
  COALESCE(sum(g.paid_amount), 0)            AS subsidy_paid,
  (array_agg(DISTINCT g.programme))[1:5]     AS programmes,
  COALESCE(e.as_contractor_value, 0)         AS exposure,
  COALESCE(e.num_contracts, 0)               AS num_contracts
FROM entities e
JOIN eu_grants g ON g.beneficiary_nif = e.nif
WHERE e.nif IS NOT NULL AND e.nif <> ''
GROUP BY e.id, e.name, e.nif, e.as_contractor_value, e.num_contracts
WITH NO DATA;
CREATE INDEX IF NOT EXISTS idx_mv_lead_subsidio_paid   ON mv_lead_subsidio (subsidy_paid DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_mv_lead_subsidio_entity ON mv_lead_subsidio (entity_id);
