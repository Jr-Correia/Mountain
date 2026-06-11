// LinkTypes do SP1 — três ligações EXATAS por chave (NIF, geocod).
// Counts NUNCA live: pré-computados (entities.as_*_count) ou matview
// (mv_series_contracts_muni). Coverage declarada com denominador — a UI mostra-a.
import type { LinkTypeDef } from "./types";

export const LINKS: LinkTypeDef[] = [
  {
    id: "adjudicou",
    kind: "exato",
    oneType: "entidade",
    oneKeyProp: "nif",
    manyType: "contrato",
    manyCol: "contracting_authority_nif",
    labelFromOne: "Contratos adjudicados (como adjudicante)",
    labelFromMany: "Adjudicante",
    count: { kind: "precomputed", col: "as_authority_count" },
    coverage: "junção por NIF — entidades sem NIF devolvem 0 (não é ausência de contratos)",
  },
  {
    id: "forneceu",
    kind: "exato",
    oneType: "entidade",
    oneKeyProp: "nif",
    manyType: "contrato",
    manyCol: "contractor_nif",
    labelFromOne: "Contratos fornecidos (como adjudicatário)",
    labelFromMany: "Adjudicatário",
    count: { kind: "precomputed", col: "as_contractor_count" },
    coverage: "junção por NIF — entidades sem NIF devolvem 0 (não é ausência de contratos)",
  },
  {
    id: "localizado-em",
    kind: "exato",
    oneType: "municipio",
    oneKeyProp: "geocod",
    manyType: "contrato",
    manyCol: "geocod",
    labelFromOne: "Contratos executados no município",
    labelFromMany: "Município de execução",
    count: {
      kind: "mv",
      sql: "SELECT COALESCE(SUM(n_contracts), 0)::int AS n FROM mv_series_contracts_muni WHERE geocod = $1",
    },
    buckets: {
      sql: "SELECT period_year AS year, n_contracts::int AS n FROM mv_series_contracts_muni WHERE geocod = $1 ORDER BY 1",
    },
    coverage: "88% dos contratos têm geocod; sentinela '' = irrecuperável (excluída)",
    manyExtraWhere: "geocod <> ''",
  },
];
