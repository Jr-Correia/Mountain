import type { ReactNode } from "react";

function Ticks() {
  const base = "pointer-events-none absolute h-2 w-2 border-gold/30";
  return (
    <span aria-hidden>
      <span className={`${base} left-0 top-0 border-l border-t`} />
      <span className={`${base} right-0 top-0 border-r border-t`} />
      <span className={`${base} bottom-0 left-0 border-b border-l`} />
      <span className={`${base} bottom-0 right-0 border-b border-r`} />
    </span>
  );
}

export function Module({
  title,
  actions,
  children,
  className = "",
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`relative rounded-lg border border-line bg-surface/40 ${className}`}>
      <Ticks />
      <header className="flex items-center justify-between border-b border-line-soft px-4 py-2.5">
        <h2 className="font-mono text-[11px] uppercase tracking-widest text-muted">{title}</h2>
        {actions}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}
