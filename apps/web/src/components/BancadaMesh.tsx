import type { WorkbenchMeshResult } from "../types";

const VERDICT_COLOR: Record<string, string> = {
  valido: "#16a34a",
  espuria: "#dc2626",
  insuficiente: "#6b7280",
};

function nodePos(i: number, n: number, cx: number, cy: number, r: number) {
  const a = (2 * Math.PI * i) / n - Math.PI / 2;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

export function BancadaMesh({ mesh }: { mesh: WorkbenchMeshResult }) {
  const n = mesh.nodes.length;
  const w = 480;
  const h = 320;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.34;
  const positions = mesh.nodes.map((_, i) => nodePos(i, n, cx, cy, r));
  const byId = new Map(mesh.nodes.map((nd, i) => [nd.id, positions[i]!]));

  return (
    <div className="overflow-auto">
      <svg viewBox={`0 0 ${w} ${h}`} className="mx-auto w-full max-w-lg" style={{ minHeight: 280 }}>
        {mesh.edges.map((e, i) => {
          const a = byId.get(e.x);
          const b = byId.get(e.y);
          if (!a || !b) return null;
          const col = VERDICT_COLOR[e.verdict] ?? "#6b7280";
          const strokeW = e.rDiff != null ? 1 + Math.min(4, Math.abs(e.rDiff) * 5) : 1;
          const midX = (a.x + b.x) / 2;
          const midY = (a.y + b.y) / 2;
          return (
            <g key={i}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={col} strokeWidth={strokeW} strokeOpacity={0.75} />
              <text x={midX} y={midY - 4} textAnchor="middle" fill="#9ca3af" fontSize={9}>
                {e.rDiff != null ? e.rDiff.toFixed(2) : "—"}
              </text>
            </g>
          );
        })}
        {mesh.nodes.map((nd, i) => {
          const p = positions[i]!;
          const color = LINE_COLORS[i % LINE_COLORS.length];
          return (
            <g key={nd.id}>
              <circle cx={p.x} cy={p.y} r={14} fill="#14181f" stroke={color} strokeWidth={2} />
              <text x={p.x} y={p.y + 28} textAnchor="middle" fill="#e5e7eb" fontSize={9}>
                {nd.label.slice(0, 22)}{nd.label.length > 22 ? "…" : ""}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap justify-center gap-3 text-[10px] text-faint">
        <span><span className="inline-block h-2 w-6 rounded bg-[#16a34a]" /> plausível</span>
        <span><span className="inline-block h-2 w-6 rounded bg-[#dc2626]" /> espúria</span>
        <span><span className="inline-block h-2 w-6 rounded bg-[#6b7280]" /> insuficiente</span>
        <span>espessura ∝ |r Δ|</span>
      </div>
    </div>
  );
}

const LINE_COLORS = ["#d8a64a", "#6ea8fe", "#4ec5b8", "#e5575b", "#b07cff", "#7c9cff", "#f472b6", "#86efac"];
