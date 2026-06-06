-- Lacunas: perguntas que o motor não conseguiu responder por falta de dados.
-- Alimentam o roadmap de novas fontes.
CREATE TABLE IF NOT EXISTS ask_gaps (
  id         bigserial PRIMARY KEY,
  topic      text NOT NULL,
  question   text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ask_gaps_topic_idx ON ask_gaps (topic);
