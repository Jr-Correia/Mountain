-- Modificações contratuais (aditamentos) do Portal BASE / IMPIC. Cada linha é uma
-- alteração a um contrato (idcontrato), com o preço alterado, fundamento e datas.
CREATE TABLE IF NOT EXISTS contract_amendments (
  id                  text PRIMARY KEY,
  contract_id         text NOT NULL,
  reason              text,          -- fundamento legal (modifContratoFundamento)
  act_type            text,          -- tipo de ato (modifContratoTipoAto)
  amendment_date      date,
  publication_date    date,
  altered_price       numeric(16,2), -- modifContratoPrecoAlterado
  execution_deadline  int,           -- modifPrazoExecucao (dias)
  year                int,
  raw                 jsonb NOT NULL,
  ingested_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_amendments_contract ON contract_amendments (contract_id);
CREATE INDEX IF NOT EXISTS idx_amendments_year     ON contract_amendments (year);
