-- DGERT — Entidades Formadoras Certificadas.
-- Entidades de formação profissional certificadas pela DGERT (Direção-Geral do
-- Emprego e das Relações de Trabalho). Identificáveis por NIF/NIPC.
--
-- VALOR: muita formação é financiada por FSE/PRR/FEDER. Uma entidade certificada
--   que ganha subvenções europeias (eu_grants) e/ou contratos públicos é um lead.
--   Cruzamento direto por NIF com entities / contracts / eu_grants.
--
-- Fonte ACESSÍVEL (público, sem login): Balcão DGERT (Certifica) →
--   "Pesquisa entidades formadoras certificadas DGERT".
--   Portal Nuxt (masterlink.pt) cuja lista é servida por uma API BI TableReport
--   em JSON: GET /bi/tablereport/9336/17219/0?page=N&rpp=R
--   (header X-Client-ID: dgert-ctx). Ver docs/data-catalog.md + sources/dgert.
--
-- NOTA sobre status: a lista pública contém APENAS entidades ATUALMENTE
--   certificadas — não expõe coluna de estado nem datas de certificação. Por isso
--   status assume 'certificada' por omissão; certified_since fica null (não há
--   data na fonte). As colunas status/certified_since existem para acomodar
--   revogada/caducada caso uma fonte futura (DRE/atos) as forneça.
--
-- Join keys:
--   nif ↔ entities.nif | contracts.contractor_nif | eu_grants.beneficiary_nif

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS certified_entities (
  id              text PRIMARY KEY,        -- 'dgert:<nif>' (ou 'dgert:row-<linha>' se NIF ausente)
  nif             text,                    -- NIPC/NIF, 9 dígitos normalizados (join key principal)
  name            text,                    -- denominação social
  certifier       text NOT NULL DEFAULT 'DGERT',
  areas           text[],                  -- áreas de educação/formação (CNAEF), ex.: ['090','345','862']
  status          text,                    -- 'certificada' | 'revogada' | 'caducada'
  certified_since date,                    -- data de certificação (null: não exposta pela fonte pública)
  url             text,                    -- URL de origem (portal de pesquisa DGERT)
  raw             jsonb NOT NULL,
  ingested_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_certified_entities_nif    ON certified_entities (nif);
CREATE INDEX IF NOT EXISTS idx_certified_entities_status ON certified_entities (status);
CREATE INDEX IF NOT EXISTS idx_certified_entities_name_trgm
  ON certified_entities USING gin (name gin_trgm_ops);
