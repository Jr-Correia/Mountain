import { useEffect, useMemo, useRef, useState } from "react";
import Globe from "react-globe.gl";
import type { EventRecord } from "../types";

const COLOR: Record<string, string> = {
  sismo: "#d8a64a", "incêndio": "#e5575b", cheia: "#6ea8fe", tempestade: "#4ec5b8",
  seca: "#caa46a", desastre: "#9aa2b1", "proteção-civil": "#b07cff", "vulcão": "#e5575b", tsunami: "#6ea8fe",
  "notícia": "#8a93a5", "alerta-corrupção": "#e5575b",
};
const sevColor = (s: string | null) => (s === "vermelho" ? "#e5575b" : s === "laranja" ? "#d8a64a" : null);
const colorFor = (p: any) => sevColor(p.severity) || COLOR[p.type] || "#9aa2b1";

function hexRgba(hex: string, a: number) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

export default function EventGlobe({
  events, cutoff, selectedId, onPointClick,
}: {
  events: EventRecord[];
  cutoff: number;
  selectedId?: string | null;
  onPointClick?: (e: EventRecord) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const globeEl = useRef<any>(null);
  const [dim, setDim] = useState({ w: 800, h: 480 });
  // Ponto sob o cursor (via onPointHover, que funciona de forma fiável) e posição
  // do mousedown — para distinguir um clique de um arrasto (rotação).
  const hovered = useRef<any>(null);
  const downAt = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const f = () => setDim({ w: el.clientWidth, h: el.clientHeight });
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const g = globeEl.current; if (!g) return;
    try {
      const c = g.controls();
      c.autoRotate = false; c.enableZoom = true; // parado: pontos clicáveis. Arrastar roda.
      g.pointOfView({ lat: 30, lng: -12, altitude: 2.2 }, 0);
    } catch { /* ignora */ }
  }, []);

  const pts = useMemo(() =>
    events.filter((e) => e.lat != null && e.lng != null)
      .map((e) => ({ id: e.id, lat: e.lat as number, lng: e.lng as number, type: e.type, severity: e.severity, t: e.occurredAt ? Date.parse(e.occurredAt) : 0, title: e.title, ev: e }))
      .filter((p) => p.t <= cutoff),
    [events, cutoff]);

  const rings = useMemo(() =>
    pts.filter((p) => p.t > cutoff - 3 * 864e5).slice(-40).map((p) => ({ lat: p.lat, lng: p.lng, color: colorFor(p) })),
    [pts, cutoff]);

  const arcs = useMemo(() => {
    if (!selectedId) return [];
    const sel = pts.find((p) => p.id === selectedId);
    if (!sel) return [];
    const dist = (p: any) => (p.lat - sel.lat) ** 2 + (p.lng - sel.lng) ** 2;
    return pts
      .filter((p) => p.id !== selectedId && p.type === sel.type && Math.abs(p.t - sel.t) <= 14 * 864e5)
      .sort((a, b) => dist(a) - dist(b))
      .slice(0, 12)
      .map((p) => ({ startLat: sel.lat, startLng: sel.lng, endLat: p.lat, endLng: p.lng, color: colorFor(sel) }));
  }, [pts, selectedId]);

  useEffect(() => {
    const g = globeEl.current; if (!g || !selectedId) return;
    const sel = pts.find((p) => p.id === selectedId); if (!sel) return;
    try { g.pointOfView({ lat: sel.lat, lng: sel.lng, altitude: 1.6 }, 800); } catch { /* ignora */ }
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={wrap}
      style={{ height: "100%", width: "100%" }}
      onPointerDown={(e) => { downAt.current = { x: e.clientX, y: e.clientY }; }}
      onClick={(e) => {
        // Só conta como seleção se foi um clique (não um arrasto para rodar) e havia
        // um ponto sob o cursor. Contorna o onPointClick do globo, que aqui não dispara.
        const d = downAt.current;
        if (d && (Math.abs(e.clientX - d.x) > 5 || Math.abs(e.clientY - d.y) > 5)) return;
        const p = hovered.current;
        if (p && onPointClick) onPointClick(p.ev as EventRecord);
      }}
    >
      <Globe
        ref={globeEl}
        width={dim.w} height={dim.h}
        globeImageUrl="https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-night.jpg"
        bumpImageUrl="https://cdn.jsdelivr.net/npm/three-globe/example/img/earth-topology.png"
        backgroundColor="#0a0c10"
        showAtmosphere atmosphereColor="#3a6ea5" atmosphereAltitude={0.22}
        pointsData={pts} pointLat="lat" pointLng="lng"
        pointColor={(p: any) => (p.id === selectedId ? "#ffffff" : colorFor(p))}
        pointAltitude={(p: any) => (p.id === selectedId ? 0.2 : p.severity === "vermelho" ? 0.16 : p.severity === "laranja" ? 0.08 : 0.03)}
        pointRadius={(p: any) => (p.id === selectedId ? 0.7 : p.severity === "vermelho" ? 0.45 : 0.3)}
        pointResolution={6}
        pointLabel={(p: any) => `<div style="background:#14181f;border:1px solid #262c38;border-radius:6px;padding:4px 8px;font:12px system-ui;color:#ecebe6">${p.title}<br><span style="color:#8a93a5">clica para detalhe →</span></div>`}
        onPointHover={(p: any) => { hovered.current = p; }}
        onPointClick={(p: any) => onPointClick?.(p.ev as EventRecord)}
        ringsData={rings}
        ringColor={(r: any) => (t: number) => hexRgba(r.color, Math.sqrt(1 - t))}
        ringMaxRadius={5} ringPropagationSpeed={2.5} ringRepeatPeriod={650}
        arcsData={arcs}
        arcStartLat="startLat" arcStartLng="startLng" arcEndLat="endLat" arcEndLng="endLng"
        arcColor={(a: any) => [hexRgba(a.color, 0.05), hexRgba(a.color, 0.85)]}
        arcStroke={0.5} arcAltitudeAutoScale={0.4}
        arcDashLength={0.5} arcDashGap={0.2} arcDashAnimateTime={1600}
      />
    </div>
  );
}
