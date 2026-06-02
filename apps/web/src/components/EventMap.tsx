import { MapContainer, TileLayer, CircleMarker, Tooltip } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { EventRecord } from "../types";

const COLOR: Record<string, string> = {
  sismo: "#d8a64a", cheia: "#6ea8fe", "incêndio": "#e5575b", tempestade: "#4ec5b8",
  seca: "#caa46a", desastre: "#9aa2b1", tsunami: "#6ea8fe", "vulcão": "#e5575b",
};
const SEV: Record<string, string> = { vermelho: "#e5575b", laranja: "#d8a64a", verde: "#4ec5b8" };

const radius = (sev: string | null) => (sev === "vermelho" ? 9 : sev === "laranja" ? 6 : 4);

export default function EventMap({ events }: { events: EventRecord[] }) {
  const geo = events.filter((e) => e.lat != null && e.lng != null);
  return (
    <MapContainer center={[25, 0]} zoom={2} minZoom={2} worldCopyJump scrollWheelZoom
      style={{ height: "100%", width: "100%", background: "#0a0c10" }}>
      <TileLayer
        url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        attribution='&copy; OpenStreetMap &copy; CARTO'
        subdomains="abcd"
      />
      {geo.map((e) => {
        const c = (e.severity && SEV[e.severity]) || COLOR[e.type] || "#9aa2b1";
        return (
          <CircleMarker key={e.id} center={[e.lat as number, e.lng as number]} radius={radius(e.severity)}
            pathOptions={{ color: c, fillColor: c, fillOpacity: 0.55, weight: 1 }}>
            <Tooltip>
              <span style={{ fontWeight: 600 }}>{e.type}</span> · {e.title}
              {e.region ? ` · ${e.region}` : ""}
            </Tooltip>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
