import type { ReactNode } from "react";

export function MetricReadout({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-[10px] uppercase tracking-widest text-faint">{label}</span>
      <span className="font-mono text-2xl font-semibold tabular-nums text-text">{value}</span>
      {hint && <span className="font-mono text-[11px] text-muted">{hint}</span>}
    </div>
  );
}
