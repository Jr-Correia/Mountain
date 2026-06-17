// Mapa geo da fila Maven — colunas por concelho, cor = totalScore, altura = count.
import { useMemo } from "react";
import DeckGL from "@deck.gl/react";
import { ColumnLayer } from "@deck.gl/layers";
import Map from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { riskColor } from "../viz/colors";
import { num } from "../../format";
import { bucketsToColumns, scoreColorScale, type QueueGeoColumn } from "./queue-geo-vm";
import type { QueueGeoBucket } from "../../types";

const INITIAL_VIEW = { longitude: -8.2, latitude: 39.6, zoom: 5.4, pitch: 50, bearing: 0 };
const DARK_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

export interface QueueGeoMapProps {
  buckets: QueueGeoBucket[];
  selectedGeocod?: string | null;
  onGeocodSelect?: (geocod: string) => void;
  height?: number;
}

export function QueueGeoMap({ buckets, selectedGeocod, onGeocodSelect, height = 420 }: QueueGeoMapProps) {
  const data = useMemo(() => bucketsToColumns(buckets), [buckets]);
  const toColor = useMemo(() => scoreColorScale(data), [data]);
  const maxCount = useMemo(() => Math.max(1, ...data.map((d) => d.count)), [data]);

  const layer = new ColumnLayer<QueueGeoColumn>({
    id: "queue-geo",
    data,
    diskResolution: 12,
    radius: 4200,
    extruded: true,
    elevationScale: 1,
    getPosition: (d) => [d.lng, d.lat],
    getElevation: (d) => (d.count / maxCount) * 55000,
    getFillColor: (d) => {
      const [r, g, b] = riskColor(toColor(d.totalScore));
      const selected = selectedGeocod === d.geocod;
      return [r, g, b, selected ? 235 : 150];
    },
    pickable: true,
    onClick: ({ object }) => object && onGeocodSelect?.(object.geocod),
  });

  if (!data.length) {
    return (
      <div style={{ height, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "#9ca3af", border: "1px dashed #374151", borderRadius: 8 }}>
        Sem concelhos mapeáveis neste conjunto.
      </div>
    );
  }

  return (
    <div style={{ position: "relative", width: "100%", height }}>
      <DeckGL
        initialViewState={INITIAL_VIEW}
        controller
        layers={[layer]}
        getTooltip={({ object }) =>
          object && {
            html: `<div style="font:12px system-ui;line-height:1.5"><b>${object.label}</b><br/>Itens: ${num(object.count)}<br/>Score total: ${num(object.totalScore)}</div>`,
            style: { background: "#14181f", border: "1px solid #262c38", borderRadius: "6px", color: "#ecebe6", padding: "6px 9px" },
          }
        }
        style={{ position: "relative", width: "100%", height: "100%", borderRadius: "0.5rem", overflow: "hidden" }}
      >
        <Map mapStyle={DARK_STYLE} />
      </DeckGL>
      <div className="pointer-events-none absolute bottom-2 left-2 rounded-md border border-line bg-ink/80 px-2.5 py-1.5 text-[10px] text-faint backdrop-blur">
        altura = nº itens · cor = score total (<span style={{ color: "#4ec5b8" }}>baixo</span> → <span style={{ color: "#d8a64a" }}>médio</span> → <span style={{ color: "#e5575b" }}>alto</span>)
      </div>
    </div>
  );
}
