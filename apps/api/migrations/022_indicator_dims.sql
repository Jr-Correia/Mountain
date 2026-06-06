-- Preserva TODAS as dimensões de cada observação INE (antes só se guardava a mais
-- granular em category). Princípio: extração máxima — nada de dimensões perdidas.
ALTER TABLE indicator_values ADD COLUMN IF NOT EXISTS dims jsonb;
