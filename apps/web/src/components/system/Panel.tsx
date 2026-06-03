import type { CSSProperties, ReactNode } from "react";

export function Panel({ title, right, children, dot = true, style, bodyStyle, pad }: {
  title: ReactNode; right?: ReactNode; children: ReactNode; dot?: boolean;
  style?: CSSProperties; bodyStyle?: CSSProperties; pad?: boolean;
}) {
  return (
    <div className="panel" style={style}>
      <div className="panel-h">{dot && <span className="dot" />}{title}{right && <div className="right">{right}</div>}</div>
      <div className="panel-b" style={{ ...(pad ? { padding: 12 } : null), ...bodyStyle }}>{children}</div>
    </div>
  );
}

export function PageHead({ crumb, title, desc, right }: { crumb?: ReactNode; title: ReactNode; desc?: ReactNode; right?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {crumb && <div className="crumbs">{crumb}</div>}
        <h1>{title}</h1>
        {desc && <div className="desc">{desc}</div>}
      </div>
      {right && <div className="head-right">{right}</div>}
    </div>
  );
}

export function Kpi({ k, v, sub, delta, accent }: { k: ReactNode; v: ReactNode; sub?: ReactNode; delta?: number; accent?: boolean }) {
  return (
    <div className="kpi">
      {accent && <span className="accentbar" />}
      {delta !== undefined && <span className={`delta ${delta >= 0 ? "up" : "dn"}`}>{delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}%</span>}
      <span className="k">{k}</span>
      <span className="v">{v}</span>
      {sub && <span className="sub">{sub}</span>}
    </div>
  );
}
