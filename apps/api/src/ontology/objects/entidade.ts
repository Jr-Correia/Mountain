// ObjectType Entidade — espelha `entities` (207,7k linhas; counts pré-computados
// na própria tabela: num_contracts / as_*_count / as_*_value).
import type { ObjectTypeDef } from "../types";

export const entidade: ObjectTypeDef = {
  id: "entidade",
  label: "Entidade",
  labelPlural: "Entidades",
  icon: "building",
  table: "entities",
  pk: "id",
  titleProp: "name",
  subtitleProp: "nif",
  props: [
    { name: "id", col: "id", type: "text", label: "ID", filter: ["eq", "in"] },
    { name: "name", col: "name", type: "text", label: "Nome", filter: ["like"] },
    { name: "nif", col: "nif", type: "text", label: "NIF", filter: ["eq", "in"] },
    { name: "country", col: "country", type: "text", label: "País" },
    { name: "numContracts", col: "num_contracts", type: "number", label: "Nº de contratos", filter: ["gte", "lte"], sortable: true },
    { name: "asAuthorityCount", col: "as_authority_count", type: "number", label: "Contratos como adjudicante", sortable: true },
    { name: "asAuthorityValue", col: "as_authority_value", type: "number", label: "Valor como adjudicante", unit: "€", sortable: true },
    { name: "asContractorCount", col: "as_contractor_count", type: "number", label: "Contratos como adjudicatário", sortable: true },
    { name: "asContractorValue", col: "as_contractor_value", type: "number", label: "Valor como adjudicatário", unit: "€", sortable: true },
    { name: "source", col: "source", type: "text", label: "Fonte" },
    { name: "raw", col: "raw", type: "json", label: "Dados crus" },
    { name: "ingestedAt", col: "ingested_at", type: "date", label: "Ingerido em" },
  ],
  // Nome via trgm (idx 014) + prefixo de NIF quando o termo é numérico (padrão repo/search.ts).
  search: (term: string) => {
    const isNum = /^\d+$/.test(term.trim());
    return isNum
      ? { where: "(name ILIKE ? OR nif LIKE ?)", params: [`%${term}%`, `${term}%`] }
      : { where: "name ILIKE ?", params: [`%${term}%`] };
  },
  defaultSort: { prop: "numContracts", dir: "desc" },
  requiredIndexes: ["idx_entities_nif", "idx_entities_contracts"],
};
