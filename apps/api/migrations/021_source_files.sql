-- Arquivo dos artefactos crus descarregados de cada fonte (dump/CSV/JSON/HTML).
-- Garante independência de terceiros: podemos re-processar localmente sem voltar à fonte.
CREATE TABLE IF NOT EXISTS source_files (
  id          bigserial PRIMARY KEY,
  source      text NOT NULL,
  kind        text NOT NULL,
  url         text,
  fetched_at  timestamptz NOT NULL DEFAULT now(),
  path        text NOT NULL,
  sha256      text,
  bytes       bigint,
  meta        jsonb
);
CREATE INDEX IF NOT EXISTS idx_source_files_source ON source_files (source, fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_source_files_sha    ON source_files (sha256);
