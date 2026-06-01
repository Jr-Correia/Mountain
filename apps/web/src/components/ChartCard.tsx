import type { ReactNode } from "react";

export function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface/70 p-5">
      <h3 className="mb-4 text-[11px] uppercase tracking-wider text-faint">{title}</h3>
      {children}
    </div>
  );
}
