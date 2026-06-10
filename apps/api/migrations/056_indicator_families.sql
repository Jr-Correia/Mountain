-- Famílias de censos: vários indicadores INE (2001/2011/2021…) → uma série lógica.
-- Cada onda mantém linhas em indicator_values; a família agrupa por métrica (ano = linha).

CREATE TABLE IF NOT EXISTS indicator_families (
  key         text PRIMARY KEY,
  label       text NOT NULL,
  anchor_id   text NOT NULL REFERENCES indicators(id) ON DELETE CASCADE,
  theme       text,
  unit        text,
  source      text NOT NULL DEFAULT 'INE',
  wave_count  int NOT NULL DEFAULT 0,
  year_from   int,
  year_to     int,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS indicator_family_members (
  family_key    text NOT NULL REFERENCES indicator_families(key) ON DELETE CASCADE,
  indicator_id  text NOT NULL REFERENCES indicators(id) ON DELETE CASCADE,
  wave_year     int,
  PRIMARY KEY (family_key, indicator_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_family_member_indicator
  ON indicator_family_members (indicator_id);

CREATE INDEX IF NOT EXISTS idx_indicator_families_theme
  ON indicator_families (theme);

-- Vista de leitura: todas as ondas numa série lógica (period_year = linha temporal)
CREATE OR REPLACE VIEW v_indicator_family_values AS
SELECT
  f.key          AS family_key,
  f.label        AS family_label,
  m.wave_year,
  v.indicator_id,
  v.region_code,
  v.region,
  v.period,
  v.period_year,
  v.category,
  v.value
FROM indicator_families f
JOIN indicator_family_members m ON m.family_key = f.key
JOIN indicator_values v ON v.indicator_id = m.indicator_id;
