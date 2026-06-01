import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export function Header({ right }: { right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-ink/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-6 py-4 lg:px-8">
        <Link to="/" className="flex items-baseline gap-3">
          <span className="font-display text-2xl font-semibold tracking-tight text-text">
            Mountain<span className="text-gold">.</span>
          </span>
          <span className="hidden text-[11px] uppercase tracking-[0.22em] text-faint sm:inline">
            Contratação Pública · OSINT
          </span>
        </Link>
        <div className="flex items-center gap-3 text-muted">{right}</div>
      </div>
      <div className="h-px w-full bg-gradient-to-r from-gold/60 via-gold/10 to-transparent" />
    </header>
  );
}
