import type { ReactNode } from "react";
import { useCommandPalette } from "./system/command-palette-context";
import { StatusLED } from "./system/StatusLED";

export function Header({ right }: { right?: ReactNode }) {
  const { setOpen } = useCommandPalette();
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-ink/80 backdrop-blur-md">
      <div className="flex items-center justify-between gap-4 px-6 py-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-md border border-line bg-surface/60 px-3 py-1.5 text-sm text-faint transition hover:border-gold/40 hover:text-muted"
        >
          <span>Pesquisar ou saltar…</span>
          <kbd className="rounded border border-line bg-ink px-1.5 py-0.5 font-mono text-[10px] text-muted">⌘K</kbd>
        </button>
        <div className="flex items-center gap-4">
          {right}
          <div className="hidden items-center gap-3 md:flex">
            <StatusLED state="ok" label="API" />
            <StatusLED state="ok" label="Cache" />
          </div>
        </div>
      </div>
      <div className="h-px w-full bg-gradient-to-r from-gold/60 via-gold/10 to-transparent" />
    </header>
  );
}
