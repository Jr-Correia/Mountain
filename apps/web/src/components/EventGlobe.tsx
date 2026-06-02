import { useEffect, useMemo, useRef, useState } from "react";
import Globe from "react-globe.gl";
import type { EventRecord } from "../types";

const COLOR: Record<string, string> = {
  sismo: "#d8a64a", "incêndio": "#e5575b", cheia: "#6ea8fe", tempestade: "#4ec5b8",
  seca: "#caa46a", desastre: "#9aa2b1", "proteção-civil": "#b07cff", "vulcão": "#e5575b", tsunami: "#6ea8fe",
};
const sevColor = (s: string | null) => (s === "vermelho" ? "#e5575b" : s === "laranja" ? "#d8a64a" : null);
const colorFor = (p: any) => sevColor(p.severity) || COLOR[p.type] || "#9aa2b1";

function hexRgba(hex: string, a: number) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

export default function EventGlobe({ events, cutoff }: { events: EventRecord[]; cutoff: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const globeEl = useRef<any>(null);
  const [dim, setDim] = useState({ w: 800, h: 480 });
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const f = () => setDim({ w: el.clientWidth, h: el.clientHeight });
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const g = globeEl.current; if (!g) return;
    try {
      const c = g.controls(); c.autoRotate = true; c.autoRotateSpeed = 0.45; c.enableZoom = true;
      g.pointOfView({ lat: 30, lng: -12, altitude: 2.2 }, 0);
    } catch { /* ignora */ }
  }, []);

  const pts = useMemo(() =>
    events.filter((e) => e.lat != null && e.lng != null)
      .map((e) => ({ lat: e.lat as number, lng: e.lng as number, type: e.type, severity: e.severity, t: e.occurredAt ? Date.parse(e.occurredAt) : 0, title: e.title }))
      .filter((p) => p.t <= cutoff),
    [events, cutoff]);

  const rings = useMemo(() =>
    pts.filter((p) => p.t > cutoff - 3 * 864e5).slice(-40).map((p) => ({ lat: p.lat, lng: p.lng, color: colorFor(p) })),
    [pts, cutoff]);

  return (
    <div ref={wrap} style={{ height: "100%", width: "100%" }}>
      <Globe
        ref={globeEl}
        width={dim.w} height={dim.h}
        globeImageUrl="https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg"
        bumpImageUrl="https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-topology.png"
        backgroundColor="#0a0c10"
        showAtmosphere atmosphereColor="#3a6ea5" atmosphereAltitude={0.22}
        pointsData={pts} pointLat="lat" pointLng="lng"
        pointColor={colorFor}
        pointAltitude={(p: any) => (p.severity === "vermelho" ? 0.16 : p.severity === "laranja" ? 0.08 : 0.03)}
        pointRadius={(p: any) => (p.severity === "vermelho" ? 0.45 : 0.3)}
        pointResolution={6}
        pointLabel={(p: any) => `<div style="background:#14181f;border:1px solid #262c38;border-radius:6px;padding:4px 8px;font:12px system-ui;color:#ecebe6">${p.title}</div>`}
        ringsData={rings}
        ringColor={(r: any) => (t: number) => hexRgba(r.color, Math.sqrt(1 - t))}
        ringMaxRadius={5} ringPropagationSpeed={2.5} ringRepeatPeriod={650}
      />
    </div>
  );
}
