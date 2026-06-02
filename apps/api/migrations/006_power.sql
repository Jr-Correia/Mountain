-- P0 — Poder político ao longo do tempo. A espinha dorsal "quem governava quando".
-- Tudo com datas para responder a whoGoverned(date) e cruzar com contratos/eventos/sinais.

CREATE TABLE IF NOT EXISTS parties (
  id        text PRIMARY KEY,   -- sigla normalizada, ex. 'PS', 'PSD', 'CDS-PP'
  name      text NOT NULL,
  founded   date,
  spectrum  text,               -- esquerda | centro-esquerda | centro | centro-direita | direita
  color     text                -- hex para a UI
);

CREATE TABLE IF NOT EXISTS governments (
  id          text PRIMARY KEY,        -- ex. 'gov-24'
  number      int,                     -- nº do Governo Constitucional (1..)
  name        text NOT NULL,           -- 'XXIV Governo Constitucional'
  start_date  date NOT NULL,
  end_date    date,                    -- NULL = em funções
  pm          text NOT NULL,           -- primeiro-ministro
  parties     text[] NOT NULL DEFAULT '{}',
  notes       text,
  source      text
);
CREATE INDEX IF NOT EXISTS idx_gov_start ON governments (start_date);

CREATE TABLE IF NOT EXISTS politicians (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  aliases     text[] NOT NULL DEFAULT '{}',
  birth_date  date,
  main_party  text,
  wikidata_id text
);
CREATE INDEX IF NOT EXISTS idx_pol_name ON politicians USING gin (to_tsvector('portuguese', coalesce(name,'')));

-- Titulares de cargos (PM, Presidente, ministros, secretários de Estado...).
CREATE TABLE IF NOT EXISTS office_holders (
  id            bigserial PRIMARY KEY,
  holder        text NOT NULL,         -- nome da pessoa
  office        text NOT NULL,         -- 'Primeiro-Ministro' | 'Presidente da República' | 'Ministro das Finanças' ...
  organization  text,                  -- ministério/organismo
  party         text,
  start_date    date NOT NULL,
  end_date      date,                  -- NULL = em funções
  government_id text,                  -- liga a governments.id quando aplicável
  source        text
);
CREATE INDEX IF NOT EXISTS idx_office_dates  ON office_holders (start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_office_office ON office_holders (office);
CREATE INDEX IF NOT EXISTS idx_office_gov    ON office_holders (government_id);

-- Autarcas (presidentes de câmara) por município e mandato.
CREATE TABLE IF NOT EXISTS mandates (
  id            bigserial PRIMARY KEY,
  municipality  text NOT NULL,
  holder        text NOT NULL,
  party         text,
  start_date    date NOT NULL,
  end_date      date,
  source        text
);
CREATE INDEX IF NOT EXISTS idx_mandates_muni  ON mandates (municipality);
CREATE INDEX IF NOT EXISTS idx_mandates_dates ON mandates (start_date, end_date);

CREATE TABLE IF NOT EXISTS elections (
  id       text PRIMARY KEY,           -- ex. 'leg-2024'
  type     text NOT NULL,              -- legislativas | presidenciais | autarquicas | europeias
  date     date NOT NULL,
  results  jsonb NOT NULL DEFAULT '{}',-- { "PS": 28.7, "AD": 29.5, ... }
  turnout  numeric(5,2),
  winner   text,
  source   text
);
CREATE INDEX IF NOT EXISTS idx_elections_date ON elections (date);
