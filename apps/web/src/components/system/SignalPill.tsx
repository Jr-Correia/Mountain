export type Severity = "alto" | "medio" | "baixo";

const STYLES: Record<Severity, string> = {
  alto: "border-flag/40 bg-flag-soft text-flag",
  medio: "border-amber/40 bg-amber/10 text-amber",
  baixo: "border-line bg-surface text-muted",
};

export function SignalPill({ severity, label }: { severity: Severity; label: string }) {
  return (
    <span
      data-severity={severity}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wide ${STYLES[severity]}`}
    >
      {label}
    </span>
  );
}
