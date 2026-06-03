-- Índices para acelerar os follow-ups de ids e o mapa de risco (filtram por
-- execution_location, que não tinha índice → seq scan de milhões).
CREATE INDEX IF NOT EXISTS idx_contracts_exec_loc ON contracts (execution_location);
-- Ajuda os follow-ups de ids por par (adjudicante+adjudicatário).
CREATE INDEX IF NOT EXISTS idx_contracts_auth_contr ON contracts (contracting_authority, contractor);
