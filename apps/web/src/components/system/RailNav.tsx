import { NavLink } from "react-router-dom";
import { RAIL_GROUPS } from "./rail";

export function RailNav() {
  return (
    <nav
      aria-label="Navegação principal"
      className="flex w-56 shrink-0 flex-col gap-5 overflow-y-auto border-r border-line bg-ink-2/60 px-3 py-5"
    >
      <div className="px-2">
        <span className="font-display text-xl font-semibold tracking-tight text-text">
          Mountain<span className="text-gold">.</span>
        </span>
        <p className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-faint">Sistema OSINT</p>
      </div>
      {RAIL_GROUPS.map((g) => (
        <div key={g.group} className="flex flex-col gap-0.5">
          <p className="px-2 pb-1 font-mono text-[10px] uppercase tracking-widest text-faint">{g.group}</p>
          {g.items.map((it) => {
            const Icon = it.icon;
            return (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                className={({ isActive }) =>
                  `group flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition ${
                    isActive ? "bg-surface text-gold" : "text-muted hover:bg-surface/60 hover:text-text"
                  }`
                }
              >
                <Icon size={15} className="shrink-0" aria-hidden />
                <span className="truncate">{it.label}</span>
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
