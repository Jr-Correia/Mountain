-- OSM Overpass — Inventário físico de infraestrutura de Portugal.
--
-- Fonte ACESSÍVEL (pública, ODbL, sem login): OpenStreetMap via Overpass API
--   https://overpass-api.de/api/interpreter  (POST body = Overpass QL).
--   Recolha restrita a Portugal pela área ISO3166-1=PT (admin_level=2).
--   Categorias: hospitais, polícia, quartéis de bombeiros, farmácias,
--   centrais elétricas, escolas, abrigos. Cada elemento OSM (node/way) vira
--   uma linha; ways usam o ponto `center` (out center) como lat/lng.
--
-- VALOR: mapa físico do território — cruzar a localização de equipamentos
--   públicos com contratos/entidades. Um hospital ou município que aparece
--   como contracting_authority pode ser ligado ao seu POI físico (name/trgm),
--   e o município (addr:city) liga a muni_crosswalk.
--
-- Join keys:
--   municipality ↔ muni_crosswalk.municipio   (gin_trgm + btree)
--   name         ↔ entities.name | contracts.contracting_authority (gin_trgm)
--   lat/lng      → geocodificação / mapa (deck.gl)
--
-- id determinístico: "osm:<osm_type>:<osm_id>" (ex.: "osm:node:1256691734").

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS infrastructure_poi (
  id           text PRIMARY KEY,          -- "osm:<type>:<osm_id>"
  osm_type     text NOT NULL,             -- 'node' | 'way' | 'relation'
  osm_id       bigint NOT NULL,           -- id OSM (estável dentro do tipo)
  category     text NOT NULL,             -- 'hospital'|'police'|'fire_station'|'pharmacy'|'power_plant'|'school'|'shelter'
  name         text,                      -- tags.name (pode faltar)
  municipality text,                      -- tags addr:city (quando presente)
  lat          double precision,
  lng          double precision,
  tags         jsonb NOT NULL,            -- tags OSM (chave→valor)
  raw          jsonb NOT NULL,            -- elemento Overpass cru (independência de terceiros)
  ingested_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_infrastructure_poi_category     ON infrastructure_poi (category);
CREATE INDEX IF NOT EXISTS idx_infrastructure_poi_municipality ON infrastructure_poi (municipality);

-- Índice trigram para fuzzy-match de nomes (hospital/escola que surge como
-- contracting_authority em contracts ou como entities.name). pg_trgm garantido acima.
CREATE INDEX IF NOT EXISTS idx_infrastructure_poi_name_trgm
  ON infrastructure_poi USING gin (name gin_trgm_ops);
