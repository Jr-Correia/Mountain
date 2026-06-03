import { useMemo } from "react";
import DeckGL from "@deck.gl/react";
import { ColumnLayer } from "@deck.gl/layers";
import Map from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { aggregateByDistrict, type DistrictRisk } from "./geo-aggregate";
import { DISTRICT_CENTROIDS } from "./pt-districts";
import { riskColor } from "./colors";
import type { MunicipalityImpact } from "../../types";

const INITIAL_VIEW = { longitude: -8.2, latitude: 39.6, zoom: 5.2, pitch: 45, bearing: 0 };
const DARK_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

export function RiskMap({ society, onDistrictClick }: { society: MunicipalityImpact[]; onDistrictClick?: (d: DistrictRisk) => void }) {
  const data = useMemo(() => aggregateByDistrict(society, DISTRICT_CENTROIDS), [society]);
  const maxSpend = useMemo(() => Math.max(1, ...data.map((d) => d.spending)), [data]);
  const layer = new ColumnLayer<DistrictRisk>({
    id: "district-risk",
    data,
    diskResolution: 12,
    radius: 12000,
    extruded: true,
    elevationScale: 1,
    getPosition: (d: DistrictRisk) => [d.lng, d.lat],
    getElevation: (d: DistrictRisk) => (d.spending / maxSpend) * 80000,
    getFillColor: (d: DistrictRisk) => riskColor(d.tension),
    pickable: true,
    onClick: ({ object }: any) => object && onDistrictClick?.(object),
  });
  return (
    <DeckGL initialViewState={INITIAL_VIEW} controller layers={[layer]} style={{ position: "relative", width: "100%", height: "100%" }}>
      <Map mapStyle={DARK_STYLE} />
    </DeckGL>
  );
}
