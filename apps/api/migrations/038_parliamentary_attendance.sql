-- Assembleia da República — "Presenças às Reuniões Plenárias" (registo de presenças/faltas).
-- Liga DEPUTADO ↔ REUNIÃO PLENÁRIA ↔ ESTADO (presente / falta justificada / injustificada / …).
--
-- VALOR (HIGH): métricas de absentismo por pessoa e por partido. Permite ranking de
--   faltas, deteção de deputados "fantasma", e cruzamento com atividade legislativa
--   (quem falta muito vs. quem apresenta iniciativas). Sinal cívico forte.
--
-- Fonte ACESSÍVEL (público, sem login): parlamento.pt → Deputados →
--   "Presenças às Reuniões Plenárias".
--     Índice : /DeputadoGP/Paginas/reunioesplenarias.aspx
--               (lista de sessões: data → DetalheReuniaoPlenaria.aspx?BID=<id>,
--                + PDF com nome Fich=<LEG>_<SL>_<NR>_<data>.pdf que codifica legislatura)
--     Detalhe: /DeputadoGP/Paginas/DetalheReuniaoPlenaria.aspx?BID=<id>
--               (230 linhas, uma por deputado: nome + grupo parlamentar + estado + motivo)
--   Estados observados (XVII, 2026-06-03): "Presença (P)",
--     "Ausência em Missão Parlamentar (AMP)", "Falta ao Quórum de Votação",
--     "Presença Noutro Órgão (PNO)". O conetor normaliza para status canónico.
--   NOTA: a fonte alternativa labs.tretas.org/attendance está atrás de um desafio
--     Cloudflare (HTTP 403 a clientes automatizados) — não usada. Ver data-catalog.md.
--
-- Join keys:
--   deputy_name ↔ politicians.name        (gin_trgm — variação de acentos/grafia)
--   party       ↔ parties (sigla)         (PSD, PS, CH, IL, BE, CDS-PP, PAN, JPP, L, PCP, …)
--   deputy_id   ↔ BID da biografia AR      (estável por deputado dentro da AR)

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS parliamentary_attendance (
  id            text PRIMARY KEY,   -- determinístico: <legislatura>:<session_id>:<deputy_id|slug(nome)>
  legislatura   text,               -- ex.: 'XVII' (romana, da fonte)
  session_date  date,               -- data da reunião plenária (YYYY-MM-DD)
  session_id    text,               -- BID da reunião na AR (ex.: '376699')
  session_type  text,               -- 'Ordinária' | 'Extraordinária' | … (do título)
  deputy_id     text,               -- BID da biografia do deputado (ex.: '7489'), ou null
  deputy_name   text,               -- nome do deputado tal como publicado
  party         text,               -- sigla do grupo parlamentar / partido (ex.: 'PSD')
  status        text,               -- canónico: 'presente' | 'falta_justificada' |
                                    --   'falta_injustificada' | 'ausencia_missao' |
                                    --   'presente_outro_orgao' | 'desconhecido'
  reason        text,               -- motivo da falta/ausência (quando indicado), ou null
  raw           jsonb NOT NULL,     -- linha original (rótulos crus, ids HTML, etc.)
  ingested_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_parl_attendance_legislatura  ON parliamentary_attendance (legislatura);
CREATE INDEX IF NOT EXISTS idx_parl_attendance_session_date ON parliamentary_attendance (session_date);
CREATE INDEX IF NOT EXISTS idx_parl_attendance_party        ON parliamentary_attendance (party);
CREATE INDEX IF NOT EXISTS idx_parl_attendance_status       ON parliamentary_attendance (status);
CREATE INDEX IF NOT EXISTS idx_parl_attendance_deputy_trgm
  ON parliamentary_attendance USING gin (deputy_name gin_trgm_ops);
