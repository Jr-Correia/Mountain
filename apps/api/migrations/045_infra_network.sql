-- Infraestruturas de Portugal (IP, S.A.) — rede nacional ferroviária/rodoviária.
--
-- Fonte ACESSÍVEL (pública, sem login): dados.gov.pt, organização
--   "infraestruturas-de-portugal-s-a-1" (id 5eecd85a454ae353c2a1e2bc), 5 datasets:
--     - Rede Rodoviária Nacional         (rede-rodoviaria.zip — shapefile)
--     - Rede Ferroviária Nacional        (rede-ferroviaria.zip — shapefile)
--     - Estações e Apeadeiros            (estacoes-e-apeadeiros.xlsx + .zip)
--     - Ecopistas                        (ecopistas.zip — shapefile)
--     - Rede Nacional de Autoestradas    (WFS)
--   Verificado ao vivo 2026-06-06 via API uData (https://dados.gov.pt/api/1).
--
-- ESTE conector ingere o dataset TABULAR mais fácil — "Estações e Apeadeiros"
--   (XLSX, 571 linhas): cada estação/apeadeiro vira uma linha em infra_network.
--   Colunas reais do XLSX (sheet "Estações e Apeadeiros", verificadas ao vivo):
--     Designação | Estado | Desiggrupo | Designação Linha | Freguesia | Município | Distrito
--   O XLSX NÃO traz coordenadas — lat/lng ficam NULL (a geometria vive nos
--   shapefiles .zip, que são apenas archiveRaw + source_files, não parseados).
--
-- VALOR: nós da rede ferroviária nacional (estações/apeadeiros) por linha e
--   município → cruzar com obras/contratos da IP (contratos cuja entidade
--   adjudicante/contratante é "Infraestruturas de Portugal" ou cujo objeto
--   menciona a linha/estação). Mapa físico da malha ferroviária.
--
-- Join keys:
--   municipality ↔ muni_crosswalk.municipio                         (gin_trgm + btree)
--   municipality ↔ contracts.contracting_authority (obras IP)       (gin_trgm)
--   name/line    ↔ contracts.object_description (ex: "Linha do Norte") (gin_trgm)
--
-- id determinístico: "ip:estacoes:<kind>:<slug(name)>:<slug(line)>"
--   (name é distinto no dataset atual, mas (name,line) é a chave robusta).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS infra_network (
  id           text PRIMARY KEY,          -- "ip:estacoes:<kind>:<slug(name)>:<slug(line)>"
  source       text NOT NULL,             -- 'infraestruturas-portugal'
  dataset      text NOT NULL,             -- 'estacoes-e-apeadeiros'
  kind         text NOT NULL,             -- 'estação' | 'apeadeiro' | ... (Desiggrupo, normalizado)
  name         text NOT NULL,             -- Designação (nome da estação/apeadeiro)
  line         text,                      -- Designação Linha (ex: "Linha do Norte")
  status       text,                      -- Estado (ex: "Com Exploração")
  parish       text,                      -- Freguesia
  municipality text,                      -- Município
  district     text,                      -- Distrito
  lat          double precision,          -- NULL para esta fonte (sem geometria no XLSX)
  lng          double precision,
  raw          jsonb NOT NULL,            -- linha crua (map header→valor) — independência de terceiros
  ingested_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_infra_network_kind         ON infra_network (kind);
CREATE INDEX IF NOT EXISTS idx_infra_network_line         ON infra_network (line);
CREATE INDEX IF NOT EXISTS idx_infra_network_municipality ON infra_network (municipality);

-- Índices trigram para fuzzy-join de nome/linha contra contracts/entities.
CREATE INDEX IF NOT EXISTS idx_infra_network_name_trgm
  ON infra_network USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_infra_network_municipality_trgm
  ON infra_network USING gin (municipality gin_trgm_ops);
