-- Observatório Sub-projeto 4 — loop auto-research (memória + famílias BH + jobs).
CREATE TABLE IF NOT EXISTS correlation_runs (
  run_id        text PRIMARY KEY,
  started_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz,
  family_size   int NOT NULL,
  geo_level     text NOT NULL DEFAULT 'país',
  time_grain    text NOT NULL DEFAULT 'anual',
  alpha         real NOT NULL DEFAULT 0.10,
  pairs_tested  int NOT NULL DEFAULT 0,
  pairs_survived int NOT NULL DEFAULT 0,
  meta          jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS hypothesis_pairs (
  id                text PRIMARY KEY,
  x_id              text NOT NULL,
  y_id              text NOT NULL,
  geo_level         text NOT NULL DEFAULT 'país',
  time_grain        text NOT NULL DEFAULT 'anual',
  first_tested_at   timestamptz NOT NULL DEFAULT now(),
  last_tested_at    timestamptz NOT NULL DEFAULT now(),
  n_obs             int,
  r_diff            real,
  p_value           real,
  q_value           real,
  correlate_verdict text,
  status            text NOT NULL DEFAULT 'tested',
  last_run_id       text REFERENCES correlation_runs(run_id),
  result            jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hypothesis_pairs_canonical
  ON hypothesis_pairs (LEAST(x_id, y_id), GREATEST(x_id, y_id), geo_level, time_grain);

CREATE INDEX IF NOT EXISTS idx_hypothesis_pairs_status ON hypothesis_pairs (status);
CREATE INDEX IF NOT EXISTS idx_hypothesis_pairs_survived ON hypothesis_pairs (q_value)
  WHERE status = 'survived';

CREATE TABLE IF NOT EXISTS loop_jobs (
  id           bigserial PRIMARY KEY,
  run_id       text,
  status       text NOT NULL,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  detail       jsonb
);
