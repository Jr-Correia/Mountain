import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getCoverage, type CoverageData, type Led } from "../../api";
import { zulu, dstr } from "./console-format";
import { num } from "../../format";

const ledColor = (s: Led | undefined) => s === "ok" ? "var(--good)" : s === "error" ? "var(--hostile)" : "var(--watch)";

export function Topbar() {
  const [clock, setClock] = useState(new Date());
  const [cov, setCov] = useState<CoverageData | null>(null);
  useEffect(() => { const id = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => {
    let alive = true;
    const tick = () => getCoverage().then((c) => { if (alive) setCov(c); }).catch(() => {});
    tick();
    const id = setInterval(tick, 60_000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  const sources = cov?.sources.length ?? 0;
  const activeSources = cov?.sources.filter((s) => s.recordCount > 0).length ?? 0;
  return (
    <header className="topbar">
      <Link to="/" className="brand" style={{ minWidth: 200, textDecoration: "none", color: "inherit" }}>
        <div className="mark" />
        <div>
          <div className="name" style={{ letterSpacing: "0.22em", fontSize: 15 }}>MOUNTAIN<span style={{ color: "var(--accent)" }}> OS</span></div>
          <div className="sub">Integridade do Estado</div>
        </div>
      </Link>
      <div className="top-sep" />
      <div className="gclock">
        <span className="big tnum">{zulu(clock)}<span style={{ fontSize: 10, color: "var(--ink-3)" }}>Z</span></span>
        <span className="lbl">{dstr(clock)} · UTC</span>
      </div>
      <div className="top-sep" />
      <div className="top-stats">
        <div className="tstat"><span className="v">{cov ? num(cov.totals.contracts) : "…"}</span><span className="k">Contratos</span></div>
        <div className="tstat"><span className="v">{cov ? num(cov.totals.entities) : "…"}</span><span className="k">Entidades</span></div>
        <div className="tstat"><span className="v" style={{ color: "var(--good)" }}>{cov ? `${activeSources}/${sources}` : "…"}</span><span className="k">Fontes</span></div>
      </div>
      <div className="top-right">
        <div className="conn"><span className="led" style={{ background: ledColor(cov?.status.api), boxShadow: `0 0 6px ${ledColor(cov?.status.api)}` }} />API</div>
        <div className="conn"><span className="led" style={{ background: ledColor(cov?.status.cache), boxShadow: `0 0 6px ${ledColor(cov?.status.cache)}` }} />CACHE</div>
        <div className="conn"><span className="led" style={{ background: ledColor(cov?.status.data), boxShadow: `0 0 6px ${ledColor(cov?.status.data)}` }} />DADOS</div>
        <div className="top-sep" />
        <div className="operator"><div className="av">AN</div><div className="meta"><b>ANALISTA</b><span>CLR-3 · SESSÃO ATIVA</span></div></div>
      </div>
    </header>
  );
}
