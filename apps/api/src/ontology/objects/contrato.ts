// ObjectType Contrato — espelha `contracts` (2,17M linhas; geocod em 88%).
// A pesquisa usa a EXPRESSÃO EXATA do índice FTS da 001 (índice de expressão:
// qualquer desvio no coalesce deixa de usar o índice — lição repo/search.ts).
import type { ObjectTypeDef } from "../types";

export const contrato: ObjectTypeDef = {
  id: "contrato",
  label: "Contrato",
  labelPlural: "Contratos",
  icon: "file-text",
  table: "contracts",
  pk: "id",
  titleProp: "objectDescription",
  subtitleProp: "contractingAuthority",
  props: [
    { name: "objectDescription", col: "object_description", type: "text", label: "Objeto" },
    { name: "publicationDate", col: "publication_date", type: "date", label: "Publicação", filter: ["gte", "lte"], sortable: true },
    { name: "signingDate", col: "signing_date", type: "date", label: "Assinatura" },
    { name: "contractType", col: "contract_type", type: "text", label: "Tipo de contrato", filter: ["eq", "in"] },
    { name: "procedureType", col: "procedure_type", type: "text", label: "Procedimento", filter: ["eq", "in"] },
    { name: "contractingAuthority", col: "contracting_authority", type: "text", label: "Adjudicante" },
    { name: "contractingAuthorityNif", col: "contracting_authority_nif", type: "text", label: "NIF adjudicante", filter: ["eq", "in"] },
    { name: "contractor", col: "contractor", type: "text", label: "Adjudicatário" },
    { name: "contractorNif", col: "contractor_nif", type: "text", label: "NIF adjudicatário", filter: ["eq", "in"] },
    { name: "cpv", col: "cpv", type: "text", label: "CPV", filter: ["eq", "like"] },
    { name: "valueEur", col: "value_eur", type: "number", label: "Valor", unit: "€", filter: ["gte", "lte"], sortable: true },
    { name: "finalValueEur", col: "final_value_eur", type: "number", label: "Valor final", unit: "€" },
    { name: "executionLocation", col: "execution_location", type: "text", label: "Local de execução" },
    { name: "geocod", col: "geocod", type: "text", label: "Geocódigo (DICOFRE)", filter: ["eq", "in"] },
    { name: "raw", col: "raw", type: "json", label: "Dados crus" },
    { name: "ingestedAt", col: "ingested_at", type: "date", label: "Ingerido em" },
  ],
  search: (term: string) => ({
    where:
      "to_tsvector('portuguese', coalesce(object_description,'') || ' ' || coalesce(contracting_authority,'') || ' ' || coalesce(contractor,'')) @@ plainto_tsquery('portuguese', ?)",
    params: [term],
  }),
  defaultSort: { prop: "publicationDate", dir: "desc" },
  requiredIndexes: [
    "idx_contracts_search",
    "idx_contracts_contractor_nif",
    "idx_contracts_authority_nif",
    "idx_contracts_geocod_pubdate",
    "idx_contracts_pubdate_desc",
  ],
};
