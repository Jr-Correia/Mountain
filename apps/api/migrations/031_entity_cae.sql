-- Classificação de Atividade Económica (CAE) por NIF/NIPC.
-- Fonte: www.sicae.pt (SICAE — Sistema de Informação da Classificação Portuguesa
--        de Atividades Económicas; MJ/IRN + Finanças + INE) — Consulta.aspx por NIPC.
--
-- Enriquece as entidades com o setor de atividade (CAE Rev.4), que não tínhamos.
-- Tabela separada keyed por nif (mais limpa e joinável) em vez de colunas em entities.
--
-- Join keys:
--   nif ↔ entities.nif | contracts.contractor_nif | contracts.contracting_nif
--       | company_officers.company_nif | eu_grants.beneficiary_nif
--
-- cae_principal / cae_secundarios são códigos CAE de 5 dígitos (Rev.4).

CREATE TABLE IF NOT EXISTS entity_cae (
  nif             text PRIMARY KEY,
  cae_principal   text,         -- código CAE principal (5 dígitos), ex.: "70100"
  cae_secundarios text[] NOT NULL DEFAULT '{}',  -- códigos CAE secundários
  firma           text,         -- denominação social tal como consta no SICAE
  raw             jsonb NOT NULL,
  ingested_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_entity_cae_principal   ON entity_cae (cae_principal);
CREATE INDEX IF NOT EXISTS idx_entity_cae_secundarios ON entity_cae USING gin (cae_secundarios);
