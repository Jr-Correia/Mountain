CREATE TABLE IF NOT EXISTS ask_jobs (
  id            text PRIMARY KEY,
  question      text NOT NULL,
  question_norm text NOT NULL,
  status        text NOT NULL,            -- pending|running|done|failed
  plan          jsonb,
  result        jsonb,
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz
);
CREATE INDEX IF NOT EXISTS ask_jobs_norm_idx ON ask_jobs (question_norm, created_at DESC);
