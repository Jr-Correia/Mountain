import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { getCoverage, type CoverageData } from "../../api";
import { hoursAgo } from "./console-format";
import { num } from "../../format";

const MODULE_LABEL: Record<string, string> = {
  "/": "Comando", "/sinais": "Sinais", "/perguntar": "Perguntar", "/entidades": "Entidades",
  "/rede": "Rede", "/explorar": "Explorar", "/situacao": "Situação", "/sociedade": "Sociedade",
  "/panorama": "Panorama", "/historico": "Histórico", "/indicadores": "Indicadores", "/casos": "Casos",
  "/integridade": "Integridade", "/comparar": "Comparar", "/cobertura": "Cobertura",
  "/estrategias": "Estratégias", "/fontes": "Fontes",
};

export function Statusbar() {
  const { pathname } = useLocation();
  const [cov, setCov] = useState<CoverageData | null>(null);
  useEffect(() => { getCoverage().then(setCov).catch(() => {}); }, []);
  const modulo = MODULE_LABEL[pathname] ?? (pathname.startsWith("/entidades/") || pathname.startsWith("/investigar/") ? "Dossier" : "—");
  return (
    <footer className="statusbar">
      <div className="seg"><span className="led" style={{ width: 6, height: 6 }} /><span>SISTEMA NOMINAL</span></div>
      <div className="seg"><span className="k">INGESTÃO</span><span className="tick">{hoursAgo(cov?.freshness.hours ?? null)}</span></div>
      <div className="seg"><span className="k">SEM DATA</span><span>{cov ? `${num(cov.totals.withoutDate)} registos` : "—"}</span></div>
      <div className="grow" />
      <div className="seg"><span className="k">MÓDULO</span><span>{modulo}</span></div>
      <div className="seg"><span className="k">CACHE</span><span className="tnum">{cov?.cacheBackend ?? "—"}</span></div>
    </footer>
  );
}
