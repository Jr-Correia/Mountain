// ObjectType Sanção-empresas — fatia corporate de `sanctions_pep` (não pessoas/PEP).
import type { ObjectTypeDef } from "../types";

const CORPORATE_SCHEMAS = "schema IN ('Company', 'Organization', 'LegalEntity')";

export const sancaoEmpresa: ObjectTypeDef = {
  id: "sancao-empresa",
  label: "Sanção (empresa)",
  labelPlural: "Sanções (empresas)",
  icon: "shield-alert",
  table: "sanctions_pep",
  pk: "id",
  titleProp: "name",
  subtitleProp: "schema",
  tableWhere: CORPORATE_SCHEMAS,
  coverage: "fatia corporate de sanctions_pep (~3% do total; 97% são PEPs/pessoas)",
  props: [
    { name: "id", col: "id", type: "text", label: "ID", filter: ["eq", "in"] },
    { name: "schema", col: "schema", type: "text", label: "Schema FtM", filter: ["eq", "in"] },
    { name: "name", col: "name", type: "text", label: "Nome", filter: ["like"] },
    { name: "birthDate", col: "birth_date", type: "text", label: "Data de registo" },
    { name: "url", col: "url", type: "text", label: "URL" },
    { name: "raw", col: "raw", type: "json", label: "Dados crus" },
    { name: "ingestedAt", col: "ingested_at", type: "date", label: "Ingerido em" },
  ],
  search: (term: string) => ({ where: "name ILIKE ?", params: [`%${term}%`] }),
  defaultSort: { prop: "name", dir: "asc" },
  requiredIndexes: ["idx_sanctions_pep_name_trgm", "idx_sanctions_pep_schema", "idx_sanctions_pep_topics"],
};
