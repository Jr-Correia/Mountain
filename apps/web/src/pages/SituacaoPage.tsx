import { useEffect, useState } from "react";
import { Header } from "../components/Header";
import { getEvents, getEventStats } from "../api";
import type { EventRecord, EventStat } from "../types";

const TYPE_COLOR: Record<string, string> = {
  sismo: "#d8a64a", cheia: "#6ea8fe", "incêndio": "#e5575b", tempestade: "#4ec5b8",
  seca: "#caa46a", desastre: "#9aa2b1", tsunami: "#6ea8fe", "vulcão": "#e5575b",
  "notícia": "#8a93a5", "alerta-corrupção": "#e5575b",
};
const SEV_COLOR: Record<string, string> = { vermelho: "#e5575b", laranja: "#d8a64a", verde: "#4ec5b8" };

function when(iso: string | null) {
  if (!iso) return "—";
  const d = iso.replace("T", " ").slice(0, 16);
  const [date, time] = d.split(" ");
  const [y, m, day] = (date ?? "").split("-");
  return `${day}/${m}/${y}${time ? " · " + time : ""}`;
}

function EventRow({ e }: { e: EventRecord }) {
  const color = TYPE_COLOR[e.type] ?? "#9aa2b1";
  const sev = e.severity ? SEV_COLOR[e.severity] : null;
  return (
    <div className="flex items-start gap-3 border-b border-line-soft py-3 last:border-0">
      <span className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: sev ?? color }} title={e.severity ?? e.type} />
      <div className="flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider" style={{ borderColor: color + "66", color }}>{e.type}</span>
          <span className="text-sm text-text">{e.title}</span>
        </div>
        {e.description && <p className="mt-0.5 text-xs text-muted line-clamp-2">{e.description}</p>}
      </div>
      <div className="shrink-0 text-right">
        <div className="font-mono text-xs text-faint tnum">{when(e.occurredAt)}</div>
        {e.region && <div className="text-[11px] text-faint">{e.region}</div>}
      </div>
    </div>
  );
}

export function SituacaoPage() {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [stats, setStats] = useState<EventStat[]>([]);
  const [type, setType] = useState("");
  const [loading, setLoading] = useState(true);

  function load(t = type) {
    setLoading(true);
    Promise.all([getEvents({ type: t, limit: "150" }), getEventStats()])
      .then(([e, s]) => { setEvents(e); setStats(s); })
      .finally(() => setLoading(false));
  }
  useEffect(() => { load(""); /* eslint-disable-next-line */ }, []);
  function pick(t: string) { setType(t); load(t); }

  const total = stats.reduce((a, s) => a + s.count, 0);

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${total} eventos`}</span>} />
      <div className="mx-auto max-w-4xl px-6 py-8 lg:px-8">
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Situação em tempo real</h1>
          <p className="mt-1 text-sm text-muted">
            Eventos de fontes públicas — <span className="text-gold">sismos (IPMA)</span>, catástrofes (GDACS) e mais a ligar.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <Chip label={`Todos (${total})`} active={type === ""} color="#9aa2b1" onClick={() => pick("")} />
          {stats.map((s) => (
            <Chip key={s.type} label={`${s.type} (${s.count})`} active={type === s.type} color={TYPE_COLOR[s.type] ?? "#9aa2b1"} onClick={() => pick(s.type)} />
          ))}
        </div>

        <div className="mt-6 rounded-xl border border-line bg-surface/70 px-5">
          {loading ? (
            <p className="py-8 text-sm text-muted">A carregar eventos…</p>
          ) : events.length === 0 ? (
            <p className="py-8 text-sm text-muted">Sem eventos.</p>
          ) : (
            events.map((e) => <EventRow key={e.id} e={e} />)
          )}
        </div>
      </div>
    </div>
  );
}

function Chip({ label, active, color, onClick }: { label: string; active: boolean; color: string; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs transition ${active ? "text-ink" : "text-muted hover:text-text"}`}
      style={active ? { background: color, borderColor: color } : { borderColor: "#262c38" }}>
      {label}
    </button>
  );
}
