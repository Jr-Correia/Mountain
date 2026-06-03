import { riscoColor } from "./console-format";

// ── helpers puros (testados) ───────────────────────────────────────────────
export function clampPct(v: number): number { return Math.max(0, Math.min(100, v * 100)); }

export function sparkPath(data: number[], w: number, h: number, min?: number, max?: number): string {
  if (!data.length) return "";
  const lo = min ?? Math.min(...data), hi = max ?? Math.max(...data), span = hi - lo || 1;
  return data
    .map((v, i) => {
      const x = (i / (data.length - 1 || 1)) * w;
      const y = h - 3 - ((v - lo) / span) * (h - 6);
      return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

export function gaugeArc(v: number, cx: number, cy: number, r: number): { x: number; y: number } {
  const ang = Math.PI * (1 - Math.max(0, Math.min(1, v)));
  return { x: cx + r * Math.cos(ang), y: cy - r * Math.sin(ang) };
}

// ── componentes ────────────────────────────────────────────────────────────
export function Spark({ data, color = "var(--accent)", h = 36, fill = true }: { data: number[]; color?: string; h?: number; fill?: boolean }) {
  if (!data.length) return <svg height={h} />;
  const W = 100, d = sparkPath(data, W, h);
  const last = data[data.length - 1], lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1;
  const lx = data.length > 1 ? W : 0, ly = h - 3 - ((last - lo) / span) * (h - 6);
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" style={{ width: "100%", height: h, display: "block" }}>
      {fill && <path d={`${d} L ${W} ${h} L 0 ${h} Z`} fill={color} opacity="0.12" />}
      <path d={d} fill="none" stroke={color} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r="1.8" fill={color} />
    </svg>
  );
}

export function MiniBars({ data, color = "var(--accent)", h = 40, labels }: { data: number[]; color?: string; h?: number; labels?: (string | number)[] }) {
  const hi = data.length ? Math.max(...data) : 1;
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: h }}>
      {data.map((v, i) => (
        <div key={i} title={labels ? `${labels[i]}: ${v}` : String(v)}
          style={{ flex: 1, height: `${Math.max(2, (v / hi) * h)}px`, background: color, opacity: 0.4 + 0.6 * (v / hi) }} />
      ))}
    </div>
  );
}

export function HBar({ lab, val, pct, color = "var(--accent)", fmt }: { lab: string; val: number; pct: number; color?: string; fmt?: (v: number) => string }) {
  return (
    <div className="hbar">
      <span className="lab" title={lab}>{lab}</span>
      <span className="track"><i style={{ width: `${Math.max(2, Math.min(100, pct * 100))}%`, background: color }} /></span>
      <span className="val">{fmt ? fmt(val) : val}</span>
    </div>
  );
}

export function Meter({ v, color }: { v: number; color?: string }) {
  return <span className="meter"><i style={{ width: `${clampPct(v)}%`, background: color ?? riscoColor(v) }} /></span>;
}

export function Gauge({ v }: { v: number }) {
  const r = 52, cx = 70, cy = 64, { x, y } = gaugeArc(v, cx, cy, r);
  return (
    <svg viewBox="0 0 140 78" style={{ width: 160 }}>
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="var(--panel-hi)" strokeWidth="9" />
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${x} ${y}`} fill="none" stroke={riscoColor(v)} strokeWidth="9" />
      <text x={cx} y={cy - 6} textAnchor="middle" fontFamily="var(--mono)" fontSize="22" fill="var(--ink)">{(Math.max(0, Math.min(1, v)) * 100).toFixed(0)}</text>
      <text x={cx} y={cy + 10} textAnchor="middle" fontFamily="var(--mono)" fontSize="8" fill="var(--ink-3)" letterSpacing="2">ÍNDICE</text>
    </svg>
  );
}

export function LineChart({ data, color = "var(--accent)", h = 120 }: { data: number[]; color?: string; h?: number }) {
  if (!data.length) return <svg height={h} />;
  const W = 320, lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1 || 1)) * W, h - 14 - ((v - lo) / span) * (h - 28)] as const);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" style={{ width: "100%", height: h, display: "block" }}>
      {[0, 0.5, 1].map((g, i) => <line key={i} x1="0" x2={W} y1={14 + g * (h - 28)} y2={14 + g * (h - 28)} stroke="var(--line-soft)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
      <path d={`${d} L ${W} ${h} L 0 ${h} Z`} fill={color} opacity="0.10" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.4" fill={color} />
    </svg>
  );
}

export function SegControl<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg-ctrl">
      {options.map(([v, label]) => (
        <button key={v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}
