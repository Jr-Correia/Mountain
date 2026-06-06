-- CMVM (SDI / Portal do Investidor) — Entidades reguladas e supervisionadas.
-- Tabela genérica para entidades sob a alçada de um regulador financeiro (default CMVM).
--
-- HIGH VALUE / fraud-alert gold: a categoria 'nao-autorizado' lista entidades NÃO
-- habilitadas a exercer intermediação financeira em Portugal (alertas CMVM) e os
-- alertas de autoridades congéneres (ESMA/IOSCO). Cruzar 'nao-autorizado'.nif/name
-- com contratantes públicos é uma pista forte.
--
-- Fontes ACESSÍVEIS (público, sem login), confirmadas por recon live 2026-06-05:
--   1. Alertas CMVM — entidades não autorizadas (Portal do Investidor):
--      https://investidor.cmvm.pt/PInvestidor/Content?Input=<hash>  (categoria 'nao-autorizado')
--      Lista de cards (date + "CMVM alerta os investidores sobre a <Entidade>"); ~20 itens.
--   2. Alertas de outras autoridades (ESMA/IOSCO), tabela paginada (Data | Autoridade |
--      Entidade | Site | Anexo); ~31 757 itens; categoria 'nao-autorizado', detail.authority.
--   Ambos os portais (investidor.cmvm.pt / www.cmvm.pt) são SPAs OutSystems React; o
--   conteúdo das listas é renderizado por JS (DataActionGetContent).
--
-- Fonte RESTRITA / gap operacional: o SDI "ficha" por entidade
--   (web3.cmvm.pt/sdi/{ifs,auditores,emitentes,fundos}/.../ficha_*.cfm) usa um
--   num_ent ENCRIPTADO no URL, só alcançável navegando a app (acesso direto → 403/404).
--   As categorias 'intermediario' / 'sociedade-aberta' / 'participacao-qualificada' /
--   'roc' / 'auditor' ficam preparadas no schema para quando uma captura da ficha for
--   possível. Ver docs/data-catalog.md.
--
-- category ∈ {intermediario, sociedade-aberta, participacao-qualificada, roc, auditor, nao-autorizado}
--
-- Join keys:
--   nif         ↔ entities.nif | contracts.contractor_nif (nif_adjudicatario)
--   entity_name ↔ entities.name | company_officers.person_name | media_ownership.owner_name
--   (nao-autorizado × contratantes públicos = lead de risco)

CREATE TABLE IF NOT EXISTS regulated_entities (
  id           text PRIMARY KEY,
  regulator    text NOT NULL DEFAULT 'CMVM',
  category     text NOT NULL,            -- intermediario | sociedade-aberta | participacao-qualificada | roc | auditor | nao-autorizado
  entity_name  text,
  nif          text,                     -- 9 dígitos normalizados quando disponível (raro em alertas), senão null
  status       text,                     -- ex.: 'alerta', 'autorizado', 'registado', 'cancelado'
  detail       jsonb,                    -- holders / officers / holdings / authority / aliases
  url          text,                     -- URL de origem (página/ficha) ou alerta externo
  raw          jsonb NOT NULL,           -- payload bruto extraído (card/linha)
  ingested_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_regulated_entities_nif      ON regulated_entities (nif);
CREATE INDEX IF NOT EXISTS idx_regulated_entities_category ON regulated_entities (category);
CREATE INDEX IF NOT EXISTS idx_regulated_entities_name_trgm
  ON regulated_entities USING gin (entity_name gin_trgm_ops);
