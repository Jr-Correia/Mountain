// Mapeia buckets geo da fila Maven para colunas posicionáveis no mapa (lógica pura, testável).
import { CONCELHO_CENTROIDS } from "../viz/pt-concelhos";
import type { QueueGeoBucket } from "../../types";

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export interface QueueGeoColumn {
  geocod: string;
  label: string;
  count: number;
  totalScore: number;
  lat: number;
  lng: number;
}

/** Converte buckets da API para colunas com centróide — ignora concelhos sem match no CAOP. */
export function bucketsToColumns(buckets: QueueGeoBucket[]): QueueGeoColumn[] {
  const out: QueueGeoColumn[] = [];
  for (const b of buckets) {
    const c = CONCELHO_CENTROIDS[norm(b.label)];
    if (!c) continue;
    out.push({ geocod: b.geocod, label: b.label, count: b.count, totalScore: b.totalScore, lat: c[0], lng: c[1] });
  }
  return out;
}

/** Normaliza totalScore para escala 0–100 (cor no mapa). */
export function scoreColorScale(columns: QueueGeoColumn[]): (score: number) => number {
  const max = Math.max(1, ...columns.map((c) => c.totalScore));
  return (score) => (score / max) * 100;
}
