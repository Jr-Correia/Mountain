import type { AskSource } from "../api";

export function SourceList({ sources }: { sources: AskSource[] }) {
  if (!sources.length) return null;
  return (
    <div className="mt-4">
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Fontes ({sources.length})</h4>
      <ul className="space-y-1 text-sm">
        {sources.map((s) => (
          <li key={`${s.kind}:${s.id}`} className="flex items-center gap-2">
            <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-muted">{s.kind}</span>
            {s.href ? <a href={s.href} className="text-accent hover:underline">{s.label}</a> : <span>{s.label}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
