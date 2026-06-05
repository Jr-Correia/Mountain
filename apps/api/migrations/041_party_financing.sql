-- Financiamento dos Partidos — Entidade das Contas e Financiamentos Políticos
-- (ECFP), órgão independente que funciona junto do Tribunal Constitucional.
-- Fonte: www.tribunalconstitucional.pt/tc → ECFP → "Financiamento Partidário".
--   Hub anual: contas_eleicoes-partidos-YYYY.html (2004…2024+), cada ano com
--   um PDF por partido: "<n>_CA<ano>_<sigla>_Balanco_DResultados.pdf" (Balanço
--   + Demonstração de Resultados) e, para alguns, "_ListaAcoesMeios.pdf".
--
-- VALOR: cruzar quem FINANCIA os partidos (donativos/subvenções/contribuições)
-- com quem GANHA contratos públicos é o sinal-ouro anti-corrupção (doador que
-- também é adjudicatário = captura). Por isso o esquema prevê donor_name /
-- donor_nif desde já.
--
-- ⚠️ REALIDADE DA FONTE (recon 2026-06-05): a ECFP NÃO publica o detalhe por
-- doador. Em abril/2026, na sequência de decisão da CADA e do RGPD, a ECFP
-- deixou de divulgar a identidade dos doadores; só disponibiliza listas de
-- donativos com valores, SEM nome/NIF. Os PDFs públicos são as contas anuais
-- (Balanço + Demonstração de Resultados) com rubricas AGREGADAS:
--   751   Subvenção pública anual        → kind = 'subvencao-publica'
--         Subvenções regionais           → kind = 'subvencao-publica'
--   7531  Donativos (total)              → kind = 'donativo'
--   72/7532 Quotas e contribuições de filiados → kind = 'contribuicao'
--   7533  Contribuições de candidatos/eleitos  → kind = 'contribuicao'
-- Vários PDFs são DIGITALIZADOS (sem camada de texto) — só uma parte dá texto
-- via pdftotext. donor_name / donor_nif ficam NULL nesta fonte (ver
-- data-catalog.md). O esquema mantém-nos para fontes futuras (ex.: se a lei
-- voltar a obrigar à divulgação) e para o cruzamento por nome quando exista.
--
-- Join keys:
--   party      ↔ parties.id            (sigla normalizada: 'PS','PSD','CH'…)
--   donor_nif  ↔ entities.nif | contracts.contractor_nif   (doador-adjudicatário)
--   donor_name ↔ politicians.name | entities.name | contracts.contractor_name (gin_trgm)
--   year       ↔ período (governments / contratos do ano)

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS party_financing (
  id          text PRIMARY KEY,    -- estável: sigla + ano + kind + (donor|rubrica|idx)
  party       text,                -- sigla normalizada do partido (FK lógica → parties.id)
  year        int,                 -- ano das contas (exercício)
  kind        text,                -- 'donativo' | 'subvencao-publica' | 'contribuicao' | 'outro'
  donor_name  text,                -- nome do doador (NULL nesta fonte — agregado)
  donor_nif   text,                -- NIF do doador (NULL nesta fonte — agregado)
  amount      numeric(16,2),       -- montante em euros (positivo = receita do partido)
  source_doc  text,                -- nome do documento de origem (PDF)
  url         text,                -- URL do documento na ECFP
  raw         jsonb NOT NULL,      -- rubrica original (auditoria / re-parse)
  ingested_at timestamptz NOT NULL DEFAULT now()
);

-- Filtragem por partido (perfil de financiamento de um partido ao longo dos anos).
CREATE INDEX IF NOT EXISTS idx_party_financing_party
  ON party_financing (party);

-- Filtragem por ano (panorama anual de todos os partidos).
CREATE INDEX IF NOT EXISTS idx_party_financing_year
  ON party_financing (year);

-- NIF do doador (quando exista) — join exato com entities/contracts (doador↔adjudicatário).
CREATE INDEX IF NOT EXISTS idx_party_financing_donor_nif
  ON party_financing (donor_nif) WHERE donor_nif IS NOT NULL;

-- Nome do doador (fuzzy) — cruzamento com politicians/entities/contracts.
CREATE INDEX IF NOT EXISTS idx_party_financing_donor_name_trgm
  ON party_financing USING gin (donor_name gin_trgm_ops);
