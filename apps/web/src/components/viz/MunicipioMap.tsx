// Mapa do cruzamento município: uma coluna 3D por concelho nos seus centróides.
// Altura = € adjudicado pela câmara; cor = taxa de criminalidade (teal→dourado→vermelho).
// Concelhos sinalizados ficam mais opacos. Modelo igual ao RiskMap (deck.gl + maplibre).

import { useMemo } from "react";
import DeckGL from "@deck.gl/react";
import { ColumnLayer } from "@deck.gl/layers";
import Map from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { riskColor } from "./colors";
import { CONCELHO_CENTROIDS } from "./pt-concelhos";
import { eur } from "../../format";
import type { MunicipioCross } from "../../types";

const INITIAL_VIEW = { longitude: -8.2, latitude: 39.6, zoom: 5.4, pitch: 50, bearing: 0 };
const DARK_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

interface Col {
  concelho: string; lat: number; lng: number;
  crimeRate: number; contractTotal: number; ajustePct: number; signalCount: number; flag: boolean;
}

export function MunicipioMap({ rows }: { rows: MunicipioCross[] }) {
  const data = useMemo<Col[]>(() => {
    const out: Col[] = [];
    for (const r of rows) {
      if (r.crimeRate == null) continue;
      const c = CONCELHO_CENTROIDS[norm(r.concelho)];
      if (!c) continue;
      out.push({
        concelho: r.concelho, lat: c[0], lng: c[1], crimeRate: r.crimeRate,
        contractTotal: r.contractTotal, ajustePct: r.ajustePct, signalCount: r.signalCount, flag: r.flag,
      });
    }
    return out;
  }, [rows]);

  const maxCrime = useMemo(() => Math.max(1, ...data.map((d) => d.crimeRate)), [data]);
  const maxSpend = useMemo(() => Math.max(1, ...data.map((d) => d.contractTotal)), [data]);

  const layer = new ColumnLayer<Col>({
    id: "municipio-cross",
    data,
    diskResolution: 12,
    radius: 4200,
    extruded: true,
    elevationScale: 1,
    getPosition: (d: Col) => [d.lng, d.lat],
    getElevation: (d: Col) => (d.contractTotal / maxSpend) * 55000,
    getFillColor: (d: Col) => {
      const [r, g, b] = riskColor((d.crimeRate / maxCrime) * 100);
      return [r, g, b, d.flag ? 235 : 130];
    },
    pickable: true,
  });

  return (
    <div style={{ position: "relative", width: "100%", height: 480 }}>
      <DeckGL
        initialViewState={INITIAL_VIEW}
        controller
        layers={[layer]}
        getTooltip={({ object }: any) =>
          object && {
            html: `<div style="font:12px system-ui;line-height:1.5"><b>${object.concelho}</b>${object.flag ? ' <span style="color:#e5575b">●</span>' : ""}<br/>Criminalidade: ${object.crimeRate.toFixed(1)}‰<br/>Adjudicado: ${eur(object.contractTotal)}<br/>Ajuste direto: ${object.ajustePct}%<br/>Sinais: ${object.signalCount}</div>`,
            style: { background: "#14181f", border: "1px solid #262c38", borderRadius: "6px", color: "#ecebe6", padding: "6px 9px" },
          }
        }
        style={{ position: "relative", width: "100%", height: "100%", borderRadius: "0.5rem", overflow: "hidden" }}
      >
        <Map mapStyle={DARK_STYLE} />
      </DeckGL>
      <div className="pointer-events-none absolute bottom-2 left-2 rounded-md border border-line bg-ink/80 px-2.5 py-1.5 text-[10px] text-faint backdrop-blur">
        altura = € adjudicado · cor = criminalidade (<span style={{ color: "#4ec5b8" }}>baixa</span> → <span style={{ color: "#d8a64a" }}>média</span> → <span style={{ color: "#e5575b" }}>alta</span>)
      </div>
    </div>
  );
}
