-- DIA-0 Mountain Foundry: índices para a API genérica de objetos.
-- Counts/listas por NIF eram seq scans de 8,6-11,9s (medido com EXPLAIN ANALYZE
-- na DB viva durante o hardening da arquitetura). Estes índices tornam os
-- resolvers da ontologia (links Entidade↔Contrato, filtros e keyset) em index scans.

-- NIFs: parciais (excluem NULL/'' — linhas sem chave não servem ao link).
CREATE INDEX IF NOT EXISTS idx_contracts_contractor_nif
  ON contracts (contractor_nif)
  WHERE contractor_nif IS NOT NULL AND contractor_nif <> '';

CREATE INDEX IF NOT EXISTS idx_contracts_authority_nif
  ON contracts (contracting_authority_nif)
  WHERE contracting_authority_nif IS NOT NULL AND contracting_authority_nif <> '';

-- Filtros declarados no tipo Contrato.
CREATE INDEX IF NOT EXISTS idx_contracts_cpv  ON contracts (cpv);
CREATE INDEX IF NOT EXISTS idx_contracts_type ON contracts (contract_type);
CREATE INDEX IF NOT EXISTS idx_contracts_contractor_name ON contracts (contractor);

-- Listas por município ordenadas por data (keyset): DESC NULLS LAST explícito —
-- lição idx_mvpair_total (020): um btree ASC lido ao contrário dá NULLS FIRST
-- e não casa com ORDER BY ... DESC NULLS LAST, forçando Sort sobre milhões.
CREATE INDEX IF NOT EXISTS idx_contracts_geocod_pubdate
  ON contracts (geocod, publication_date DESC NULLS LAST)
  WHERE geocod IS NOT NULL AND geocod <> '';

-- Lista global de contratos por data (sort por omissão do tipo Contrato).
CREATE INDEX IF NOT EXISTS idx_contracts_pubdate_desc
  ON contracts (publication_date DESC NULLS LAST);
