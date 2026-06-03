-- Índices PARCIAIS para os detetores por-contrato: cada índice só contém as
-- linhas que satisfazem o filtro do detetor (uma fração minúscula dos 2,17M),
-- por isso o detetor deixa de varrer a tabela e passa a index scan instantâneo.
-- Não mudam resultados — só aceleram (fecham os ~51s de warm de fundo).

-- Derrapagem: preço final > 115% do contratual.
CREATE INDEX IF NOT EXISTS idx_contracts_derrapagem ON contracts ((final_value_eur - value_eur) DESC)
  WHERE value_eur > 1000 AND final_value_eur > value_eur * 1.15;

-- Valor redondo (múltiplo de 10 000 €, >= 50k).
CREATE INDEX IF NOT EXISTS idx_contracts_redondo ON contracts (value_eur DESC)
  WHERE value_eur >= 50000 AND mod(value_eur::numeric, 10000) = 0;

-- Prazo curto: celebração <= 3 dias após publicação, alto valor.
CREATE INDEX IF NOT EXISTS idx_contracts_prazocurto ON contracts (value_eur DESC)
  WHERE signing_date >= publication_date AND (signing_date - publication_date) <= 3 AND value_eur >= 50000;

-- Anomalia temporal: celebrado antes de adjudicado OU > 1 ano depois.
CREATE INDEX IF NOT EXISTS idx_contracts_anomalia ON contracts (id)
  WHERE signing_date IS NOT NULL AND adjudication_date IS NOT NULL
    AND (signing_date < adjudication_date OR signing_date > adjudication_date + 365);

-- Perto do limite legal: bandas logo abaixo de 20k / 30k / 75k.
CREATE INDEX IF NOT EXISTS idx_contracts_pertolimite ON contracts (value_eur DESC)
  WHERE (value_eur >= 19000 AND value_eur < 20000)
     OR (value_eur >= 28500 AND value_eur < 30000)
     OR (value_eur >= 71250 AND value_eur < 75000);
