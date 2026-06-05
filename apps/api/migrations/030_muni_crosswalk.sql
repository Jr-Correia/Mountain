-- Crosswalk município ↔ geocod (DICOFRE) ↔ distrito ↔ NUTS.
--
-- Activo-chave que liga indicadores INE (chaveados por geocod/region_code) a
-- contratos/eventos (chaveados por nome de município/distrito). Resolve o item
-- "Ativo a construir" do catálogo de dados.
--
-- geocod = código DICOFRE de 4 dígitos do município (DDCC: distrito + concelho),
-- o MESMO código usado em indicator_values.region_code (len 4). Os 2 primeiros
-- dígitos são o código de distrito DICOFRE (01–18 continente, 31/32 Madeira,
-- 41–49 Açores).

CREATE TABLE IF NOT EXISTS muni_crosswalk (
  geocod      text        PRIMARY KEY,   -- DICOFRE 4 dígitos do município
  municipio   text        NOT NULL,
  distrito    text        NOT NULL,
  nuts3       text,
  nuts2       text,
  raw         jsonb       NOT NULL,
  ingested_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_muni_crosswalk_municipio ON muni_crosswalk (municipio);
CREATE INDEX IF NOT EXISTS idx_muni_crosswalk_distrito  ON muni_crosswalk (distrito);
-- Índice trigram opcional para fuzzy-match de nomes (contratos vêm com grafias
-- variadas); só criado se a extensão pg_trgm existir (migração 021).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    CREATE INDEX IF NOT EXISTS idx_muni_crosswalk_municipio_trgm
      ON muni_crosswalk USING gin (municipio gin_trgm_ops);
  END IF;
END$$;
