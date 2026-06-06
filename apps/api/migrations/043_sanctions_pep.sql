-- OpenSanctions — sanções consolidadas + Pessoas Politicamente Expostas (PEP).
-- ALTO VALOR: permite rastrear adjudicatários/empresários/políticos PT contra
-- listas internacionais de sanções (OFAC, UE, ONU, ...) e listas de PEP.
--
-- Fonte ACESSÍVEL (público, sem login/API key):
--   OpenSanctions bulk data — https://data.opensanctions.org/
--   Coleção "sanctions" (≈283k entidades) e/ou "peps".
--   Ficheiro: entities.ftm.json  (JSON line-delimited; 1 entidade FtM por linha)
--   URL latest (redirect → data datada):
--     https://data.opensanctions.org/datasets/latest/sanctions/entities.ftm.json
--     https://data.opensanctions.org/datasets/latest/peps/entities.ftm.json
--   index.json da coleção dá version + lista de resources.
--
-- Licença: Creative Commons 4.0 Attribution-NonCommercial (CC-BY-NC 4.0).
--   Uso não-comercial (OSINT / investigação cívica) é livre, com atribuição a
--   OpenSanctions. Uso comercial requer licença paga. Ver:
--   https://www.opensanctions.org/licensing/
--
-- Modelo FollowTheMoney (FtM) por entidade:
--   id          : id estável OpenSanctions (ex: "NK-...")  → PK
--   schema      : "Person" | "Company" | "Organization" | "LegalEntity" | ...
--   caption     : nome de exibição (→ name)
--   datasets    : array de fontes (ex: ["us_ofac_sdn","eu_fsf"])
--   target      : bool (entidade alvo, não auxiliar)
--   properties  : { name[], alias[], country[], topics[], birthDate[], sourceUrl[], ... }
--     topics ex: "sanction", "role.pep", "crime", "debarment", "sanction.linked"
--
-- Join keys (cruzamento — gin_trgm sobre name):
--   name ↔ entities.name              (empresa sancionada que existe em PT)
--   name ↔ politicians.name           (PEP que é político PT)
--   name ↔ contracts.contractor_name  (entidade sancionada/PEP que ganha contratos = pista forte)

CREATE TABLE IF NOT EXISTS sanctions_pep (
  id           text PRIMARY KEY,        -- id estável OpenSanctions (FtM entity id)
  schema       text,                    -- Person | Company | Organization | LegalEntity | ...
  name         text,                    -- caption / properties.name[0]
  aliases      text[] NOT NULL DEFAULT '{}',  -- properties.alias / name (excl. o principal)
  countries    text[] NOT NULL DEFAULT '{}',  -- ISO2 lowercase (properties.country / nationality)
  topics       text[] NOT NULL DEFAULT '{}',  -- sanction | role.pep | crime | debarment | ...
  datasets     text[] NOT NULL DEFAULT '{}',  -- fontes OpenSanctions (us_ofac_sdn, eu_fsf, ...)
  birth_date   text,                    -- properties.birthDate[0] (texto: "1969-09-26" | "1969")
  url          text,                    -- properties.sourceUrl[0] ou ficha OpenSanctions
  raw          jsonb NOT NULL,          -- entidade FtM crua completa
  ingested_at  timestamptz NOT NULL DEFAULT now()
);

-- Pesquisa fuzzy por nome (cruzamento com entities/politicians/contracts).
CREATE INDEX IF NOT EXISTS idx_sanctions_pep_name_trgm
  ON sanctions_pep USING gin (name gin_trgm_ops);

-- Filtragem por tipo de lista (sanction vs role.pep vs crime ...).
CREATE INDEX IF NOT EXISTS idx_sanctions_pep_topics
  ON sanctions_pep USING gin (topics);

-- Filtragem por país (nexo PT, etc.).
CREATE INDEX IF NOT EXISTS idx_sanctions_pep_countries
  ON sanctions_pep USING gin (countries);

-- Filtragem por schema (Person vs Company/Organization).
CREATE INDEX IF NOT EXISTS idx_sanctions_pep_schema
  ON sanctions_pep (schema);
