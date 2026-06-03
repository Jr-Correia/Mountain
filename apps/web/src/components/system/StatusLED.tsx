export type LedState = "ok" | "warn" | "error";

const DOT: Record<LedState, string> = { ok: "bg-ok", warn: "bg-amber", error: "bg-flag" };
const WORD: Record<LedState, string> = { ok: "operacional", warn: "atenção", error: "erro" };

export function StatusLED({ state, label }: { state: LedState; label: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted"
      aria-label={`${label}: ${WORD[state]}`}
      data-state={state}
    >
      <span className={`h-2 w-2 rounded-full ${DOT[state]}`} aria-hidden />
      {label}
    </span>
  );
}
