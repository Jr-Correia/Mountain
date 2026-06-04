-- Arquivo dos artefactos crus descarregados de cada fonte (dump/CSV/JSON/HTML).
-- Garante independência de terceiros: podemos re-processar localmente sem voltar à fonte.
--
-- NOTA: `path` NÃO tem UNIQUE constraint intencionalmente.
-- O caminho inclui a data (<RAW_BASE>/<source>/<YYYY-MM-DD>/<ficheiro>), pelo que
-- re-arquivar numa data diferente cria um snapshot histórico distinto — é exactamente
-- o comportamento desejado para preservar o historial de como os dados mudaram ao longo
-- do tempo. Re-execuções no mesmo dia sobrepõem o ficheiro em disco mas geram uma nova
-- linha na tabela (o que é aceitável e rastreável). Não adicionar UNIQUE em path.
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
