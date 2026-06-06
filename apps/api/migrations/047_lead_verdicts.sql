-- Veredictos do juiz-IA sobre os leads de cruzamento. Um LLM (Ollama-cloud)
-- classifica cada lead — sobretudo as sanções, propensas a falsos positivos de
-- name-matching — em provável-mesmo-entidade vs coincidência de nome, com
-- confiança e fundamentação. Persistido para a UI mostrar e para o juízo ser
-- incremental (não re-julgar o que já foi julgado). Não é veredicto legal —
-- é triagem assistida ("o loop de correspondências lógicas").
CREATE TABLE IF NOT EXISTS lead_verdicts (
  lead_id     text PRIMARY KEY,   -- = Lead.id (ex.: "sancao:<entity_id>:<sanction_id>")
  kind        text NOT NULL,      -- sancao | ted | lei
  entity_id   text,               -- ↔ entities.id
  verdict     text NOT NULL,      -- provavel | coincidencia | incerto
  confidence  real NOT NULL,      -- 0..1
  reasoning   text,               -- fundamentação curta do modelo
  model       text,               -- modelo usado (rastreio)
  judged_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lead_verdicts_kind    ON lead_verdicts (kind);
CREATE INDEX IF NOT EXISTS idx_lead_verdicts_verdict ON lead_verdicts (verdict);
CREATE INDEX IF NOT EXISTS idx_lead_verdicts_entity  ON lead_verdicts (entity_id);
