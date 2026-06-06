-- Estabelecimentos turísticos LICENCIADOS do Turismo de Portugal (ArcGIS Hub).
-- VALOR ANTI-CORRUPÇÃO: entidades licenciadas (Alojamento Local, Empreendimentos
-- Turísticos, Agências de Viagens RNAVT, CASINOS e BINGOS) cruzáveis com
-- entities/contracts/company_officers por NOME + MUNICÍPIO (e NIF quando existe).
-- Casinos/bingos são alvos de alto interesse (concessões de jogo, beneficiários).
--
-- Fonte (verificada 2026-06-05): https://dadosabertos.turismodeportugal.pt
--   Feed DCAT-US: /api/feed/dcat-us/1.1.json (~34 datasets com FeatureServer ArcGIS).
--   Cada dataset escolhido é lido via ArcGIS REST FeatureServer:
--     <featureServerUrl>/0/query?where=1=1&outFields=*&f=json&resultOffset=N&resultRecordCount=1000
--   (paginação por resultOffset até features vazias; respeita exceededTransferLimit).
--
-- Chave primária: id determinístico = "<kind>:<registration_num|objectid>" (estável
-- entre ingestões). raw guarda os attributes integrais (preservação máxima).

CREATE TABLE IF NOT EXISTS tourism_establishments (
  id               text PRIMARY KEY,           -- "<kind>:<chave estável>" (ex: alojamento-local:123456)
  kind             text NOT NULL,              -- alojamento-local|empreendimento|agencia-viagens|casino|bingo|outro
  name             text,                       -- Denominacao
  registration_num text,                       -- NrRNAL / RNET / NrRNAVT (nº de registo no respetivo registo nacional)
  municipality     text,                       -- Concelho (join key principal)
  district         text,                       -- Distrito
  nif              text,                        -- NIF/NIPC quando presente na fonte (raro)
  lat              double precision,           -- WGS84
  lng              double precision,           -- WGS84
  status           text,                       -- Situacao/Modalidade/estado quando aplicável
  raw              jsonb NOT NULL,             -- attributes ArcGIS integrais
  ingested_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tourism_municipality ON tourism_establishments (municipality);
CREATE INDEX IF NOT EXISTS idx_tourism_nif          ON tourism_establishments (nif);
CREATE INDEX IF NOT EXISTS idx_tourism_kind         ON tourism_establishments (kind);
-- Pesquisa por nome (cruzamento difuso com entidades/contratos por denominação).
CREATE INDEX IF NOT EXISTS idx_tourism_name_trgm    ON tourism_establishments
  USING gin (name gin_trgm_ops);
