-- Anúncios de procedimento (Portal BASE / IMPIC). Trazem o PRAZO DE SUBMISSÃO
-- de propostas (PrazoPropostas) — o indicador de "janela curta" da literatura
-- (Fazekas), que os contratos não tinham. Ligam-se a contratos por nAnuncio.
CREATE TABLE IF NOT EXISTS announcements (
  id                        text PRIMARY KEY,
  n_anuncio                 text,
  entity_nif                text,
  entity_name               text,
  description               text,
  type_act                  text,   -- tipoActo (Anúncio de procedimento / de Alteração)
  procedure_model           text,   -- modeloAnuncio (Concurso público, …)
  base_price                numeric(16,2),
  submission_deadline_days  int,    -- PrazoPropostas
  publication_date          date,
  deadline_date             date,   -- DataLimitePropostas
  year                      int,
  url                       text,
  raw                       jsonb NOT NULL,
  ingested_at               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_announcements_nanuncio ON announcements (n_anuncio);
CREATE INDEX IF NOT EXISTS idx_announcements_nif      ON announcements (entity_nif);
CREATE INDEX IF NOT EXISTS idx_announcements_prazo    ON announcements (submission_deadline_days);
