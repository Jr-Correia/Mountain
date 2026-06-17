// ObjectType Indicador — metadata de `indicators` apenas (observações = aggregate-only).
import type { ObjectTypeDef } from "../types";

export const indicador: ObjectTypeDef = {
  id: "indicador",
  label: "Indicador",
  labelPlural: "Indicadores",
  icon: "bar-chart-2",
  table: "indicators",
  pk: "id",
  titleProp: "name",
  subtitleProp: "source",
  observations: "aggregate-only",
  coverage: "só metadata — indicator_values (~181M linhas) não é paginável pelo endpoint genérico",
  props: [
    { name: "source", col: "source", type: "text", label: "Fonte", filter: ["eq", "in"], sortable: true },
    { name: "code", col: "code", type: "text", label: "Código", filter: ["eq", "like"] },
    { name: "name", col: "name", type: "text", label: "Nome", filter: ["like"], sortable: true },
    { name: "theme", col: "theme", type: "text", label: "Tema", filter: ["eq", "in"], sortable: true },
    { name: "unit", col: "unit", type: "text", label: "Unidade" },
    { name: "geoLevel", col: "geo_level", type: "text", label: "Nível geográfico", filter: ["eq", "in"] },
    { name: "periodicity", col: "periodicity", type: "text", label: "Periodicidade", filter: ["eq"] },
    { name: "sourceUrl", col: "source_url", type: "text", label: "URL da fonte" },
    { name: "lastPeriod", col: "last_period", type: "text", label: "Último período", sortable: true },
    { name: "meta", col: "meta", type: "json", label: "Metadados" },
    { name: "updatedAt", col: "updated_at", type: "date", label: "Atualizado em", sortable: true },
  ],
  search: (term: string) => ({
    where: "(name ILIKE ? OR code ILIKE ? OR theme ILIKE ?)",
    params: [`%${term}%`, `%${term}%`, `%${term}%`],
  }),
  defaultSort: { prop: "name", dir: "asc" },
  requiredIndexes: ["idx_indicators_theme", "idx_indicators_source"],
};
