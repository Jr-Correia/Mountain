// ObjectType Eleito — espelha `elected_officials` (grão = mandato; sem fusão de identidades).
import type { ObjectTypeDef } from "../types";

export const eleito: ObjectTypeDef = {
  id: "eleito",
  label: "Eleito (mandato)",
  labelPlural: "Eleitos (mandatos)",
  icon: "user-check",
  table: "elected_officials",
  pk: "id",
  titleProp: "personName",
  subtitleProp: "municipality",
  grainLabel: "mandato",
  props: [
    { name: "personName", col: "person_name", type: "text", label: "Nome", filter: ["like"] },
    { name: "party", col: "party", type: "text", label: "Partido", filter: ["eq", "in"] },
    { name: "office", col: "office", type: "text", label: "Cargo", filter: ["eq", "in"], sortable: true },
    { name: "municipality", col: "municipality", type: "text", label: "Município", filter: ["like", "eq"], sortable: true },
    { name: "parish", col: "parish", type: "text", label: "Freguesia", filter: ["like"] },
    { name: "district", col: "district", type: "text", label: "Distrito", filter: ["eq", "in"] },
    { name: "electionType", col: "election_type", type: "text", label: "Tipo de eleição", filter: ["eq"] },
    { name: "mandateStart", col: "mandate_start", type: "date", label: "Início do mandato", filter: ["gte", "lte"], sortable: true },
    { name: "mandateEnd", col: "mandate_end", type: "date", label: "Fim do mandato", filter: ["gte", "lte"] },
    { name: "url", col: "url", type: "text", label: "URL" },
    { name: "raw", col: "raw", type: "json", label: "Dados crus" },
    { name: "ingestedAt", col: "ingested_at", type: "date", label: "Ingerido em" },
  ],
  search: (term: string) => ({ where: "person_name ILIKE ?", params: [`%${term}%`] }),
  defaultSort: { prop: "municipality", dir: "asc" },
  requiredIndexes: [
    "idx_elected_officials_municipality",
    "idx_elected_officials_party",
    "idx_elected_officials_person_trgm",
  ],
};
