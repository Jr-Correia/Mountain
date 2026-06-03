-- Indicadores estatísticos / séries temporais (INE, Eurostat, BPstat, …).
-- Backbone histórico GENÉRICO e pluggable: qualquer fonte mapeia para o mesmo
-- formato (indicador + observações por região/período/categoria), pronto a cruzar
-- com contratos, eventos e "quem governava" — e a ser lido por uma IA futura.

CREATE TABLE IF NOT EXISTS indicators (
  id           text PRIMARY KEY,           -- "ine:0008074" | "eurostat:demo_pjan" | "bpstat:12559089"
  source       text NOT NULL,              -- "INE" | "Eurostat" | "BPstat"
  code         text NOT NULL,              -- código nativo da fonte
  name         text NOT NULL,
  theme        text,                       -- "justiça" | "população" | "economia" | "educação" | "saúde" | "ambiente" | "finanças públicas"
  unit         text,                       -- "‰" | "número" | "EUR" | "%"
  geo_level    text,                       -- "país" | "nuts2" | "nuts3" | "município"
  periodicity  text,                       -- "anual" | "trimestral" | "mensal"
  source_url   text,
  last_period  text,                       -- último período disponível (ex. "2022")
  meta         jsonb,                      -- payload livre por fonte
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS indicator_values (
  indicator_id text NOT NULL REFERENCES indicators(id) ON DELETE CASCADE,
  region_code  text NOT NULL DEFAULT '',   -- geocod nativo ("PT" | "1111605" | "11")
  region       text,                       -- nome legível ("Portugal" | "Paredes de Coura")
  period       text NOT NULL,              -- "2022" | "2022-Q1" | "2022-03"
  period_year  int,                        -- ano isolado p/ queries de intervalo rápidas
  category     text NOT NULL DEFAULT '',   -- dimensão extra (ex. categoria de crime); '' se n/a
  value        double precision,
  PRIMARY KEY (indicator_id, region_code, period, category)
);

CREATE INDEX IF NOT EXISTS idx_indvalues_year   ON indicator_values (period_year);
CREATE INDEX IF NOT EXISTS idx_indvalues_region ON indicator_values (region_code);
CREATE INDEX IF NOT EXISTS idx_indicators_theme ON indicators (theme);
