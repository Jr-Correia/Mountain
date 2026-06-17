// ObjectType Evento — espelha `events` (~72k linhas; municipality em ~27%).
import type { ObjectTypeDef } from "../types";

export const evento: ObjectTypeDef = {
  id: "evento",
  label: "Evento",
  labelPlural: "Eventos",
  icon: "flame",
  table: "events",
  pk: "id",
  titleProp: "title",
  subtitleProp: "type",
  coverage: "municipality preenchido em ~27% das linhas (backfill geocod agendado)",
  props: [
    { name: "source", col: "source", type: "text", label: "Fonte", filter: ["eq", "in"] },
    { name: "type", col: "type", type: "text", label: "Tipo", filter: ["eq", "in"], sortable: true },
    { name: "title", col: "title", type: "text", label: "Título", filter: ["like"] },
    { name: "description", col: "description", type: "text", label: "Descrição" },
    { name: "severity", col: "severity", type: "text", label: "Severidade", filter: ["eq", "in"] },
    { name: "lat", col: "lat", type: "number", label: "Latitude" },
    { name: "lng", col: "lng", type: "number", label: "Longitude" },
    { name: "region", col: "region", type: "text", label: "Região (NUTS)" },
    { name: "municipality", col: "municipality", type: "text", label: "Município", filter: ["like", "eq"] },
    { name: "district", col: "district", type: "text", label: "Distrito", filter: ["eq", "in"] },
    { name: "occurredAt", col: "occurred_at", type: "date", label: "Ocorreu em", filter: ["gte", "lte"], sortable: true },
    { name: "url", col: "url", type: "text", label: "URL" },
    { name: "historic", col: "historic", type: "text", label: "Histórico" },
    { name: "metricValue", col: "metric_value", type: "number", label: "Métrica", sortable: true },
    { name: "metricUnit", col: "metric_unit", type: "text", label: "Unidade da métrica" },
    { name: "raw", col: "raw", type: "json", label: "Dados crus" },
    { name: "ingestedAt", col: "ingested_at", type: "date", label: "Ingerido em" },
  ],
  search: (term: string) => ({
    where: "(title ILIKE ? OR description ILIKE ? OR municipality ILIKE ?)",
    params: [`%${term}%`, `%${term}%`, `%${term}%`],
  }),
  defaultSort: { prop: "occurredAt", dir: "desc" },
  requiredIndexes: ["idx_events_occurred", "idx_events_type", "idx_events_municipality"],
};
