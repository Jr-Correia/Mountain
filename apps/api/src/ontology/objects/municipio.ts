// ObjectType Município — espelha `muni_crosswalk` (308 linhas; geocod = DICOFRE
// 4 dígitos, a MESMA chave de indicator_values.region_code e contracts.geocod).
import type { ObjectTypeDef } from "../types";

export const municipio: ObjectTypeDef = {
  id: "municipio",
  label: "Município",
  labelPlural: "Municípios",
  icon: "map-pin",
  table: "muni_crosswalk",
  pk: "geocod",
  titleProp: "municipio",
  subtitleProp: "distrito",
  props: [
    { name: "geocod", col: "geocod", type: "text", label: "Geocódigo (DICOFRE)", filter: ["eq", "in"] },
    { name: "municipio", col: "municipio", type: "text", label: "Município", filter: ["like"], sortable: true },
    { name: "distrito", col: "distrito", type: "text", label: "Distrito", filter: ["eq", "in"], sortable: true },
    { name: "nuts2", col: "nuts2", type: "text", label: "NUTS II" },
    { name: "nuts3", col: "nuts3", type: "text", label: "NUTS III" },
  ],
  search: (term: string) => ({ where: "municipio ILIKE ?", params: [`%${term}%`] }),
  defaultSort: { prop: "municipio", dir: "asc" },
  requiredIndexes: ["idx_muni_crosswalk_municipio"],
};
