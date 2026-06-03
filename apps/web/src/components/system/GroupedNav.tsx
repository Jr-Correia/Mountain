import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { RAIL_GROUPS } from "./rail";
import { getSignals } from "../../api";

export function GroupedNav() {
  const [q, setQ] = useState("");
  const [altos, setAltos] = useState<number | null>(null);
  useEffect(() => {
    getSignals().then((s) => setAltos(s.filter((x) => x.severity === "alto").length)).catch(() => {});
  }, []);

  const groups = RAIL_GROUPS
    .map((g) => ({ ...g, items: g.items.filter((i) => !q || i.label.toLowerCase().includes(q.toLowerCase())) }))
    .filter((g) => g.items.length);

  return (
    <nav className="nav" aria-label="Navegação principal">
      <div className="nav-search">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ir para…" />
      </div>
      {groups.map((g) => (
        <div className="nav-grp" key={g.group}>
          <div className="glabel">{g.group}</div>
          {g.items.map((it) => {
            const Icon = it.icon;
            const badge = it.to === "/sinais" && altos ? altos : null;
            return (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}
              >
                <Icon size={16} className="shrink-0" aria-hidden />
                <span className="lab">{it.label}</span>
                {badge != null && <span className="badge hot">{badge}</span>}
              </NavLink>
            );
          })}
        </div>
      ))}
      <div className="nav-foot">BUN · HONO · POSTGRES · REDIS<br />~450 testes · conectores isolados</div>
    </nav>
  );
}
