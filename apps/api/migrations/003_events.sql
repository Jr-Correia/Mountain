CREATE TABLE IF NOT EXISTS events (
  id           text PRIMARY KEY,
  source       text NOT NULL,
  type         text NOT NULL,
  title        text,
  description  text,
  severity     text,
  lat          double precision,
  lng          double precision,
  region       text,
  occurred_at  timestamptz,
  url          text,
  raw          jsonb NOT NULL,
  ingested_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_events_type ON events (type);
CREATE INDEX IF NOT EXISTS idx_events_occurred ON events (occurred_at DESC);
