-- Data de decisão de adjudicação (vinha só no raw; promovida a coluna indexada
-- para o detetor de anomalia temporal não ter de varrer o jsonb de milhões de linhas).
ALTER TABLE contracts ADD COLUMN IF NOT EXISTS adjudication_date date;
CREATE INDEX IF NOT EXISTS idx_contracts_adjdate ON contracts (adjudication_date);
