-- Administradores/gerentes de empresas — substituto legal do RCBE.
-- Fonte: publicacoes.mj.pt (IRN/MJ) — atos de registo comercial por NIF/NIPC.
--
-- NOTA: Estes são atos societários PÚBLICOS (managers/directors), NÃO o RCBE
-- (beneficiário efetivo — legalmente restrito). A tabela cobre cargo de gerência
-- e administração publicados no portal de publicações do Ministério da Justiça.
--
-- Join keys:
--   company_nif  ↔ entities.nif | contracts.contractor_nif | eu_grants.beneficiary_nif
--   person_name  ↔ office_holders.holder | politicians.name  (fuzzy, pg_trgm)

CREATE TABLE IF NOT EXISTS company_officers (
  id               text PRIMARY KEY,
  company_nif      text,
  company_name     text,
  person_name      text,
  role             text,        -- "gerente" | "administrador" | ...
  act_type         text,        -- tipo de ato: "Nomeação" | "Cessação" | "Alteração" | ...
  start_date       date,
  end_date         date,
  publication_id   text,        -- lngIdPublicacao na fonte
  url              text,
  raw              jsonb NOT NULL,
  ingested_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_officers_nif    ON company_officers (company_nif);
CREATE INDEX IF NOT EXISTS idx_officers_person ON company_officers USING gin (person_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_officers_role   ON company_officers (role);
