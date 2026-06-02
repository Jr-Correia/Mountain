import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";

export function Header({ right }: { right?: ReactNode }) {
  const tab = ({ isActive }: { isActive: boolean }) =>
    `text-sm transition ${isActive ? "text-text" : "text-faint hover:text-muted"}`;
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-ink/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-6 py-4 lg:px-8">
        <div className="flex items-baseline gap-6">
          <Link to="/" className="flex items-baseline">
            <span className="font-display text-2xl font-semibold tracking-tight text-text">
              Mountain<span className="text-gold">.</span>
            </span>
          </Link>
          <nav className="flex items-center gap-4">
            <NavLink to="/" end className={tab}>Sinais</NavLink>
            <NavLink to="/situacao" className={tab}>Situação</NavLink>
            <NavLink to="/sociedade" className={tab}>Sociedade</NavLink>
            <NavLink to="/rede" className={tab}>Rede 3D</NavLink>
            <NavLink to="/explorar" className={tab}>Explorar</NavLink>
            <NavLink to="/entidades" className={tab}>Entidades</NavLink>
            <NavLink to="/estrategias" className={tab}>Estratégias</NavLink>
            <NavLink to="/panorama" className={tab}>Panorama</NavLink>
            <NavLink to="/historico" className={tab}>Histórico</NavLink>
            <NavLink to="/casos" className={tab}>Casos</NavLink>
            <NavLink to="/integridade" className={tab}>Integridade</NavLink>
            <NavLink to="/comparar" className={tab}>Comparar</NavLink>
            <NavLink to="/fontes" className={tab}>Fontes</NavLink>
          </nav>
        </div>
        <div className="flex items-center gap-3 text-muted">{right}</div>
      </div>
      <div className="h-px w-full bg-gradient-to-r from-gold/60 via-gold/10 to-transparent" />
    </header>
  );
}
