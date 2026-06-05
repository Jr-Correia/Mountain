-- TED — Tenders Electronic Daily (procurement público da UE acima dos limiares).
-- Complementa o BASE.gov: capta os concursos/adjudicações de compradores
-- portugueses publicados a nível europeu (Suplemento do JO da UE / TED).
--
-- Fonte ACESSÍVEL (público, sem autenticação): TED Search API v3
--   POST https://api.ted.europa.eu/v3/notices/search
--   Body: {"query":"buyer-country=PRT SORT BY publication-date DESC",
--          "fields":[...],"limit":100,"paginationMode":"ITERATION"}
--   Resposta JSON: { notices:[...], totalNoticeCount, iterationNextToken }
--   Campos por notice (multilingues): buyer-name {lang:[...]}, winner-name {lang:[...]},
--     notice-title {lang:"..."}, classification-cpv [..], total-value (number),
--     procedure-type, notice-type, publication-date "YYYY-MM-DD+TZ", links.html.*
--
-- Join keys:
--   supplier_name ↔ entities.name | contracts.contractor (gin_trgm)
--   buyer_name    ↔ entities.name | contracts.contracting_authority (gin_trgm)
--   cpv           ↔ contracts.cpv

CREATE TABLE IF NOT EXISTS ted_notices (
  id               text PRIMARY KEY,   -- "ted:<publication-number>" (ex: ted:386602-2026)
  notice_id        text,               -- publication-number nativo (ex: 386602-2026)
  title            text,               -- notice-title (preferência por PT, depois EN)
  buyer_name       text,               -- comprador / entidade adjudicante
  buyer_country    text,               -- código ISO3 do país do comprador (ex: PRT)
  supplier_name    text,               -- adjudicatário / winner-name (1.º, se múltiplos)
  value_eur        numeric(16,2),      -- total-value (EUR)
  currency         text,               -- moeda (default 'EUR' na fonte TED)
  cpv              text,               -- 1.º código CPV (classification-cpv[0])
  procedure_type   text,               -- procedure-type (ex: open, restricted, neg-w-call)
  publication_date date,               -- data de publicação no TED
  url              text,               -- link para o notice (HTML, PT > EN)
  raw              jsonb NOT NULL,      -- notice cru completo da API
  ingested_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ted_notices_pubdate ON ted_notices (publication_date);
CREATE INDEX IF NOT EXISTS idx_ted_notices_cpv     ON ted_notices (cpv);
CREATE INDEX IF NOT EXISTS idx_ted_notices_buyer_trgm
  ON ted_notices USING gin (buyer_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_ted_notices_supplier_trgm
  ON ted_notices USING gin (supplier_name gin_trgm_ops);
