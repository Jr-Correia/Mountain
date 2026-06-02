-- P1 — Relatórios e auditorias do Tribunal de Contas.
CREATE TABLE IF NOT EXISTS audit_reports (
  id           text PRIMARY KEY,
  title        text NOT NULL,
  report_num   text,
  date         date,
  entity       text,                       -- entidade auditada
  category     text,
  summary      text,
  url          text,
  raw          jsonb NOT NULL,
  ingested_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_date   ON audit_reports (date);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_reports (entity);
CREATE INDEX IF NOT EXISTS idx_audit_search ON audit_reports USING gin (
  to_tsvector('portuguese', coalesce(title,'') || ' ' || coalesce(summary,''))
);
