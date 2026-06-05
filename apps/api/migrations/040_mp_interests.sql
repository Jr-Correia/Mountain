-- Assembleia da República — "Registo de Interesses dos Deputados" (Registo Único
-- de Interesses / RBE). Declarações de interesses dos Deputados: cargos/funções,
-- participações sociais (ações/quotas), atividades remuneradas, serviços prestados,
-- apoios/benefícios recebidos e outras situações.
--
-- VALOR (núcleo do conflito de interesses): um Deputado com participação social
-- numa empresa (GenSociedade) — ou cargo numa entidade — que ganha contratos
-- públicos é o sinal-ouro. Cruzar com contracts/entities deteta a captura.
--
-- Fonte ACESSÍVEL (público, sem login): parlamento.pt → Dados Abertos →
--   "Registo Biográfico" → por legislatura → ficheiro RegistoInteressesXX_json.txt
--   (servido por app.parlamento.pt/webutils/docs/doc.txt). JSON estruturado:
--   um array de Deputados, cada um com RegistoInteressesV1..V5 (modelos por época).
--   O modelo V5 (introduzido ~2022, legislatura XV) traz os campos detalhados:
--     GenCargosMaisTresAnos / GenCargosMenosTresAnos (cargos/funções)
--     GenSociedade        (participações sociais — ações/quotas)
--     GenServicoPrestado  (serviços prestados/atividades)
--     GenApoios           (apoios/benefícios recebidos)
--     GenOutraSituacao    (outras situações)
--   V3 traz apenas o cabeçalho biográfico (sem line-items); legislaturas mais
--   recentes (XVI/XVII) só publicam V3 até as declarações detalhadas serem
--   carregadas — ver data-catalog.md.
--
-- NOTA: a fonte NÃO publica NIF das entidades nem do Deputado. entity_nif fica
-- normalmente NULL; o parser só o preenche se um NIF aparecer no texto livre.
-- O cruzamento com entities/contracts é por NOME (gin_trgm).
--
-- Join keys:
--   deputy_name ↔ politicians.name | elected_officials.person_name | company_officers.person_name  (gin_trgm)
--   entity_name ↔ entities.name | contracts.contractor_name  (gin_trgm; via embaixada de nome)
--   entity_nif  ↔ entities.nif  | contracts.contractor_nif   (quando presente)
--   legislatura ↔ parliament (iniciativas) | governments (período)

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS mp_interests (
  id           text PRIMARY KEY,   -- estável: leg + recordId + categoria + índice
  deputy_name  text,               -- nome do Deputado (NomeIdentificacao / FullName)
  legislatura  text,               -- 'XV' | 'XVI' | … (algarismos romanos da AR)
  category     text,               -- 'cargo' | 'participacao-social' | 'atividade' | 'apoio' | 'outro'
  description  text,               -- descrição do interesse (cargo/atividade/participação/apoio)
  entity_name  text,               -- entidade associada (empresa/instituição) quando aplicável
  entity_nif   text,               -- NIF da entidade quando declarado (raro nesta fonte)
  role         text,               -- papel/cargo exercido (quando aplicável)
  period       text,               -- período declarado (ex.: '2013-11-03 → 2015-10-22')
  url          text,               -- URL de origem (ficheiro RegistoInteresses da AR)
  raw          jsonb NOT NULL,     -- item original (auditoria / re-parse)
  ingested_at  timestamptz NOT NULL DEFAULT now()
);

-- Procura por nome de Deputado (fuzzy) — join com politicians / eleitos / officers.
CREATE INDEX IF NOT EXISTS idx_mp_interests_deputy_trgm
  ON mp_interests USING gin (deputy_name gin_trgm_ops);

-- Procura por nome de entidade (fuzzy) — cruzamento com entities / contracts.
CREATE INDEX IF NOT EXISTS idx_mp_interests_entity_trgm
  ON mp_interests USING gin (entity_name gin_trgm_ops);

-- NIF da entidade (quando presente) — join exato com entities/contracts.
CREATE INDEX IF NOT EXISTS idx_mp_interests_entity_nif
  ON mp_interests (entity_nif) WHERE entity_nif IS NOT NULL;

-- Filtragem por legislatura.
CREATE INDEX IF NOT EXISTS idx_mp_interests_legislatura
  ON mp_interests (legislatura);

-- Filtragem por categoria (ex.: só participações sociais).
CREATE INDEX IF NOT EXISTS idx_mp_interests_category
  ON mp_interests (category);
