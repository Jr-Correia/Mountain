-- SGMAI / SIREL — "Registo de Eleitos Locais" (eleitos autárquicos).
-- Liga PESSOA ↔ MUNICÍPIO ↔ PERÍODO (autarca/presidente de câmara, presidente
-- de junta de freguesia, e — futuramente — vereadores e deputados eleitos).
--
-- VALOR: deteção de conflito de interesses. Um autarca cuja empresa (ou empresa
-- onde é sócio/administrador) ganha contratos no SEU município é o sinal-ouro.
--
-- Fonte ACESSÍVEL (público, sem login): SGMAI → Administração Eleitoral →
--   Autarquias → "Registo de Eleitos Locais" (SIREL).
--   Ficheiros PDF (descarregáveis):
--     ListaPresidentesCM.pdf  → Presidentes de Câmara Municipal
--     ListaPresidentesJF.pdf  → Presidentes de Junta de Freguesia
--   O conetor converte cada PDF para texto (pdftotext -layout) e faz o parse.
--   NÃO há export CSV/XLSX nativo nesta página (apenas PDF/ZIP) — ver data-catalog.
--
-- Join keys:
--   person_name  ↔ politicians.name | company_officers.person_name  (gin_trgm)
--   municipality ↔ muni_crosswalk.municipio | contracts (execution_location)
--   mandate_start/mandate_end ↔ Period (sobreposição com datas de contrato)

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS elected_officials (
  id             text PRIMARY KEY,
  person_name    text,            -- nome do eleito (null quando "a)" = não comunicado)
  party          text,            -- força política / coligação (ex.: 'PPD/PSD.CDS-PP')
  office         text,            -- 'presidente_camara_municipal' | 'presidente_junta_freguesia' | 'vereador' | 'deputado'
  municipality   text,            -- município (sempre presente)
  parish         text,            -- freguesia (apenas eleitos de junta de freguesia)
  district       text,            -- distrito / região autónoma
  election_type  text,            -- 'autarquicas' | 'legislativas' | …
  mandate_start  date,            -- início do mandato (do contexto da publicação)
  mandate_end    date,            -- fim do mandato (estimado/nulo)
  url            text,            -- URL de origem (PDF SIREL)
  raw            jsonb NOT NULL,
  ingested_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_elected_officials_municipality ON elected_officials (municipality);
CREATE INDEX IF NOT EXISTS idx_elected_officials_party        ON elected_officials (party);
CREATE INDEX IF NOT EXISTS idx_elected_officials_person_trgm
  ON elected_officials USING gin (person_name gin_trgm_ops);
