-- ERC — Transparência dos Media / Registo de OCS.
-- Mapeia QUEM controla os media: operador (titular do OCS), responsáveis de
-- programação/informação (órgãos sociais editoriais) e — quando disponível —
-- participações qualificadas (≥5%), membros de órgãos sociais e fluxos
-- financeiros declarados.
--
-- Fonte ACESSÍVEL (público, sem login): Registo de OCS publicado pela ERC em
--   Google Sheets (uma folha por tipo de OCS: TV, rádio, imprensa, online…).
--   Listagem: https://www.erc.pt/pt/registo-de-ocs/listagem-de-registos-
--   Export CSV: https://docs.google.com/spreadsheets/d/<id>/export?format=csv
--   Dá: media_outlet (serviço de programas), operador (owner_name, role='operador'),
--       responsável programação/informação (organ members).
--
-- Fonte RESTRITA (login-gated, NÃO público): a "Plataforma da Transparência"
--   https://transparencia.erc.pt/ exige autenticação (/Account/Login, ASP.NET).
--   É onde os media SUBMETEM as declarações de titularidade ≥5% / órgãos sociais /
--   fluxos financeiros. As colunas stake_pct / organ / declared_flow_eur existem
--   para acolher esses dados quando uma fonte pública/aberta os disponibilizar
--   (ex.: relatório anual ERC, dados.gov.pt). Ver docs/data-catalog.md.
--
-- Join keys:
--   owner_nif   ↔ entities.nif | contracts.contractor_nif (nif_adjudicatario)
--   owner_name  ↔ politicians.name | company_officers.person_name
--   media_nif   ↔ entities.nif (a empresa operadora do OCS)

CREATE TABLE IF NOT EXISTS media_ownership (
  id                text PRIMARY KEY,
  media_outlet      text,            -- nome do OCS / serviço de programas
  media_nif         text,            -- NIF da empresa operadora (9 dígitos), se conhecido
  owner_name        text,            -- nome do titular / operador / membro de órgão
  owner_nif         text,            -- NIF do titular (9 dígitos), se conhecido
  stake_pct         numeric(7,4),    -- participação qualificada % (titularidade ≥5%)
  role              text,            -- 'operador' | 'responsável de programação' | 'responsável de informação' | 'titular' | …
  organ             text,            -- órgão social / direção (ex.: 'Direção de Informação')
  declared_flow_eur numeric(16,2),   -- fluxo financeiro declarado (€), quando disponível
  period            text,            -- período de referência (ex.: '2025', 'registo')
  url               text,            -- URL de origem (folha de registo / página)
  raw               jsonb NOT NULL,
  ingested_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_media_ownership_media_nif   ON media_ownership (media_nif);
CREATE INDEX IF NOT EXISTS idx_media_ownership_owner_nif   ON media_ownership (owner_nif);
CREATE INDEX IF NOT EXISTS idx_media_ownership_owner_name_trgm
  ON media_ownership USING gin (owner_name gin_trgm_ops);
