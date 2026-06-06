-- GLEIF — Legal Entity Identifiers (LEI) de entidades portuguesas.
-- ALTO VALOR (propriedade transfronteiriça): o LEI é o identificador global de 20
-- caracteres de uma entidade jurídica; permite ligar uma entidade PT à sua forma
-- legal, registo oficial e — via relações parent/ultimate-parent do GLEIF — a
-- cadeias de propriedade que atravessam jurisdições (offshore, holdings UE, etc.).
--
-- Fonte ACESSÍVEL (público, CC0, sem login/API key):
--   GLEIF API v1 — https://api.gleif.org/api/v1/lei-records
--   Filtro PT:  ?filter[entity.legalAddress.country]=PT&page[size]=100&page[number]=N
--   Resposta JSON:API: { meta:{pagination:{currentPage,lastPage,total}}, links:{next}, data:[...] }
--   ~17 855 entidades PT (golden copy diária). Licença CC0 (domínio público).
--
-- Forma de cada registo (data[].attributes):
--   lei                         : "98450093B09B7B82BD30"  (20 chars) → PK
--   entity.legalName.name       : razão social             → legal_name
--   entity.legalAddress.country : "PT" (ISO2)              → country
--   entity.legalForm.id         : código ELF "USOG"/"VF4C" → legal_form (ELF code da norma ISO 20275)
--   entity.status               : "ACTIVE" | "INACTIVE"    → status
--   entity.registeredAt.id      : "RA000487" (Registration Authority do GLEIF) → registration_authority
--                                  RA000487 = Registo Nacional de Pessoas Coletivas (IRN, PT)
--   entity.registeredAs         : "515985155" (o ID no registo de origem)      → registration_id
--                                  Em PT este ID é tipicamente o NIPC/NIF (9 dígitos) → join com entities.nif
--
-- Join keys (cruzamento):
--   registration_id ↔ entities.nif       (o registeredAs PT é, em regra, o NIPC/NIF) — ⭐⭐ forte
--   legal_name      ↔ entities.name       (gin_trgm, fallback fuzzy quando o NIF não casa)

CREATE TABLE IF NOT EXISTS lei_entities (
  id                     text PRIMARY KEY,   -- = lei (20 chars). PK estável.
  lei                    text NOT NULL,      -- Legal Entity Identifier (igual a id)
  legal_name             text,               -- razão social (entity.legalName.name)
  country                text,               -- ISO2 do endereço legal (entity.legalAddress.country)
  legal_form             text,               -- código ELF (entity.legalForm.id), ex: USOG, VF4C, DFE5
  status                 text,               -- entity.status: ACTIVE | INACTIVE | NULL
  registration_authority text,               -- entity.registeredAt.id (RA code GLEIF; RA000487 = IRN/RNPC PT)
  registration_id        text,               -- entity.registeredAs (em PT = NIPC/NIF) → join entities.nif
  raw                    jsonb NOT NULL,      -- registo lei-records cru completo
  ingested_at            timestamptz NOT NULL DEFAULT now()
);

-- Pesquisa fuzzy por razão social (cruzamento com entities.name / contracts).
CREATE INDEX IF NOT EXISTS idx_lei_entities_legal_name_trgm
  ON lei_entities USING gin (legal_name gin_trgm_ops);

-- Join principal: registration_id (NIPC/NIF PT) ↔ entities.nif.
CREATE INDEX IF NOT EXISTS idx_lei_entities_registration_id
  ON lei_entities (registration_id);

-- Filtragem por estado / forma legal (análises agregadas).
CREATE INDEX IF NOT EXISTS idx_lei_entities_status
  ON lei_entities (status);
