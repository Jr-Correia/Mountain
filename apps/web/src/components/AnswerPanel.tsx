import type { AskResult } from "../api";
import { VizRenderer } from "./VizRenderer";
import { SourceList } from "./SourceList";

export function AnswerPanel({ result }: { result: AskResult }) {
  if (result.unanswerable) {
    return (
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
        <p className="font-medium text-amber-300">Ainda não consigo responder a isto.</p>
        <p className="mt-1 text-muted">{result.unanswerable.reason}</p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-5">
      <p className="text-[15px] leading-relaxed">{result.narrative}</p>
      <div className="mt-4"><VizRenderer viz={result.viz} /></div>
      {result.notes?.length ? (
        <ul className="mt-3 space-y-0.5 text-xs text-muted">
          {result.notes.map((n, i) => <li key={i}>⚠ {n}</li>)}
        </ul>
      ) : null}
      <SourceList sources={result.sources} />
    </div>
  );
}
