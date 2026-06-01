import { Link } from "react-router-dom";
import type { Signal } from "../types";
import { eur, severityStyle, signalTypeLabel, entityLabel } from "../format";

export function SignalCard({ s, rank }: { s: Signal; rank?: number }) {
  const sev = severityStyle(s.severity);
  const params = new URLSearchParams();
  if (s.authority) params.set("authority", entityLabel(s.authority));
  if (s.contractor) params.set("contractor", entityLabel(s.contractor));
  const href = `/explorar?${params.toString()}`;
  return (
    <div className="flex overflow-hidden rounded-xl border border-line bg-surface/70 transition hover:border-gold/30">
      <div className={`w-1 shrink-0 ${sev.stripe}`} />
      <div className="flex flex-1 flex-col gap-4 p-4 sm:flex-row sm:items-start">
        {rank != null && (
          <div className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line font-mono text-xs text-faint sm:flex">
            {rank}
          </div>
        )}
        <div className="flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${sev.pill}`}>{sev.label}</span>
            <span className="rounded border border-line px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-faint">
              {signalTypeLabel[s.type] ?? s.type}
            </span>
          </div>
          <h3 className="font-display text-base font-semibold text-text">{s.title}</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted">{s.description}</p>
        </div>
        <div className="shrink-0 text-left sm:text-right">
          <div className="font-mono text-lg text-gold tnum">{eur(s.totalValue)}</div>
          <div className="text-[11px] text-faint">{s.contractCount} contrato(s)</div>
          <Link to={href} className="mt-2 inline-block text-xs text-muted underline-offset-2 transition hover:text-gold hover:underline">
            ver contratos →
          </Link>
        </div>
      </div>
    </div>
  );
}
