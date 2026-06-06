-- PRR — Beneficiários/operações (Estrutura de Missão PRR). PT2020/PT2030: fast-follow.
-- Fonte primária: Dataset "Estrutura de Missão PRR - Entidades" (dados.gov.pt)
-- Slug: dataset-estrutura-de-missao-prr-entidades-1
-- Colunas nativas: cd_entidade, nif_entidade, ds_entidade, papel_entidade,
--   atividade_economica, localizacao_sede, valor_contratado, valor_pago, cd_projeto
--
-- Join keys: beneficiary_nif ↔ entities.nif | contracts.nif_adjudicatario
--            municipality    ↔ contracts.municipality | municipalities.name

CREATE TABLE IF NOT EXISTS eu_grants (
  id                text PRIMARY KEY,
  programme         text,
  fund              text,
  beneficiary_name  text,
  beneficiary_nif   text,
  operation_title   text,
  approved_amount   numeric(16,2),
  paid_amount       numeric(16,2),
  municipality      text,
  region            text,
  start_date        date,
  end_date          date,
  status            text,
  url               text,
  raw               jsonb NOT NULL,
  ingested_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_eu_grants_nif  ON eu_grants (beneficiary_nif);
CREATE INDEX IF NOT EXISTS idx_eu_grants_muni ON eu_grants (municipality);
CREATE INDEX IF NOT EXISTS idx_eu_grants_prog ON eu_grants (programme);
