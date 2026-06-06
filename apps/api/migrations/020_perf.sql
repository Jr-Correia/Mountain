-- Performance: medição contínua de queries + fix de índice da mv_pair_totals.

-- pg_stat_statements: regista as queries mais lentas/caras (precisa de
-- shared_preload_libraries=pg_stat_statements no arranque — ver docker-compose.yml).
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

-- A getExploreGraph faz `ORDER BY total DESC NULLS LAST LIMIT 8000`, mas o índice
-- antigo `(total DESC)` ordena NULLS FIRST — não casa, logo o planeador fazia
-- Seq Scan de ~1.19M linhas + Sort (lia a MV inteira, ~209MB, a cada execução).
-- Recriar com NULLS LAST permite um Index Scan que lê só o topo (~8000 linhas).
DROP INDEX IF EXISTS idx_mvpair_total;
CREATE INDEX IF NOT EXISTS idx_mvpair_total ON mv_pair_totals (total DESC NULLS LAST);
